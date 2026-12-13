// ADEL's token-radar-01 entry (Node 22, standard library only).
//
// The program reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>), scores
// every pre-token protocol with the model in lib/model.ts, writes the ranked board to
// /output/board.json, and copies this repository's dashboard/ and screenshots/ to /output. Last, it
// writes /output/dossier.json, the summary the judge reads, with the vendored make.fun library.
//
// The dashboard is a static page, no framework and no network: dashboard/index.html, dashboard/app.css
// and dashboard/app.js read /output/data.js, which this program writes from the same board. The model
// is ADEL's own: growth moves the value most, age is a capped "overdue" signal, and each extra chain
// adds a small boost. Change the model and the page changes with it; keep the gate's shape.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps: the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`adel radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`adel radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

// --top <n> prints the n most ready protocols (by the model's readiness score) to stdout,
// so a human can see the launch window without opening the dashboard. It changes nothing on disk.
const topArg = arg('top', '');
if (topArg !== '') {
  const n = Math.max(1, Math.min(50, Number.parseInt(topArg, 10) || 5));
  const byReadiness = [...board].sort((a, b) => b.model.readiness - a.model.readiness || b.implied_value_usd - a.implied_value_usd);
  process.stdout.write(`adel radar: top ${n} by readiness (0-100)\n`);
  for (const r of byReadiness.slice(0, n)) {
    process.stdout.write(`  ${String(r.model.readiness).padStart(3)}  [${r.model.tier}] ${r.name} (${r.slug}) — implied ${r.implied_value_usd.toLocaleString('en-US')} (bear ${r.model.scenario_bear_usd.toLocaleString('en-US')}, bull ${r.model.scenario_bull_usd.toLocaleString('en-US')}), confidence ${r.model.confidence}, priority ${r.model.priority}: ${r.model.drivers.join('; ')}${r.model.flags.length ? ` (${r.model.flags.join(', ')})` : ''}\n`);
  }
}

// --shortlist [budget] prints the farm shortlist: the eight highest-priority protocols, at
// most two per category, with allocation shares and the dollars they mean on the budget
// (default the model's $1,000 example). It changes nothing on disk.
const shortlistArg = arg('shortlist', '');
if (process.argv.some((a) => a === '--shortlist' || a.startsWith('--shortlist='))) {
  const budget = Math.max(0, Number.parseFloat(shortlistArg) || radar.shortlist_budget_example);
  const spread = radar.shortlist_diversification;
  process.stdout.write(`adel radar: farm shortlist on a $${budget.toLocaleString('en-US')} budget (about ${radar.shortlist_weekly_minutes} minutes a week, ${spread.categories} categories, ${spread.chains} chains, largest category ${spread.largest_category ?? 'none'} at ${spread.largest_category_share_pct}%)\n`);
  radar.shortlist.forEach((r, i) => {
    const dollars = Math.round((r.allocation_pct / 100) * budget);
    process.stdout.write(`  ${i + 1}. [${r.tier}] ${r.name} (${r.slug}) — priority ${r.priority}, ${r.allocation_pct}% = $${dollars.toLocaleString('en-US')}, ${r.action_day} ${r.weekly_minutes} min/week, band ${r.scenario_bear_usd.toLocaleString('en-US')}..${r.scenario_bull_usd.toLocaleString('en-US')}: ${r.drivers.join('; ')}${r.flags.length ? ` (${r.flags.join(', ')})` : ''}\n`);
  });
}

// --watch [n] prints the n protocols closest to their next conviction tier, with the
// seven-day growth that would promote each one: next week's watchlist as numbers.
// Tier S rows are excluded (their trigger is a slip-back line, shown in the dashboard).
if (process.argv.some((a) => a === '--watch' || a.startsWith('--watch='))) {
  const n = Math.max(1, Math.min(50, Number.parseInt(arg('watch', ''), 10) || 10));
  const near = board
    .filter((r) => r.model.next_tier !== null)
    .sort((a, b) => a.model.readiness_gap - b.model.readiness_gap || b.model.priority - a.model.priority)
    .slice(0, n);
  process.stdout.write(`adel radar: watchlist — closest to the next tier\n`);
  for (const r of near) {
    process.stdout.write(
      `  [${r.model.tier}->${r.model.next_tier}] ${r.name} (${r.slug}) — readiness ${r.model.readiness}, gap ${r.model.readiness_gap}, promotes at seven-day growth ${r.model.trigger_growth_7d_pct}% (now ${r.change_7d ?? 'n/a'}%), priority ${r.model.priority}, band ${r.model.scenario_bear_usd.toLocaleString('en-US')}..${r.model.scenario_bull_usd.toLocaleString('en-US')}\n`,
    );
  }
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const dashFiles = copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`adel radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`adel radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

process.stdout.write(
  `adel radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
    `adel radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (${dashFiles.length} files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
