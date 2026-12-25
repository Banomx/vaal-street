/* Regression test for PoE 2 reuse mode and failure behaviour.

   Push events build with DATA_MODE=reuse. Reuse used to overwrite each league's
   timeline with whatever the live site held, so the deploy that shipped a
   checked-in recovery seed was also the deploy that destroyed it — and after a
   repository move the seed is the only surviving copy, because the previous
   Pages site goes with the old repository.

   The other half is exit codes. A snapshot that cannot be built must fail the
   workflow: GitHub Pages keeps the last successful deployment when a run fails,
   so exiting non-zero leaves a healthy site up, while exiting 0 on a half-built
   tree replaces it with the damage.

   Run: node scripts/tests/poe2/test-reuse.mjs
*/

import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

let fails = 0;
const ok = (condition, message) => { if (!condition) { fails++; console.log("FAIL:", message); } };

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const OUT_DIR = await mkdtemp(path.join(tmpdir(), "vs-poe2-reuse-"));
const PAGES = "https://pages.test/base";
const J = (o) => new Response(JSON.stringify(o), { status: 200, headers: { "content-type": "application/json" } });
const NOPE = () => new Response("gone", { status: 404 });

const NOW = Date.now();
const ago = (hours) => new Date(NOW - hours * 3600e3).toISOString();

/* The checked-in seed: ten hours of Runes of Aldur, and a Standard league the
   deployment has already lost. */
const seedTimestamps = [];
for (let h = 12; h >= 3; h -= 1) seedTimestamps.push(ago(h));
const seedHistory = {
  schemaVersion: 1,
  generatedAt: seedTimestamps.at(-1),
  league: "Runes of Aldur",
  retention: { hourlyHours: 168, maxDays: 430 },
  timestamps: seedTimestamps,
  divineExalted: seedTimestamps.map((_, i) => 400 + i),
  series: { "Chaos Orb": seedTimestamps.map((_, i) => 10 + i) },
};

await mkdir(path.join(OUT_DIR, "runes-of-aldur"), { recursive: true });
await mkdir(path.join(OUT_DIR, "standard"), { recursive: true });
await writeFile(path.join(OUT_DIR, "runes-of-aldur", "price-history.json"), JSON.stringify(seedHistory));
await writeFile(path.join(OUT_DIR, "runes-of-aldur", "prices.json"), JSON.stringify({
  schemaVersion: 1, generatedAt: ago(3), league: "Runes of Aldur", divineExalted: 409, prices: { "Chaos Orb": { exalted: 19 } },
}));
await writeFile(path.join(OUT_DIR, "standard", "prices.json"), JSON.stringify({
  schemaVersion: 1, generatedAt: ago(30), league: "Standard", divineExalted: 278, prices: { "Chaos Orb": { exalted: 7 } },
}));
await writeFile(path.join(OUT_DIR, "index.json"), JSON.stringify({
  schemaVersion: 1,
  generatedAt: ago(3),
  leagues: [
    { name: "Runes of Aldur", slug: "runes-of-aldur", group: "current" },
    { name: "Standard", slug: "standard", group: "permanent" },
  ],
}));

// A retained league priced during a digest outage. Its actual quotes are
// usable even though none of the identities could be resolved at the time.
const catalogue = Object.fromEntries(Array.from({ length: 24 }, (_, i) =>
  [`Metadata/Items/Currency/Test${i}`, { name: i ? `Orb ${i}` : "Chaos Orb", item_class: "StackableCurrency" }]));
const hcQuotes = Object.fromEntries([...Object.values(catalogue).map((item) => item.name), "Mystery"].map((name, i) =>
  [name, { source: "PoE2Scout", itemId: 100 + i, exalted: 5 + i, observedAt: ago(30) }]));
const hardcore = {
  schemaVersion: 2, league: "Hardcore", generatedAt: ago(30), divineExalted: 278, priceSource: "PoE2Scout",
  prices: hcQuotes, sourcePrices: { poe2Scout: hcQuotes },
  sources: [{ id: "poe2scout.items", endpointFamily: "scout", url: "https://scout.test", requestedAt: ago(30), ok: true }],
  metadataCoverage: { total: 25, byName: 0, byPath: 0, ambiguous: 0, unmatched: 25 },
};
process.env.REPOE_POE2_ITEMS_URL = "https://repoe.test/base_items.json";
let dictionaryReads = 0;

/* Runes of Aldur has only one deployed history point. */
const deployedHistory = {
  schemaVersion: 1,
  generatedAt: ago(1),
  league: "Runes of Aldur",
  timestamps: [ago(1)],
  divineExalted: [500],
  series: { "Chaos Orb": [25] },
};

globalThis.fetch = async (url) => {
  const u = new URL(String(url));
  if (u.hostname === "repoe.test") { dictionaryReads++; return J(catalogue); }
  if (u.origin !== "https://pages.test") return NOPE();
  const file = u.pathname.replace("/base/data/poe2/", "");
  if (file === "index.json") return J({ schemaVersion: 1, generatedAt: ago(1), leagues: [
    { name: "Runes of Aldur", slug: "runes-of-aldur", group: "current" },
    { name: "Hardcore", slug: "hardcore", group: "current" },
  ] });
  if (file === "hardcore/prices.json") return J(hardcore);
  if (file === "runes-of-aldur/prices.json") {
    /* What the live site actually holds: rows written by an older generator
       that the current gates reject. Reuse can only carry them, so unless they
       are cleaned on the way in the run can never publish again. */
    return J({
      schemaVersion: 1, generatedAt: ago(1), league: "Runes of Aldur", divineExalted: 500,
      prices: { "Chaos Orb": { exalted: 25 }, INCOMPLETE: { exalted: 4 }, "Ghosted Rune": { exalted: 0 } },
    });
  }
  if (file === "runes-of-aldur/price-history.json") return J(deployedHistory);
  return NOPE();
};

process.env.DATA_OUT = OUT_DIR;
process.env.PAGES_BASE_URL = PAGES;
process.env.DATA_MODE = "reuse";
await import("../../poe2/fetch-data.mjs");

await (async () => {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const index = JSON.parse(await readFile(path.join(OUT_DIR, "index.json"), "utf8"));
    if (Date.parse(index.generatedAt) > NOW) return;
    if (Date.now() > deadline) throw new Error("reuse did not finish within 60s");
    await new Promise((r) => setTimeout(r, 100));
  }
})();

const read = async (...parts) => JSON.parse(await readFile(path.join(OUT_DIR, ...parts), "utf8"));
const history = await read("runes-of-aldur", "price-history.json");
const index = await read("index.json");
for (const league of index.leagues) {
  for (const file of Object.values(league.files || {})) {
    ok(!!await read(league.slug, file), `manifest entry ${league.slug}/${file} exists and contains JSON`);
  }
}
ok(index.leagues.every((league) => !league.files.exchangeMarkets && !league.files.exchangeHistory),
  "leagues with no completed pairs do not advertise absent exchange files");

ok(history.timestamps.length === seedTimestamps.length + 1,
  `reuse publishes the union, expected ${seedTimestamps.length + 1} points, got ${history.timestamps.length}`);
ok(seedTimestamps.every((t) => history.timestamps.includes(t)),
  "a one-point deployment cannot overwrite a richer local timeline");
ok(history.timestamps.includes(ago(1)), "the deployment's newer point is kept too");
ok(history.timestamps.every((t, i) => i === 0 || Date.parse(t) >= Date.parse(history.timestamps[i - 1])),
  "merged timestamps stay ordered");
ok(history.series["Chaos Orb"].length === history.timestamps.length,
  "every series stays aligned with the timestamp axis after merging");
ok(history.series["Chaos Orb"].at(-1) === 25, "the newest deployed value survives the merge");

/* The carried price file is cleaned, not published and not refused. */
const reusedPrices = (await read("runes-of-aldur", "prices.json")).prices;
ok(reusedPrices["Chaos Orb"].exalted === 25, "a real carried price is untouched");
ok(reusedPrices.INCOMPLETE === undefined, "a placeholder row carried from the deployment is dropped");
ok(reusedPrices["Ghosted Rune"] === undefined, "and so is a row quoted at zero — absent is unknown, zero is free");

ok((await read("runes-of-aldur", "prices.json")).prices["Chaos Orb"].exalted === 25,
  "current prices come from the deployment, which is newer than the seed");
ok(index.leagues.find((l) => l.slug === "standard"),
  "a league missing from the deployed index but present locally is kept");
ok((await read("standard", "prices.json")).prices["Chaos Orb"].exalted === 7,
  "that league keeps its checked-in snapshot");
ok(index.leagues.every((l) => l.files?.priceHistory === "price-history.json"),
  "every league advertises its file map so the browser can follow it");
ok(index.schemaVersion === 1, "the index states the schema it was written against");
ok(index.leagues.find((l) => l.slug === "hardcore")?.group === "permanent", "reuse corrects the old Hardcore grouping");

const checkHardcore = async () => {
  const snapshot = await read("hardcore", "prices.json");
  const quote = snapshot.prices["Chaos Orb"];
  ok(snapshot.metadataCoverage.byName === 24 && snapshot.metadataCoverage.unmatchedNames?.[0] === "Mystery",
    "coverage reports the recovered names and keeps the genuine unknown");
  ok(snapshot.generatedAt === hardcore.generatedAt && quote.observedAt === ago(30) && quote.exalted === 5 && quote.itemId === 100,
    "identity repair preserves timestamps, original price and source ID");
  ok(quote.identityConfidence === "name" && snapshot.sourcePrices.poe2Scout["Chaos Orb"].metadataPath === "Metadata/Items/Currency/Test0",
    "selected and per-source prices are identified without upgrading name matches to direct paths");
  ok(snapshot.sources.length === 2 && snapshot.sources[1].hash && snapshot.sources[1].endpointFamily === "repoe",
    "repair keeps original source evidence and adds the dictionary hash once");
  ok(!(await read("quality.json")).checks.some((check) => check.code === "metadata-unresolved"),
    "recovered coverage clears the quality warning");
};
ok(dictionaryReads === 1, "reuse fetches a single dictionary for the missing identities");
await checkHardcore();

/* A failed fetch must not be laundered into a success by the presence of an old
   local index. Run the real entry point with the network removed. */
const { code } = await new Promise((resolve) => {
  execFile(process.execPath, [
    "--input-type=module",
    "-e", "globalThis.fetch = async () => { throw new Error('network down'); }; await import(process.env.POE2_ENTRY);",
  ], {
    cwd: ROOT,
    env: { ...process.env, POE2_ENTRY: pathToFileURL(path.join(ROOT, "scripts", "poe2", "fetch-data.mjs")).href, DATA_OUT: OUT_DIR, DATA_MODE: "fetch" },
  }, (error) => resolve({ code: error?.code ?? 0 }));
});
ok(code === 1, `a fetch that cannot reach any source must exit non-zero even with a local index present, got ${code}`);

/* Exercise hourly repair independently from code-only reuse. */
await writeFile(path.join(OUT_DIR, "hardcore", "prices.json"), JSON.stringify(hardcore));
const beforeRetained = await readFile(path.join(OUT_DIR, "runes-of-aldur", "price-history.json"), "utf8");
const beforeRetainedPrices = await readFile(path.join(OUT_DIR, "runes-of-aldur", "prices.json"), "utf8");
await mkdir(path.join(OUT_DIR, "forbidden-rites"), { recursive: true });
await writeFile(path.join(OUT_DIR, "forbidden-rites", "prices.json"), JSON.stringify({ schemaVersion: 1, generatedAt: ago(1), league: "Forbidden Rites", divineExalted: 400, prices: { "Chaos Orb": { exalted: 10 } } }));
await writeFile(path.join(OUT_DIR, "forbidden-rites", "price-history.json"), JSON.stringify({ ...deployedHistory, league: "Forbidden Rites" }));
await writeFile(path.join(OUT_DIR, "index.json"), JSON.stringify({ ...index, leagues: [{ name: "Forbidden Rites", slug: "forbidden-rites", group: "current", files: { prices: "prices.json", priceHistory: "price-history.json" } }, ...index.leagues] }));
const freshScript = `
  const hc = process.env.HC_FEED;
  const season = process.env.TEST_SEASON;
  const catalogue = ${JSON.stringify(catalogue)};
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    const json = (value) => new Response(JSON.stringify(value), { status: 200 });
    if (u.hostname === 'repoe.test') return json(catalogue);
    if (u.hostname === 'web.poecdn.com' && u.pathname.startsWith('/api/endgame-castles/')) {
      const hardcore = decodeURIComponent(u.pathname).endsWith('/HC ' + season);
      return json({ meta: { last_update: new Date().toISOString() }, data: [{
        index: 0, block_x: 1, block_y: -2, faction: hardcore ? 'Karui' : 'Maraketh',
        relative_strength: 1, commanders: 0, flags: {}, adjacent_castle_indices: [],
      }] });
    }
    if (u.hostname === 'poe.ninja' && u.pathname.endsWith('/leagues')) {
      return json(['HC Early Access', 'HC Forbidden Rites', season, 'Standard', 'HC ' + season,
        ...(hc === 'absent' ? [] : ['Hardcore'])]);
    }
    if (u.hostname === 'poe.ninja' && u.pathname.includes('/exchange/')) {
      const league = u.searchParams.get('league');
      const items = Object.values(catalogue).map(({ name }, i) => ({ name, id: String(i) }));
      const seasonalHC = league === 'HC ' + season;
      if (seasonalHC && process.env.WAITING_FOR_QUOTES === 'yes') return json({ lines: [] });
      const primaryValue = seasonalHC ? .2 : league === 'Hardcore' ? .075 : league === 'Standard' ? .05 : .1;
      const count = league === 'Hardcore' && hc === 'healthy' ? items.length : 1;
      return json({ core: { primary: 'divine', rates: { exalted: 400 } }, items,
        lines: items.slice(0, count).map(({ id }) => ({ id, primaryValue, count: 10 })) });
    }
    if (u.hostname === 'poe.ninja') return json({ lines: [] });
    return new Response('unavailable', { status: 404 });
  };
  await import(process.env.POE2_ENTRY);
`;
const refresh = (hc, season = "Forbidden Rites", waiting = false) => promisify(execFile)(process.execPath, ["--input-type=module", "-e", freshScript], {
  cwd: ROOT, env: { ...process.env, POE2_ENTRY: pathToFileURL(path.join(ROOT, "scripts", "poe2", "fetch-data.mjs")).href,
    DATA_OUT: OUT_DIR, DATA_MODE: "fetch", PAGES_BASE_URL: "", GITHUB_REPOSITORY: "", POE2_LEAGUE_LIMIT: "",
    HC_FEED: hc, TEST_SEASON: season, WAITING_FOR_QUOTES: waiting ? "yes" : "no" },
});
await refresh("absent");
const refreshedIndex = await read('index.json');
ok(refreshedIndex.leagues.length === 5 && new Set(refreshedIndex.leagues.map((l) => l.slug)).size === 5, 'active and retained leagues appear exactly once');
await checkHardcore();
const standard = await read("standard", "prices.json");
ok(standard.prices["Chaos Orb"].identityConfidence === "name" && standard.metadataCoverage.byName === 1,
  "fresh poe.ninja prices keep their identities during a GGG digest outage");
ok(standard.sources.some((source) => source.endpointFamily === "repoe" && source.ok)
  && !standard.sources.some((source) => source.endpointFamily === "ggg" && source.ok),
  "only the dictionary gets credit when the digest is unavailable");
ok(await readFile(path.join(OUT_DIR, 'runes-of-aldur', 'price-history.json'), 'utf8') === beforeRetained, 'retained league history is byte-for-byte unchanged');
ok(await readFile(path.join(OUT_DIR, 'runes-of-aldur', 'prices.json'), 'utf8') === beforeRetainedPrices, 'retained league quote and timestamp are unchanged');
ok((await read('forbidden-rites', 'prices.json')).prices['Chaos Orb'].exalted === 40, 'active challenge league gets its fresh quote');
ok((await read('standard', 'prices.json')).prices['Chaos Orb'].exalted === 20, 'Standard gets its own fresh quote');

await refresh("healthy");
const live = await read("hardcore", "prices.json");
const liveHistory = await read("hardcore", "price-history.json");
const active = (await read("index.json")).leagues;
ok(active.length === 5 && active.find((l) => l.slug === "hardcore")?.group === "permanent"
  && active.find((l) => l.slug === "hc-forbidden-rites")?.group === "current",
  "hourly collection keeps the two Hardcore leagues distinct");
const seasonal = await read("hc-forbidden-rites", "prices.json");
ok(seasonal.prices["Chaos Orb"].exalted === 80 && (await read("hc-forbidden-rites", "price-history.json")).timestamps.length === 2,
  "the HC challenge gets its own quotes and accumulates hourly observations");
ok(live.prices["Chaos Orb"].exalted === 30 && live.prices["Chaos Orb"].identityConfidence === "name",
  "Hardcore has its own quote and dictionary metadata even without a GGG digest");
ok(Date.parse(live.generatedAt) > Date.parse(hardcore.generatedAt) && liveHistory.timestamps.at(-1) === live.generatedAt
  && liveHistory.series["Chaos Orb"].join(",") === "5,30", "fresh Hardcore quotes extend the previous history");
const standardTime = (await read("standard", "prices.json")).generatedAt;
await refresh("partial");
ok((await read("hardcore", "prices.json")).generatedAt === live.generatedAt
  && (await read("hardcore", "price-history.json")).timestamps.length === liveHistory.timestamps.length,
  "a collapsed Hardcore feed keeps its last quote and adds no false history point");
ok((await read("quality.json")).checks.some((c) => c.code === "stale-leagues" && c.detail?.[0] === "Hardcore"),
  "a failed Hardcore refresh is visible to Hardcore players");
ok(Date.parse((await read("standard", "prices.json")).generatedAt) > Date.parse(standardTime),
  "a partial Hardcore feed cannot block Standard updates");

const oldHC = await read("hc-forbidden-rites", "price-history.json");
const beforeLaunch = (await read("hardcore", "prices.json")).generatedAt;
await refresh("healthy", "Next Season", true);
const launch = (await read("index.json")).leagues;
ok(!launch.some((l) => l.slug === "hc-next-season") && launch.some((l) => l.slug === "next-season"),
  "a new HC season with no prices waits for its first usable quote without blocking softcore");
ok(Date.parse((await read("hardcore", "prices.json")).generatedAt) > Date.parse(beforeLaunch),
  "permanent Hardcore continues refreshing while seasonal HC has no quotes");
await refresh("healthy", "Next Season");
const rolled = (await read("index.json")).leagues;
ok(rolled.some((l) => l.slug === "hc-next-season" && l.group === "current")
  && rolled.some((l) => l.slug === "hc-forbidden-rites" && l.group === "previous")
  && !rolled.some((l) => l.slug === "hc-early-access"), "the matching HC league replaces the previous season automatically");
ok(JSON.stringify(await read("hc-forbidden-rites", "price-history.json")) === JSON.stringify(oldHC),
  "the old HC timeline stays untouched across rollover");
const newHC = await read("hc-next-season", "price-history.json");
ok(newHC.timestamps.length === 1 && newHC.series["Chaos Orb"][0] === 80,
  "the new season starts a separate timeline at its first real quote");

await refresh("healthy", "Conquerors of Wraeclast");
const maps = (await read("index.json")).leagues.filter((l) => l.files.castles);
ok(maps.length === 2, "only the two Conquerors leagues publish a map");
for (const l of maps) {
  const map = await read(l.slug, l.files.castles);
  ok(map.league === l.name && map.castles[0].faction === (l.name.startsWith("HC ") ? "Karui" : "Maraketh"),
    "each castle file belongs to its own league");
}

if (fails) { console.log(`${fails} FAILURES`); process.exit(1); }
console.log("PoE 2 reuse and failure handling passed.");
