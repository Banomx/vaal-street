/* Source evidence: what a published price is allowed to forget.

   Every field here was being fetched and thrown away. That is worse than never
   asking for it, because the request was paid for and the answer looked
   complete: a quote with no volume, no listing count and no item state cannot
   be told apart from a deep, liquid, correctly-identified one.

   Run: node scripts/tests/poe1/test-evidence.mjs
*/

import assert from "node:assert/strict";
import { poe1QuoteScore, poe1StateCompatible } from "../../poe1/quote.mjs";
import {
  changesFromSparkline, chaosDivisor, currencyEvidence, evidenceFrom, exchangeNamesById,
  exchangeRows, isBaseVariant, slugToName,
} from "../../poe1/sources/ninja.mjs";
import { buildGggLeagueSnapshot, CHAOS_ID, DIVINE_ID } from "../../poe1/sources/ggg-exchange.mjs";
import { nameIndex, validateBaseItems } from "../../shared/repoe.mjs";
import { CROSS_CHECK, DOCUMENTED, EXCHANGE_TYPES, FAMILIES, OMITTED, STASH_ITEM_TYPES } from "../../poe1/endpoints.mjs";

/* ---- exchange liquidity evidence survives normalization ---- */
const exchangePayload = {
  core: {
    primary: "chaos-orb",
    items: [{ id: "chaos-orb", name: "Chaos Orb" }, { id: "divine-orb", name: "Divine Orb" }],
    rates: { "chaos-orb": 1, "divine-orb": 200 },
  },
  lines: [{
    id: "divination-scarab-of-pilfering",
    primaryValue: 18,
    volumePrimaryValue: 3600,
    maxVolumeCurrency: "divine-orb",
    maxVolumeRate: 0.09,
    listingCount: 42,
    count: 7,
    detailsId: "divination-scarab-of-pilfering",
    sparkline: { data: [1, 2, 3] },
  }],
};
const rows = exchangeRows(exchangePayload, null, { divisor: 1 });
assert.equal(rows.length, 1);
const evidence = rows[0].evidence;
assert.equal(evidence.vol, 3600, "traded volume is the difference between a real market and one quote");
assert.equal(evidence.mvc, "divine-orb", "the pair that carried the volume is named");
assert.equal(evidence.mvr, 0.09);
assert.equal(evidence.lc, 42, "listing count survives");
assert.equal(evidence.cnt, 7);
assert.equal(evidence.sid, "divination-scarab-of-pilfering", "the source's own id is kept");
assert.equal(evidence.did, "divination-scarab-of-pilfering");

/* Volume is quoted in the primary reference currency, so it converts with the
   same divisor the price does — otherwise it is wrong by the chaos:primary
   ratio, exactly like an uncalibrated price. */
assert.equal(exchangeRows(exchangePayload, null, { divisor: 0.5 })[0].evidence.vol, 7200);

assert.equal(chaosDivisor(exchangePayload), 1, "chaos as the primary means a no-op divisor");
assert.equal(exchangeNamesById(exchangePayload)["divine-orb"], "Divine Orb");
assert.equal(slugToName("the-maven-s-writ"), "The Maven's Writ", "a lone s is a lost apostrophe");
assert.deepEqual(changesFromSparkline({ data: [10, 12, 15] }), { change24: 3, change48: 5 });

/* ---- stash item state survives normalization ---- */
const stashLine = {
  name: "Cinderswallow Urn", baseType: "Silver Flask", id: 8812, detailsId: "cinderswallow-urn-life",
  chaosValue: 120, listingCount: 18, count: 3, variant: "Life", corrupted: true, links: 6,
  gemLevel: 21, gemQuality: 20, icon: "https://web.poecdn.com/urn.png",
};
const stash = evidenceFrom(stashLine);
assert.equal(stash.bt, "Silver Flask", "the base type is kept when it differs from the display name");
assert.equal(stash.did, "cinderswallow-urn-life");
assert.equal(stash.sid, 8812);
assert.equal(stash.lc, 18);
assert.equal(stash.cor, 1, "corruption is a different item, not a footnote");
assert.equal(stash.lk, 6);
assert.equal(stash.gl, 21);
assert.equal(stash.gq, 20);
assert.equal(evidenceFrom({ name: "Plain", chaosValue: 1 }), null, "a row with nothing to say adds no bytes");

assert.equal(isBaseVariant("SkillGem", { gemLevel: 1, gemQuality: 0 }), true);
assert.equal(isBaseVariant("SkillGem", { gemLevel: 21, gemQuality: 20, corrupted: true }), false,
  "a corrupted 21/20 is not the gem a boss hands over");
assert.equal(isBaseVariant("UniqueArmour", { links: 6 }), false);

/* ---- stash currency: both sides of the book ---- */
const currency = currencyEvidence(
  { detailsId: "divine-orb", pay: { value: 0.0049, count: 120 }, receive: { value: 205, count: 88 } },
  { id: 26, name: "Divine Orb", tradeId: "divine" },
);
assert.equal(currency.sid, 26, "currencyDetails carries the identity the lines do not");
assert.equal(currency.tid, "divine");
assert.equal(currency.did, "divine-orb");
assert.equal(currency.recv.v, 205, "the receive side is kept");
assert.equal(currency.recv.n, 88, "with the depth behind it");
assert.ok(currency.pay.v > 0, "and a sub-hundredth pay price is not rounded away to free");
assert.equal(currency.pay.n, 120);
assert.equal(currencyEvidence({}, null), null);

/* ---- GGG stock bounds and digest identity ---- */
const SCARAB = "Metadata/Items/Scarabs/TestScarab";
const gggMarkets = [{
  league: "Test",
  market_pair: [SCARAB, CHAOS_ID],
  volume_traded: { [SCARAB]: 10, [CHAOS_ID]: 180 },
  lowest_ratio: { [SCARAB]: 1, [CHAOS_ID]: 16 },
  highest_ratio: { [SCARAB]: 1, [CHAOS_ID]: 20 },
  lowest_stock: { [SCARAB]: 4, [CHAOS_ID]: 50 },
  highest_stock: { [SCARAB]: 900, [CHAOS_ID]: 4000 },
}];
const baseItems = {
  [SCARAB]: { name: "Test Scarab", item_class: "Scarab", tags: ["scarab", "default"] },
  [CHAOS_ID]: { name: "Chaos Orb", item_class: "StackableCurrency", tags: ["currency"] },
  [DIVINE_ID]: { name: "Divine Orb", item_class: "StackableCurrency", tags: ["currency"] },
};
const snapshot = buildGggLeagueSnapshot(gggMarkets, baseItems, "Test", { hour: 1787328000 });
const scarab = snapshot.prices["Test Scarab"];
assert.equal(scarab.c, 18, "the volume-weighted completed rate is unchanged by any of this");
assert.equal(scarab.lo, 16);
assert.equal(scarab.hi, 20);
assert.equal(scarab.lowStock, 4, "GGG publishes stock behind the market and it is now kept");
assert.equal(scarab.highStock, 900);
assert.equal(scarab.marketHour, "2026-08-21T16:00:00.000Z", "the exact digest hour travels with the entry");
assert.equal(scarab.gggId, SCARAB, "the Metadata path is the identity, not the display name");

/* ---- RePoE: shape is validated before it is trusted ---- */
assert.throws(() => validateBaseItems(null), /expected an object/);
assert.throws(() => validateBaseItems([]), /expected an object/);
assert.throws(() => validateBaseItems({}), /empty export/);
assert.throws(() => validateBaseItems({ NotAPath: { name: "x" }, AlsoNot: { name: "y" } }), /not Metadata paths/,
  "a restructured dictionary must not be consumed — every display name comes from it");
assert.throws(() => validateBaseItems({ "Metadata/A": {}, "Metadata/B": {}, "Metadata/C": { name: "c" } }), /no display name/);
const shape = validateBaseItems(baseItems);
assert.equal(shape.entries, 3);
assert.equal(shape.named, 3);
assert.ok(shape.warnings.length, "a dictionary far below a full export says so instead of passing silently");

/* ---- RePoE: match confidence and coverage are reported ---- */
const { enrichFromRepoe, reviewFamilyMetadata } = await import("../../poe1/enrich.mjs");
const twins = {
  "Metadata/Items/TwinA": { name: "Twin", item_class: "Ring", tags: ["ring"] },
  "Metadata/Items/TwinB": { name: "Twin", item_class: "Amulet", tags: ["amulet"] },
  ...baseItems,
};
const items = [
  { name: "Test Scarab", gggId: SCARAB, chaosValue: 18 },
  { name: "Chaos Orb", chaosValue: 1 },
  { name: "Twin", chaosValue: 5 },
  { name: "Nothing Knows This", chaosValue: 2 },
];
const coverage = enrichFromRepoe(items, twins, nameIndex(twins));
assert.equal(coverage.total, 4);
assert.equal(coverage.byPath, 1, "a Metadata path is the strong match");
assert.equal(coverage.byName, 1, "a unique display name is the weaker one");
assert.equal(coverage.ambiguous, 1, "a name two paths answer to is evidence about the dictionary, not the item");
assert.equal(coverage.unmatched, 1);
assert.deepEqual(coverage.ambiguousNames, ["Twin"]);
assert.deepEqual(coverage.unmatchedNames, ["Nothing Knows This"]);
assert.equal(items[0].identity, "metadata-path");
assert.equal(items[0].itemClass, "Scarab", "path matches enrich");
assert.equal(items[1].identity, "name");
assert.equal(items[2].identity, "name-ambiguous");
assert.equal(items[2].itemClass, undefined, "an ambiguous match enriches nothing — a wrong class is worse than none");

// Source-stated Metadata IDs must not be reclassified as name-derived identity.
const astroPath = "Metadata/Items/Currency/AstrolabeHarvest";
const astroBase = { [astroPath]: { name: "New Atlas Device", item_class: "StackableCurrency", tags: ["currency"] } };
const astroItems = [{ id: astroPath, name: "Old Label", identity: "name" }, { name: "New Atlas Device" }];
const astroCoverage = enrichFromRepoe(astroItems, astroBase);
assert.equal(astroCoverage.byPath, 1);
assert.equal(astroCoverage.byName, 1);
assert.equal(astroItems[0].identity, "metadata-path");
assert.equal(astroItems[1].identity, "name", "name-resolved metadata cannot establish rename continuity");
const { classifyItem, classificationCoverage } = await import("../../../src/games/poe1/catalogue/classify.js");
const { stableId } = await import("../../../src/games/poe1/catalogue/catalogue.js");
assert.equal(classifyItem(astroItems[1], "astrolabes").confidence, "metadata", "classification uses the resolved family, not the label suffix");

const fossilPath = "Metadata/Items/Currency/CurrencyDelveCraftingChaos";
for (const item of [{ id: fossilPath }, { metadataPath: fossilPath, identity: "name" }]) {
  assert.equal(classifyItem({ ...item, name: "New Label" }, "fossils").confidence, "metadata");
}
assert.equal(classifyItem({ name: "New Label", id: fossilPath + "/Other" }, "fossils").match, false);
assert.equal(classifyItem({ name: "Old Resonator", itemClass: "DelveSocketableCurrency" }, "fossils").match, false);
const fossilClass = { total: 1, metadata: 0, name: 1, exception: 0, nameOnly: ["Aberrant Fossil"] };
reviewFamilyMetadata([{ name: "Aberrant Fossil", id: fossilPath }, { name: "History Only Fossil" }],
  { family: "fossils" }, fossilClass, true);
assert.deepEqual(fossilClass, { total: 1, metadata: 1, name: 0, exception: 0, nameOnly: [] });

const retired = [
  { id: "breach-scarab", name: "Breach Scarab", chaosValue: 0.17 },
  { id: "other", name: "Breach Scarab of Snares" },
  { id: "unknown-scarab", name: "Unknown Scarab" },
];
const archiveCoverage = { family: "scarabs", ...enrichFromRepoe(retired, {}) };
const archiveClass = classificationCoverage(retired, "scarabs");
assert.equal(reviewFamilyMetadata(retired, archiveCoverage, archiveClass, false).repaired, 0,
  "old labels must not enter the current dictionary");
assert.deepEqual(reviewFamilyMetadata(retired, archiveCoverage, archiveClass, true), { repaired: 1, reclassified: 1 });
assert.deepEqual(archiveCoverage.unmatchedNames, ["Breach Scarab of Snares", "Unknown Scarab"]);
assert.equal(archiveCoverage.byName, 1);
assert.equal(archiveCoverage.byPath, 0);
assert.equal(retired[0].metadataPath, "Metadata/Items/Scarabs/ScarabBreachNew1");
assert.equal(retired[0].chaosValue, 0.17);
assert.equal(stableId(retired[0]), null, "an old label cannot link a replacement scarab to its price history");
assert.deepEqual(reviewFamilyMetadata(retired, archiveCoverage, archiveClass, true), { repaired: 0, reclassified: 0 });

const resonators = [
  { name: "Potent Chaotic Resonator", id: "potent-chaotic-resonator" },
  { name: "Prime Chaotic Resonator", id: 17 },
];
const variants = {};
for (const [index, { name }] of resonators.entries()) {
  variants["Metadata/Items/Delve/DelveSocketableCurrencyReroll" + (index + 1) * 2] = { name };
  variants["Metadata/Items/Delve/DelveStackableSocketableCurrencyReroll" + (index + 1) * 2] = { name };
}
const resonatorCoverage = { family: "resonators", ...enrichFromRepoe(resonators, variants) };
assert.equal(reviewFamilyMetadata(resonators, resonatorCoverage, null, false).repaired, 1);
assert.equal(resonators[0].metadataPath, "Metadata/Items/Delve/DelveStackableSocketableCurrencyReroll2");
assert.equal(stableId(resonators[0]), null);
assert.deepEqual(resonatorCoverage.ambiguousNames, ["Prime Chaotic Resonator"], "unverified provider variants remain ambiguous");

const scoreNow = Date.now();
assert.ok(
  poe1QuoteScore({ c: 20, daily: 100000, asOf: new Date(scoreNow - 3600e3).toISOString() }, "watch", scoreNow)
    > poe1QuoteScore({ c: 21, volume1H: 1, marketHour: new Date(scoreNow - 72 * 3600e3).toISOString() }, "ggg", scoreNow),
  "fresh liquid evidence can beat a stale official observation",
);
assert.equal(poe1StateCompatible({ cor: false, gl: 20 }, { cor: true, gl: 20 }), false,
  "different item states cannot replace each other");

/* ---- endpoint registry ---- */
assert.ok(EXCHANGE_TYPES.includes("Currency") && EXCHANGE_TYPES.includes("Scarab"));
assert.ok(STASH_ITEM_TYPES.includes("SkillGem"));
assert.ok(!EXCHANGE_TYPES.includes("BaseType") && !STASH_ITEM_TYPES.includes("BaseType"),
  "BaseType is ~18k rows nothing prices and must stay off");
assert.ok(OMITTED.length, "the documented types we skip are recorded, not merely absent");
assert.ok(OMITTED.every((entry) => entry.reason), "and each one says why");
assert.ok(DOCUMENTED.filter((entry) => entry.enabled).every((entry) => entry.consumer),
  "an enabled type names the feature that would break without it");
assert.ok(DOCUMENTED.every((entry) => FAMILIES[entry.family]), "every type names a documented endpoint family");
for (const type of CROSS_CHECK) {
  assert.ok(DOCUMENTED.some((entry) => entry.type === type), `${type} is cross-checked, so it must be a documented type`);
}
const exchangeSet = new Set(EXCHANGE_TYPES);
assert.equal(exchangeSet.size, EXCHANGE_TYPES.length, "no type is requested twice per run");

console.log("PoE 1 source evidence passed.");


const { withThreadMetadata, THREAD_METADATA } = await import("../../poe1/threadMetadata.mjs");
const patched = withThreadMetadata(twins);
const threadItems = [{ id: "Metadata/Items/Threads/ThreadAbyss", name: "Abyss Thread" }, { name: "Breach Thread" }];
const threadCoverage = enrichFromRepoe(threadItems, patched);
assert.equal(threadCoverage.byPath, 1);
assert.equal(threadCoverage.byName, 1);
assert.equal(threadItems[1].identity, "name", "name resolution cannot claim a confirmed rename");
assert.equal(classifyItem(threadItems[0], "threads").confidence, "metadata");
assert.equal(classifyItem({id:"Metadata/Items/Jewels/Test",name:"Abyss Thread",itemClass:"Jewel"}, "threads").match,false);
const officialThreads = buildGggLeagueSnapshot([{
 league:"Covens", market_pair:["Metadata/Items/Threads/ThreadAbyss",CHAOS_ID],
 volume_traded:{["Metadata/Items/Threads/ThreadAbyss"]:100,[CHAOS_ID]:50},
}],patched,"Covens");
assert.equal(officialThreads.prices["Abyss Thread"].c,.5);
assert.equal(withThreadMetadata({["Metadata/Items/Threads/ThreadAbyss"]:{name:"Upstream name"}})["Metadata/Items/Threads/ThreadAbyss"].name,"Upstream name");
const questIndex = nameIndex({
 "Metadata/Quest/A": {name:"Shared",item_class:"QuestItem"},
 "Metadata/Quest/B": {name:"Shared",item_class:"QuestItem"},
 "Metadata/Currency/A": {name:"Shared",item_class:"StackableCurrency"},
});
assert.equal(questIndex.ambiguous.has("Shared"),false,"superseded quest-name ties must not taint a unique tradable match");
