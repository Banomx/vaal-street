/* Staging, promotion and the publication gates.

   The rule these protect is one the project learned the hard way: a run that
   cannot produce a good dataset must leave the previous one exactly as it was.
   Generating in place makes that impossible, because by the time the run knows
   it is bad it has already overwritten its own fallback.

   Run: node scripts/tests/shared/test-publication.mjs
*/

import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  QualityReport, checkMetadataCoverage, checkSourceRecords, clearAbandonedStages, collapsed,
  contentHash, createStage, isNotFuture, orderedUnique, roundPrice, sourceRecord, writeJsonFile,
} from "../../shared/dataset.mjs";
import { validatePoe1 } from "../../poe1/validate.mjs";
import { validatePoe2 } from "../../poe2/validate.mjs";
import { thinPriceHistory } from "../../poe2/history.mjs";
import { thinExchangeHistory } from "../../poe2/exchange-history.mjs";

const NOW = Date.now();
const ago = (hours) => new Date(NOW - hours * 3600e3).toISOString();
const write = (file, value) => writeJsonFile(file, value);

// Unsupported optional probes stay in provenance. Actual outages still warn.
for (const [status, optional, warns] of [[404, true, false], [410, true, false], [500, true, true], [404, false, true]]) {
  const report = new QualityReport({ game: "poe1" });
  checkSourceRecords(report, "Live/sources.json", [sourceRecord({
    id: "probe", endpointFamily: "legacy", url: "https://example.test/legacy",
    requestedAt: ago(0), ok: false, status, optional,
  })]);
  assert.equal(report.checks.some((check) => check.code === "source-request-failed"), warns,
    `optional=${optional}, HTTP ${status} must be classified correctly`);
}

/* ---- rounding: a price must never become zero ---- */
assert.equal(roundPrice(0), null, "zero is not a price");
assert.equal(roundPrice(-1), null, "a negative number is not a price");
assert.equal(roundPrice(Number.NaN), null);
assert.equal(roundPrice(Infinity), null);
assert.equal(roundPrice(12.3456), 12.35);
assert.ok(roundPrice(0.001) > 0, "a Rogue's Marker at 0.001c stays priced instead of rounding to free");
assert.ok(roundPrice(1e-9) > 0, "even an absurdly cheap item keeps a positive quote");

/* ---- generic value checks ---- */
assert.equal(isNotFuture(ago(1)), true);
assert.equal(isNotFuture(new Date(NOW + 6 * 3600e3).toISOString()), false, "six hours ahead is not clock skew");
assert.deepEqual(orderedUnique([ago(3), ago(2), ago(1)]), []);
assert.equal(orderedUnique([ago(1), ago(3)]).length, 1, "an out-of-order timestamp is reported");
assert.equal(orderedUnique([ago(1), ago(1)]).length, 1, "a duplicate timestamp is reported");
assert.equal(collapsed(12, 4900), true, "4,900 names becoming 12 is a collapse");
assert.equal(collapsed(4700, 4900), false, "ordinary league churn is not");
assert.equal(collapsed(3, 4), false, "a tiny previous sample cannot trigger a collapse");
assert.equal(contentHash({ a: 1 }), contentHash({ a: 1 }), "the hash is stable for equal content");
assert.notEqual(contentHash({ a: 1 }), contentHash({ a: 2 }));

/* ---- source provenance ---- */
const record = sourceRecord({
  id: "poe.ninja", endpointFamily: "exchange", requestedType: "Scarab",
  requestedAt: ago(0.1), observedAt: ago(2), rawRows: 130, accepted: 125, rejected: 5,
  rejectedReasons: { invalid_price: 5 }, skipped: 3, skippedReasons: { unpriced: 3 }, ok: true, status: 200,
});
assert.equal(record.accepted, 125);
assert.equal(record.rejectedReasons.invalid_price, 5);
assert.equal(record.skippedReasons.unpriced, 3);
assert.ok(record.freshnessMinutes >= 119 && record.freshnessMinutes <= 121, "freshness is derived from the observation time");
assert.equal("etag" in record, false, "absent fields are dropped rather than published as null");

const legacyScout = new QualityReport({ game: "poe2" });
checkSourceRecords(legacyScout, "Standard/prices.json", [{
  id: "poe2scout.items", endpointFamily: "scout", url: "https://example.test/scout",
  requestedAt: ago(0), ok: true, rawRows: 1270, accepted: 521, rejected: 749,
  rejectedReasons: { invalid_price: 748, placeholder_name: 1 },
}]);
assert.ok(!legacyScout.checks.some((check) => check.code === "source-rejections"),
  "legacy Scout rows with no Standard price are expected omissions, not a broken source");

const nameResolved = new QualityReport({ game: "poe2" });
checkMetadataCoverage(nameResolved, "Standard/prices.json", {
  total: 525, byPath: 23, byName: 493, ambiguous: 8, unmatched: 1,
});
assert.ok(!nameResolved.checks.some((check) => check.code === "metadata-name-fallback"),
  "high unique-name coverage is not incomplete when ambiguity and unmatched identity stay low");

/* ---- quality report ---- */
const report = new QualityReport({ game: "poe1" });
report.pass("a", "fine");
assert.equal(report.state, "ok");
report.warn("b", "drifting");
assert.equal(report.state, "warning");
report.degrade("c", "incomplete");
assert.equal(report.state, "degraded");
assert.equal(report.publishable, true, "degraded still publishes");
report.fail("d", "broken");
assert.equal(report.state, "failure");
assert.equal(report.publishable, false, "a failure blocks publication");
const manifest = report.toJSON();
assert.equal(manifest.counts.ok, 1);
assert.equal(manifest.checks.every((check) => check.level !== "ok"), true, "the manifest carries what needs acting on");

/* ---- staging: a failed run leaves the published tree untouched ---- */
{
  const root = await mkdtemp(path.join(tmpdir(), "vs-stage-"));
  const final = path.join(root, "poe1");
  await write(path.join(final, "index.json"), { schemaVersion: 1, generatedAt: ago(2), leagues: [{ name: "Live", slug: "Live" }] });
  await write(path.join(final, "Live", "prices.json"), { generatedAt: ago(2), prices: { "Chaos Orb": { c: 1 } } });

  const stage = await createStage(final);
  assert.notEqual(stage.dir, final, "generation happens somewhere else entirely");
  assert.ok((await readdir(stage.dir)).includes("Live"),
    "staging is seeded from the live tree so carry-forward rules keep working");
  await write(path.join(stage.dir, "index.json"), { schemaVersion: 1, generatedAt: ago(0), leagues: [] });
  await stage.discard();

  const survived = JSON.parse(await readFile(path.join(final, "index.json"), "utf8"));
  assert.equal(survived.leagues.length, 1, "discarding staging leaves the published tree exactly as it was");
  assert.equal((await readdir(root)).length, 1, "and removes its own scratch directory");
}

/* ---- staging: promotion replaces the tree atomically ---- */
{
  const root = await mkdtemp(path.join(tmpdir(), "vs-stage-"));
  const final = path.join(root, "poe1");
  await write(path.join(final, "index.json"), { schemaVersion: 1, generatedAt: ago(2), leagues: [{ name: "Old", slug: "Old" }] });
  const stage = await createStage(final, { seed: false });
  await write(path.join(stage.dir, "index.json"), { schemaVersion: 1, generatedAt: ago(0), leagues: [{ name: "New", slug: "New" }] });
  await stage.promote();
  const promoted = JSON.parse(await readFile(path.join(final, "index.json"), "utf8"));
  assert.equal(promoted.leagues[0].name, "New");
  assert.deepEqual(await readdir(root), ["poe1"], "no staging or previous directory is left behind");
}

/* ---- abandoned staging directories are cleaned by the next run ---- */
{
  const root = await mkdtemp(path.join(tmpdir(), "vs-stage-"));
  const final = path.join(root, "poe1");
  await mkdir(final, { recursive: true });
  await mkdir(`${final}.staging-999-1`, { recursive: true });
  await mkdir(path.join(root, "unrelated"), { recursive: true });
  assert.deepEqual(await clearAbandonedStages(final), { removed: 1, recovered: false });
  const left = (await readdir(root)).sort();
  assert.deepEqual(left, ["poe1", "unrelated"], "only this script's own leftovers are removed");
}

/* ---- interrupted promotion restores the previous tree before cleanup ---- */
{
  const root = await mkdtemp(path.join(tmpdir(), "vs-stage-"));
  const final = path.join(root, "poe1");
  const previous = `${final}.previous-999-1`;
  await write(path.join(previous, "index.json"), { schemaVersion: 1, generatedAt: ago(1), leagues: [{ name: "Recovered" }] });
  await mkdir(`${final}.staging-999-2`, { recursive: true });
  const cleanup = await clearAbandonedStages(final);
  assert.deepEqual(cleanup, { removed: 1, recovered: true });
  const recovered = JSON.parse(await readFile(path.join(final, "index.json"), "utf8"));
  assert.equal(recovered.leagues[0].name, "Recovered", "the last good tree is restored after a process dies between renames");
  assert.deepEqual(await readdir(root), ["poe1"], "all scratch directories are removed after recovery");
}

/* ---- PoE 1 gates ---- */
async function poe1Tree(mutate = () => {}) {
  const dir = await mkdtemp(path.join(tmpdir(), "vs-poe1-"));
  const tree = {
    index: { schemaVersion: 1, generatedAt: ago(0), leagues: [{ name: "Allflame", slug: "Allflame", group: "current" }] },
    prices: { schemaVersion: 1, generatedAt: ago(0), divineRate: 200, prices: { "Chaos Orb": { c: 1 }, Scarab: { c: 12.5 } } },
    scarabs: {
      schemaVersion: 1, generatedAt: ago(0), divineRate: 200, priceSource: "poe.ninja",
      historyAxis: "days since first snapshot", historyOrigin: ago(48),
      rateHistory: [{ day: 0, rate: 190 }, { day: 1, rate: 200 }], rateHistorySource: "self",
      items: [{ name: "Scarab", chaosValue: 12.5 }],
    },
    self: { schemaVersion: 1, points: [
      { t: ago(48), values: { Scarab: 11 }, rate: 190 },
      { t: ago(24), values: { Scarab: 12 }, rate: 195 },
      { t: ago(0), values: { Scarab: 12.5 }, rate: 200 },
    ] },
    history: { Scarab: [{ day: 0, value: 11 }, { day: 1, value: 12 }, { day: 2, value: 12.5 }] },
    sources: null,
  };
  mutate(tree);
  await write(path.join(dir, "index.json"), tree.index);
  await write(path.join(dir, "Allflame", "prices.json"), tree.prices);
  await write(path.join(dir, "Allflame", "scarabs.json"), tree.scarabs);
  await write(path.join(dir, "Allflame", "scarabs-selfhistory.json"), tree.self);
  await write(path.join(dir, "Allflame", "scarabs-history.json"), tree.history);
  if (tree.sources) await write(path.join(dir, "Allflame", "sources.json"), tree.sources);
  return dir;
}
const codes = (result) => result.checks.filter((check) => check.level !== "ok").map((check) => check.code);

assert.equal((await validatePoe1(await poe1Tree())).publishable, true, "a healthy tree publishes");

// Archived leagues still undergo data checks, but they neither cause nor
// rescue an hourly outage. Older indexes may retain a pre-rollover stale flag.
{
  const dir = await poe1Tree();
  const index = JSON.parse(await readFile(path.join(dir, "index.json"), "utf8"));
  const archive = { name: "Mirage", slug: "Mirage", group: "previous", stale: true, files: { prices: "prices.json" } };
  const standard = { name: "Standard", slug: "Standard", group: "current", files: { prices: "prices.json" } };
  for (const league of [archive, standard]) {
    await write(path.join(dir, league.slug, "prices.json"), { generatedAt: ago(48), prices: { "Chaos Orb": { c: 1 } } });
  }
  const validate = async (leagues) => {
    await write(path.join(dir, "index.json"), { ...index, leagues });
    return validatePoe1(dir);
  };
  assert.ok(!codes(await validate([standard, archive])).includes("stale-leagues"));
  const partial = await validate([...index.leagues, { ...standard, stale: true }, archive]);
  const stale = partial.checks.find((check) => check.code === "stale-leagues");
  assert.deepEqual(stale.detail, ["Standard"]);
  assert.match(stale.message, /1 of 2 current/);
  assert.ok(codes(await validate([{ ...standard, stale: true }, { ...archive, stale: false }])).includes("all-stale"));
  assert.equal((await validate([archive])).publishable, false, "an archive-only deployment cannot replace the site");
  await write(path.join(dir, "Mirage", "prices.json"), { generatedAt: ago(48), prices: { "Chaos Orb": { c: 0 } } });
  assert.ok(codes(await validate([standard, archive])).includes("price-not-positive"));
}

// An unsupported league alias can be recovered by the next request. Empty
// results are legitimate for an inactive market. Never forgive other errors.
{
  const request = (league, status, type = "Fossil") => sourceRecord({
    id: "ninja.poe1.exchange", endpointFamily: "exchange", requestedType: type,
    url: "https://poe.ninja/poe1/api/economy/exchange/current/overview?league=" + encodeURIComponent(league) + "&type=" + type,
    requestedAt: ago(0), ok: status === 200, status, rawRows: 0,
  });
  const probe = request("miragehc", 404);
  const retry = request("Hardcore Mirage", 200);
  const warns = async (sources) => {
    const dir = await poe1Tree((t) => {
      t.index.schemaVersion = 2;
      t.index.leagues[0].name = "Hardcore Mirage";
      t.index.leagues[0].files = { prices: "prices.json", sources: "sources.json" };
      t.sources = { schemaVersion: 2, generatedAt: ago(0), sources,
        metadataCoverage: [{ family: "scarabs", total: 1, byPath: 1, byName: 0, ambiguous: 0, unmatched: 0 }] };
    });
    return codes(await validatePoe1(dir)).includes("source-request-failed");
  };
  assert.equal(await warns([probe, retry]), false);
  assert.equal(await warns([request("Hardcore Mirage", 410), request("miragehc", 200)]), false);
  for (const attempts of [
    [retry, probe], [probe, request("Mirage", 200)], [probe, request("Hardcore Mirage", 200, "Currency")],
    [request("otherhc", 404), retry], [request("miragehc", 500), retry], [request("miragehc", 429), retry],
    [probe, { ...retry, url: retry.url.replace("exchange", "stash") }], [probe, request("Hardcore Mirage", 404)],
  ]) assert.equal(await warns(attempts), true, JSON.stringify(attempts));
}

// Changing trade volume changes the share of quotes carrying direct IDs.
// Check the actual fallback identities before interpreting that drop.
{
  const market = (direct, change = () => {}) => poe1Tree((t) => {
    t.index.schemaVersion = 2;
    t.index.leagues[0].files = { prices: "prices.json", sources: "sources.json" };
    t.scarabs.items = Array.from({ length: 10 }, (_, i) => {
      const id = "Metadata/Items/Scarabs/Scarab" + i;
      const quote = direct ? { id, identity: "metadata-path", exchangeSource: "GGG" }
        : { id: "scarab-" + i, identity: "name", metadataPath: id };
      return { name: "Scarab " + i, chaosValue: 1, ...quote };
    });
    t.sources = {
      schemaVersion: 2, generatedAt: ago(0),
      sources: [sourceRecord({ id: "ninja.poe1.exchange", endpointFamily: "exchange",
        url: "https://example.test/overview", requestedAt: ago(0) })],
      metadataCoverage: [{ family: "scarabs", total: 10, byPath: direct ? 10 : 0, byName: direct ? 0 : 10,
        ambiguous: 0, unmatched: 0 }],
    };
    change(t.scarabs.items, t.sources.metadataCoverage[0]);
  });
  const previousDir = await market(true);
  const check = async (change) => codes(await validatePoe1(await market(false, change), { previousDir }));
  assert.deepEqual(await check(), [], "same paths from provider quotes are still resolved");
  for (const bad of [{ exchangeSource: "GGG" }, { metadataPath: null }, { metadataPath: "Metadata/Wrong" }]) {
    assert.ok((await check(([first]) => Object.assign(first, bad))).includes("metadata-path-regressed"));
  }
  const unresolved = await check((items, row) => {
    row.byName = 8;
    row.ambiguous = 2;
    for (const item of items.slice(0, 2)) item.identity = "name-ambiguous";
  });
  for (const code of ["metadata-unresolved", "metadata-coverage-regressed", "metadata-path-regressed"]) {
    assert.ok(unresolved.includes(code), code);
  }
}

for (const [status, warns] of [[404, false], [500, true]]) {
  const dir = await poe1Tree((t) => {
    t.index.schemaVersion = 2;
    t.index.leagues[0].files = { prices: "prices.json", sources: "sources.json" };
    t.sources = {
      schemaVersion: 2, generatedAt: ago(0), sources: [
        sourceRecord({ id: "ninja.poe1.exchange", endpointFamily: "exchange",
          url: "https://poe.ninja/poe1/api/economy/exchange/current/overview", requestedAt: ago(0) }),
        sourceRecord({ id: "ninja.poe1.discovery", endpointFamily: "discovery",
          url: "https://poe.ninja/api/data/currencyoverview?league=Allflame&type=Currency",
          requestedAt: ago(0), ok: false, status }),
      ],
      metadataCoverage: [{ family: "scarabs", total: 1, byPath: 1, byName: 0, ambiguous: 0, unmatched: 0 }],
    };
  });
  assert.equal(codes(await validatePoe1(dir)).includes("source-request-failed"), warns,
    `pre-marker PoE 1 legacy probe HTTP ${status} is classified during reuse`);
}

assert.ok(codes(await validatePoe1(await poe1Tree((t) => { t.prices.prices["Rogues Marker"] = { c: 0 }; })))
  .includes("price-not-positive"), "a zero price fails publication");
assert.ok(codes(await validatePoe1(await poe1Tree((t) => { t.prices.prices.Broken = { c: Number.NaN }; })))
  .includes("price-not-positive"), "NaN fails publication");
assert.ok(codes(await validatePoe1(await poe1Tree((t) => { t.scarabs.items.push({ name: "Scarab", chaosValue: 9 }); })))
  .includes("duplicate-item-key"), "a duplicate item key fails publication");
assert.ok(codes(await validatePoe1(await poe1Tree((t) => { t.prices.prices["Chaos Orb"] = { c: 7 }; })))
  .includes("chaos-self-check"), "Chaos Orb pricing itself at 7c means the calibration is inverted");
assert.ok(codes(await validatePoe1(await poe1Tree((t) => { t.scarabs.rateHistory = [{ day: 0, rate: 200 }]; })))
  .includes("rate-history-collapsed"),
  "three rate-bearing raw points beside a one-point rate line is the derived-rebuild bug");
assert.ok(codes(await validatePoe1(await poe1Tree((t) => { t.index.schemaVersion = 99; })))
  .includes("schema-version"), "an unsupported schema version fails rather than being guessed at");
assert.ok(codes(await validatePoe1(await poe1Tree((t) => { t.self.points[0].t = new Date(NOW + 9 * 3600e3).toISOString(); })))
  .includes("history-future") , "an impossible future sample fails publication");
assert.ok(codes(await validatePoe1(await poe1Tree((t) => { t.index.leagues.push({ name: "Ghost", slug: "Ghost" }); })))
  .includes("league-files-missing"), "an index entry with no files on disk fails publication");
assert.ok(codes(await validatePoe1(await poe1Tree((t) => { t.index.leagues[0].stale = true; })))
  .includes("all-stale"), "a run where every league is stale must not pass as fresh");
assert.ok(codes(await validatePoe1(await poe1Tree((t) => { t.prices.prices.Carried = { c: 5, staleHours: 400 }; })))
  .includes("stale-carry"), "carried official prices cannot outlive their age limit");
assert.ok(codes(await validatePoe1(await poe1Tree((t) => {
  t.index.schemaVersion = 2;
  t.index.leagues[0].files = { prices: "prices.json", sources: "sources.json" };
}))).includes("index-manifest-missing"), "schema 2 cannot advertise provenance that is absent");
assert.ok(codes(await validatePoe1(await poe1Tree((t) => {
  t.index.schemaVersion = 2;
  t.index.leagues[0].files = { prices: "prices.json", sources: "sources.json" };
  t.sources = {
    schemaVersion: 2, generatedAt: ago(0), league: "Allflame",
    sources: [{ id: "ggg.poe1.currencyExchange", endpointFamily: "ggg", url: "https://example.test/ggg", requestedAt: ago(0), ok: true }],
    metadataCoverage: [{ family: "scarabs", total: 1, byPath: 1, byName: 0, ambiguous: 0, unmatched: 0 }],
    classification: [{ family: "scarabs", total: 1, metadata: 1, exception: 0, name: 0 }],
  };
  t.prices.priceSource = "poe.ninja";
}))).includes("selected-source-untracked"), "a selected PoE 1 feed must have successful provenance");

assert.equal((await validatePoe1(await poe1Tree((t) => {
  t.index.leagues[0].files = { prices: "prices.json", sources: "sources.json" };
  t.sources = {
    schemaVersion: 1, generatedAt: ago(0), league: "Allflame",
    metadataCoverage: [{ family: "scarabs", total: 1, byPath: 0, byName: 1, ambiguous: 0, unmatched: 0 }],
  };
}))).publishable, true, "schema 1 reuse accepts an early sources manifest without request-level provenance");

{
  const previous = await poe1Tree((t) => {
    for (let index = 0; index < 60; index += 1) t.prices.prices[`Item ${index}`] = { c: 1 + index };
    t.index.leagues.push({ name: "Standard", slug: "Standard" }, { name: "Hardcore", slug: "Hardcore" });
  });
  await write(path.join(previous, "Standard", "prices.json"), { generatedAt: ago(1), prices: { "Chaos Orb": { c: 1 } } });
  await write(path.join(previous, "Hardcore", "prices.json"), { generatedAt: ago(1), prices: { "Chaos Orb": { c: 1 } } });
  const shrunk = codes(await validatePoe1(await poe1Tree(), { previousDir: previous }));
  assert.ok(shrunk.includes("league-collapse"), "losing most leagues fails rather than publishing quietly");
  assert.ok(shrunk.includes("price-collapse"), "a source that stops answering fails rather than publishing 2 names");
}

/* ---- PoE 2 gates ---- */
async function poe2Tree(mutate = () => {}) {
  const dir = await mkdtemp(path.join(tmpdir(), "vs-poe2-"));
  const files = { prices: "prices.json", priceHistory: "price-history.json", exchangeMarkets: "exchange-markets.json", exchangeHistory: "exchange-history.json" };
  const tree = {
    index: { schemaVersion: 1, generatedAt: ago(0), leagues: [{ name: "Standard", slug: "standard", group: "permanent", files }] },
    prices: {
      schemaVersion: 1, generatedAt: ago(0), league: "Standard", divineExalted: 400,
      priceSource: "GGG completed trades, then poe.ninja",
      prices: { "Exalted Orb": { exalted: 1, source: "GGG completed trades" }, "Chaos Orb": { exalted: 0.05, source: "poe.ninja exchange" } },
    },
    history: {
      schemaVersion: 1, generatedAt: ago(0), league: "Standard",
      timestamps: [ago(2), ago(1), ago(0)],
      divineExalted: [390, 395, 400],
      series: { "Chaos Orb": [0.04, null, 0.05] },
    },
  };
  mutate(tree);
  await write(path.join(dir, "index.json"), tree.index);
  await write(path.join(dir, "standard", "prices.json"), tree.prices);
  if (tree.history) await write(path.join(dir, "standard", "price-history.json"), tree.history);
  if (tree.exchangeHistory) await write(path.join(dir, "standard", "exchange-history.json"), tree.exchangeHistory);
  return dir;
}

assert.equal((await validatePoe2(await poe2Tree())).publishable, true, "a healthy PoE 2 tree publishes");
assert.ok(codes(await validatePoe2(await poe2Tree((t) => { t.prices.prices.INCOMPLETE = { exalted: 3 }; })))
  .includes("placeholder-item"), "an INCOMPLETE row must never reach the site");
assert.ok(codes(await validatePoe2(await poe2Tree((t) => { t.prices.prices.Broken = { exalted: 0 }; })))
  .includes("price-not-positive"));
assert.ok(codes(await validatePoe2(await poe2Tree((t) => { t.prices.prices["Exalted Orb"] = { exalted: 400 }; })))
  .includes("exalted-self-check"), "Exalted must price itself at 1, or every number is scaled wrongly");
{
  const warmingUp = await validatePoe2(await poe2Tree((t) => {
    delete t.prices.divineExalted;
    t.history.divineExalted = [null, null, null];
  }));
  assert.ok(codes(warmingUp).includes("divine-rate-missing"),
    "a new league without a completed Divine pair is marked as warming up");
  assert.equal(warmingUp.publishable, true,
    "usable Exalted prices publish while a new league's Divine conversion warms up");
}
assert.ok(codes(await validatePoe2(await poe2Tree((t) => { t.prices.divineExalted = 0; })))
  .includes("divine-rate"), "a recorded zero remains a hard failure rather than being treated as missing");
assert.ok(codes(await validatePoe2(await poe2Tree((t) => { t.history.series["Chaos Orb"] = [0.04, 0.05]; })))
  .includes("history-alignment"), "a series shorter than the timestamp axis fails publication");
assert.ok(codes(await validatePoe2(await poe2Tree((t) => { t.history.timestamps = [ago(1), ago(2), ago(0)]; })))
  .includes("history-timestamps"), "out-of-order timestamps fail publication");
assert.ok(codes(await validatePoe2(await poe2Tree((t) => { delete t.index.leagues[0].files; })))
  .includes("index-files"), "an index the browser cannot follow fails publication");
assert.ok(codes(await validatePoe2(await poe2Tree((t) => { t.index.schemaVersion = 99; })))
  .includes("schema-version"));
assert.ok(codes(await validatePoe2(await poe2Tree((t) => {
  t.index.schemaVersion = 2;
  t.prices.schemaVersion = 2;
}))).includes("sources-missing"), "schema 2 requires PoE 2 provenance");
assert.ok(codes(await validatePoe2(await poe2Tree((t) => {
  t.index.schemaVersion = 2;
  t.prices.schemaVersion = 2;
  t.prices.sources = [
    { id: "ninja.poe2.exchange", endpointFamily: "exchange", url: "https://example.test/ninja", requestedAt: ago(0), ok: true },
  ];
  t.prices.metadataCoverage = { total: 2, byPath: 1, byName: 1, ambiguous: 0, unmatched: 0 };
}))).includes("selected-source-untracked"), "a selected GGG PoE 2 quote must include GGG and RePoE provenance");
{
  const missingHistory = await validatePoe2(await poe2Tree((t) => { t.history = null; }));
  assert.ok(codes(missingHistory).includes("history-missing"), "missing history is degraded, not invented");
  assert.equal(missingHistory.publishable, true, "and it still publishes, visibly incomplete");
}
{
  const previous = await poe2Tree();
  const shrunk = await validatePoe2(await poe2Tree((t) => { t.history.timestamps = [ago(0)]; t.history.divineExalted = [400]; t.history.series = { "Chaos Orb": [0.05] }; }),
    { previousDir: previous });
  assert.ok(codes(shrunk).includes("history-shrank"), "a timeline that lost points must not publish");
}

{
  const pastDay = new Date(NOW - 10 * 86400e3).toISOString().slice(0, 10);
  const timestamps = [ago(431 * 24), `${pastDay}T01:00:00.000Z`, `${pastDay}T02:00:00.000Z`, ago(2), ago(1), ago(0)];
  const history = {
    schemaVersion: 1, generatedAt: ago(0), league: "Standard", timestamps,
    divineExalted: timestamps.map(() => 400), series: { "Chaos Orb": timestamps.map(() => .05) },
  };
  const exchangeHistory = {
    schemaVersion: 1, generatedAt: ago(0), league: "Standard", pairKeys: ["A|B"],
    snapshots: timestamps.map((at) => ({ at, pairs: [[0, 10, 20, 2, 1, 3]] })),
  };
  const previous = await poe2Tree((t) => Object.assign(t, { history, exchangeHistory }));
  const retained = await poe2Tree((t) => Object.assign(t, {
    history: thinPriceHistory(history, { nowMs: NOW }),
    exchangeHistory: thinExchangeHistory(exchangeHistory, { nowMs: NOW }),
  }));
  assert.equal((await validatePoe2(retained, { previousDir: previous })).publishable, true,
    "normal daily compaction and expiry must not freeze deployment for either timeline");
  const deleted = await poe2Tree((t) => { t.history = null; });
  assert.ok(codes(await validatePoe2(deleted, { previousDir: previous })).includes("history-shrank"),
    "a vanished history file is data loss even when the current prices still exist");
  const replaced = await poe2Tree((t) => {
    t.history.timestamps = [ago(1), ago(.5), ago(0)];
  });
  assert.ok(codes(await validatePoe2(replaced, { previousDir: await poe2Tree() })).includes("history-shrank"),
    "new timestamps cannot hide the loss of older retained observations behind an unchanged count");
}

console.log("Publication gates passed.");
