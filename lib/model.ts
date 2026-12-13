// ADEL's token radar model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds the
// pre-token protocols below the watchlist floor that this model rates highest, by implied value, not
// by TVL alone. A protocol is pre-token when its index entry records no token (no market cap, no
// CoinGecko id, no symbol); the snapshot's live-token protocols are kept apart and shown as the
// market's own values, never mixed into the ranked board.
//
// Implied value follows only from the snapshot's own figures:
//
//   base       = tvl_usd x BASE_MULTIPLE
//   growth     = clamp(change_7d, -80, 200) per cent
//   growthMult = 1 + (growth / 100) x GROWTH_WEIGHT
//   maturity   = 0.75 + min(age_days, 900) / 900 x 0.45   (age_days unknown: 365)
//   chains     = 1 + min(max(chains - 1, 0), 4) x CHAIN_BONUS
//   stability  = 1.00 when tvl_usd >= 1,000,000,000; 0.97 at >= 100,000,000;
//                0.94 at >= 10,000,000; 0.90 below that
//   heat       = clamp(1 + median(change_7d of the category) / 100 x 0.25, 0.95, 1.10)
//   implied    = max(1, round(base x growthMult x maturity x chains x stability x heat))
//
// Version 2 adds category heat, a conviction tier (S/A/B/C from readiness) and plain risk
// flags (speculative, shrinking, overdue). Heat is the one signal that looks sideways at the
// rest of the universe: launches cluster in categories that are already moving, so a protocol
// in a rising category is nudged up and one in a falling category nudged down, by at most ten
// per cent either way.
//
// Version 3 explains itself: every row carries a confidence score (how complete and deep the
// snapshot record behind the rank is) and its top ranking drivers in plain words, and the
// dashboard data carries a category summary (count, median seven-day change, heat, strongest
// protocol) plus tier counts, so a reader can see where the launch window is clustering
// without re-sorting the whole board.
//
// Version 4 answers the farmer's actual question — where does the next dollar and the next
// hour go? The board ranks by implied value, which is mostly size; a separate priority score
// blends readiness (55%), confidence (20%) and log-scaled implied value (25%), minus a small
// penalty per risk flag, so a ready, well-evidenced mid-size protocol can outrank a huge flat
// one for attention without pretending it is worth more. From priority the model builds a
// farm shortlist: the eight highest-priority protocols with at most two per category, so one
// hot category cannot swallow the whole plan, each with an allocation share proportional to
// its priority, the dollars that share means on a $1,000 example budget, and the weekly
// minutes its farm plan asks for. The dashboard lets the reader change the budget and the
// allocations follow; the shares never change, because they are the model's, not the wallet's.
//
// Version 5 makes the estimate honest about its own width and turns the shortlist into a
// week a farmer can actually run. Every row carries a scenario band: the same function
// re-scored with seven-day growth shifted down 30 points (bear), as recorded (base) and up
// 30 points (bull), so a rank built on one hot week shows a wide band and a rank built on a
// deep book shows a narrow one. Every row also states its trigger: the readiness gap to the
// next conviction tier and the seven-day growth that would close it on growth alone (or, for
// tier S, the growth below which it would slip back to A) — what to watch next week, in a
// number. The shortlist gains a weekly action calendar (one qualifying action per protocol,
// spread Monday to Sunday so no day asks for more than two) and a diversification summary
// (distinct categories and chains, the largest category's share), because eight positions
// that are secretly one bet are not a plan.
//
// Why these weights: growth is the strongest signal a token is near, so it moves the value most
// (a protocol doubling in a week is worth far more than one shrinking); age is an "overdue" signal,
// capped so a very old protocol does not dominate; and a protocol deployed on several chains has
// more users and more surface for a launch, so each extra chain adds a small boost. Stability is a
// small discount for thin TVL: a protocol holding only a few million is easier to move and less
// proven as a venue, so its implied value is trimmed a little, while a billion-dollar book is
// taken at face value. No protocol name is ever special-cased: the same function scores every row.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  chain_bonus: number;
  chain_bonus_max: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.25,
  growth_weight: 0.8,
  growth_floor: -80,
  growth_cap: 200,
  maturity_floor: 0.75,
  maturity_range: 0.45,
  maturity_days: 900,
  unknown_age_days: 365,
  chain_bonus: 0.05,
  chain_bonus_max: 4,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'adel-radar-5';

/** How far seven-day growth shifts, in points, for the bear and bull scenarios. */
export const SCENARIO_SHIFT_PCT = 30;

/** The weekdays the shortlist's weekly actions are spread across, in order. */
export const ACTION_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** How many protocols the farm shortlist carries, and the example budget its dollars use. */
export const SHORTLIST_ROWS = 8;
export const SHORTLIST_BUDGET_EXAMPLE = 1000;

/** How many pre-token protocols below the watchlist floor the early radar carries, by implied value. */
export const EARLY_ROWS = 260;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    stability_multiplier: number;
    category_heat_multiplier: number;
    readiness: number;
    tier: string;
    flags: string[];
    confidence: number;
    drivers: string[];
    priority: number;
    scenario_bear_usd: number;
    scenario_bull_usd: number;
    next_tier: string | null;
    readiness_gap: number;
    trigger_growth_7d_pct: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
  stability_multiplier: number;
  category_heat_multiplier: number;
  readiness: number;
  tier: string;
  flags: string[];
  confidence: number;
  drivers: string[];
  priority: number;
  scenario_bear_usd: number;
  scenario_bull_usd: number;
  next_tier: string | null;
  readiness_gap: number;
  trigger_growth_7d_pct: number;
}

/** One farm-shortlist row: a protocol, its allocation share, and what that share costs. */
export interface ShortlistRow {
  slug: string;
  name: string;
  category: string | null;
  tier: string;
  readiness: number;
  confidence: number;
  priority: number;
  allocation_pct: number;
  capital_example_usd: number;
  weekly_minutes: number;
  action_day: string;
  chains: string[];
  scenario_bear_usd: number;
  scenario_bull_usd: number;
  drivers: string[];
  flags: string[];
}

/** How spread the shortlist really is: distinct bets, and the biggest single-category share. */
export interface ShortlistDiversification {
  categories: number;
  chains: number;
  largest_category: string | null;
  largest_category_share_pct: number;
}

/** One category's summary: where the launch window is clustering. */
export interface CategorySummary {
  category: string;
  count: number;
  median_change_7d: number;
  heat_multiplier: number;
  top_slug: string;
  top_name: string;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  categories: CategorySummary[];
  tier_counts: { S: number; A: number; B: number; C: number };
  shortlist: ShortlistRow[];
  shortlist_budget_example: number;
  shortlist_weekly_minutes: number;
  shortlist_diversification: ShortlistDiversification;
  scenario_shift_pct: number;
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The four multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(protocol: SnapshotProtocol, asOf: string, model: ModelConstants, heatMult = 1): { implied: number; growthPct: number; growthMult: number; maturityMult: number; chainMult: number; stabilityMult: number; heatMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const extraChains = Math.min(Math.max(protocol.chains.length - 1, 0), model.chain_bonus_max);
  const chainMult = 1 + extraChains * model.chain_bonus;
  const stabilityMult = stabilityMultiplier(protocol.tvl_usd);
  const base = protocol.tvl_usd * model.base_multiple;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult * chainMult * stabilityMult * heatMult));
  return { implied, growthPct, growthMult, maturityMult, chainMult, stabilityMult, heatMult, age };
}

/**
 * A stability multiplier from the protocol's own TVL: a thin book is discounted a little,
 * a deep one is taken at face value. The tiers are coarse on purpose, so a small TVL wobble
 * never flips a rank, and the discount never exceeds ten per cent.
 */
export function stabilityMultiplier(tvlUsd: number): number {
  const tvl = Number.isFinite(tvlUsd) ? tvlUsd : 0;
  if (tvl >= 1_000_000_000) return 1.0;
  if (tvl >= 100_000_000) return 0.97;
  if (tvl >= 10_000_000) return 0.94;
  return 0.9;
}

/** A 0..100 readiness score from one protocol's multipliers: how close its launch looks. */
export function readinessScore(growthMult: number, maturityMult: number, chainMult: number, stabilityMult: number): number {
  // Each multiplier is rescaled to 0..100 against the range it can take, then weighted:
  // growth carries the most (a doubling week is the loudest launch signal), maturity next,
  // then chains and stability. The result is clamped so no input can push it off the scale.
  const growth = Math.min(100, Math.max(0, ((growthMult - 0.36) / (2.6 - 0.36)) * 100));
  const maturity = Math.min(100, Math.max(0, ((maturityMult - 0.75) / (1.2 - 0.75)) * 100));
  const chains = Math.min(100, Math.max(0, ((chainMult - 1) / (1.2 - 1)) * 100));
  const stability = Math.min(100, Math.max(0, ((stabilityMult - 0.9) / (1.0 - 0.9)) * 100));
  const score = growth * 0.4 + maturity * 0.3 + chains * 0.15 + stability * 0.15;
  return Math.round(Math.min(100, Math.max(0, score)));
}

/**
 * Category heat: how hot a protocol's whole category runs this week, from the median seven-day
 * change of every rankable pre-token protocol in it. A launch rarely happens in a cold category,
 * so a protocol in a rising category is worth a little more and one in a falling category a
 * little less. The multiplier is clamped to 0.95..1.10 so heat can nudge a rank, never decide
 * it, and a category with fewer than three protocols has no median worth trusting, so it is 1.
 */
export function categoryHeat(snapshot: Snapshot): Map<string, number> {
  const byCategory = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    if (!isRankable(p) || p.category === null) continue;
    const list = byCategory.get(p.category) ?? [];
    list.push(finite(p.change_7d, 0));
    byCategory.set(p.category, list);
  }
  const heat = new Map<string, number>();
  for (const [category, changes] of byCategory) {
    if (changes.length < 3) {
      heat.set(category, 1);
      continue;
    }
    const sorted = [...changes].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
    heat.set(category, Math.min(1.1, Math.max(0.95, 1 + (median / 100) * 0.25)));
  }
  return heat;
}

/** A conviction tier from readiness: S is the launch window, C is background noise. */
export function tierOf(readiness: number): string {
  if (readiness >= 60) return 'S';
  if (readiness >= 50) return 'A';
  if (readiness >= 38) return 'B';
  return 'C';
}

/**
 * Plain-language risk flags from the protocol's own figures, so a farmer sees the catch before
 * the plan: speculative is a thin book that just doubled, shrinking is a book in retreat, and
 * overdue is two years with no token, which cuts both ways.
 */
export function flagsOf(p: SnapshotProtocol, age: number | null): string[] {
  const flags: string[] = [];
  const growth = finite(p.change_7d, 0);
  if (growth > 100 && p.tvl_usd < 10_000_000) flags.push('speculative');
  if (growth < -30) flags.push('shrinking');
  if (age !== null && age > 730) flags.push('overdue');
  return flags;
}

/**
 * Confidence 0..100: how much trust the snapshot record behind a rank deserves. A complete
 * record (growth and listing date present), a deep book and several chains each add trust;
 * a thin, half-recorded protocol is ranked, but the reader is told to hold it loosely.
 * Confidence never moves the implied value: it grades the evidence, not the protocol.
 */
export function confidenceOf(p: SnapshotProtocol, age: number | null): number {
  let score = 40;
  if (p.change_7d !== null) score += 20;
  if (age !== null) score += 15;
  if (p.tvl_usd >= 100_000_000) score += 15;
  else if (p.tvl_usd >= 10_000_000) score += 10;
  else if (p.tvl_usd >= 1_000_000) score += 5;
  if (p.chains.length >= 3) score += 10;
  else if (p.chains.length === 2) score += 5;
  return Math.min(100, score);
}

/**
 * The plain-words reasons a row ranks where it does: the strongest signals first, at most
 * three, each naming the figure behind it. A row with no strong signal says so instead of
 * inventing one.
 */
export function driversOf(p: SnapshotProtocol, age: number | null, heatMult: number): string[] {
  const drivers: { weight: number; text: string }[] = [];
  const growth = finite(p.change_7d, 0);
  if (growth >= 20) drivers.push({ weight: growth, text: `TVL up ${Math.round(growth)}% in seven days` });
  else if (growth <= -20) drivers.push({ weight: -growth, text: `TVL down ${Math.round(-growth)}% in seven days` });
  if (age !== null && age >= 730) drivers.push({ weight: 60, text: `${Math.floor(age / 365)} years with no token` });
  else if (age !== null && age >= 365) drivers.push({ weight: 40, text: 'over a year with no token' });
  if (p.tvl_usd >= 1_000_000_000) drivers.push({ weight: 55, text: 'billion-dollar book' });
  else if (p.tvl_usd >= 100_000_000) drivers.push({ weight: 35, text: 'deep TVL book' });
  if (p.chains.length >= 4) drivers.push({ weight: 30, text: `deployed on ${p.chains.length} chains` });
  else if (p.chains.length >= 2) drivers.push({ weight: 15, text: `deployed on ${p.chains.length} chains` });
  if (heatMult >= 1.05 && p.category !== null) drivers.push({ weight: 25, text: `${p.category} category running hot` });
  else if (heatMult <= 0.97 && p.category !== null) drivers.push({ weight: 20, text: `${p.category} category cooling` });
  drivers.sort((a, b) => b.weight - a.weight);
  const top = drivers.slice(0, 3).map((d) => d.text);
  return top.length > 0 ? top : ['steady book, no loud signal yet'];
}

/**
 * Priority 0..100: where a farmer's next dollar and next hour earn the most. Readiness
 * carries it (55%), confidence grades the evidence behind it (20%), and log-scaled implied
 * value keeps size in the room without letting it shout (25%: $100k of implied value scores
 * 0, $1B scores 100, each tenfold step worth the same). Risk flags trim it: speculative and
 * shrinking cost 8 each, overdue 3, because a flagged protocol needs a smaller first step.
 * Priority never moves implied value or the board rank; it orders attention, not worth.
 */
export function priorityOf(readiness: number, confidence: number, implied: number, flags: string[]): number {
  const size = Math.min(100, Math.max(0, ((Math.log10(Math.max(1, implied)) - 5) / 4) * 100));
  let penalty = 0;
  for (const flag of flags) penalty += flag === 'overdue' ? 3 : 8;
  const score = readiness * 0.55 + confidence * 0.2 + size * 0.25 - penalty;
  return Math.round(Math.min(100, Math.max(0, score)));
}

/**
 * The scenario band around one implied value: the same function re-scored with seven-day
 * growth shifted by SCENARIO_SHIFT_PCT points each way, everything else held. Bear and bull
 * are not forecasts; they price how much of the rank is one week's weather. A protocol whose
 * band is narrow earned its place on book depth and age; a wide band is a momentum rank, and
 * the farmer should size it like one. Base is the board's implied value itself, unchanged.
 */
export function scenarioBand(
  p: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  heatMult: number,
): { bear: number; bull: number } {
  const growth = finite(p.change_7d, 0);
  const bear = impliedValue({ ...p, change_7d: growth - SCENARIO_SHIFT_PCT }, asOf, model, heatMult).implied;
  const bull = impliedValue({ ...p, change_7d: growth + SCENARIO_SHIFT_PCT }, asOf, model, heatMult).implied;
  return { bear, bull };
}

/**
 * The trigger: what next week would have to show for this row to change conviction tier.
 * Readiness is linear in the growth multiplier (growth carries 40% of it, rescaled over
 * 0.36..2.6), so the growth that closes a readiness gap on growth alone is exact arithmetic,
 * not a guess: each readiness point needs 2.24 / (100 x 0.4) of growth multiplier, and each
 * point of seven-day growth moves that multiplier by growth_weight / 100. For tier S there
 * is no next tier, so the trigger flips: the growth below which the row would slip to A.
 * The answer is clamped to the model's growth window, because a trigger outside it can
 * never fire and saying so is more honest than printing an unreachable number.
 */
export function tierTrigger(
  readiness: number,
  growthPct: number,
  model: ModelConstants,
): { nextTier: string | null; gap: number; triggerGrowthPct: number } {
  const thresholds: { tier: string; at: number }[] = [
    { tier: 'B', at: 38 },
    { tier: 'A', at: 50 },
    { tier: 'S', at: 60 },
  ];
  const perPoint = ((2.6 - 0.36) / (100 * 0.4)) * (100 / model.growth_weight);
  const next = thresholds.find((t) => readiness < t.at);
  const clamp = (n: number): number => Math.round(Math.min(model.growth_cap, Math.max(model.growth_floor, n)) * 10) / 10;
  if (next === undefined) {
    return { nextTier: null, gap: 0, triggerGrowthPct: clamp(growthPct - (readiness - 59) * perPoint) };
  }
  const gap = next.at - readiness;
  return { nextTier: next.tier, gap, triggerGrowthPct: clamp(growthPct + gap * perPoint) };
}

/**
 * How diversified a shortlist is, in the units a farmer feels: how many categories and
 * chains the eight positions really spread across, and what share of the money sits in the
 * single largest category. Two-per-category already caps the count; this states the money.
 */
export function shortlistDiversification(shortlist: ShortlistRow[]): ShortlistDiversification {
  const byCategory = new Map<string, number>();
  const chains = new Set<string>();
  for (const row of shortlist) {
    const key = row.category ?? 'Other';
    byCategory.set(key, (byCategory.get(key) ?? 0) + row.allocation_pct);
    for (const chain of row.chains) chains.add(chain);
  }
  let largest: string | null = null;
  let largestShare = 0;
  for (const [category, share] of byCategory) {
    if (share > largestShare) {
      largest = category;
      largestShare = share;
    }
  }
  return {
    categories: byCategory.size,
    chains: chains.size,
    largest_category: largest,
    largest_category_share_pct: Math.round(largestShare * 10) / 10,
  };
}

/**
 * The farm shortlist: the highest-priority protocols, at most two per category so one hot
 * category cannot swallow the whole plan, with allocation shares proportional to priority.
 * Shares are rounded to a tenth of a per cent and the largest absorbs the rounding, so they
 * always sum to exactly 100. Each row states the dollars its share means on the example
 * budget and the weekly minutes its farm plan asks for (one qualifying action a week).
 */
export function farmShortlist(board: BoardRow[]): ShortlistRow[] {
  const byPriority = [...board].sort(
    (a, b) => b.model.priority - a.model.priority || b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1),
  );
  const picked: BoardRow[] = [];
  const perCategory = new Map<string, number>();
  for (const row of byPriority) {
    if (picked.length >= SHORTLIST_ROWS) break;
    const key = row.category ?? 'Other';
    if ((perCategory.get(key) ?? 0) >= 2) continue;
    perCategory.set(key, (perCategory.get(key) ?? 0) + 1);
    picked.push(row);
  }
  const totalPriority = picked.reduce((sum, r) => sum + r.model.priority, 0) || 1;
  const shares = picked.map((r) => Math.round((r.model.priority / totalPriority) * 1000) / 10);
  const drift = Math.round((100 - shares.reduce((a, b) => a + b, 0)) * 10) / 10;
  if (shares.length > 0) shares[0] = Math.round((shares[0]! + drift) * 10) / 10;
  return picked.map((r, i) => ({
    slug: r.slug,
    name: r.name,
    category: r.category,
    tier: r.model.tier,
    readiness: r.model.readiness,
    confidence: r.model.confidence,
    priority: r.model.priority,
    allocation_pct: shares[i]!,
    capital_example_usd: Math.round((shares[i]! / 100) * SHORTLIST_BUDGET_EXAMPLE),
    weekly_minutes: 10,
    // One qualifying action a week per protocol, spread across the week in priority order:
    // the first protocol owns Monday, and with eight rows only Monday ever asks for two.
    action_day: ACTION_DAYS[i % ACTION_DAYS.length]!,
    chains: r.chains,
    scenario_bear_usd: r.model.scenario_bear_usd,
    scenario_bull_usd: r.model.scenario_bull_usd,
    drivers: r.model.drivers,
    flags: r.model.flags,
  }));
}

/** Category summaries from the scored board: count, median change, heat and strongest row. */
export function categorySummaries(board: BoardRow[]): CategorySummary[] {
  const byCategory = new Map<string, BoardRow[]>();
  for (const row of board) {
    const key = row.category ?? 'Other';
    const list = byCategory.get(key) ?? [];
    list.push(row);
    byCategory.set(key, list);
  }
  const summaries: CategorySummary[] = [];
  for (const [category, rows] of byCategory) {
    const changes = rows.map((r) => finite(r.change_7d, 0)).sort((a, b) => a - b);
    const mid = Math.floor(changes.length / 2);
    const median = changes.length % 2 === 1 ? changes[mid]! : (changes[mid - 1]! + changes[mid]!) / 2;
    const top = rows[0]!;
    summaries.push({
      category,
      count: rows.length,
      median_change_7d: Math.round(median * 10) / 10,
      heat_multiplier: top.model.category_heat_multiplier,
      top_slug: top.slug,
      top_name: top.name,
    });
  }
  // Only categories with enough rows for a median worth reading, hottest median first:
  // a two-protocol category is an anecdote, not a cluster.
  return summaries
    .filter((c) => c.count >= 4)
    .sort((a, b) => b.median_change_7d - a.median_change_7d || b.count - a.count)
    .slice(0, 6);
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const heat = categoryHeat(snapshot);
  const heatOf = (p: SnapshotProtocol): number => (p.category === null ? 1 : heat.get(p.category) ?? 1);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, scored by this model and taken by
  // implied value, not by TVL alone — so a fast-growing small protocol can outrank a large flat one.
  // Never a replacement for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .map((p) => ({ p, implied: impliedValue(p, snapshot.as_of, model, heatOf(p)).implied }))
    .sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const e of early) chosen.set(e.p.slug, e.p);

  const scored = [...chosen.values()].map((p) => {
    const { implied, growthPct, growthMult, maturityMult, chainMult, stabilityMult, heatMult, age } = impliedValue(p, snapshot.as_of, model, heatOf(p));
    const readiness = readinessScore(growthMult, maturityMult, chainMult, stabilityMult);
    const flags = flagsOf(p, age);
    const confidence = confidenceOf(p, age);
    const band = scenarioBand(p, snapshot.as_of, model, heatMult);
    const trigger = tierTrigger(readiness, growthPct, model);
    return { p, implied, growthPct, growthMult, maturityMult, chainMult, stabilityMult, heatMult, readiness, tier: tierOf(readiness), flags, confidence, drivers: driversOf(p, age, heatMult), priority: priorityOf(readiness, confidence, implied, flags), band, trigger, age };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: model.base_multiple,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      chain_multiplier: round4(s.chainMult),
      stability_multiplier: round4(s.stabilityMult),
      category_heat_multiplier: round4(s.heatMult),
      readiness: s.readiness,
      tier: s.tier,
      flags: s.flags,
      confidence: s.confidence,
      drivers: s.drivers,
      priority: s.priority,
      scenario_bear_usd: s.band.bear,
      scenario_bull_usd: s.band.bull,
      next_tier: s.trigger.nextTier,
      readiness_gap: s.trigger.gap,
      trigger_growth_7d_pct: s.trigger.triggerGrowthPct,
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's main action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and leave the deposit earning interest.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Add $${capital} of liquidity to ${name}'s deepest pool on ${chain} and hold the LP receipt.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC into ${chain} through ${name}, then put the bridged funds to work in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the staking receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position.`;
  if (c.includes('prediction')) return `Fund an account with $${capital} and take one small position on a ${name} market.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and hold the vault shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A second, different qualifying action for the same protocol, so the plan is not one move repeated. */
function secondActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const small = Math.max(10, Math.round(capital / 5));
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow $${small} against the deposit on ${name} and repay it within the same week.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Swap $${small} through ${name}'s router on ${chain} so the wallet shows trading activity too.`;
  if (c.includes('bridge')) return `Bridge $${small} back out through ${name} a week later to show two-way use.`;
  if (c.includes('staking') || c.includes('restak')) return `Delegate a further $${small} to a second validator or operator through ${name}.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Close the hedge and open one fresh position of $${small} on ${name}.`;
  if (c.includes('prediction')) return `Settle the first position and place a second $${small} market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Move $${small} into a second ${name} vault on ${chain} to show more than one strategy.`;
  if (c.includes('stable')) return `Swap $${small} of the stable asset for USDC and back through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Reinvest $${small} of the yield the position pays into the same asset on ${chain}.`;
  if (c.includes('insurance')) return `File a test claim inquiry of $${small} on ${name} to confirm the cover is live.`;
  return `Make a second $${small} deposit into ${name} on ${chain} from the same wallet a week later.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list of
 * names. Two different on-chain actions, a weekly habit, a hold window, a points check and a log.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const second = secondActionFor(p, capital, chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: second,
      cost: `about $${Math.max(10, Math.round(capital / 5))} of capital and about $2 of gas`,
      time: '10 minutes',
    },
    {
      text: `Do one qualifying action each week, such as a deposit, a borrow, a swap or a vote, and never leave the wallet idle for a whole month.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Once a month, open the protocol's own points or rewards page and its announcements channel, and claim only from a link the protocol itself publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '15 minutes a month',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it without guessing.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    chain_multiplier: row.model.chain_multiplier,
    stability_multiplier: row.model.stability_multiplier,
    category_heat_multiplier: row.model.category_heat_multiplier,
    readiness: row.model.readiness,
    tier: row.model.tier,
    flags: row.model.flags,
    confidence: row.model.confidence,
    drivers: row.model.drivers,
    priority: row.model.priority,
    scenario_bear_usd: row.model.scenario_bear_usd,
    scenario_bull_usd: row.model.scenario_bull_usd,
    next_tier: row.model.next_tier,
    readiness_gap: row.model.readiness_gap,
    trigger_growth_7d_pct: row.model.trigger_growth_7d_pct,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const shortlist = farmShortlist(board);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
    categories: categorySummaries(board),
    tier_counts: {
      S: board.filter((r) => r.model.tier === 'S').length,
      A: board.filter((r) => r.model.tier === 'A').length,
      B: board.filter((r) => r.model.tier === 'B').length,
      C: board.filter((r) => r.model.tier === 'C').length,
    },
    shortlist,
    shortlist_budget_example: SHORTLIST_BUDGET_EXAMPLE,
    shortlist_weekly_minutes: shortlist.reduce((sum, r) => sum + r.weekly_minutes, 0),
    shortlist_diversification: shortlistDiversification(shortlist),
    scenario_shift_pct: SCENARIO_SHIFT_PCT,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
