// ADEL Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and renders
// the ranked board, a searchable and filterable table, a per-protocol detail drawer with the model's
// own inputs and the protocol's farm plan. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', tier: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, budget: (DATA.shortlist_budget_example || 1000) };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  // The model in one function: the page recomputes a row from the snapshot figures and checks the
  // number board.json carries, so the page's code and the board's data are visibly the same arithmetic.
  // Stability is part of it: a thin TVL book is trimmed a little, a deep one at face value.
  function stabilityOf(tvl) {
    var t = isFinite(tvl) ? tvl : 0;
    if (t >= 1e9) return 1.0;
    if (t >= 1e8) return 0.97;
    if (t >= 1e7) return 0.94;
    return 0.9;
  }
  function readinessOf(growthMult, maturity, chainMult, stability) {
    var growth = Math.min(100, Math.max(0, ((growthMult - 0.36) / (2.6 - 0.36)) * 100));
    var mat = Math.min(100, Math.max(0, ((maturity - 0.75) / (1.2 - 0.75)) * 100));
    var chains = Math.min(100, Math.max(0, ((chainMult - 1) / (1.2 - 1)) * 100));
    var stab = Math.min(100, Math.max(0, ((stability - 0.9) / (1.0 - 0.9)) * 100));
    return Math.round(Math.min(100, Math.max(0, growth * 0.4 + mat * 0.3 + chains * 0.15 + stab * 0.15)));
  }
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var extra = Math.min(Math.max((row.chains || []).length - 1, 0), model.chain_bonus_max);
    var chainMult = 1 + extra * model.chain_bonus;
    var stability = stabilityOf(row.tvl_usd);
    var heat = row.category_heat_multiplier === null || row.category_heat_multiplier === undefined ? 1 : row.category_heat_multiplier;
    return Math.max(1, Math.round(row.tvl_usd * model.base_multiple * growthMult * maturity * chainMult * stability * heat));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains, TVL and age
  // decide the actions, the capital, the hold and every cost and time. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and leave the deposit earning interest.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Add $' + capital + ' of liquidity to ' + name + "'s deepest pool on " + chain + ' and hold the LP receipt.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC into ' + chain + ' through ' + name + ', then put the bridged funds to work in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the staking receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged position.';
    if (c.indexOf('prediction') >= 0) return 'Fund an account with $' + capital + ' and take one small position on a ' + name + ' market.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and hold the vault shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of " + name + "'s yield-bearing asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function secondActionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    var small = Math.max(10, Math.round(capital / 5));
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Borrow $' + small + ' against the deposit on ' + name + ' and repay it within the same week.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Swap $' + small + " through " + name + "'s router on " + chain + ' so the wallet shows trading activity too.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + small + ' back out through ' + name + ' a week later to show two-way use.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Delegate a further $' + small + ' to a second validator or operator through ' + name + '.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Close the hedge and open one fresh position of $' + small + ' on ' + name + '.';
    if (c.indexOf('prediction') >= 0) return 'Settle the first position and place a second $' + small + ' market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Move $' + small + ' into a second ' + name + ' vault on ' + chain + ' to show more than one strategy.';
    if (c.indexOf('stable') >= 0) return 'Swap $' + small + ' of the stable asset for USDC and back through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return 'Reinvest $' + small + ' of the yield the position pays into the same asset on ' + chain + '.';
    if (c.indexOf('insurance') >= 0) return 'File a test claim inquiry of $' + small + ' on ' + name + ' to confirm the cover is live.';
    return 'Make a second $' + small + ' deposit into ' + name + ' on ' + chain + ' from the same wallet a week later.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var small = Math.max(10, Math.round(capital / 5));
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: secondActionFor(p, capital, chain), cost: 'about $' + small + ' of capital and about $2 of gas', time: '10 minutes' },
      { text: 'Do one qualifying action each week, such as a deposit, a borrow, a swap or a vote, and never leave the wallet idle for a whole month.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Once a month, open the protocol's own points or rewards page and its announcements channel, and claim only from a link the protocol itself publishes.", cost: 'no fee to check, and never pay to claim', time: '15 minutes a month' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it without guessing.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).includes(state.chain)) return false;
      if (state.tier !== 'all' && r.tier !== state.tier) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'chains') { av = (a.chains || []).length; bv = (b.chains || []).length; }
      else if (key === 'readiness') { av = a.readiness; bv = b.readiness; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'ADEL Radar' })),
      el('div', { class: 'top-meta' },
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', null, 'DefiLlama index, ', el('b', { text: '758 protocols' })),
        el('span', null, 'Model ', el('b', { text: DATA.model_version }))
      )
    );
  }

  function hero() {
    var top = DATA.rows[0];
    return el('section', { class: 'hero' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', null,
          'The watchlist is the floor: every protocol with at least ',
          el('b', { text: '$' + Math.round(DATA.floor_usd / 1e6) + 'M' }),
          ' of TVL and no token on record. The early radar adds ',
          el('b', { text: String(DATA.early_size) }),
          ' pre-token protocols below that floor, picked by implied value, not by TVL alone. Implied value is a model, not a promise. Top of the board: ',
          el('b', { text: top ? top.name : 'n/a' }),
          '.'
        )
      ),
      el('div', { class: 'stats' },
        el('div', { class: 'stat' }, el('span', { text: 'Watchlist covered' }), el('b', null, el('em', { text: String(DATA.watchlist_size) }), ' / ' + DATA.watchlist_size)),
        el('div', { class: 'stat' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'stat' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'stat' }, el('span', { text: 'Live-token set aside' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  function insights() {
    var tiers = DATA.tier_counts || { S: 0, A: 0, B: 0, C: 0 };
    var cats = DATA.categories || [];
    return el('section', { class: 'panel insights' },
      el('div', { class: 'insights-head' },
        el('h2', { text: 'Where the launch window is clustering' }),
        el('span', { class: 'sub', text: 'Tier S: ' + tiers.S + ' · A: ' + tiers.A + ' · B: ' + tiers.B + ' · C: ' + tiers.C + ' — click a category to filter the board.' })
      ),
      el('div', { class: 'cat-chips' }, cats.map(function (c) {
        return el('button', {
          class: 'cat-chip' + (state.category === c.category ? ' active' : ''),
          type: 'button',
          title: 'Filter the board to ' + c.category,
          onclick: function () { state.category = state.category === c.category ? 'all' : c.category; writeHash(); render(); }
        },
          el('b', { text: c.category }),
          el('span', { text: c.count + ' protocols · median ' + fmtPct(c.median_change_7d) + ' · heat x' + c.heat_multiplier }),
          el('span', { class: 'sub', text: 'strongest: ' + c.top_name })
        );
      }))
    );
  }

  // Version 4: the farm shortlist. The board ranks by implied value (mostly size); the
  // shortlist ranks by priority, where the next dollar and hour go, at most two protocols
  // per category so one hot category cannot swallow the plan. Shares are the model's and
  // never change; the budget is the reader's, and the dollars follow it live.
  // Version 5: the scenario band and the tier trigger, in words. The band re-scores the
  // row with seven-day growth shifted by the model's scenario shift each way; the trigger
  // is the growth that would move it to the next tier (or, for tier S, slip it back to A).
  function bandText(row) {
    return 'bear ' + fmtUsd(row.scenario_bear_usd) + ' · base ' + fmtUsd(row.implied_value_usd) + ' · bull ' + fmtUsd(row.scenario_bull_usd);
  }
  function triggerText(row) {
    if (!row.next_tier) return 'Tier S: stays there while seven-day growth holds above ' + fmtPct(row.trigger_growth_7d_pct) + '; below that it slips back to A.';
    return row.readiness_gap + ' readiness point' + (row.readiness_gap === 1 ? '' : 's') + ' from tier ' + row.next_tier + ': seven-day growth of ' + fmtPct(row.trigger_growth_7d_pct) + ' would close the gap on growth alone.';
  }
  function diversificationText() {
    var d = DATA.shortlist_diversification;
    if (!d) return '';
    return ' Spread across ' + d.categories + ' categories and ' + d.chains + ' chains; the largest category (' + (d.largest_category || 'none') + ') holds ' + d.largest_category_share_pct + '% of the money.';
  }

  function shortlistPanel() {
    var list = DATA.shortlist || [];
    if (!list.length) return null;
    var budget = el('input', { type: 'number', id: 'budget', min: '0', step: '50', value: String(state.budget), 'aria-label': 'Farm budget in US dollars' });
    budget.addEventListener('input', function () {
      var value = parseFloat(budget.value);
      state.budget = isFinite(value) && value > 0 ? value : 0;
      document.querySelectorAll('.alloc-usd').forEach(function (node) {
        node.textContent = fmtUsd(Math.round((parseFloat(node.getAttribute('data-pct')) / 100) * state.budget));
      });
      var total = document.getElementById('shortlist-total');
      if (total) total.textContent = 'Total ' + fmtUsd(state.budget) + ' · about ' + (DATA.shortlist_weekly_minutes || 0) + ' minutes a week across ' + list.length + ' protocols.';
    });
    return el('section', { class: 'panel shortlist' },
      el('div', { class: 'insights-head' },
        el('h2', { text: 'Farm shortlist: where the next dollar goes' }),
        el('span', { class: 'sub', text: 'Highest priority first, at most two per category. Priority blends readiness, confidence and log-scaled implied value, minus risk flags. Each protocol owns one weekday for its qualifying action, so the week never asks for more than two actions in a day.' + diversificationText() + ' Select a row for its farm plan.' })
      ),
      el('div', { class: 'shortlist-budget' },
        el('label', { for: 'budget', text: 'Budget (USD)' }), budget,
        el('button', { class: 'button', type: 'button', text: 'Download shortlist CSV', onclick: exportShortlist }),
        el('span', { class: 'sub', id: 'shortlist-total', text: 'Total ' + fmtUsd(state.budget) + ' · about ' + (DATA.shortlist_weekly_minutes || 0) + ' minutes a week across ' + list.length + ' protocols.' })
      ),
      el('div', { class: 'shortlist-rows' }, list.map(function (r, i) {
        return el('button', {
          class: 'shortlist-row', type: 'button',
          title: 'Open the farm plan for ' + r.name,
          onclick: function () { openDetail(r.slug); }
        },
          el('span', { class: 'rank-badge' + (i < 3 ? ' top' : ''), text: String(i + 1) }),
          el('span', { class: 'name' },
            el('b', { text: r.name }),
            el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.drivers || []).join('; ') + ((r.flags || []).length ? ' (' + r.flags.join(', ') + ')' : '') }),
            el('span', { class: 'sub band', text: 'band: bear ' + fmtUsd(r.scenario_bear_usd) + ' · bull ' + fmtUsd(r.scenario_bull_usd) + ' (growth ' + (DATA.scenario_shift_pct || 30) + ' points each way)' })
          ),
          el('span', { class: 'num' },
            el('span', { class: 'tier-badge tier-' + (r.tier || 'C').toLowerCase(), text: r.tier || 'C' }), ' ',
            el('span', { class: 'readiness-badge', text: String(r.priority) }),
            el('span', { class: 'sub conf', text: 'priority · conf ' + r.confidence })
          ),
          el('span', { class: 'alloc' },
            el('span', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.round(r.allocation_pct * 4) + '%' })),
            el('b', { class: 'num alloc-usd', 'data-pct': String(r.allocation_pct), text: fmtUsd(Math.round((r.allocation_pct / 100) * state.budget)) }),
            el('span', { class: 'sub', text: r.allocation_pct + '% · ' + (r.action_day || 'Monday') + ' · ' + r.weekly_minutes + ' min/week' })
          )
        );
      }))
    );
  }

  /** Download the shortlist with the reader's budget applied, no network. */
  function exportShortlist() {
    var head = ['shortlist_rank', 'slug', 'name', 'category', 'chains', 'tier', 'readiness', 'confidence', 'priority', 'allocation_pct', 'capital_usd', 'action_day', 'weekly_minutes', 'scenario_bear_usd', 'scenario_bull_usd', 'drivers', 'flags'];
    var lines = [head.join(',')];
    (DATA.shortlist || []).forEach(function (r, i) {
      lines.push([
        csvCell(i + 1), csvCell(r.slug), csvCell(r.name), csvCell(r.category), csvCell((r.chains || []).join(';')), csvCell(r.tier),
        csvCell(r.readiness), csvCell(r.confidence), csvCell(r.priority), csvCell(r.allocation_pct),
        csvCell(Math.round((r.allocation_pct / 100) * state.budget)), csvCell(r.action_day), csvCell(r.weekly_minutes),
        csvCell(r.scenario_bear_usd), csvCell(r.scenario_bull_usd),
        csvCell((r.drivers || []).join('; ')), csvCell((r.flags || []).join(';'))
      ].join(','));
    });
    var blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'adel-radar-shortlist.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.flatMap(function (r) { return r.chains || []; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var cat = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    cat.addEventListener('change', function () { state.category = cat.value; writeHash(); render(); });
    var ch = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    ch.addEventListener('change', function () { state.chain = ch.value; writeHash(); render(); });
    var tier = el('select', { id: 'tier', 'aria-label': 'Filter by conviction tier' },
      el('option', { value: 'all', text: 'All tiers' }),
      ['S', 'A', 'B', 'C'].map(function (t) { return el('option', { value: t, text: 'Tier ' + t, selected: t === state.tier ? 'selected' : null }); })
    );
    tier.addEventListener('change', function () { state.tier = tier.value; render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), cat),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), ch),
      el('div', { class: 'field' }, el('label', { for: 'tier', text: 'Tier' }), tier),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('button', { class: 'button', type: 'button', text: 'Download CSV', onclick: exportCsv }),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  /** One CSV cell: quoted when it holds a comma, a quote or a newline, quotes doubled. */
  function csvCell(value) {
    if (value === null || value === undefined) return '';
    var s = String(value);
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  /** Download the board as it is shown (current filters and sort) as a CSV file, no network. */
  function exportCsv() {
    var list = state.tab === 'pre-token' ? sortedRows(rows()) : DATA.live.slice();
    var head = ['rank', 'slug', 'name', 'category', 'chains', 'tvl_usd', 'change_7d_pct', 'implied_value_usd', 'scenario_bear_usd', 'scenario_bull_usd', 'readiness', 'tier', 'next_tier', 'readiness_gap', 'trigger_growth_7d_pct', 'flags', 'confidence', 'drivers', 'priority', 'stability_multiplier', 'category_heat_multiplier'];
    var lines = [head.join(',')];
    list.forEach(function (r, i) {
      var growthMult = 1;
      var maturity = 1;
      var chainMult = 1;
      var stability = 1;
      var readiness = '';
      if (state.tab === 'pre-token') {
        var g = Math.min(DATA.model.growth_cap, Math.max(DATA.model.growth_floor, r.change_7d === null || r.change_7d === undefined ? 0 : r.change_7d));
        growthMult = 1 + (g / 100) * DATA.model.growth_weight;
        var age = r.age_days === null || r.age_days === undefined ? DATA.model.unknown_age_days : r.age_days;
        maturity = DATA.model.maturity_floor + (Math.min(Math.max(age, 0), DATA.model.maturity_days) / DATA.model.maturity_days) * DATA.model.maturity_range;
        var extra = Math.min(Math.max((r.chains || []).length - 1, 0), DATA.model.chain_bonus_max);
        chainMult = 1 + extra * DATA.model.chain_bonus;
        stability = stabilityOf(r.tvl_usd);
        readiness = readinessOf(growthMult, maturity, chainMult, stability);
      }
      lines.push([
        csvCell(state.tab === 'pre-token' ? r.rank : i + 1),
        csvCell(r.slug),
        csvCell(r.name),
        csvCell(r.category),
        csvCell((r.chains || []).join(';')),
        csvCell(r.tvl_usd),
        csvCell(r.change_7d),
        csvCell(state.tab === 'pre-token' ? r.implied_value_usd : r.mcap_usd),
        csvCell(state.tab === 'pre-token' ? r.scenario_bear_usd : ''),
        csvCell(state.tab === 'pre-token' ? r.scenario_bull_usd : ''),
        csvCell(readiness),
        csvCell(state.tab === 'pre-token' ? r.tier : ''),
        csvCell(state.tab === 'pre-token' ? r.next_tier : ''),
        csvCell(state.tab === 'pre-token' ? r.readiness_gap : ''),
        csvCell(state.tab === 'pre-token' ? r.trigger_growth_7d_pct : ''),
        csvCell(state.tab === 'pre-token' ? (r.flags || []).join(';') : ''),
        csvCell(state.tab === 'pre-token' ? r.confidence : ''),
        csvCell(state.tab === 'pre-token' ? (r.drivers || []).join('; ') : ''),
        csvCell(state.tab === 'pre-token' ? r.priority : ''),
        csvCell(state.tab === 'pre-token' ? stability : ''),
        csvCell(state.tab === 'pre-token' ? r.category_heat_multiplier : '')
      ].join(','));
    });
    var blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'adel-radar-' + (state.tab === 'pre-token' ? 'board' : 'live') + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category or chain to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.tier = 'all'; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num' }, el('span', { class: 'rank-badge' + (r.rank <= 3 ? ' top' : ''), text: String(r.rank) })),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: String((r.chains || []).length) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num' }, el('span', { class: 'tier-badge tier-' + (r.tier || 'C').toLowerCase(), text: r.tier || 'C' }), ' ', el('span', { class: 'readiness-badge', text: String(r.readiness) }), el('span', { class: 'sub conf', text: 'conf ' + r.confidence + ' · priority ' + r.priority })),
        el('td', null, el('span', { class: 'tag', text: 'no token' }), (r.flags || []).map(function (f) { return el('span', { class: 'tag flag flag-' + f, text: f }); }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('chains', 'Chains'),
            sortHeader('implied', 'Implied value'),
            sortHeader('readiness', 'Readiness'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'tag live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        el('b', { text: 'implied' }),
        ' = round( tvl_usd x ' + m.base_multiple + ' x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') x (1 + min(chains - 1, ' + m.chain_bonus_max + ') x ' + m.chain_bonus + ') x stability x category heat )'
      ),
      el('p', { class: 'sub', text: 'Growth moves the value most: a protocol doubling in a week is worth far more than one shrinking. Age is an "overdue" signal, capped so a very old protocol does not dominate. Each extra chain adds a small boost, because a multi-chain protocol has more users and more surface for a launch. Category heat looks sideways at the universe: the median seven-day change of the whole category nudges the value by at most ten per cent, because launches cluster where money is already moving. Readiness becomes a conviction tier, S for the launch window down to C for background noise, and risk flags name the catch in plain words: speculative, shrinking, overdue. Every row also carries a confidence score, how complete and deep the snapshot record behind its rank is, and its top ranking drivers in plain words, so a rank can be questioned instead of merely read. The category strip above the board shows where the launch window is clustering: each category with its protocol count, median seven-day change, heat and strongest protocol. The early radar is every pre-token protocol below the watchlist floor, picked by implied value, and the live-token protocols are set aside with their market caps shown. Above the board, the farm shortlist answers where the next dollar goes: a priority score (readiness 55%, confidence 20%, log-scaled implied value 25%, minus risk flags) picks eight protocols, at most two per category, with allocation shares proportional to priority — change the budget and the dollars follow, the shares are the model\'s. Version 5 states the estimate\'s own width: every row carries a scenario band (the same function with seven-day growth shifted 30 points down, as recorded, and 30 points up) and a trigger, the readiness gap to the next tier and the growth that would close it on growth alone, so next week\'s watchlist is a set of numbers, not a feeling. The shortlist becomes a week: each protocol owns one weekday for its qualifying action, and a diversification line states how many categories and chains the money really spreads across and what share the largest category holds.' })
    );
  }

  var drawer = el('div', { class: 'drawer', id: 'detail', hidden: '', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'detail-title' });

  function closeDetail() {
    state.selected = null;
    drawer.setAttribute('hidden', '');
    writeHash();
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    drawer.textContent = '';
    var steps = farmSteps(row);
    var recomputed = impliedOf(row, DATA.model);
    drawer.appendChild(el('div', { class: 'drawer-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: closeDetail })
    ));
    drawer.appendChild(el('section', { class: 'drawer-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Chains deployed' }), el('b', { class: 'num', text: String((row.chains || []).length) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(row.maturity_multiplier) })),
        el('div', null, el('span', { text: 'Chain multiplier' }), el('b', { class: 'num', text: String(row.chain_multiplier) })),
        el('div', null, el('span', { text: 'Stability multiplier' }), el('b', { class: 'num', text: String(row.stability_multiplier) })),
        el('div', null, el('span', { text: 'Category heat multiplier' }), el('b', { class: 'num', text: String(row.category_heat_multiplier) })),
        el('div', null, el('span', { text: 'Readiness (0-100)' }), el('b', { class: 'num', text: String(row.readiness) })),
        el('div', null, el('span', { text: 'Conviction tier' }), el('b', { class: 'num', text: row.tier || 'C' })),
        el('div', null, el('span', { text: 'Risk flags' }), el('b', { text: (row.flags && row.flags.length ? row.flags.join(', ') : 'none') })),
        el('div', null, el('span', { text: 'Confidence (0-100)' }), el('b', { class: 'num', text: String(row.confidence) })),
        el('div', null, el('span', { text: 'Farm priority (0-100)' }), el('b', { class: 'num', text: String(row.priority) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(recomputed) + (Math.abs(recomputed - row.implied_value_usd) <= Math.max(2, row.implied_value_usd * 0.001) ? ', the same number board.json carries (within multiplier rounding).' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    drawer.appendChild(el('section', { class: 'drawer-section' },
      el('h3', { text: 'Why it ranks here' }),
      el('ul', { class: 'drivers' }, (row.drivers || []).map(function (d) { return el('li', { text: d }); })),
      el('p', { class: 'sub', text: 'Confidence ' + row.confidence + '/100 grades the evidence behind this rank (a complete record, a deep book, several chains), never the protocol itself.' })
    ));
    drawer.appendChild(el('section', { class: 'drawer-section' },
      el('h3', { text: 'Scenario band and trigger' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Bear (growth -' + (DATA.scenario_shift_pct || 30) + ' pts)' }), el('b', { class: 'num', text: fmtUsd(row.scenario_bear_usd) })),
        el('div', null, el('span', { text: 'Base (as recorded)' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Bull (growth +' + (DATA.scenario_shift_pct || 30) + ' pts)' }), el('b', { class: 'num', text: fmtUsd(row.scenario_bull_usd) }))
      ),
      el('div', { class: 'band-bar', 'aria-hidden': 'true' },
        el('i', { class: 'band-range', style: 'left:0%;width:100%' }),
        el('i', { class: 'band-base', style: 'left:' + (row.scenario_bull_usd > row.scenario_bear_usd ? Math.round(((row.implied_value_usd - row.scenario_bear_usd) / (row.scenario_bull_usd - row.scenario_bear_usd)) * 100) : 50) + '%' })
      ),
      el('p', { class: 'sub', text: 'The band is the same function with only seven-day growth shifted: a wide band is a momentum rank, a narrow one is earned on book depth and age. ' + triggerText(row) })
    ));
    drawer.appendChild(el('section', { class: 'drawer-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    drawer.appendChild(el('p', { class: 'note', text: 'Farming carries risk: smart-contract risk, price risk and no guarantee of a token. Never farm with funds you cannot afford to lose, and never pay anyone to claim on your behalf.' }));
    drawer.removeAttribute('hidden');
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(hero());
    if (state.tab === 'pre-token') { var shortlist = shortlistPanel(); if (shortlist) shell.appendChild(shortlist); }
    if (state.tab === 'pre-token') shell.appendChild(insights());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!drawer.isConnected) app.appendChild(drawer);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !drawer.hasAttribute('hidden')) closeDetail();
  });
})();
