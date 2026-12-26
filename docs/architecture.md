# Architecture

## Market snapshot pipeline

The React app is static and reads generated JSON from `public/data/<game>/`.
PoE 1 snapshots live under `public/data/poe1/`; PoE 2 prices live under
`public/data/poe2/`. GitHub Actions runs both game-specific snapshot jobs at 10
minutes past every hour, builds the site and deploys it to GitHub Pages. The
PoE 1 cadence matches the source: GGG
publishes one digest per completed hour and the run asks for the last completed
one, so a skipped hour is a price that cannot be recovered afterwards.

Price selection starts with this trust order:

1. GGG's public Currency Exchange hourly digest for completed exchange trades.
2. poe.ninja — the exchange overview for everything fungible, the stash item
   overview for everything else in the game. This is the half GGG does not
   price, and it is also where roll-variant detail comes from.
3. poe.watch for what poe.ninja does not carry. That is a short list by name
   count but a load-bearing one: the unidentified markets exist nowhere else,
   and the boss tab prices drops off them.
4. For configured boss items still unpriced by those sources, the most recent
   completed GGG trade hour within the preceding 24 hours, but only when the
   current GGG market data recognizes the item.
5. Explicit, dated fallback values in the boss/Delve datasets when all market
   sources lack the item.

That order is a prior, not an unconditional overwrite. Each game scores a quote
using retained liquidity, listing depth, spread, freshness and thin-market
flags, and refuses to compare explicitly incompatible item states. A deeply
traded fresh lower-priority observation can therefore beat a stale or extremely
thin higher-priority one. Descriptive metadata is merged only after the quote
winner is known.

`scripts/poe1/sources/ggg-exchange.mjs` requests the previous completed UTC hour from
`https://web.poecdn.com/api/currency-exchange/<timestamp>`. If that hour has not
reached the CDN, it retries one hour earlier. The response contains internal
Metadata paths and aggregate quantities, not display names or ready-made item
prices.

For a direct item/Chaos pair, the hourly volume-weighted price is:

```text
chaos price = chaos volume traded / item volume traded
```

When only a direct item/Divine pair exists, that rate is multiplied by the same
hour's direct Divine/Chaos rate. Arbitrary multi-hop conversions are not used.
Zero-volume markets are ignored.

A zero-volume market can still identify a thin supported item. For configured
boss-price gaps only, the snapshot first retains a still-recent official entry
from the preceding deployment, then searches up to 24 older completed GGG
digests for unresolved names. Names absent from the current Currency Exchange
market do not widen the search. Recovered entries carry their actual
`marketHour` and `staleHours`; they expire rather than becoming permanent
hand-set prices.

RePoE's `base_items.min.json` maps GGG Metadata paths to display names and tags.
It contributes no prices. PoE 1 classifies Astrolabes and fossils by their
`Metadata/Items/Currency/Astrolabe*` and `CurrencyDelveCrafting*` paths because
both have generic currency tags. The poe.ninja Astrolabe adapter resolves
metadata before filtering so a renamed label can still qualify. If the GGG
digest or mapping is unavailable, the snapshot uses poe.ninja and poe.watch.

During fetch and reuse, `scripts/poe1/enrich.mjs` checks unresolved exchange
rows against the family, exact label and provider ID. The four Chaotic
Resonator codes identify the stackable variants. Only previous leagues use
the historical scarab, Astrolabe and tattoo labels. See the RePoE exports for
[3.27](https://github.com/repoe-fork/repoe-fork.github.io/blob/2570e6beb4804eb8039ae2845db19321d171ea3c/data/base_items.json)
and [3.28](https://github.com/repoe-fork/repoe-fork.github.io/blob/220a34f7598c37e6693d45304faa27c558a0d535/data/base_items.json).
These matches count as `byName`. They cannot confirm a rename, move prices
between items or update observation times. Rows restored solely from history
stay outside source coverage.

Each deployed JSON file records `schemaVersion` and `generatedAt`; files using
GGG also record `gggHour`, the newest completed market hour used by the
snapshot. Individual GGG entries record `marketHour`, which differs when a thin
boss item came from a recent earlier hour.

## Publication: stage, gate, promote

Neither fetcher writes into `public/data/<game>/` while it runs. `createStage()`
in `scripts/shared/dataset.mjs` makes a sibling `.staging-<pid>-<n>` directory,
the run generates into that, and only a run that passes its own gates is
promoted by moving the published tree aside, then renaming staging into place.
A run that fails discards
its staging directory, exits non-zero and leaves the validated baseline intact.
The workflow saves that fallback and can publish it alongside the other game's
successful update, while still reporting the refresh failure. Invalid or missing
fallback data blocks the site build. Abandoned staging directories from a
killed run are cleared at the start of the next one. If a process died after
moving the live tree to `.previous-*` but before installing staging, the newest
previous tree is restored first; it is never deleted as ordinary scratch data
while the final tree is absent. The PoE 1 fetcher awaits the full run at module
level, so fixture tests can await its import before reading output. Polling for
`index.json` is not a completion signal: the old index exists before promotion
and is briefly absent between the directory moves.

The gates are `scripts/poe1/validate.mjs` and `scripts/poe2/validate.mjs`, both
runnable on their own against the checked-in tree:

```bash
npm run validate            # both games
node scripts/poe1/validate.mjs --previous <dir> --write
```

They report at three levels, and only the third stops a deploy:

| level | meaning |
|---|---|
| `warning` | worth reading in the log; publishes |
| `degraded` | the dataset is publishable but visibly worse — stale leagues, a missing envelope field |
| `failure` | not published: a collapsed price count, a non-finite value, a history that lost points, an index naming files that do not exist |

Several gates are *comparisons against the previous published tree* rather than
fixed thresholds, because the only reliable definition of "this run broke
something" is "it is much worse than the last one": `collapsed()` fails a run
whose priced-name count, league count or history depth drops sharply. The
report is written to `public/data/<game>/quality.json` and read by the browser.

PoE 2 history preservation checks compare observation buckets inside the
configured retention period: exact timestamps for the latest seven days, UTC
days for older samples, and no requirement beyond 430 days. Expected daily
compaction therefore publishes; lost recent samples or a vanished history file
fail, even if new points keep the total count unchanged.

PoE 2 price and exchange history merges reject conflicting named leagues.
The merged timestamp is the newest valid document or observation timestamp,
independent of input order; overlapping quote precedence remains caller-defined.

### CI, deployment and recovery

Node 24 LTS is declared in `.nvmrc` and `package.json`; both workflows read that
file and install the lockfile with `npm ci`. Vite 8 and its React plugin build
the static application. Dependabot proposes npm and Actions updates weekly;
updates are reviewed and tested before merging.

`Code checks` runs tests, dataset validation and a build on pull requests and
main pushes without fetching market data or granting deployment permissions.
The deployment workflow runs code tests independently of a two-game snapshot
matrix (`fail-fast: false`). Each game merges deployed and checked-in data in
reuse mode, unions any saved recovery seed, and validates that baseline before
fetching. Pushes only reuse data; scheduled and manual runs refresh it. Fetchers
still stage and validate changes before promotion. A failed refresh retains the
validated baseline and reports a failed job after saving its artifact.

Every validated game dataset is uploaded before the site build as
`market-data-<game>-<run-id>-<attempt>` with three-day retention (30 days for
manual runs and the 00 UTC hour). Each artifact root
contains that game's index and league directories. A separate per-game Actions
cache stores the same data under `.market-recovery/<game>/`; subsequent runs
restore the latest matching cache and merge observations with the repository and
live deployment, never blindly overwrite them. Caches can be evicted; they are
an additional recovery source, not a durable archive. Artifacts remain available
for manual recovery when the cache or site is unavailable.

The build requires passing code tests and both game artifacts, revalidates the
combined dataset and file contracts, then builds the site. A failed refresh can
therefore publish one game's fresh data alongside the other's retained data.
Missing artifacts or failed validation block publication. The workflow still
reports failure for the affected collection job; snapshot timestamps are not
advanced to disguise old data. A build or Pages failure does not discard the
already saved observations.

Collection jobs have a 35-minute timeout, checks and builds 15 minutes, and
Pages deployment 10 minutes. Only the deployment job receives Pages write and
identity-token permissions. Runs remain serialized without cancelling active
work. GitHub can delay or replace pending runs: hourly collection is best-effort,
not a guarantee of every hourly observation.

For manual recovery, extract each game artifact into a matching `poe1/` or
`poe2/` subdirectory of a temporary recovery folder. Older combined
`market-data-<run-id>-<attempt>` artifacts already contain both game folders.
Inventory local and deployed histories by timestamp and point count, then run:

```bash
node scripts/tools/merge-pages-artifact.mjs <recovery-folder>
npm test
npm run validate
npm run build
```

Review the data diff before committing. A Pages artifact wraps the game folders
in `data/`; pass that inner directory. Recovery merges observations and rebuilds
derived curves. Run only one local generator/recovery operation per output
directory; workflow serialization does not lock local processes.

The browser exposes snapshot age; independent uptime alerting and Actions
notification preferences are not configured by these files. Long-term backup
beyond 30 days requires a separately managed archive.

### Carried-forward data is cleaned on the way in

Reuse mode and the per-family fallback both copy files from the live
deployment, which was written by whatever code was running at the time. It can
therefore hold values the current gates reject — the sub-0.005c prices that
two-decimal rounding turned into `0` sat in every league's `prices.json` and in
The Catalyst's stored history.

Carrying those forward unchanged makes the gates unsatisfiable: the gate is
right that a zero must not be published, and a reuse run cannot produce a
better number, so the run fails every time and the deployment freezes. This
happened on the first code deploy after the gates were added.

`sanitizeCarried()` (`scripts/poe1/history.mjs`) and `sanitizeCarriedPrices()`
(`scripts/poe2/prices.mjs`) apply the same rule the recovery tool uses: drop
the false value, keep the observation. A zero price is removed from the map, a
zero stored value is removed from its point while the point itself stays, and
PoE 2 placeholder names (`INCOMPLETE` and friends) are dropped. Gem history is
exempt because it stores signed levelling profit. Every run logs what it
cleaned. Absent means unknown; zero would mean free.

Every run also records where its numbers came from. `sourceRecord()` captures a
feed's URL, fetch time, endpoint family/type, success, accepted/rejected/skipped
row counts and, where available, ETag/Last-Modified, observation time and a content hash.
An expected omission is not a parser rejection: PoE2Scout enumerates its whole
catalogue for every league, so entries without a positive Standard price are
recorded as `skipped: unpriced`. Placeholder names and malformed priced rows
remain rejected. RePoE
publishes no version or manifest, so a content hash is the only way to notice
its dictionary changed. PoE 1 writes one `sources.json` per league; PoE 2 keeps
the records in `prices.json`. Both include Metadata coverage. Publication fails
when a selected source has no successful matching provenance record; coverage
accounting, meaningful ambiguity/unmatched rates, path-coverage regressions and
true rejection spikes are surfaced in `quality.json`. A unique display-name
match carries lower confidence than a source-supplied path. PoE 1 checks a
drop in direct IDs against the previous family snapshot. Fewer completed
trades can shift quotes to providers that supply only a slug or numeric ID.
The shift is expected when every quote resolves, the counts agree and the
overlapping fallback items retain their paths. Unresolved items and GGG
quotes missing their IDs still count toward regression checks.

Schema version 2 introduced these provenance checks. PoE 2 now writes
version 3 with an optional castle map. Its readers and validators also
accept versions 1 and 2. PoE 1 continues to read versions 1 and 2.

## Snapshot contract in the browser

`src/shared/data/snapshot.js` is the only place the app decides whether a
downloaded file may be rendered. Every read returns a state instead of throwing
or yielding `null`:

| state | means |
|---|---|
| `ready` | parsed, schema understood, required fields present |
| `missing` | 404 — the run never wrote this file |
| `offline` | the request itself failed |
| `corrupt` | a 200 that will not parse, or a document missing required fields |
| `incompatible` | a `schemaVersion` this build does not read |

The distinctions matter: an absent history is ordinary for a league in its first
hour, while an unreadable one means the build is older than the data and drawing
it would be a guess. `summarize()` folds a league's documents, its freshness and
`quality.json` into one verdict, which `SnapshotNotice.jsx` renders. Non-fatal
warnings are shown by their actual message under “Data quality note” rather
than as an unexplained count. The selected league filters aggregate stale-league
checks and per-league file/family diagnostics, including labels without a
`.json` suffix. Errors take priority over notices in the three-note summary.
Archived leagues show the age of their historical prices. PoE 1 profit
signals treat them as historical even during the first hours after rollover.
Classification name-fallback warnings
remain in the publication report instead of implying stale prices in the UI.
The out-of-date headline is reserved for snapshot age or a stale league;
other warnings describe unavailable or incomplete data. Bare maps
with no envelope — the derived `<key>-history.json` files — are read with
`versioned: false` so they are not reported as pre-contract forever.

Two rules follow from this and are enforced by
`scripts/tests/shared/test-snapshot.mjs`:

- **Nothing is invented.** A PoE 2 league with no stored timeline gets an
  explicit "current snapshot only" banner; it used to be given a fabricated
  one-point history, which renders as a flat line and a 0% move — a claim about
  the market rather than an admission that nothing has been recorded.
- **A production build reads snapshots only.** `src/shared/data/dataMode.js`
  resolves the mode from `?data=` and the dev flag: `static` in production,
  `auto` (static → live → demo) in development. The live poe.ninja API and the
  sample dataset are unreachable from a deployed page unless asked for by URL,
  so a broken deployment can never be silently answered with sample prices.

Which files exist is not guessed either. Each league entry in `index.json`
carries a `files` map (`{ scarabs: "scarabs.json", … }`, keys camel-cased from
the filenames) describing what that run actually published; the app addresses
every file through it, with the names in each game's `config.js` as the fallback
for a tree written before the map existed. The gates fail a run whose manifest
names a file that is not there.
PoE 2 builds this map from the files actually written, so a new league without
completed pairs does not advertise nonexistent exchange files.

## Repository boundaries

`src/app/App.jsx` owns the selected game and renders one game workspace at a
time. Each game is dynamically imported when selected, with a loading state
and a top-level error boundary offering a reload after rendering or chunk-load
failure. Storage access is guarded even when the browser throws while obtaining
`localStorage`. Snapshot requests time out after 30 seconds, including body
download; navigation cancellation stays distinct from a visible timeout.
It does not contain league, pricing, or feature logic. The canonical
application layout is:

```text
src/
  app/                         boot and game selection
  shared/
    data/                      path helpers, snapshot contract, data-mode rule
    storage/                   versioned, scoped browser storage
    ui/                        game-neutral UI controls, incl. SnapshotNotice
  games/
    poe1/
      Poe1App.jsx              PoE 1 shell, navigation, data loading and styles
      config.js                PoE 1 endpoints, schema versions, file fallbacks
      catalogue/               market-family and scarab catalogues
      features/<feature>/      UI, calculations and curated data together
    poe2/
      Poe2App.jsx              PoE 2 shell, league/currency controls
      config.js                PoE 2 data namespace, schema versions, files
      shared/                  reusable PoE 2-only UI such as the market browser
      features/overview/       PoE 2 landing briefing and feature registry
      features/castles/        Conquerors of Wraeclast map, filters and connections
      features/bosses/         PoE 2 boss UI, EV model and curated rates
      features/jackpot/        targetable drop sources and league price ranking
      features/farms/          tablet indices and per-map cost plans
      features/ledger/         saved sessions, strategy totals and loot repricing
      features/finder/         cross-feature ranking and profit charts
      features/conversions/    stack and reforge recipes
      features/exchange/       completed-pair analysis and Currency Exchange UI
      features/pricing/        PoE 2 market timeline UI and selectors
      features/watchlist/      league-scoped saved items and snapshot targets
```

A module may import from its own game or from `src/shared`; game directories do
not import from each other. Similar PoE 1 and PoE 2 concepts remain separate
until the common part is demonstrably game-neutral. This prevents a change to a
PoE 1 league rule or item shape from silently changing PoE 2.
The shared contract tests enforce relative-import boundaries between games and
prevent shared application code from importing either game.

The PoE 2 Overview reuses Profit finder for fully costed bosses within the
saved entry budget, relative entry costs, steady hourly results, personal
returns and increases since recording. Only reached watchlist targets appear
between the price source and Currency timing. The Farm ledger summary appears
below the highlights for leagues with saved sessions. The Overview highlights
positive conversions with fresh matched volume and repeated 24h exchange
routes. It also tracks unusual volume, absolute 24h exchange
movement, output/entry relative farming movement, mechanic traded value and
exchange turnover. The Stock Market panel takes the first three qualifying
rows from the default 24h Top 10 in their existing order. It compares in Chaos
when selected and Exalted otherwise. Both views use `stock/useStockMarket.js`
to recheck freshness every minute. Empty rankings leave the rotation. The
panel passes the selected item ID to Stock Market for the same league.
Currency references are explicitly unranked. The overview reuses the
native boss, exchange and farming models; `overview/overviewHighlights.js`
selects the farm shortlists using the same basket, entry alignment and evidence
rules as Popular farms. Missing history never becomes zero movement. Partial,
stale or concentrated baskets retain evidence warnings. Exchange movers require
a complete recent 24h window and the exchange tab's default 1,000 Exalted per
leg / 10 units per hour floor. Completed flow describes activity, not map yield.
Ranked actions target encounters, item histories, exchange markets or farm cards.
Overview also shows up to three watchlist hits from the current snapshot and
the league's combined net per hour. Boss profit defaults to net per kill,
ranks unknown net last and can filter to encounters with complete prices.

PoE 2 Jackpot Drops joins the curated routes in `features/jackpot/dropSources.js`
to the selected league’s `prices.json` by exact item name. Check the linked
source and access conditions when adding a reward. Separate challenge runs
from ordinary kills and keep global drops in their own pool. Boss routes reuse
the encounter ID, location and access items from `features/bosses/bossData.js`.
Special runs can specify different requirements. The Xesht fight uses a
Breachlord Sac. Expedition Logbooks provide uncertain access, so the guide
omits them from the required item prices.

Anomaly routes pair the unlocked map with its initial Atlas name, biome and
unlock steps from the linked PoE 2 Wiki map page. Search covers both names
and the biome. A shared gem ranks once in the item list. Filtering by farm
selects the matching boss, guide and source. For example, Sacred Reservoir
and the Trial of the Sekhemas each count Varashta’s Blessing and Zarokh’s
Refrain in their own mechanic totals.

The list ranks positive quotes by unit price in Exalted. Missing quotes stay
searchable below the ranking. The best-per-farm filter keeps the highest
matching reward per target after filtering. The detail panel uses the
league’s stored 24-hour timeline and the selected currency.

The farm overview shows up to five qualifying entries in each of three
league-wide rankings before list filters.
Jackpots take the highest quote per target. Mechanic totals count one of
each priced reward across all routes, even mutually exclusive ones. They
describe the catalogue, never the expected return from a run. The 10-Divine
threshold stays fixed when the display currency changes. Estimated net per
kill uses `leagueBosses` from Profit finder with the player’s Boss profit
settings. Only matching encounters with priced entry, complete drop quotes
and positive net qualify. A dagger flags low-confidence prices, stash items
with fewer than three listings and Scout prices without a quantity.

PoE 2 `features/ledger/` prices player-entered quantities from the league's
validated price map. Net equals total loot value minus total session cost in
Exalted. Combined hourly net divides summed net by summed hours. A missing
quote blocks saving. A blank loot list counts as zero only when explicitly
confirmed. Each saved session freezes unit prices in Exalted and records
the snapshot time. Display conversions use the currently loaded rates.
`ledger.<encoded league>` in the PoE 2 JSON store holds a draft per activity
and up to 30 completed sessions, each with at most 60 distinct loot items.
Farm and boss shortcuts select an activity without assuming any drops or cost.
Activity and session name identify a strategy. New logs freeze the Divine rate
for the historical chart. Older logs remain comparable at current prices but
have no historical Divine point or inferred activity. Repricing preserves costs
and requires every loot quote. Trimmed net removes one highest-priced unit
per session. Sold net requires actual gross receipts for every grouped log.
The separate receipts summary uses only sessions with entered proceeds,
including explicit zeros, for net, hourly net and comparison with estimates.

Profit finder combines repriced strategies, map plans and fully priced boss
models. League keys `finder.<encoded league>` and `map-costs.<encoded league>`
hold filters and inputs. Planned costs replace recorded costs. Divide total
tablet cost by covered maps for the per-map estimate. Profit finder buys whole
tablet sets upfront, adds waystone and extra costs for maps actually run, and
assigns no resale value to unused coverage at the end of the session. A blank
tablet price uses the Normal floor. Manual yield and pace are optional when
the player selects a ledger strategy. The hourly target determines required loot
per map and the tablet price ceiling given projected loot and other map costs.

The finder divides run time by the speed multiplier and limits whole runs by
both playtime and upfront budget. Steady mode requires at most 25% losses and
ranks trimmed hourly net. Jackpot mode sorts by the removed contribution per
hour. Boss loss estimates use 4,000 simulated single kills. Ledger loss rates
count negative repriced sessions and need three logs. Manual plans have no
observed risk. A user-entered fallback time applies only to untimed bosses.

Session planner ranks whole runs by expected total net without reinvesting
loot. Boss median mode ranks only batches of 1–200 successful kills and
applies the loss filter to the batch. Opening Boss profit carries over the
kill count. Map and ledger plans do not simulate drop probabilities.

PoE 1 feature folders are `bosses`, `delve`, `gems`, `mechanics`, `overview`, `pricing`, and
`strategies`. A feature keeps its React view, pure calculation layer, and
curated dataset beside each other so maintenance starts from one directory.

Static API snapshots use `public/data/<game>/<league>/`. Keep large generated
datasets here as split JSON files: JSON is portable, cacheable and a good fit
for a static site. Do not put bulk market history in `localStorage`; it is
synchronous and quota-limited. `src/shared/storage/jsonStore.js` provides versioned,
game-scoped JSON storage for small user settings and saved inputs. If a PoE 2
feature needs large mutable client-side data, use IndexedDB; shared or queried
data belongs in a database/API.

The PoE 2 pipeline is intentionally separate. `scripts/poe2/fetch-data.mjs`
writes an hourly price catalogue and timeline for the current challenge,
Standard, permanent Hardcore and the matching HC challenge, in that order.
`POE2_LEAGUE_LIMIT` overrides the default of four.

Each run takes the first regular challenge in poe.ninja's league list and
looks for the same name prefixed with `HC ` or `Hardcore `. GGG's completed
trade digest can supply the matching HC name if poe.ninja has yet to list it.
Early Access and unrelated HC markets are excluded by default. A new league
with no prices is retried on the next run. At rollover the old challenge
and its HC counterpart remain selectable as previous leagues. Each slug keeps
its own price and exchange histories.

If a tracked league with a saved snapshot returns no prices or trips the
`collapsed()` coverage check, the collector flags that league as stale and
keeps its previous quotes and timestamps. Other leagues can still refresh.
If none refresh, the run fails. An hour with prices but no completed GGG trades
adds a price observation and leaves the exchange history at its last trade.
Earlier leagues keep their saved histories. Missing or invalid retained data
still fails validation. Fresh and reuse runs can repair a retained schema-2 or schema-3
snapshot when all items were unmatched and it has no successful RePoE source.
The repair updates selected and per-source item metadata, records the dictionary
hash and recalculates coverage. If the dictionary is unavailable or resolves no
items, the original snapshot and its quality warning remain.

For Conquerors of Wraeclast and its HC league, `scripts/poe2/castles.mjs`
requests `https://web.poecdn.com/api/endgame-castles/<encoded league>`
on the hourly run. Each league has its own optional `castles.json`. Its
timestamp comes from GGG's `meta.last_update`. A failed, incomplete or older
response keeps the last valid map and its original time. Code-only deploys
reuse existing maps. The Castle atlas tab loads the selected map on demand,
positions castles by block, and draws each reported connection once. A front
line castle has at least one neighbour held by another faction.

The 2.5D map uses `features/castles/terrain.js` to project block coordinates,
measure space for each marker and place labels. The terrain selector defaults
to Highlands and saves the choice in `vaal-street.poe2.castle-terrain.v1`.
Switching to Painted preserves the camera, castle selection and filters.
`AtlasMap.jsx` selects images using board width, zoom and device pixel ratio.
Both terrains use 1920 × 1024 through 1920 physical pixels and 4050 × 2160
through 4050 pixels. Larger views use the native 6000 × 3200 Highlands render
or the original painting enlarged to 6750 × 3600. `AtlasImage.jsx` keeps the
last available image visible while a sharper version loads or if it fails.

`Fortress.jsx` uses `castle-<faction>-small.webp` for markers up to 112 physical
pixels wide and `castle-<faction>-hd.webp` for larger markers, filters and details.
Keep the same crop, outline and ground anchor in both sizes. In tight rows,
the marker's hit ellipse prevents roofs from blocking adjacent castle bases.

`PrecursorFortress.jsx` uses 384 × 256, 960 × 640 and 3072 × 2048 versions
of the same in-game composite. Keep the three tower bases parallel to
the inner wall and the pillars vertical when replacing the artwork. Remove
in-game waypoints and their paths from the cutouts.
The Origin Tower sits behind the inner wall and
the Burning Monolith is built into it. The southern wall runs from between
castles #30 and #62 toward #75 on the Conquerors map. Hardcore
has a different castle layout, so `fortressPosition` places the landmark
farther south. Both leagues use the same orientation. GGG supplies castle
blocks and links. The fortress position is approximate and the terrain is decorative.
Selecting the fortress centres the view on it while preserving the selected
castle and filters.

The PoE 2 generator uses the selected Divine Orb quote for conversion, falling
back to the completed trade rate and then a feed rate. When loading older
snapshots the app applies the same quote preference at each timestamp without
rewriting saved market observations.

The PoE 2 Price tracker formats axis labels, tooltips and update times as numeric
UTC timestamps, independent of browser locale. The time axis targets six labels
and hides labels that cannot maintain a 28px gap. Histories spanning at most
seven days retain hours and minutes. Longer spans show dates. The tracker
anchors 4h, 8h, 12h, 24h, 48h, 7d and 30d to the latest league timestamp.
All includes all retained history. Missing quotes and long intervals break the
line without adding observations to the range or change calculation.

Per-league files:

```text
prices.json           merged current prices plus independent source quotes
price-history.json    aligned timestamps, Divine rates, and per-item Exalted series
exchange-markets.json canonical current GGG pair graph with volumes/ranges/stocks
exchange-history.json compact completed-pair metrics by official market hour
```

The current catalogue is the reusable input for feature calculations. The
history file is column-oriented: every item series is aligned to one timestamp
array, so item names and times are not repeated for every quote. A missing quote
is stored as `null`, not carried forward as a stale price. The current
`prices.json` entry remains the source of descriptive and liquidity metadata.
Merging PoE 2 history unions valid item and pair observations at overlapping
timestamps; the later input wins conflicting observed values, while a missing
value cannot erase another file's observation. This never fills a different
timestamp's gap with an earlier price.
When a newly started league has completed Exalted trades but no completed
Divine/Exalted pair, `prices.json` omits `divineExalted` and the quality report
marks the snapshot degraded. The league still publishes and remains usable in
Exalted; Divine conversion appears only after a positive observed rate exists.
A recorded zero or implausible conversion remains a publication failure.
Normalization keeps the upstream market family separate from GGG's item class,
tags, Metadata path, inheritance path, and base type. RePoE loads independently
of the GGG trade digest so poe.ninja and PoE2Scout can still identify items
during an exchange outage. Explicit Metadata paths take precedence. Name
fallbacks prefer current items over retired, hidden and quest variants, retain
name-level confidence and report ties as ambiguous. The poe.ninja stash
category supplies the exact GGG class for uniques. Category browsing is a
rule-based projection of those fields. Display-name checks are limited to
distinctions the item class does not encode, such as Reliquary Key versus other
fragment items, so newly added items in GGG's existing classes need no catalogue edit. The history
file deliberately stores only the values needed for time-series analysis.

The GGG adapter also preserves every active completed pair instead of reducing
the digest to item/Exalted prices. Pair ids are canonical regardless of the
feed's order. Each pair retains both completed volumes, the volume-weighted mean,
normalized low/high completed ratios, and low/high stock observations.
`exchange-history.json` uses one pair-key dictionary and compact numeric arrays
per official hour so Metadata ids are not repeated for every observation.
`prices.json.sourcePrices` keeps poe.ninja and PoE2Scout quotes even when GGG
wins the merged price; this is required for an independent GGG-versus-poe.ninja
comparison.

It uses GGG's public hourly PoE 2 Currency Exchange digest first, with the PoE 2
RePoE export as its Metadata-path name dictionary. poe.ninja's documented PoE 2
exchange and stash endpoints fill gaps and price non-exchange items. PoE2Scout's
league item endpoint is the final gap-fill and never replaces a price from GGG
or poe.ninja. poe.ninja exchange and stash values are converted from the
response's declared primary currency to Exalted with its own core rate;
PoE2Scout item values are already denominated in Exalted. Curated drop rates remain in
`src/games/poe2/features/bosses/bossData.js`: wiki sample rates, community
rates, and inferred estimates are distinct data states. Every non-fixed drop
rate and market price can be clicked and manually overridden; reset restores
their curated or pipeline values. Source notes remain available beside the
rate. The table keeps `Drop`, `Chance / qty`, `Market price`, and `Adds to EV`
so both each line's contribution and the per-pool total remain visible. The Boss profit
page derives one price-coverage summary from its computed entry and drop lines.
Independent drop tables are named and split by their real item family. This
prevents runes, Lineage Supports, reliquary keys, and Vaal currencies from
sharing a misleading generic table while leaving guaranteed pools unchanged.
External PoE 2 requests use a bounded timeout so one slow optional source cannot
stall the scheduled snapshot. Missing market items are listed and count as zero EV until the pipeline
or a league-scoped manual price supplies a quote. The snapshot job logs the same
coverage after each league refresh. The [Runeseeker's Call](https://www.poe2wiki.net/wiki/Runeseeker%27s_Call)
quote for Depleted Mana Rune is opt-in. Exclude that conversion from expected
value and simulated loot unless selected. An explicit rune price takes
precedence. Megalomaniac's two- and three-notable variants deliberately
use poe.ninja's normal item quote as a conservative floor and carry a Gamble
warning because valuable notable combinations can sell far above that floor.
PoE 2 Boss profit divides net by custom kill time plus optional preparation
and downtime. Missing entry items require a league-specific full-cost input,
including an explicit zero for free access. A full cost replaces all entry
lines. Prices and full costs are league-scoped. Profiles and rate edits are
game-scoped. Missing drop prices suppress simulations and finder rankings.

`bosses/risk.js` uses a seeded sequence for 6,000 batches at a selected size
of 1–200 kills or the standard comparison sizes of 10, 20, 25, 50 and 100.
Pools draw one result, extras roll independently and
fractional fixed quantities roll the fractional copy. Batch profit assumes
successful independent kills, fixed prices and no incidental loot. Mean net
is analytical. The jackpot-free estimate removes the largest expected
contributor with a positive chance up to 10%. The 75% entry ceiling uses
the lower quartile of gross loot per kill across simulated batches minus
the requested net per kill, rounded down to hundredths of an Exalted.

`conversions/recipes.js` covers [reforges](https://poe2db.tw/us/Reforging_Bench),
[shards](https://www.poe2wiki.net/wiki/Currency_Item) and
[splinters](https://www.poe2wiki.net/wiki/Splinter). Recheck ratios and the
Genesis Tree step on league changes. Each recipe requires both quotes. The
volume filter caps size at 10% of units on each side in the same fresh hour.
Break-even quotes vary one side at a time with slippage applied to both.
Whole Exalted mode defaults on and rounds costs up and proceeds down per
batch. Search up to 10,000 sets within the volume limit for the first
positive integer return. Overview uses one set with whole-orb rounding.

`exchange/roundTrip.js` compares Exalted, Chaos and Divine routes with at
least 1,000 ex turnover, 10 units and a high/low ratio up to two. The model
limits participation to 10%, applies slippage on each conversion and rounds
payments up and receipts down. Missing or disqualified hours break the chart.
Find the largest positive whole-orb net within the size cap, preferring
smaller orders on ties. Stop scanning smaller quantities when the unrounded
spread cannot match the best net. Hold the route, quantity, budget and
slippage fixed across hourly samples. Unaffordable hours are gaps.
The order checker takes final stack totals from the player, applying
slippage only to any remaining currency conversions.
History must match the league and latest exchange hour. Repeated routes need
positive net in the latest hour, at least six comparable hours covering at
least half the window, and positive net in at least 75% of comparable hours.
Rank these by median net before the other routes ranked by latest net.
The [gold table](https://poe2db.tw/us/Currency_Exchange) estimates requested
units separately from Exalted profit. Unknown fees suppress the gold total.
All calculations run against existing snapshots in the browser.

The PoE 2 Popular farms view pairs what a league mechanic costs to enter with
what its markets return. It consumes `PrecursorTablets` and `UniqueTablets` for
the entry side and the mechanic's own output markets for the return side, all
from the same normalized snapshot.

Normal precursor-tablet quotes are retained as each mechanic's baseline even
when a cheaper Magic or Rare quote exists. In practice Normal is the only
rarity any source quotes — neither the published prices nor the raw
`sourcePrices` carry a rolled tablet — so every entry cost the view shows is a
**floor**, and it says so rather than implying it is the price of a tablet
someone would run. GGG tablet tags assign the league card; unique tablets appear
only as context. Baseline histories use the shared aligned PoE 2 timeline and
can calculate Divine-adjusted movement from the Divine/Exalted rate at both
endpoints. When a history first adopts the Normal-tablet contract,
`tabletBaselineVersion` removes older tablet series that represented the
cheapest rarity; subsequent Normal points then accumulate normally without a
false parser-change spike.

### Mechanic identity

`src/games/poe2/features/farms/mechanics.js` decides which markets belong to
which mechanic. It asserts membership and never a drop rate. Specific metadata
paths and tags take priority over GGG's broader exchange families. PoE2Scout's
lower-case category names are not mechanic evidence: its `expedition` category
contains Soul Cores and `ritual` contains Idols.

Boss/chase identity takes priority over structural market membership and never
changes with trade volume. The farm classifier reuses the themed boss catalogue's
reward names, not its probabilities. Shared ordinary boss outputs (Ritual Omens,
Abyss bones and Expedition Logbooks) remain basket candidates. Curated uniques,
Breachlord Sac, Abyssal Depths Gazes, Simulacrum rewards, Head of the King,
Atziri rewards and related Thesis augments stay outside the baseline basket.
These are editorial basket exclusions, not claims that all such rewards are
boss-exclusive. Expedition Sagas/Flux and Breach catalysts remain related market
families; the exchange category does not establish their encounter or yield.

The September 9 audit checked acquisition against the wiki pages for
[Breachlord Sac](https://www.poe2wiki.net/wiki/Breachlord_Sac),
[Head of the King](https://www.poe2wiki.net/wiki/Head_of_the_King),
[Raven's Reflection](https://www.poe2wiki.net/wiki/Raven%27s_Reflection),
[Ancient Collarbone](https://www.poe2wiki.net/wiki/Ancient_Collarbone),
[Tecrod's Gaze](https://www.poe2wiki.net/wiki/Tecrod%27s_Gaze) and
[Jiquani's Thesis](https://www.poe2wiki.net/wiki/Jiquani%27s_Thesis).
Boss reward names retain their sources in `bosses/bossData.js`.

Only positive finite quotes enter either priced list. `curatedCoverage` reports
missing/invalid named quotes, including catalogue items absent from the selected
league, without substituting a proxy or zero. Farm cards use three columns from 1320px of available content width, two from 820px, and one below. Cards below 560px arrange metrics in two columns and stack market lists for readability. Boss/chase rewards and detailed exclusions are expandable; the headline keeps entry cost, basket movement and concentration visible. Cards expose all chase rewards,
exclusion reasons, source labels and quoted variants. Generic unique/jewel quotes
are indicative; they do not establish the sale price of a particular roll.

Overseer and Irradiated have no attributable output market and are labelled that
way. Their cards show entry cost alone.

### Mapping and boss entry costs

Popular farms uses each mechanic's Normal tablet baseline from
`buildTabletFamilies`, including Expedition Tablet. Missing tablet quotes stay
unknown; a logbook price never replaces one. All entry timelines use
`tabletFamilyTimeline` and its Normal-tablet compatibility checks. Logbooks
remain in Expedition's output basket, while the entry side tracks tablets.

Olroth and Uhtred default to a planning estimate of 1.5 Expedition Logbooks
per kill. Players can switch Olroth, Uhtred and Medved to one logbook plus
the corresponding [Saga](https://www.poe2wiki.net/wiki/Expedition_Logbook).
The boss-profit store keys entry and conversion choices by league and boss.
Missing Saga quotes block targeted estimates. Manual entry costs take
precedence. Other area rewards are excluded from boss EV.
Medved and Styrn budget one logbook and warn that more may be needed. Medved
has no drop model yet, so gross/net EV remain unknown. The Aberration charges
The Triskelion Reforged and notes the Olroth kill prerequisite; preceding
logbook spending is excluded from its item quote and can be supplied as a full
cost in the dry-streak calculator.

The boss tools share a game-neutral dry-streak calculator. Game adapters supply
per-kill probabilities and complete entry costs in their own currency units.
Unsupported multi-roll or quantity-scaled PoE 1 groups require a custom chance.
The calculator models independent attempts with effective chance = drop chance ×
success rate. Entry budgets are gross upfront costs, never net losses; missing
entry prices and encounters without a fixed entry item remain unknown unless
the user supplies a full cost. Local inputs reset when the selected boss changes.

Popular farms offers 1h, 2h, 4h, 8h, 12h, 24h, 48h, 3d, 7d, 14d, 30d and All.
Short windows still require enough stored observations to report movement.
Shared navigation supports arrow keys and Home/End to move focus, with Enter
to open a view. Loading placeholders are announced as status and respect
reduced-motion preferences. PoE 2 waits for its league snapshot before showing
market cards, so loading does not resemble an empty market.
Unique-tablet comparisons expand on demand; output baskets and their detailed
market tables retain their existing calculations.

### The return index

`farmIndex.js` builds a fixed-weight (Laspeyres) basket per mechanic, rebased to
100 at the start of the window. Weights are taken once from the latest snapshot,
so index movement is price movement and never weight churn. Three weightings are
offered: traded supply (cleared units, the default), traded value, and equal.

Traded supply is a market measurement used as the closest observable stand-in
for how often an item is produced. It is labelled as such and is **not** a drop
rate; no drop rate appears anywhere in this feature.

The chart window can be set to 1, 2, 4, 8, 12, 24 or 48 hours, 7 or 30 days, or
the full stored history. Four hours is the default so the view opens on recent
market movement while retaining longer windows for comparison.

Members without usable history or weight are excluded and named. The plotted
window is the members' overlap, also aligned to the entry series when available.
Missing member samples may use a nearby quote within two hours; longer gaps are
omitted. Below three surviving members there is no index and the card says why.
Cards disclose observed duration, sample count, partial windows, nearby fills,
and equal-weight fallback when unit volume is absent. Concentration measures
starting basket value, not nominal unit weights, and names the dominant item.

Boss and chase rewards remain outside the basket even if they have completed
trades. Listing counts and cleared unit volume are different measurements;
listing counts never stand in for index volume. Candidate markets still need
usable history and weights under the selected mode.

Return against entry is reported as a ratio, `(1 + return) / (1 + entry) - 1`,
not as a difference of two percentages. Subtracting breaks down as soon as
either side is large: a tablet up 486% against a basket down 6% is not
-492%.
Entry movement, basket movement, and additive member contributions use matching
endpoints and the same Exalted or Divine-adjusted basis. Changing the display
currency does not change the ratio. Limited or concentrated evidence stays out
of the broader-evidence summary winner.

Every card leads with the four values needed to read that ratio: current entry
price and its window move, output-basket move, return versus entry, and cleared
output turnover. A short market-pressure verdict summarizes the spread but
never calls it profit; the feature still has no per-map yield or drop-rate
model.

Liquidity retains its measurement unit. GGG observations show units cleared in
the completed hour, poe.ninja exchange observations show Exalted-equivalent
turnover, and stash observations show current listings. A selected quote with
none of those fields names the source that supplied no depth evidence instead
of reporting unexplained "unknown" liquidity.

A card is drawn whenever either half exists. A mechanic with an output pool and
no tablet quote still renders, with the entry cost stated as unknown — Runes of
Aldur prices no Expedition Tablet while Expedition clears more than any other
mechanic, and keying the list off tablet families alone hid it completely.

### Reading a pool: three views, one traversal

Movers were originally the top three risers and fallers by percentage change.
That was actively misleading. Percentage systematically favours the cheapest
markets, so Ritual headlined three omens worth under 2 Exalted while Omen of
Chance at 5,635 never appeared anywhere on the card — a reader could only
conclude the farm dropped junk. Breach did the same, listing sub-3-Exalted
catalysts while Refined Sibilant Catalyst sat at 2,020.

`poolContributions` walks each pool once and the card renders three views of
the result, so opening the table costs no extra history reading.

**Most valuable drops** is a plain price sort. The point of the list is that a
mechanic's best output is visible, and ranking it by turnover would push the
rare expensive items back out of sight. Several of them clear once an hour, so
the cleared volume travels with every row and `liquidity` tiers it: the caveat
is shown rather than the item hidden, since hiding it caused the original bug.

**What moved the index** ranks by each market's contribution to the index move.
For a fixed-weight index that decomposes exactly:

```
contribution_i = w_i * (price_i(t) - price_i(0)) / SUM_j w_j * price_j(0)
```

and the contributions sum to the index change, so the list explains the number
already on the card. This is deliberately *not* weight times percentage change,
which is not additive in a price index — that version summed to 38 points
against a 2.88% move. The percentage stays beside the contribution, so a market
up 241% that moved the index by nothing reads as exactly that.

Only the mover shortlists apply a liquidity gate. **The full pool table** is
behind a toggle and lists every market with price, cleared volume, basket
weight, change and contribution, sortable by any column. Nothing in a pool is
unreachable, which is the actual fix — the shortlists are a summary, and a
summary is what hid Omen of Chance.

### Tower rules, and what is deliberately not quantified

The exposure model rests on game rules rather than on measurements: a tower node
takes three tablets and four on a city biome; mechanic tablets compete, so
filling every slot with one mechanic makes it the only major mechanic that
spawns; and more copies of a tablet means more encounters of it.

These support *relative* exposure between mechanics and nothing more. Four
things are left unquantified on purpose, and are stated on the page rather than
modelled away: absolute encounters or loot per slot; the affix uplift on any
tablet, since every non-unique tablet rolls two prefixes and two suffixes and no
source prices a rolled one; the Overseer/Irradiated loot uplift and atlas-tree
influence; and Vaal realizing late as temple room rather than as drops in the
map that ran it. This is why the return figure is an index and never an EV per
map.

One known imprecision is named rather than papered over: GGG groups every Omen
under the Ritual exchange family, including Abyss-themed Omens that also drop
from Abyss, and no source splits that supply.

`scripts/tests/poe2/test-farms.mjs` covers all of the above against fixtures.

## History

PoE 2 history is accumulated by `scripts/poe2/history.mjs`. A fresh run merges
the checked-in file with the deployed `price-history.json`, lets the deployed
copy win an overlapping timestamp, and appends the new snapshot. The most recent
7 days remain at hourly resolution; older data keeps the latest snapshot per
UTC day and expires after 430 days. There is no history-reset switch: the
accumulated points are the only copy of what the market did, and no upstream
feed can rebuild them. Code-only deployments reuse
all four current/history files, so a push does not erase accumulated data; a
reuse run that would publish fewer points than it read throws instead of
promoting. `src/games/poe2/shared/MarketBrowser.jsx` projects the
current catalogue into the collapsible parent/subcategory browser with adjacent
search results used by both Price Tracker and Exchange. Unique gear uses
slot-level children derived from normalized metadata rather than a curated name
list. Both tabs keep the browser in a bounded, sticky left sidebar on desktop;
the category and item panes scroll independently, and long labels truncate
without compressing their rows. The sidebar stacks only on narrow screens.
Collapsing a parent also clears its subcategory, preventing a hidden child
filter from surviving after the children close. An external selection, such as
clicking the Exchange market catalogue, reveals the matching category and
subcategory instead of being replaced by the browser's previous filter. The
tracker reads the price history directly. Divine display uses the stored
Divine/Exalted rate, while Chaos display uses the Chaos Orb's aligned Exalted
series at each timestamp.
The Divine-adjusted option leaves the displayed price line in the selected
currency, adds Exalted-per-Divine on a second axis, and calculates the reported
move as `(priceNow / rateNow) / (priceThen / rateThen) - 1`. It is unavailable
until the selected window has at least two item points with matching rates.

`scripts/poe2/exchange-history.mjs` applies the same seven-day hourly and
430-day daily retention to completed pair data. The Exchange route finder starts
with every completed pair containing the selected item. A candidate quote
currency is usable when it is Exalted or has its own direct completed Exalted
pair in the same official hour. The normalized mean is
`quote per item * Exalted per quote`; its low/high band multiplies the respective
completed bounds of both legs. Route liquidity is the lower Exalted-equivalent
turnover of the item/quote and quote/Exalted legs.

Buy mode sorts normalized means ascending and sell mode descending; sell is the
default. These are labelled as the lowest and highest **observed** routes rather
than live recommendations because pair means within an hour need not have been
executable simultaneously. The selected route floors apply to both legs. The
editable defaults are 1,000 Exalted/hour, 10 completed units/hour, and an 80%
assumed personal share of the observed flow; all expose presets but accept custom values. Planned
quantity starts at one item and applies to both recommendation cards and the
route table.
The route table initially renders 10 rows and
expands in 10-row batches. The first batch always includes completed Exalted,
Chaos, and Divine comparisons when available, even when one is below the route
floor. Pinned routes are injected into the batch and then placed by their actual
Exalted-equivalent value rather than grouped at the top; only qualifying routes
can become the recommendation. Changing the item,
direction, or route floor resets the table to the first batch. Quantity
estimates take the slower of the
selected share of completed item units on the first leg and the same share of
limiting normalized route turnover. The model accepts the UI's full 0.1%–100%
range without silently raising low assumptions. It does not model a live order
book, and combined bounds do not assert that both extremes were simultaneously
executable. Selecting a route row keeps the best-observed card in place, adds a
comparison, and switches the chart to the exact item/quote pair plus its
same-hour quote/Exalted normalization leg. Exalted, Chaos, and Divine remain
pinned comparisons when those completed pairs exist.
History is decoded once into indexed pair maps; the resulting movement map is
reused by the market catalogue. Route confidence combines the selected unit and
turnover floors (with confidence minimums of 5 units/hour and 100 Exalted/hour)
with completed-range width and cross-route disagreement; extreme
gaps are marked low confidence instead of styled as profit. The best-observed
card shows those inputs as separate numeric tags, while every route row carries
separate depth and confidence badges. Depth uses the weaker midrank of completed
item units and limiting Exalted turnover across all valid routes for the selected
item/hour, before filtering, sorting or pagination. High requires both ranks at
or above 75%, plus 25 units/h and 500 Exalted/h; Medium starts at 25%. Below
5 units/h or 100 Exalted/h is Low. Ties share a rank. Fewer than four valid routes
use absolute flow bands; missing flow is Unknown. Wide price ranges still lower
confidence independently of relative depth. A separate strongest-evidence
comparison favors confidence, then limiting turnover, then narrower range.
Small-market discovery sets both views to 100 Exalted/hour and 5 units/hour;
lowering filters never removes the confidence minimums. Pinned comparisons and
history remain available even when no route passes the filters. The bottom Route
opportunity scanner defaults to 1,000 Exalted/hour and 10 units/hour and renders
20 rows at a time; search, sort, and filter
changes reset it to the first batch. It starts sorted by turnover. Floors filter
each route's limiting turnover and item units; an eligible alternate keeps the
item visible even when its primary quote is thin. The scanner recalculates best
buy, best sell, eligible route count, and route difference before sorting.
Each displayed route includes units/hour and limiting Exalted/hour. On narrow
screens, choosing an item collapses the market browser into a sticky change-item
bar and moves directly to the route result.
Exchange history defaults to four hours and offers the same windows as Farms.
Coverage uses actual observed samples, not an inferred league start. Windows are
anchored to the latest stored snapshot rather than the route's last trade;
partial or stale history cannot appear as a full 24-hour mover. Execution times
remain share-based scenarios, with warnings when the planned quantity exceeds
the entire observed hourly flow.
The Exchange picker uses the same metadata-driven category and subcategory rules
as Price Tracker rather than maintaining an exchange-only taxonomy. Specific
GGG tags such as catalysts take precedence over broad structural classes, and
league mechanics have separate subcategories rather than combined buckets.

PoE 2 **Stock Market** uses the selected league’s `exchange-markets.json`
market hour and direct pairs from `exchange-history.json`. The ranking lives
in `features/stock/stockMarket.js`. For Exalted or Chaos, divide the item's
growth factor by Divine's growth factor in that currency and subtract one.
Outperformers must appreciate in the chosen currency, beat Divine and gain
in direct item/Divine trades. Rank by the lower of the latter two gains,
breaking ties by shared active hours and typical volume. All liquid includes
unconfirmed items after the shortlist. The six-hour filter checks relative
performance only.

The default Top 10 view takes up to ten passing items after user filters.
It counts hours after the baseline with valid quotes on both item markets
and the Divine benchmark. At least 90% must qualify. On each item market,
median units and median turnover per usable hour must reach 20 units and
5 Divines respectively. One hour may contribute at most 25% of observed
units. The feed provides units, not transaction counts.

Require all three recent hours. Reject endpoint quotes more than 25% from
their trailing medians (10% at a two-sample baseline). Both the smoothed
opening and raw closing prices converted to Divines must be within 25% of
the corresponding direct Divine quotes. Outperformers retains excluded
items with their first failed check.

A usable hourly rate needs ten item units and a trailing three-hour median
with the hour itself and at least one prior sample. Require both endpoints,
75% coverage and no more than three consecutive missing hours. Preserve gaps
on the chart. The latest item turnover in the chosen currency must cover
five Divines. Unit prices and volume use the latest unsmoothed trades.
The tab suppresses rankings after three hours and checks freshness every
minute. There is no new data feed or stored portfolio.

PoE 2 **Unusual activity** derives candidates from every item in the latest
completed exchange hour. Item units are summed across its pairs and compared
with the median of positive observed hourly totals from the preceding 24 hours.
At least six baseline hours are required; missing pairs are unknown, never zero.
The default filters are 2x typical units and at least 10 units in the latest hour.
The optional three-hour filter tests both thresholds in each consecutive hour
against the same baseline ending before the first hour. Gaps break the streak.
Price context compares the latest normalized price with its earlier median when
at least six earlier price samples exist. Low unit baselines and stale history
are labelled explicitly. Chart and route actions open the selected item.

**Route consistency** follows the selected Exchange route over the last 24
hours of stored history. Each sample compares it with direct Exalted in the
same hour, using same-hour conversion legs and the selected depth floors
(minimum 5 item units/hour and 100 Exalted/hour). A win means at least 1% more
received when selling or 1% less paid when buying. The score is wins divided by
comparable hours, shown after six samples, alongside median edge and a trailing
hourly winning streak. Gaps break the streak. Ranges wider than 50% are counted
separately; consistency does not establish executable prices. Both signals
deduplicate hourly buckets and anchor their window to the latest stored hour.

The Price tracker **Watchlist** saves up to 100 item names per league through
createJsonStore, with feature key watchlist.<encoded league> and game poe2.
Optional inclusive above/below targets use an explicitly selected Exalted,
Chaos or Divine unit, independent of chart display currency. Currency changes
clear the old target. Target lines appear within the observed price range in
the target currency. Recheck freshness every minute. Missing or stale item or
conversion quotes suppress target distance and triggers after three hours. Lists are
browser-local, with a visible warning when storage fails, and do not send
background notifications. No additional feed access or data files are needed.

PoE 1 uses its own family-oriented history contract because it also stitches
source backfills onto a league-day axis. Every PoE 1 family — scarabs and each
entry in `src/games/poe1/catalogue/categories.js` — is stored the same way, four
files per league folder, and built by the same code path (`buildFamilyHistory`):

```text
<key>.json              current prices
<key>-selfhistory.json  raw accumulated snapshots, one point per run
<key>-backfill.json     poe.ninja's league-long curve, fetched once per league
<key>-history.json      the two stitched onto one day axis — what the app plots
```

`<key>-history.json` is derived, so it can be rebuilt; the other three cannot.
The live deployment, checked-in history and restored per-game cache are
recovery sources for the staged `public/data/poe1` tree: raw points merge by absolute timestamp with the deployed point
winning an overlap, while a derived curve keeps whichever complete axis has
more points until the next fetch rebuilds it. Three consequences drive the
design:

- **A run that writes nothing for a family deletes it.** The next run then
  starts that curve again from a single point. Runs therefore call
  `carryForward()` when a feed prices nothing or the family throws, and for a
  league that has rolled over to "previous" — which keeps the curve it
  accumulated while it was current. One bad hour costs an hour, not the league.
- **The backfill is fetched once.** poe.ninja's legacy `itemhistory` is ~90
  requests per league and only scarabs have it; hourly runs would make that
  2,160 requests a day for a curve that does not change. It is stored with
  absolute timestamps rather than the endpoint's `daysAgo`, which is only true
  at the moment of the request and would otherwise slide a day off the axis
  every day it was reused.
- **Points thin rather than disappear.** Full resolution for 72 hours because
  the 1h-48h change windows are read straight off these points, one point per
  UTC day before that, nothing past ~14 months. That retains two complete
  3–5 month leagues while keeping each item series to roughly 500 points;
  `SELF_HISTORY_CAP` remains headroom rather than the thing doing the shaping.

All previous-deployment reads prefer `/data/poe1/<league>/`. The former
`/data/<league>/` location remains a migration fallback only. The browser also
accepts the old scarab `history.json` filename when `scarabs-history.json` is
not present, so checked-in or deployed pre-split datasets remain readable.
Market-feed and deployed-data requests use `scripts/shared/http.mjs`. Each
attempt has a 30-second deadline covering headers and body. `FETCH_TIMEOUT_MS`
(PoE 1) and `POE2_FETCH_TIMEOUT_MS` (PoE 2) accept 5,000–120,000 milliseconds;
invalid values use the default. Network failures, timeouts, HTTP 429 and 5xx
receive at most two retries, normally after 500 ms and 1,000 ms. `Retry-After`
seconds or HTTP dates take precedence. A requested wait over 30 seconds ends the
request without retrying early. Other HTTP errors and malformed JSON are not
retried. Source provenance and RePoE response headers remain available after a
retry. Publication gates and staging still decide whether a run can be deployed.
Optional legacy probes retain their HTTP failures in source provenance.
HTTP 404/410 means the optional endpoint is unsupported. Timeouts, 429 and
5xx still warn. PoE 1 recognises legacy overview probes in older manifests.
For an initial archive retrieval it tries the league name first and reuses
the parameter that returned Currency data. A poe.ninja exchange or stash
404/410 for a league alias counts as recovered only when the next record
shows HTTP 200 for the same endpoint, item type and query using the matching
league name or slug. Both attempts remain in `sources.json`.

Archived PoE 1 family snapshots use the final stored self-history point for
prices, observation date and divine conversion. Change windows are recomputed
at that point; later feed liquidity and price fields are discarded. Fetch,
reuse and artifact recovery apply the same rule without appending or changing
raw observations. Families without a usable stored point are left as-is.

`historyOrigin()` picks one day 0 per league — league start whenever it is
known and plausible, otherwise the earliest point we hold — and the price
curves, the gem curve and the `rateHistory` line all hang off it. That is what
lets Strat Watcher add a scarab series to an Astrolabe series; before it, each
family anchored day 0 at its own first snapshot, so "day 3" meant a different
moment on each tab. `stitchHistory()` merges backfill and accumulation into
10-minute buckets and lets our own snapshots win the overlap, the same way
`buildRateHistory()` already did for the divine rate.

Short change windows remain absent until a snapshot of roughly the right age
exists; they are never estimated from the daily poe.ninja sparkline, and a
window will not resolve against a point much older than itself — after a missed
run the badge goes blank instead of quoting a four-hour-old move as a 1h one.
Missing-change badges explain that a dash means unavailable history, not zero
movement; the shared PoE 1 controls also explain when no item has a comparison
for the selected window. Negative movement uses a readable red accent.

`scripts/tests/poe1/test-history.mjs` runs the whole layer against a stubbed deployment:
backfill reuse, recovery merging, stitching, the shared axis, carry-forward and
thinning.
Legacy history/rate fixtures pin their league start to the historical Allflame
launch so they keep exercising scarabs after 3.30. Observation timestamps remain
relative to the test run; expected league days are calculated from that fixed start.

## Coverage boundary

The GGG feed prices only items with completed trades on the in-game Currency
Exchange. The normal basis is the selected hour; the bounded boss-gap lookup can
use a recent earlier completed hour for a currently recognized thin item.
Uniques, maps, gems, unidentified forms and roll variants generally require
poe.ninja or poe.watch. Boss drop rates and Delve biome rules remain curated
project data and are not supplied by any price API. Delve biome weights and
encounter tier/weight/minimum-depth fields are transcribed from current PoEDB
data-mined tables; creator observations are labelled separately.

poe.watch publishes an **active price** on its own item pages — what is
clearing, rather than the cheapest ask. It is not in the documented API and not
in the published `ItemData` schema; it comes from
`https://poe.watch/detailed/<id>/beta?league=…&merchant=all&corrupted=any&scale=linear`,
which is why the price map now carries each poe.watch item id as `wid`. The
difference is large: The Untouched Soul lists a 20c floor against a 50c mean
while its active price is 9c.

Because it is one request per item, `applyBetaPrices` fetches it only for the
names the boss and Delve tables actually price, only for the primary current
league, and never for a name the GGG digest already settled. `WATCH_BETA_LIMIT`
caps the count (default 300; set 0 to disable). The entry keeps `listedC` — what
the listings said — plus `beta: { confidence, samples, asOf, calculator }`. Any
failure leaves the listing figure in place: the floor is a perfectly good
answer, and this is an improvement on it rather than a dependency.

Since poe.ninja took primacy this reaches only poe.watch's own names. The
lookup key is `wid`, which is written by the poe.watch branch of the price map,
so a name poe.ninja priced has none and is skipped. poe.watch is the fallback
now: it sharpens the prices it supplies rather than second-guessing the ones it
did not. In practice that is the unidentified markets, which is where the
active price mattered most anyway.

So the full order for a boss line is: GGG completed trades, then poe.ninja's
listing floor, then poe.watch's active price, then poe.watch's listing floor.

One consequence worth stating plainly: poe.watch's own exchange rows
(`exchange: true`, backed by 24h volume) are completed trades too, and they now
lose to a poe.ninja listing on any name both feeds carry. GGG covers most of
that ground first, so the exposure is names GGG's digest does not reach, but it
is a real trade-off taken deliberately in favour of one predictable order.

Boss drops are quoted as the item a boss actually hands over, which is not the
same item the market usually prices. `resolve(..., { asDrop: true })` therefore:

1. tries the unidentified market first for every drop — declared aliases, then
   `Unidentified <name>` — and flags the line `unidQuote` so the UI can label it
   `Unid` rather than swapping the basis silently;
2. failing that, quotes the listing floor (`lo`) instead of the typical figure.
   From poe.ninja that floor is the cheapest listed variant of the item; from
   poe.watch it is the row's `min`. A drop lands unopened, and a mean prices well-rolled copies nobody
   is handing you, so the floor is simply the right figure — the result carries
   `floorQuote` for tests and callers, but the UI shows no badge. Labelling it
   would read as a warning about the price when the mean is what would have
   overstated how profitable a boss is;
3. leaves GGG figures alone — those are completed trades — and leaves synthetic
   aggregates alone, since a `@synthetic` is already the average of a random
   outcome and its `lo` is its cheapest member, not a floor for the item you get.

Entry costs run through the same floor rule with `{ asEntry: true }`, minus the
unidentified lookup — they are currency, and there is no unidentified market for
a fragment. Because GGG has absolute priority, a completed-trade price is what
they use whenever the digest carries the name; only where it does not does a
listing feed answer, and there the floor is what you can actually buy at rather
than the mean of every ask — again unlabelled.

For unidentified boss uniques, the poe.watch adapter uses the current listing
floor and preserves separate item-level markets. poe.watch publishes those as
their own rows — `Unidentified Watcher's Eye 86+`, `Unidentified Thread of Hope`
— so the resolver targets them by name before it will fall back to the
identified item, and badges the line `identified floor` when it has to.

Volume only ever disqualifies a row for being *expensive*. poe.watch keeps dead
asks alongside real ones — an Unidentified Glorious Vanity row has sat at 61.5
million chaos on `daily: 0` while a traded row for the same name quotes 2.2k —
and `lowConfidence` alone did not stop that pricing a drop. But requiring volume
outright is the wrong cure: it throws away cheap thin rows too, and every one of
those it drops pushes the quote up. So `traded()` keeps an untraded row when it
undercuts everything that moved and drops it when it sits above. A silent cheap
listing is still a listing you could have bought; a silent dear one is an ask
nobody took. When nothing for a name traded in 24 hours the rows are all there
is, which keeps prices alive in a quiet league, and genuinely dear traded markets
are untouched (Unidentified Forbidden Flame trades at both 5.2k and 28.7k, and
both rows are real).

Corrupted rows are never treated as the drop: `isWatchBaseVariant` rejects
`gemIsCorrupted`, because a corrupted copy cannot be modified further and its
price reflects that rather than what a boss hands over. The reach of this is
limited — `gemIsCorrupted` is the only corruption field in the `ItemData` schema
and the docs scope it to gems, so a corrupted *unique* is not distinguishable at
row level, and the beta endpoint's `corrupted` parameter is inert (`any`,
`false`, `no`, `true` and `0` all return byte-identical payloads, so the active
price cannot exclude corrupted listings either). What actually keeps corrupted
copies out of a boss quote is the unidentified-first rule above: an unidentified
market is priced before any identified row, corrupt or not.

Boss data names the exact
market for Watcher's Eye, Thread of Hope, Forbidden Flame and Forbidden Flesh;
the resolver prefers that alias, then a generic unidentified listing, and only
then the identified item. Aul's Uprising is the current exception: no automated
source exposes its unidentified market, while poe.watch exposes 17 identified
aura outcomes. Delve therefore uses a strict arithmetic mean of all 17 and does
not price the line if any outcome is missing. Current aggregate feeds also do not split Kurgal's one- and
two-Abyssal-socket uniques; those lines keep the live name-wide quote and are
badged `shared quote` rather than implying variant-level precision.

## Gem levelling boundary

One `stash/current/item/overview?type=SkillGem` request returns every gem at
every level/quality/corruption state poe.ninja carries, and `gems.json` keeps
them per variant with their listing counts rather than collapsing to a name.
That is the whole dataset the tab needs; nothing about gems is curated project
data.

`prices.json` still collapses gems to one price per name, and deliberately: its
consumers price a gem a boss *drops*, which is the level 1, 0% quality,
uncorrupted copy (`isBaseVariant`). The two files answer different questions
about the same rows.

Alternate quality (Anomalous, Divergent, Phantasmal) is parsed by
`parseVariant` and then dropped. You cannot Gemcutter a Superior gem into one,
so it is a different trade with a different input, and mixing the two markets
would misprice both. Vaal gems are excluded as rows for the same kind of
reason — they are inherently corrupted, so they can never be the gem you buy
and level — but they stay priceable, because a quarter of every corruption
lands on one.

Level and quality caps are read off the uncorrupted variants poe.ninja lists,
not from a table of gem names: 20/20 for a normal gem, 5/0 for an Awakened one,
3/20 for the exceptional gems. A gem listed only at level 1 has no target
market and is not a row.

Corruption follows the published Vaal Orb weights (1/4 each; level and quality
split 50/50 within their quarter; quality magnitude 1–10 uniform, capped at
23%). Two readings of the same rule exist for a gem with no Vaal version and
`vaalSlot` chooses between them: the default lets that quarter do nothing,
which keeps +1 level at the documented 1/8, while `redistribute` gives each of
the three possible effects a third and puts it at 1/6. The wiki states both the
four-way split and the 1/8 figure and does not reconcile them, so the setting
is visible in the UI rather than resolved silently.

Outcomes are quoted variant by variant. poe.ninja lists the variants people
trade, not every (level, quality) pair, so `quoteVariant` walks down to the
nearest cheaper listed variant at the same level, then up to the nearest listed
one, then to the other corruption state. Zeroing an unlisted outcome would
understate every EV on the page by an eighth; reaching up overstates instead,
which is why the substitution is badged. Rolls that share no market — the
10–19% quality band — are shown as one banded row with a weighted price and
cannot be overridden, since there is no single market to correct.

A row's headline listing count is the thinnest market carrying at least a tenth
of the expected value, plus the input. Ranking by the worst market anywhere on
the route would always be led by the level 19 nobody wants, which is not the
market the profit depends on.

`gems-selfhistory.json` stores one number per gem per run — the profit the
model saw under the default assumptions — rather than the variant prices behind
it. ~800 gems against 120 scarabs means the unthinned per-variant alternative
is a multi-megabyte hourly download, so the browser recomputes today's figures
from `gems.json` and reads the curve as a record. Overrides and the `vaalSlot`
setting therefore move the rows and not the history, and the panel says so.
The Gem Levelling change column compares that profit history over the selected
window. It requires a sample close to the requested age; when Divine-adjusted
is enabled it also uses the shared league `rateHistory` at both endpoints. The
same rate values are attached to the expanded chart so its dashed Divine-rate
line and selected-range adjustment use the identical calculation.
Points stay hourly for 48 hours and collapse to the last point of each UTC day
beyond that (the shared `thinPoints`, with a shorter window than the price
families use), capped at 400 rather than 1,200 — there are ~800 gems against
120 scarabs, so the same point count is an order of magnitude more bytes.

### Code deploys and the reuse list

A push to `main` deploys code only: the workflow sets `DATA_MODE=reuse` and
`mirrorExisting()` copies the live deployment's data forward instead of taking
a new snapshot. It **overlays** the deployment onto the checked-in tree and
removes nothing: after a repository move the checked-in files are the only copy
of the timeline, because the previous Pages site is gone. A league the
deployment no longer serves keeps whatever is checked in and is marked `stale`
rather than dropped, and the checked-in history seeds are merged point-by-point
before the derived curves are rebuilt from them.

It copies **file by file from `LEAGUE_FILES`**, so a file a run writes but that
list omits is not carried forward — the tab that reads it goes empty, and if the
missing file was a self-history, the following scheduled run starts accumulating
from zero.

The per-family names are therefore derived from
`src/games/poe1/catalogue/categories.js` via
`FAMILY_FILES()` rather than retyped. `gems.json` and its two history files are
named explicitly since gems are not an exchange category, and
`scripts/tests/poe1/test-fetch-shapes.mjs` asserts that every file a full run writes for a
league appears in `LEAGUE_FILES`.

`history.json` and `selfhistory.json` are also listed. Scarabs wrote those two
before every family shared one naming rule; they stay in the mirror list so a
code push during the changeover cannot delete the accumulated curve out from
under the run that migrates it into `scarabs-selfhistory.json`. Once a fetch run
has done that they stop existing and the entries become no-ops — safe to drop
from the list after a deploy or two.

## Where a price came from

Precedence decides the quote: the GGG digest is completed trades, so it has
absolute priority wherever it quotes a name, and poe.ninja outranks poe.watch
below it. The first two cover almost every name, so the case worth saying out
loud on a line is the third — poe.ninja does not list this item at all and the
number came from the fallback.

`getPriceMap` writes `source: "poe.watch"` on those entries and nothing on the
others, so the field marks the exception rather than adding twenty bytes to
every name in a file the browser downloads hourly. GGG deletes it when it
supersedes a name. `sourceNote` turns it into a plain `poe.watch` badge on boss
and Delve drop lines — not a warning: poe.watch is a real feed and its
unidentified markets are the only ones there are. The badge says this price is
sourced differently from everything around it, which is what you want to know
when a drop looks out of line with its neighbours.

There used to be a `contested` badge here instead. It compared the two feeds
and flagged names more than 1.5x apart, and `contestedFallback` swapped a
contested poe.watch quote for poe.ninja's. Both are gone: preferring poe.ninja
one item at a time stopped meaning anything once poe.ninja won outright, and
the badge then warned about prices that were fine.

The comparison itself survives as a **log line only**. `describeSpreads` takes
`[{ name, watch, ninja }]` — each figure the feed's own floor, the statistic a
boss line actually quotes — and prints the widest gaps in the hourly run.
poe.ninja is used either way, so there is no decision for a reader to make, but
a feed that starts pricing a different item state (the identified/unidentified
case runs orders apart) is otherwise invisible for weeks. Nothing from it
reaches `prices.json`.

## Shared UI pieces

`src/games/poe1/features/pricing/PriceChart.jsx` is the PoE 1 price graph: six callers, one
`rows = [{ day, value, chaos, rate, overlay? }]` contract. It also exports
`Sparkline`, a lightweight SVG preview used by gem lists. `TimePriceChart`
uses the existing Recharts engine for timestamp-based Thread and Kingsmarch
graphs, with animation disabled, debounced resizing and no custom SVG
measurement or React state updates for every pointer movement. Missing
intervals insert null points so the line never bridges unrecorded prices.
`src/games/poe1/features/pricing/PriceCell.jsx`
is the editable price cell, shared by the Boss and Delve drop tables — click
the figure to override it, `↺` to put the market price back, and the tooltip
carries the listing evidence (traded volume, listing count, listed range, thin
and stale flags). Both tables read the same resolver and write the same
`priceOverrides` map keyed by item name, so a price corrected in one is
corrected in the other. It keeps its `bp-` class names in Delve on purpose: the
two tables are meant to look identical, so the Delve boss table also takes the
Boss tab's green EV column (`.dl-table td.ev`).

## Catalogue maintenance

Every PoE 1 market family is defined once in
`src/games/poe1/catalogue/categories.js`: key, display label,
poe.ninja type, name regex, the poe.watch categories that regex may match
inside, and whether it gets its own tab. `scripts/poe1/fetch-data.mjs` and
`src/games/poe1/Poe1App.jsx` both read it, so adding a family is one entry plus a nav item
rather than the same list maintained in two places.

No list of individual item names exists anywhere in the fetch path. Families
are fetched by type and matched by name pattern, so an item GGG adds to an
existing family is priced, charted and counted in movement on the next hourly
run with no code change. Scarabs additionally group themselves: `groupForName`
in `src/games/poe1/catalogue/scarabs.js` falls back to the first word of the name, so a new scarab
joins its existing mechanic and a brand-new family creates its own group — the
Trarthan scarabs charted correctly before anything knew they existed.
`GROUP_TONES` in `src/games/poe1/Poe1App.jsx` is cosmetic; an unknown group renders in the
default colour.

`GROUPS` in `src/games/poe1/catalogue/scarabs.js` seeds demos and pins familiar
mechanic labels. It is not a production allowlist: every scarab in the validated
snapshot enters browsing, movement and farm rankings. New multi-word mechanic
names group automatically. Still-traded retired items remain visible; the UI
explicitly separates market availability from drop availability.

PoE 2 market browsing searches names, item classes, source families and tags
within the selected category, with alphabetical sorting, item icons and a filter
reset. Unknown gem subtypes remain in Other gems; unfamiliar items remain in
Other rather than being dropped. New items in supported feeds require no manual
list update. New endpoint families, changed response contracts, boss drop pools
and drop probabilities still require source-backed adapter or curated-data updates.

What is not automatic is a **rename**. Curated data references items by display
name — the `bosses/bossData.js` drop tables and `delve/delveData.js` biome
pools under `src/games/poe1/features/` — and
self-history is keyed by name too, so a renamed item silently unprices those
lines and restarts its own history.

`src/games/poe1/catalogue/catalogue.js` compares each family against the previously deployed
snapshot, once per run for the primary current league, and writes
`catalogue.json` beside the other files for that league:

* `renamed` — the same stable id under a different name. poe.watch assigns real
  numeric item ids; the poe.ninja exchange derives its id from the name itself,
  so only a numeric id counts as continuity. These are acted on: `applyRenames`
  rewrites the accumulated self-history keys so the item's change windows
  survive instead of restarting blank.
* `suspected` — a vanished name paired with a new one by token similarity.
  Reported, never applied. "Ritual Scarab of Wisps" and "Ritual Scarab of
  Abundance" share three of four tokens, so acting on similarity alone would
  graft a sibling's price curve onto the wrong item — worse than a day of empty
  percentages.
* `added` / `removed` — the plain remainder.
* `breaking` — the subset of the above that curated data prices by name. This
  is the only part that needs a person; it prints as `CURATED NAMES AFFECTED`
  in the Actions log.

The Overview's data-quality strip shows the same summary, so a catalogue change
is visible on the site and not only in CI output. With no previous deployment
to compare against, a family reports `first` rather than claiming its entire
contents are new.

### After a league launch

1. Read the `catalogue:` lines in the Actions log, or the Catalogue cell on the
   Overview.
2. Fix anything reported as `CURATED NAMES AFFECTED` in the relevant dataset
   under `src/games/poe1/features/`. `reportUnpricedBossItems` prints the closest priced names
   as suggestions, which separates a drifted spelling from an item no source
   lists.
3. New Delve fossils are priced and charted immediately but need a biome pool
   entry in `src/games/poe1/features/delve/delveData.js` before they enter Depth EV.

## UI composition

`src/shared/ui/AppShell.jsx` supplies the header, navigation and market-source
strip used by both games. Their visual contract lives in
`src/shared/ui/app-shell.css`: page gutters, header height, title/subtitle,
labels, controls, tabs and source text all use shared `--ui-*` tokens. New
game sections should compose these components instead of copying shell CSS.
Body text and headings use the system sans-serif stack; the brand retains Kei.
The shared stylesheet owns native dark controls, focus indicators and scrollbars.
At 1100px and wider, navigation is a fixed left rail. Medium widths use the
horizontal navigation; up to 720px it becomes an Explore select. All forms use
the same page handlers and return to the top when a section is selected.
Desktop buttons expose the current page with `aria-current`.
Market time-range selectors default to 24h in both games; selecting another range remains available within each view.
The shared `AppTabs` desktop sidebar collapses into square initial buttons (O, PF,
BP, etc.), retaining navigation, full accessible names and hover titles. Its boolean
preference uses `vaal-street.shared.sidebar-collapsed.v1`; compact navigation
ignores the collapsed state so all views remain reachable on smaller screens.
Each game shell supplies its artwork URL, aspect ratio and accent through `--app-art*`
variables. The shared `.app-art-theme::before` renders one continuous page backdrop, preserving the original aspect ratio on desktop and fading into the page. Headers and overview headings are transparent; artwork is never repeated inside panels. Prices and charts retain solid reading surfaces. PoE 1 uses the Vaal mural from
[GGG Incursion](https://www.pathofexile.com/incursion). PoE 2 uses Atziri's Chamber
by Roman Kuprianov from the
[GGG Fate of the Vaal showcase](https://www.pathofexile.com/forum/view-thread/3907125).
Both originals are stored under `public/assets/` and credited in their game footer.
Artwork URLs are resolved against `document.baseURI` before entering CSS custom properties, so the built stylesheet cannot resolve them relative to its own `assets/` directory.
Both games use compact headers over the page artwork. PoE 2 reduces artwork saturation and fades it with fixed pixel stops below the header, keeping bright highlights out of gaps between data panels even on wide screens. Mobile headers wrap controls below the brand; the decorative layer has a fixed 600px height without affecting page width, scroll position or interaction.

Supporting text uses near-white neutrals across tables, captions and controls;
CSS captions use at least 12.5px. Reading surfaces are opaque. A dark gradient and text shadows preserve contrast over the artwork. Overview source information is unboxed; other source strips retain opaque backgrounds.
Shared controls use visible Vaal-red borders, explicit active navigation and keyboard
focus states. Overview cards emphasize values and full-width tool actions; mobile
summary cards stack below 720px. Transitions respect reduced-motion preferences.

Overview pages place price sources, update time and exchange rates below the artwork-backed overview heading and before the summary cards, keeping the banner and heading uninterrupted. Snapshot notices use
native expandable details: warning titles stay visible and errors start expanded.
On mobile, the view selector stays sticky while the workspace scrolls.

Informational snapshot quality notes appear after the active view, before the
footer, in both games. Stale-data warnings and blocking errors remain above
the view.

`src/games/poe1/Poe1App.jsx` owns the PoE 1 market state, scarab views and tab
mounts. Its feature styles still live in the `css` string at the bottom of that
file — `bp-`, `dl-`, `ov-`, `gm-` and feature-specific `st-` rules are kept
together there. A tab whose CSS is missing renders as unstyled markup rather
than failing, so the mount and the styles have to be added together.
Both overviews render `src/shared/ui/ConversionGuide.jsx` above the rotation.
PoE 1 maps recorded Chaos per Divine to timestamps using `historyOrigin` and
the rounded day offset in `scarabs.json`. Demo and unaligned data give no
signal. PoE 2 reads each direct pair from `exchange-history.json` in the
selected league. The most recent observation must match the exchange market
hour with at least ten target units traded. This avoids inferring a direct
Chaos per Divine quote from two Exalted rates.

PoE 2 also compares the cost of buying one Divine in `divineRoute()` in
`features/overview/overviewHighlights.js`. It uses the latest market hour
regardless of the chart window. The indirect average is Exalted per Chaos
times Chaos per Divine. For the order estimate, round up the Chaos needed,
then round up its Exalted cost. Round the direct cost up once. Savings use
the more expensive whole-orb order as the denominator. Gold uses the fee
table in `exchange/roundTrip.js` and stays separate. Missing, stale or thin
legs suppress the comparison, as does insufficient Chaos volume for one
Divine. Completed trades provide no guarantee of a fill at these prices.

`src/shared/data/rateTrend.js` measures units spent per target unit. Windows
up to 12h use 24h confirmation. Longer windows use 6h. Both moves must reach
2% in the same direction and the preceding quote must also be at least 2%
from the longer baseline in that direction. Rising costs suggest a partial
conversion. Falling costs suggest waiting. The heuristic assumes momentum
and makes no forecast of returns. Both windows require an endpoint within
33 minutes and 75% hourly coverage. Gaps above 3.5h, a last interval above
1.65h, stale data or a quote older than 3h suppress advice. The chart breaks
at intervals over 1.65h.

Both overviews use `src/shared/ui/SpotlightBoard.jsx` and
`spotlightRotation.js` for presentation and rotation only. Three categories stay
featured while the queue exposes each remaining category's top three. Every
seven seconds one unpinned slot takes the next queued category; pins survive
rotation. Selecting a ranked row changes the headline and pauses rotation.
Hover, keyboard focus, hidden documents and an off-screen board suspend the
timer. Reduced-motion users start paused. Manual promotion is available through
Next and the queue; pinning all featured panels stops promotion. Layout and
selection reset when changing league. Game-specific ranking, formatting and
navigation remain in the game's overview folder. Panel list text is 14px and
evidence text is 13.5px; compact vertical spacing retains the existing three-column
layout and minimum panel dimensions.

`src/games/poe1/features/overview/Overview.jsx` reads validated generated
snapshots and reuses the boss, gem and Delve calculation modules with saved
settings. Its categories are mechanic movement, boss net, gem profit per hour
per socket, Catalyst/Astrolabe movement, experimental Delve opportunity and
saved setup cost. `overviewTrends.js` selects sign-filtered movement shortlists;
levels use the highest three finite values, including negative boss net.
Thin gem markets are excluded. Missing drop quotes, experimental models and
unknown history remain visible. Saved setups rank by current cost, not profit.
The hourly PoE 1 collector reads the current challenge and its Hardcore
counterpart from poe.ninja, using index-state to fill missing listings for
that pair, Standard or Hardcore. The challenge pair comes first for the
league selector and optional history backfill. All four get hourly prices.
Code-only deployments keep the published order ahead of local recovery seeds.
At rollover a completed snapshot listed as previous keeps its original quotes
and timelines. If the archive list lags, an unlisted prior pair moves to
previous after both new markets refresh. A complete archive sets `stale` to
`false` so merging a pre-rollover index cannot restore an old failure flag.
Hourly freshness counts only current leagues. Publication fails if none are
current or all current leagues are stale. Price, history and source checks
still cover archived files. Local runs without a Pages URL read saved
histories before appending observations.

Covens, Covens of Umbra and Umbra use Threads. A dated challenge uses its
launch date. An undated challenge in the live list uses Threads, while an
archive requires evidence from its name, date or existing empty scarab file.
Permanent leagues probe legacy scarabs every hour. If none are available,
the scarab snapshot still carries the observed Divine rate and its history,
with no invented item prices. Publication requires a valid rate and the usual
price coverage checks.
The app keeps legacy scarab tools in older leagues and Boss EV available in all
leagues. Threads-era Boss EV and its overview rankings explicitly flag unverified
3.30 encounter/drop assumptions; rates, costs and timing remain editable. Older league history and saved setups stay available. Threads
and Fates market mapping, and revised encounter rates, require verified feed
data and patch details.

The movement window and rising/falling controls share a compact toolbar above
the PoE 1 heading and apply to price-movement lists. Sources sit directly below
the heading, with the rotation controls and cards following without spacer rows.
The assumptions disclosure links to the first missing boss quote.

The experimental **Mechanic value** tab reads the selected league's broad
price snapshot. Its tracked reward baskets are curated locally; the turnover
view sums only completed GGG trades from the snapshot's common digest hour and
shows how many tracked items contribute. This measures demand and supply in the
exchange, not farming yield. A player can save one sample per mechanic and
league in local storage. The sample view revalues the recorded counts using the
snapshot, subtracts total costs, then divides by runs or elapsed time. Empty
inputs and missing or carried quotes for positive counts suppress ranking.
Explicit zero counts do not require quotes. Older snapshots are labelled.
No drop rates are inferred from trades, and the baskets are not patch drop tables.

Popular farms displays all ten mechanic Threads and their current prices by
default, highest current Chaos price first, with unquoted items last. Falling,
flat and unmeasured prices stay visible; rising/falling filters retain price order.
Each row renders a compact Recharts timeline from `threads-selfhistory.json` on the
selected 1h–48h axis ending at the latest stored observation. The boundary can
include the nearest preceding snapshot within 15 minutes to allow hourly drift.
Timestamps determine horizontal positions; absent prices and gaps over 2h15m
break lines. Missing intervals are shaded and inspect as unavailable prices.
Hover/touch cursors snap to real observations, with time and Chaos-price tooltips;
arrow keys inspect those observations through the chart's accessibility layer. A graph
button opens one larger chart with readable axes, observation count and range.
Both chart sizes follow the selected timeframe; a single observed price remains
a dot with no inferred trend. Empty windows show an unavailable-history label.

Kingsmarch owns six reviewed shipping pools under
`features/kingsmarch/ports.js`: Ngakanu/STR tattoos (21), Te Onui/DEX tattoos
(15), Moti Aro/INT tattoos (17), Riben Fell/DEX runegrafts (11), Pondium/INT
runegrafts (13) and Kalguur/STR runegrafts (13). The three shared runegrafts
appear in each Kalguuran port; the union contains 53 tattoos and 31 runegrafts.
The catalogue follows the PoE Wiki's eligible shipment items, reviewed
2026-11-22, and excludes drop-disabled tattoos and equipment.

Port means divide the sum of usable item prices by the priced item count.
Missing, non-positive and carried quotes do not become zero. Partial means
remain labelled and rank below complete pools; median prices provide context
for rare-item outliers. No probabilities, shipment quantities or profit are
inferred. Historical port means require every pool member at that timestamp,
so changing coverage cannot masquerade as price movement.

The tattoo/runegraft entries in `catalogue/categories.js` use the existing
hourly family pipeline, raw self-history, provenance and recovery rules.
Kingsmarch uses the fresher of its dedicated family and broad price snapshots.
The initial Covens family snapshots retain the broad snapshot's original
timestamp, selected quotes and source labels; their raw histories recover 45 actual snapshots
from retained PoE 1 artifacts (2026-11-20 00:34 UTC to 2026-11-21 23:13 UTC).
Only the new family files are seeded; existing history is not rewritten.
The graph selection and gap rules live in `pricing/marketTimeline.js`.
The Threads family uses existing
Fragment quotes for mechanic Threads, Currency quotes for Frayed Thread,
and the shared hourly history pipeline. Only matching observed
windows count toward a gain; upstream sparklines do not substitute for missing
history. The name matcher excludes unrelated items such as Thread of Hope and
can be checked against feed identities after launch. A legacy checkbox opens
the Scarab view for older leagues without mixing the two price histories.
Strat Watcher owns
the searchable five-scarab-plus-Astrolabe editor and caps its collection at ten.
`src/games/poe1/features/strategies/farmStrategy.js` migrates the old
`vaal-street.farmingStrategy.v1` record
into `vaal-street.farmingStrategies.v2`, sanitises unique strategy ids and
calculates weighted nominal and divine-adjusted movement from the same live
scarab and Astrolabe rows.

Opening a saved strategy draws the shared `PriceChart` from the sum of its
items' histories. `src/games/poe1/features/strategies/stratHistory.js` does the
combining and holds the two
rules that keep the sum honest: an item with no history is dropped and named
rather than back-filled with its current price, and the plotted window is the
overlap of the items that do have history — from the latest first day to the
earliest last day — because a total that silently loses a scarab halfway back
reads as a price crash. Inside that window an item with no sample on the exact
day contributes its nearest one, since sources are sampled hourly at slightly
different minutes. Duplicate scarabs are summed once per slot, matching how
`computeFarmStrategy` prices them.

Scarab histories are fetched lazily for whatever is on screen — the open
mechanic panel or the open strategy — through one effect, so a strategy reusing
an already-charted scarab costs no extra request. The Astrolabe only joins the
line when its snapshot's `historyAxis` matches the scarab snapshot's: the two
files are day-aligned independently, so day 3 in one is not necessarily day 3 in
the other. When they disagree, the graph is scarabs-only and says so. TTK profiles stay inside Boss profit and Delve sample
profiles stay inside the Delve Assumptions panel. Boss summaries and price gaps
carry a boss id through `src/games/poe1/Poe1App.jsx`, so
their links open the relevant boss instead of the first boss in the list.

The Delve toolbar also owns a collapsible money guide. Its route priorities,
sulphite loop and historical sample are static, timestamped observations from
Duddybrainzz's 3.28 deep-Delve video. They are presentation-only: the guide does
not alter price resolution, depth curves, samples or EV. Historical profit is
explicitly labelled and remains separate from current generated snapshots. The
guide control sits beside Assumptions so both explanatory panels share one place.

## Delve estimation boundary

The six biome-exclusive fossil encounters share PoEDB tier 4 and encounter
weight 100. `src/games/poe1/features/delve/delve.js` calculates Depth EV for
one fossil node outside Smuggler's Stashes:
the community special-node chance times the live target-node value, plus the
remaining generic-node share. Opportunity is biome share times median Depth EV,
normalised to 0–100. City boss EV is calculated separately and never enters the
fossil ranking. Biome targets default to Depth EV. The Bosses view promotes
`boss chance × current drop-table EV` as the boss-loot value of an eligible city
node; it does not include normal city rewards or imply a guaranteed payout.

The assumptions panel labels the working community curves. Special-node
replacement rises linearly from each encounter's minimum depth to 90% at depth
1500. Boss-within-city chance rises linearly from each boss's minimum depth to
15% at depth 600. City biome shares still use the exact current PoEDB
effect-depth ramps (63/135/200). The constants live together in
`COMMUNITY_DEPTH_GUIDE` so official or stronger sampled curves can replace them
without changing the pricing model. Unpublished Delve boss item drop rates use
an unrelated editable, visibly marked 3% default.

Delve boss distributions use one guaranteed roll from each boss's measured
unique pool. Cards and fragments remain independent rolls. The older 3.25
sample supplies the published shares; current drops without a published sample,
such as Zorath's Eye, remain visibly preliminary and editable. Kurgal drops
Zorath's Eye of the Inevitable at the requested 50% preliminary rate — the other
three Eye variants come from unrelated content and are not in this table, so the
line prices that one item rather than an average. Exchange-backed boss drops use the
same GGG-first resolver as the main Boss profit tab.

A named node drops its own fossil and nothing else, so a biome panel lists that
one fossil rather than the biome's wider pool — that pool feeds the stash and
wall cards now, not the biome. `computeBiome` still returns it, because it is
still what the biome drops and the `openWalls` filter applies to it, but no
displayed value reads it: `depthAdjustedFound` keys off the target and the stash.

A fossil node is either the biome's special node or a Smuggler's Stash. There is
no third "generic fossil node": loose fossils drop as ordinary loot from any
node, which is not something you can steer towards. Depth EV is therefore
`specialChance × target + (1 − specialChance) × stash`, and the stash's share of
fossil nodes is the complement of the special-node curve — about 84% at depth
300, falling to 10% at the 1500 cap. `computeBiomes` exposes it as
`stash.share`, weighted by biome share because each biome's curve keys off its
own unlock depth.

Two cluster nodes sit outside the biome model and share one shape in
`src/games/poe1/features/delve/delve.js`: both draw on a mine-wide pool and hand over a cluster rather
than a single fossil. Low is the smallest cluster at the cheapest priced
outcome, high the largest at the dearest, median the mean cluster at the median
outcome — no distribution between the fossils is claimed, because none is
published. `clusterValueSeries` gives either one a price history from the pool
median, so both open the same panel a biome does, chart included.

`computeWalls` covers fractured walls. Its pool is exactly the fossils flagged
`wall` — the five a wall can hand over — which makes it the complement of the
stash pool: walls (5), stash (14) and the six biome targets partition all 25
fossils with no overlap, and a test asserts that. A wall is not a fossil node; it turns up in
the darkness on the way to one, so its 15% share
(`COMMUNITY_DEPTH_GUIDE.fracturedWall`) is per node travelled to and sits
outside the special/stash split rather than competing with it. That is a third
denominator in the Opportunity score, which is why that score stays relative.
The 4–6 drop count is a preliminary working figure.

`computeStash` models the stash itself, separately from any biome. Its pool is
every fossil that is neither one of the six biome-exclusive targets nor
reachable only behind a fractured wall — 15 fossils. The wiki says a stash chest
drops any fossil "regardless of biome", which lifts the biome restriction but
not the node restriction the same table states per fossil, and neither the
special nodes nor the walls are things a stash chest bypasses. Both exclusions
are unconditional, so unlike the biome pools this one does not move with
`openWalls`. Values come from low/median/high priced-pool outcomes rather than
assuming equal fossil probabilities.

Fractured walls are a property of the biome, not the fossil. The wiki marks
Fundamental as wall-locked in Magma Fissure and "Anywhere" in Sulphur Vents, so
each biome carries its own `walls` list and `wallIn` records where a fossil is
locked away — that is what the `openWalls` toggle filters, per biome. The
derived `wall` flag answers the coarser question the pools ask, "can a wall hand
you this at all", so it is true for any fossil with a wall entry anywhere.
Fundamental therefore belongs to the Fractured Walls pool even though Sulphur
Vents also drops it loose. It also carries a count range — 4 to 10 fossils by default — since a stash
drops a cluster: low is the smallest cluster at the cheapest pool outcome, high
the largest at the dearest, median the mean cluster at the median outcome. It
It renders as a card inside the Biome targets grid, sorted with the biomes
rather than pinned to the end, and follows the same view switcher: target value
and Depth EV both show the median stash, because depth changes which biome you
are in rather than what a stash holds, and My pace multiplies by the profile's
observed stashes per hour. Opportunity scores it as `stash share × median
stash`, normalised against the same leader as the biomes, so it can top the
grid at shallow depth and still hold a score at the 1500 cap where one fossil
node in ten is a stash. The two shares have different denominators — a biome's
is share of the mine, a stash's is share of fossil nodes — which is why
Opportunity stays a relative routing score rather than currency. The card opens
the same way a biome card does, into a panel listing the 15 pool fossils with
live prices and the cheapest/median/dearest cluster scenarios. A sample profile
with logged stashes replaces both ends of the range with its own measured
average, because a measurement is a point estimate rather than a spread.

The active Delve sample profile supplies per-encounter quantities. Its stored
observation keys remain `cacheNodes` and `cacheFossils`: they are persisted in
`sl.delve.sampleProfiles.v1`, so renaming them would discard logged samples.
Only the labels say Stash. A custom profile gets a
personal hourly projection when it contains elapsed minutes; a timed route with
zero recorded encounters remains valid zero-rate evidence. Profiles and active selection use the versioned
`sl.delve.sampleProfiles.v1` and `sl.delve.activeSampleProfile.v1` localStorage
keys; global Delve settings keep depth, wall preference and price/boss overrides.

A broad-price coverage collapse or failed broad-price refresh restores the whole
affected PoE 1 league from the validated pre-run directory, removes partial files,
and marks the manifest entry stale. Other leagues may publish fresh data. The
global schema, coverage and history gates still validate the assembled dataset.


PoE 1 supplements the lagging RePoE dictionary with the ten Thread paths and
three new Astrolabe paths verified against GGG's exchange and trade catalogue
on 2026-11-14. `scripts/poe1/threadMetadata.mjs` records this reviewed fallback;
upstream entries always take precedence. Its own hashed source record keeps
the RePoE response hash truthful. The fallback also enriches listing rows when
the completed-trade digest is unavailable, retaining weaker name identity for
those rows. Generic category snapshots fill missing names from poe.watch even
when poe.ninja returned a partial result, and credit each selected source.

For Threads-era Uber Atziri, entry is labelled Build Incursion Temple and requires
one priced Royal Visage. The provisional full-cycle throughput is 1–2 entries
per hour, with 1.5 used for the headline unless the player sets a rate in that
range. This overrides combat-only timing, including saved fast TTK presets.
The calculator shows the hourly range and explains normal Apex access versus
Uber Cradle of Sacrifice requirements on hover and in an expandable disclosure.
Additional Temple-building costs and changed 3.30 drops remain unmodelled.
Archived leagues retain their original Mortal Fragment entry.

