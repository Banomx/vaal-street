import assert from "node:assert/strict";
import { BOSSES } from "../../../src/games/poe2/features/bosses/bossData.js";
import { accessItems, dailyMove, farmLeaders, filterDrops, rankDrops } from "../../../src/games/poe2/features/jackpot/jackpot.js";

const league = "Conquerors of Wraeclast";
const prices = {
  "The Last Flame": { exalted: 2000 }, Temporalis: { exalted: 3000 },
  "Rakiata's Flow": { exalted: 800 }, "Silas' Hunger": { exalted: 1200 },
  "The Master's Reach": { exalted: -1 }, Voices: { exalted: Infinity },
  "Omen of Light": { exalted: 0 }, "Breachlord Sac": { exalted: 6 },
  Headhunter: { exalted: 4000 }, Mageblood: { exalted: 5000 },
  "Omen of Chaotic Quantity": { exalted: 10000 }, "Unmapped reward": { exalted: 15000 },
};
const rows = rankDrops(league, prices);
const find = name => rows.find(r => r.name === name);
const names = filters => filterDrops(rows, filters).filter(r => r.value != null).map(r => r.name);

assert.equal(new Set(rows.map(r => r.name)).size, rows.length, "each reward has one ranking");
for (const { route, source } of rows) {
  assert.ok(route.how && route.target && route.location && (route.general || route.mechanic));
  assert.match(source, /^https:\/\//);
  if (route.bossId) assert.ok(BOSSES.some(b => b.id === route.bossId));
}
assert.deepEqual(names(), ["Temporalis", "The Last Flame", "Silas' Hunger", "Rakiata's Flow", "Breachlord Sac"]);
assert.deepEqual(names({ general: true }), ["Mageblood", "Headhunter"]);
assert.deepEqual(names({ bestOnly: true, mechanic: "Trials" }), ["Temporalis"]);
assert.deepEqual(names({ bestOnly: true, kind: "Relic" }), ["The Last Flame"]);
assert.ok(filterDrops(rows, { bestOnly: true }).every(r => r.value > 0), "unpriced drops cannot win a farm");
assert.deepEqual(names({ kind: "Lineage" }), ["Silas' Hunger", "Rakiata's Flow"]);
assert.deepEqual(names({ query: "JADE rakiata’s" }), ["Rakiata's Flow"]);
assert.equal(filterDrops(rows, { query: "morrigan" })[0].name, "Mórrigan's Insight");
assert.equal(find("Omen of Light").value, null);
assert.equal(find("The Master's Reach").value, null);
assert.equal(find("Voices").value, null);
assert.ok(rankDrops("Hardcore").every(r => r.value == null && !r.route.challenge));
assert.ok(rankDrops("HC " + league).some(r => r.name === "Silas' Hunger"));
assert.ok(!rankDrops("Standard", prices).some(r => r.name === "Silas' Hunger"));
assert.notEqual(find("The Last Flame").route, find("Temporalis").route);
assert.deepEqual(accessItems(find("Temporalis").route, prices), [{ item: "The Last Flame", qty: 1, value: 2000 }]);
assert.deepEqual(accessItems(find("Uul-Netol's Embrace").route, prices), [{ item: "Breachlord Sac", qty: 1, value: 6 }]);
assert.equal(find("Raven-Touched Shard").route.location, "The Withered Willow");
assert.equal(accessItems(find("Silas' Hunger").route, prices).length, 3);
assert.equal(accessItems(find("Carved Majesty").route, { "Call of the Shadows": { exalted: 10 } })[0].value, 50);
assert.deepEqual(accessItems(find("Uhtred's Exodus").route, prices), []);

const fight = (id, net, overrides = {}) => ({
  boss: { id }, net, entryCost: 25, missing: [], entryLines: [], allLines: [], ...overrides,
});
const leaders = farmLeaders(rows, [
  fight("zarokh", 900, { entryUnknown: true }), fight("jade-isles", 16),
  fight("xesht", 800), fight("simulacrum", -1),
], 200);
assert.deepEqual(leaders.jackpots.map(j => j.row.name), ["Temporalis", "Silas' Hunger", "Rakiata's Flow"]);
assert.deepEqual(leaders.pools.map(p => [p.mechanic, p.total, p.priced, p.big]),
  [["Trials", 5000, 2, 2], [league, 1200, 1, 0], ["Anomaly", 800, 1, 0]]);
assert.deepEqual(leaders.profit.map(p => p.route.bossId), ["jade-isles"]);
const bossRows = rankDrops(league, {
  "Uul-Netol's Embrace": { exalted: 960, thin: true }, "Tul's Stillness": { exalted: 50 },
  "Raven-Touched Shard": { exalted: 400 }, "Omen of Light": { exalted: 600 },
  Voices: { exalted: 800 }, "The Master's Reach": { exalted: 100 }, Pragmatism: { exalted: 120 },
});
const comparison = farmLeaders(bossRows, [
  fight("simulacrum", -100), fight("xesht", 75, { missing: [{}] }), fight("kulemak-full", 22),
  fight("king-in-mists", 150), fight("raven-trickster", 41),
], 0);
assert.deepEqual(comparison.pools.map(p => p.mechanic), ["Delirium", "Breach", "Abyss"]);
assert.equal(comparison.jackpots[0].thin, true);
assert.equal(comparison.pools[1].thin, 1);
assert.deepEqual(comparison.profit.map(p => p.net), [150, 41, 22]);
assert.deepEqual(farmLeaders(rankDrops("Hardcore"), [], 0), { jackpots: [], pools: [], profit: [] });

const now = "2026-12-25T18:00:00Z";
const history = {
  timestamps: ["2026-12-24T18:00:00Z", now],
  divineExalted: [100, 200], series: { Temporalis: [1500, 3000], "Chaos Orb": [10, 10] },
};
const rates = { divineExalted: 200, chaosExalted: 10 };
const move = (currency, ts = now) => dailyMove(find("Temporalis"), history, currency, rates, ts);
assert.equal(move("smart"), 0, "use the rate at each end of the price window");
assert.equal(move("chaos"), 1);
assert.equal(move("exalted", "2026-12-26T18:00:00Z"), null);
history.timestamps[0] = "2026-12-25T15:00:00Z";
assert.equal(move("exalted"), null, "partial history cannot claim a 24h change");
console.log("PoE 2 Jackpot Drops passed");
