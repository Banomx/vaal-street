/* Regression test for PoE 1 history recovery.

   The failure this guards against actually happened: the repository moved, the
   new Pages site had no deployment yet, every previous-deployment read 404'd
   silently, and two hours of builds republished a thinned copy of the
   checked-in seed. Eighty-seven hourly points per family and an entire league
   survived only in a downloaded artifact.

   Three rules come out of that:

   1. Reuse mode merges the checked-in recovery seed with the deployment rather
      than replacing it, and the merge can only ever add points.
   2. Restoring raw points rebuilds everything projected from them. A league
      shipping an 83-point raw curve beside a one-point rate line is the bug,
      not a cosmetic mismatch.
   3. A league the deployment no longer serves is kept and marked stale. A
      missing league is far more often one bad response than a retirement, and
      dropping it deletes its accumulated history on the next pass.

   Run: node scripts/tests/poe1/test-recovery.mjs
*/

import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { archivedFamilySnapshot, buildRateHistory, rebuildDerivedHistory } from "../../poe1/history.mjs";

let fails = 0;
const ok = (condition, message) => { if (!condition) { fails++; console.log("FAIL:", message); } };

const NOW = Date.now();
const ago = (hours) => new Date(NOW - hours * 3600e3).toISOString();
const SCARAB = "Divination Scarab of Pilfering";

{
  const self = { points: [
    { t: ago(240 + 24), values: { [SCARAB]: 80 }, rate: 160 },
    { t: ago(240), values: { [SCARAB]: 100, Retired: 5 }, rate: 200 },
  ] };
  const snapshot = { generatedAt: ago(0), divineRate: 999, priceSource: "poe.ninja", items: [
    { id: "pilfering", name: SCARAB, chaosValue: 999, change1: 500, n: 10, staleHours: 1 },
    { name: "Feed-only new item", chaosValue: 10 },
  ] };
  const frozen = archivedFamilySnapshot(snapshot, self);
  ok(frozen.generatedAt === ago(240), "archive date is the observation date, not the fetch date");
  ok(frozen.items[0].chaosValue === 100 && frozen.items[0].divineValue === 0.5, "archived quote and rate refer to the same final point");
  ok(frozen.items[0].change24 === 25 && frozen.items[0].change1 === undefined, "only final comparable windows survive");
  ok(frozen.items[0].n === undefined && frozen.items[0].staleHours === undefined, "fresh-feed liquidity and age do not describe archived quotes");
  ok(frozen.items.some((item) => item.name === "Retired"), "a recorded item survives a later catalogue removal");
  ok(!frozen.items.some((item) => item.name === "Feed-only new item"), "later feed rows do not become invented archived observations");
  ok(snapshot.items[0].chaosValue === 999 && self.points.length === 2, "source snapshots and raw history are untouched");
  const dir = await mkdtemp(path.join(tmpdir(), "vs-archive-"));
  await writeFile(path.join(dir, "scarabs.json"), JSON.stringify({ ...snapshot, historyOrigin: ago(300) }));
  await writeFile(path.join(dir, "scarabs-selfhistory.json"), JSON.stringify(self));
  await rebuildDerivedHistory(dir, ["scarabs"], { archived: true });
  const recovered = JSON.parse(await readFile(path.join(dir, "scarabs.json"), "utf8"));
  ok(recovered.items[0].chaosValue === 100 && recovered.generatedAt === ago(240), "recovery repairs existing archive drift too");
}

/* ---- 1) the derived rebuild, on the shape the checked-in tree actually had ---- */
{
  const dir = await mkdtemp(path.join(tmpdir(), "vs-rebuild-"));
  const points = [];
  for (let h = 96; h >= 1; h -= 1) points.push({ t: ago(h), values: { [SCARAB]: 100 + h }, rate: 200 + h });
  await writeFile(path.join(dir, "scarabs-selfhistory.json"), JSON.stringify({ points }));
  // Exactly what the checked-in Allflame snapshot held: many raw rate points,
  // one emitted rate point, and no stored origin to re-anchor from.
  await writeFile(path.join(dir, "scarabs.json"), JSON.stringify({
    generatedAt: ago(1),
    historyAxis: "days since first snapshot",
    rateHistory: [{ day: 0, rate: 201.24 }],
    rateHistorySource: "self",
    items: [{ name: SCARAB, chaosValue: 101 }],
  }));

  const result = await rebuildDerivedHistory(dir, ["scarabs"]);
  const snapshot = JSON.parse(await readFile(path.join(dir, "scarabs.json"), "utf8"));
  const history = JSON.parse(await readFile(path.join(dir, "scarabs-history.json"), "utf8"));

  ok(result.rebuilt === 1, `one family rebuilt, got ${result.rebuilt}`);
  ok(snapshot.rateHistory.length === points.length,
    `${points.length} rate-bearing raw points must emit ${points.length} rate points, got ${snapshot.rateHistory.length}`);
  ok(snapshot.rateHistory.every((p, i) => i === 0 || p.day >= snapshot.rateHistory[i - 1].day),
    "the rebuilt rate curve is ordered by day");
  ok(snapshot.historyOrigin === points[0].t,
    "the rebuild stores the origin so the axis can be reconstructed next time");
  ok((history[SCARAB] || []).length === points.length,
    `the price curve rebuilds too, got ${(history[SCARAB] || []).length}`);
  ok(snapshot.items?.[0]?.name === SCARAB, "rebuilding derived files leaves the current prices alone");

  // Second pass must be a no-op on the numbers: the stored origin is now used
  // instead of being recomputed, so the axis cannot drift under repeated runs.
  await rebuildDerivedHistory(dir, ["scarabs"]);
  const again = JSON.parse(await readFile(path.join(dir, "scarabs.json"), "utf8"));
  ok(JSON.stringify(again.rateHistory) === JSON.stringify(snapshot.rateHistory),
    "a second rebuild produces an identical curve");
}

/* ---- 2) a raw curve with no rates emits no rate line, rather than a fake one ---- */
{
  const rateless = buildRateHistory({
    self: { points: [{ t: ago(3), values: {} }, { t: ago(2), values: {} }] },
    t0Ms: NOW - 3 * 3600e3,
  });
  ok(rateless.length === 0, "points without a stored rate contribute nothing to the rate curve");
}

/* ---- 3) reuse mode: merge the seed, rebuild, keep the undeployed league ---- */
const OUT_DIR = await mkdtemp(path.join(tmpdir(), "vs-recovery-"));
const PAGES = "https://pages.test/base";
const J = (o) => new Response(JSON.stringify(o), { status: 200, headers: { "content-type": "application/json" } });
const NOPE = () => new Response("gone", { status: 404 });

/* The checked-in tree: a rich Allflame curve, plus a Hardcore league the live
   deployment has already dropped. */
const SEED_POINTS = [];
for (let h = 96; h >= 4; h -= 1) SEED_POINTS.push({ t: ago(h), values: { [SCARAB]: 100 + h }, rate: 200 + h });

await mkdir(path.join(OUT_DIR, "Allflame"), { recursive: true });
await mkdir(path.join(OUT_DIR, "Hardcore"), { recursive: true });
await writeFile(path.join(OUT_DIR, "index.json"), JSON.stringify({
  generatedAt: ago(50),
  leagues: [
    { name: "Hardcore", slug: "Hardcore", group: "current" },
    { name: "Allflame", slug: "Allflame", group: "current" },
  ],
}));
await writeFile(path.join(OUT_DIR, "Allflame", "scarabs-selfhistory.json"), JSON.stringify({ points: SEED_POINTS }));
await writeFile(path.join(OUT_DIR, "Allflame", "prices.json"), JSON.stringify({ generatedAt: ago(50), prices: { [SCARAB]: { c: 101 } } }));
await writeFile(path.join(OUT_DIR, "Allflame", "scarabs.json"), JSON.stringify({
  generatedAt: ago(50), historyAxis: "days since first snapshot", rateHistory: [{ day: 0, rate: 201 }], items: [],
}));
await writeFile(path.join(OUT_DIR, "Hardcore", "prices.json"), JSON.stringify({ generatedAt: ago(120), prices: { [SCARAB]: { c: 55 } } }));
await writeFile(path.join(OUT_DIR, "Hardcore", "scarabs.json"), JSON.stringify({
  generatedAt: ago(120), historyAxis: "days since first snapshot", rateHistory: [], items: [],
}));
await writeFile(path.join(OUT_DIR, "Hardcore", "scarabs-selfhistory.json"), JSON.stringify({
  points: [{ t: ago(122), values: { [SCARAB]: 54 }, rate: 300 }, { t: ago(120), values: { [SCARAB]: 55 }, rate: 301 }],
}));

/* The live deployment: Allflame only, and thinned down to two points — the
   state the broken build left behind. */
const DEPLOYED_POINTS = [
  { t: ago(96), values: { [SCARAB]: 196 }, rate: 296 },   // overlaps the seed
  /* A zero the old generator wrote when two-decimal rounding met an item worth
     a thousandth of a chaos. It is on the live site, reuse can only carry it,
     and the gates reject it — so unless it is cleaned on the way in, every
     future code deploy fails and the deployment freezes for good. */
  { t: ago(1), values: { [SCARAB]: 300, "Rogue's Marker": 0 }, rate: 400 },
];

globalThis.fetch = async (url) => {
  const u = new URL(String(url));
  if (u.origin !== "https://pages.test") return NOPE();
  const file = u.pathname.replace("/base/data/poe1/", "");
  if (file === "index.json") return J({ generatedAt: ago(1), leagues: [{ name: "Allflame", slug: "Allflame", group: "current" }] });
  if (file === "Allflame/scarabs-selfhistory.json") return J({ points: DEPLOYED_POINTS });
  if (file === "Allflame/scarabs.json") {
    return J({ generatedAt: ago(1), historyAxis: "days since first snapshot", rateHistory: [{ day: 0, rate: 400 }], items: [{ name: SCARAB, chaosValue: 300 }] });
  }
  if (file === "Allflame/prices.json") {
    return J({ generatedAt: ago(1), prices: { [SCARAB]: { c: 300 }, "Rogue's Marker": { c: 0, n: 1 }, "Chaos Orb": { c: 1 } } });
  }
  return NOPE();
};

process.env.DATA_OUT = OUT_DIR;
process.env.PAGES_BASE_URL = PAGES;
process.env.DATA_MODE = "reuse";
await import("../../poe1/fetch-data.mjs");

const read = async (...parts) => JSON.parse(await readFile(path.join(OUT_DIR, ...parts), "utf8"));
const self = await read("Allflame", "scarabs-selfhistory.json");
const snapshot = await read("Allflame", "scarabs.json");
const index = await read("index.json");

const seedTimes = new Set(SEED_POINTS.map((p) => p.t));
ok(self.points.length === SEED_POINTS.length + 1,
  `the union keeps every seed point plus the deployment's newer one, got ${self.points.length} of ${SEED_POINTS.length + 1}`);
ok(SEED_POINTS.every((p) => self.points.some((q) => q.t === p.t)),
  "a one-point deployment cannot overwrite a richer checked-in seed");
ok(self.points.find((p) => p.t === ago(96))?.values[SCARAB] === 196,
  "where both hold the same hour the deployed point wins, being the newer authority");
ok(self.points.some((p) => p.t === ago(1) && !seedTimes.has(p.t)),
  "the deployment's newer point is added rather than discarded");
ok(self.points.every((p, i) => i === 0 || p.t >= self.points[i - 1].t), "merged points stay ordered");

ok(snapshot.rateHistory.length === self.points.length,
  `the restored raw curve is projected back into the snapshot: ${snapshot.rateHistory.length} rate points for ${self.points.length} raw points`);
ok(snapshot.items?.[0]?.name === SCARAB, "the deployed current prices are what reuse publishes");
ok(((await read("Allflame", "scarabs-history.json"))[SCARAB] || []).length === self.points.length,
  "the plotted curve is rebuilt from the merged points, not carried over from the deployment");

const hardcore = index.leagues.find((l) => l.slug === "Hardcore");
ok(index.leagues[0].slug === "Allflame", "deployment order wins over the older recovery index on code pushes");
ok(hardcore, "a league the deployment stopped serving is kept, not silently dropped");
ok(hardcore?.stale === true, "and it is marked stale rather than passed off as current");
ok(index.leagues.find((l) => l.slug === "Allflame")?.stale === undefined,
  "a league the deployment does serve is not flagged");
ok((await read("Hardcore", "prices.json")).prices[SCARAB].c === 55,
  "the undeployed league keeps its checked-in snapshot");

/* Carried-forward data is cleaned rather than published or refused. The run
   above had to reach this point at all: a zero price fails a publication gate,
   and reuse mode cannot produce a better number, only carry the one it was
   given. */
const carriedPrices = (await read("Allflame", "prices.json")).prices;
ok(carriedPrices[SCARAB].c === 300, "a real carried price is untouched");
ok(carriedPrices["Chaos Orb"].c === 1, "and so is everything else in the file");
ok(carriedPrices["Rogue's Marker"] === undefined,
  "a zero carried from the deployment is dropped: absent is unknown, zero is a claim that it is free");
const cleanedPoint = self.points.find((p) => p.t === ago(1));
ok(cleanedPoint?.values[SCARAB] === 300, "the point itself survives the cleaning");
ok(cleanedPoint?.values["Rogue's Marker"] === undefined,
  "only the false value is dropped, not the observation that the hour existed");

if (fails) { console.log(`${fails} FAILURES`); process.exit(1); }
console.log("PoE 1 history recovery passed.");
