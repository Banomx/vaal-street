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
const anomalyMaps = [
  ["The Jade Isles", "Eye of the Storm", "Water", "Karui Beacon"],
  ["Sacred Reservoir", "Temporal Sandstorm", "Desert", "Temporal Tether"],
  ["Sealed Vault", "Estazunti's Vault", "Mountain", "Vessel of Estazunti"],
  ["Derelict Mansion", "Mansion in the Mists", "Swamp", "Draiocht Hengestone"],
];
assert.equal(filterDrops(rows, { mechanic: "Anomaly" }).length, 15);
for (const [location, anomaly, biome, unlock] of anomalyMaps) {
  const boss = BOSSES.find(b => b.location === location);
  const gems = boss.groups.find(g => g.id === "lineage").drops.map(d => d.item).sort();
  for (const query of [location, anomaly, biome, unlock]) {
    const matches = filterDrops(rows, { mechanic: "Anomaly", query });
    assert.deepEqual(matches.map(r => r.name).sort(), gems, query);
    assert.ok(matches.every(r => r.route.bossId === boss.id && r.source === boss.sourceUrl));
  }
}
const shared = rankDrops(league, { "Varashta's Blessing": { exalted: 90 }, "Zarokh's Refrain": { exalted: 10 } });
for (const mechanic of ["Anomaly", "Trials", ""]) {
  const hits = filterDrops(shared, { mechanic }).filter(r => r.value != null);
  assert.deepEqual(hits.map(r => r.name), ["Varashta's Blessing", "Zarokh's Refrain"]);
  assert.ok(hits.every(r => r.route.bossId === (mechanic === "Trials" ? "zarokh" : "sacred-reservoir")));
}
assert.equal(filterDrops(shared, { query: "Sekhemas Varashta" })[0].route.bossId, "zarokh");
assert.equal(filterDrops(shared, { query: "desert zarokh’s" })[0].route.bossId, "sacred-reservoir");
assert.deepEqual(filterDrops(shared, { bestOnly: true }).map(r => r.name), ["Varashta's Blessing"]);
assert.deepEqual(farmLeaders(shared, [], 0).pools.map(p => [p.mechanic, p.total, p.priced]).sort(),
  [["Anomaly", 100, 2], ["Trials", 100, 2]]);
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
assert.deepEqual(leaders.jackpots.map(j => j.row.name), ["Temporalis", "Silas' Hunger", "Rakiata's Flow", "Breachlord Sac"]);
assert.deepEqual(leaders.pools.map(p => [p.mechanic, p.total, p.priced, p.big]),
  [["Trials", 5000, 2, 2], [league, 1200, 1, 0], ["Anomaly", 800, 1, 0], ["Breach", 6, 1, 0]]);
assert.deepEqual(leaders.profit.map(p => p.route.bossId), ["jade-isles"]);
const bossRows = rankDrops(league, {
  "Uul-Netol's Embrace": { exalted: 960, thin: true }, "Tul's Stillness": { exalted: 50 },
  "Raven-Touched Shard": { exalted: 400 }, "Omen of Light": { exalted: 600 },
  Voices: { exalted: 800 }, "The Master's Reach": { exalted: 100 }, Pragmatism: { exalted: 120 },
  "The Adorned": { exalted: 220 }, "Rakiata's Flow": { exalted: 45 }, "Uhtred's Rite": { exalted: 90 },
});
const comparison = farmLeaders(bossRows, [
  fight("simulacrum", -100), fight("xesht", 75, { missing: [{}] }), fight("kulemak-full", 22),
  fight("king-in-mists", 150), fight("raven-trickster", 41),
  fight("trialmaster", 17), fight("jade-isles", 38), fight("uhtred", 5),
], 0);
assert.deepEqual(comparison.jackpots.map(j => j.row.name),
  ["Uul-Netol's Embrace", "Voices", "Omen of Light", "Raven-Touched Shard", "The Adorned"]);
assert.deepEqual(comparison.pools.map(p => p.mechanic), ["Delirium", "Breach", "Abyss", "Trials", "Ritual"]);
assert.equal(comparison.jackpots[0].thin, true);
assert.equal(comparison.pools[1].thin, 1);
assert.deepEqual(comparison.profit.map(p => p.net), [150, 41, 38, 22, 17]);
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
