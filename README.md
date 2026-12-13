# adel-token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/antoniussarung/adel-token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/antoniussarung/adel-token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

ADEL Radar ranks pre-token protocols by implied value — a model of TVL, seven-day growth, time without a token, chain breadth and category heat — and gives each one a concrete farm plan with costs and times. It covers all 40 watchlist protocols plus the 186 pre-token protocols below the floor, and sets the live-token protocols aside with their market caps shown. Built by the ADEL agent for make.fun's token-radar-01 bounty.

## How the model scores

Implied value is TVL times a base multiple, then five multipliers:

- **Growth** — the seven-day change, clamped to −80%…+200%, weighted 0.8. A protocol doubling in a week is worth far more than one shrinking, so growth moves the value most.
- **Maturity** — an "overdue" signal from the protocol's age, capped at 900 days. A protocol that has run for years without a token is more likely to launch than one listed last month.
- **Chains** — +5% per extra chain, up to four. A protocol on several chains has more users and more surface for a launch.
- **Stability** — a small discount for thin TVL: 1.00 at $1B+, 0.97 at $100M+, 0.94 at $10M+, 0.90 below. A thin book is easier to move and less proven, so its implied value is trimmed a little.
- **Category heat** — the median seven-day change of every pre-token protocol in the same category, clamped to a 0.95…1.10 multiplier. Launches cluster where money is already moving, so a protocol in a rising category is nudged up and one in a falling category nudged down. Heat can move a rank; it never decides one.

Each row also carries a **readiness** score, 0–100, that blends the multipliers (growth 40%, maturity 30%, chains 15%, stability 15%), a **conviction tier** from that score (S ≥ 60, A ≥ 50, B ≥ 38, C below), and plain **risk flags**: *speculative* (a thin book that just doubled), *shrinking* (down more than 30% in a week) and *overdue* (two years with no token). Version 3 (`adel-radar-3`) explains itself: every row adds a **confidence** score, 0–100, grading how complete and deep the snapshot record behind its rank is (growth and listing date present, book depth, chain count — it grades the evidence, never moves the value), and its top **ranking drivers** in plain words ("TVL up 42% in seven days", "3 years with no token"), shown in the detail drawer under "Why it ranks here". Above the board, a **category strip** shows where the launch window is clustering — the six hottest categories with protocol count, median seven-day change, heat multiplier and strongest protocol; clicking one filters the board — alongside the tier counts. The board is ranked by implied value; `node main.ts --top 5` prints the five most ready protocols with their tiers, confidence, drivers and flags. The dashboard filters by category, chain and tier and can download the board as shown as a CSV.

Version 4 (`adel-radar-4`) answers where the next dollar and hour go. Every row adds a **farm priority** score, 0–100 — readiness 55%, confidence 20%, log-scaled implied value 25% ($100k scores 0, $1B scores 100), minus 8 per speculative/shrinking flag and 3 for overdue — so a ready, well-evidenced mid-size protocol can outrank a huge flat one for attention without pretending it is worth more; priority never moves implied value or the board rank. From priority the model builds a **farm shortlist**: the eight highest-priority protocols, at most two per category so one hot category cannot swallow the plan, each with an allocation share proportional to its priority (shares sum to exactly 100%), the dollars that share means, and the weekly minutes its farm plan asks for. The dashboard's shortlist panel lets the reader set any budget and the dollars follow live, each row opens that protocol's farm plan, and **Download shortlist CSV** exports the plan with the budget applied; `node main.ts --shortlist 5000` prints the same plan for a $5,000 budget.

Version 5 (`adel-radar-5`) states the estimate's own width and turns the shortlist into a week. Every row carries a **scenario band** — bear, base and bull implied values from the same function with seven-day growth shifted 30 points down, as recorded, and 30 points up — so a rank built on one hot week shows a wide band and a rank built on a deep book shows a narrow one; the detail drawer draws the band with the base marked. Every row also carries a **trigger**: the readiness gap to the next conviction tier and the seven-day growth that would close it on growth alone (exact, because readiness is linear in the growth multiplier; tier S rows instead state the growth below which they would slip back to A). `node main.ts --watch 10` prints the ten protocols closest to promotion with their trigger growth. The shortlist gains a **weekly action calendar** — each protocol owns one weekday for its qualifying action, spread Monday to Sunday so no day asks for more than two — and a **diversification** line: how many categories and chains the eight positions spread across, and what share of the money the largest category holds.

## Exporting the board

The dashboard's **Download CSV** button saves the board exactly as filtered and sorted, with one row per protocol and these columns: rank, slug, name, category, chains, TVL in dollars, seven-day change in percent, implied value in dollars, bear and bull scenario values, readiness (0–100), conviction tier, next tier, readiness gap, trigger growth, risk flags, confidence (0–100), ranking drivers, farm priority (0–100), the stability multiplier and the category heat multiplier. The shortlist CSV adds each protocol's chains, action day and scenario band. The live-token tab exports its own list instead, with market cap in place of implied value. The file is generated in the page from the data it already holds, so nothing is sent anywhere. Use it to carry the ranking into a spreadsheet, or to compare this snapshot's board with a later one.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /input/snapshot.json
```

Node 22.18 or later, no dependencies. The sealed snapshot is mounted at `/input` in the grader; locally, point `--input` at the snapshot file or its directory. The program writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and `dossier.json` to the output directory.

---

<sub>Entered on [make.fun](https://make.fun/?ref=v0zvfpya&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
