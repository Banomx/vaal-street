/* RePoE enrichment for PoE 1 selected items.

   Pure, and separate from `fetch-data.mjs` because that file takes a snapshot
   the moment it is imported. Identity confidence is the point: a Metadata path
   is evidence about which item was priced, a display name is a guess that is
   usually right, and a display name two paths answer to is no evidence at all. */

import { nameIndex } from "../shared/repoe.mjs";
import { classificationCoverage } from "../../src/games/poe1/catalogue/classify.js";

/* RePoE metadata for every selected item, not only the ones GGG priced.

   The dictionary is fetched once per run for the GGG digest anyway, so the
   fallback rows in a league GGG does not cover — Hardcore Allflame, Standard —
   were going unenriched purely because nothing looked them up. Match by
   Metadata path first, since that is the strong identity, and fall back to
   display name as an explicitly weaker one. The confidence is recorded on the
   item so a consumer can tell the two apart. */
export function enrichFromRepoe(items, baseItems, index = null) {
  const coverage = { total: 0, byPath: 0, byName: 0, ambiguous: 0, unmatched: 0, ambiguousNames: [], unmatchedNames: [] };
  if (!baseItems) return coverage;
  const { byName, ambiguous } = index || nameIndex(baseItems);
  for (const item of items || []) {
    coverage.total += 1;
    const path = [item.gggId, item.id].find((value) => typeof value === "string" && value.startsWith("Metadata/"))
      || (!["name", "name-ambiguous"].includes(item.identity) ? item.metadataPath : null);
    const direct = path ? baseItems[path] : null;
    if (direct) {
      coverage.byPath += 1;
      if (!item.itemClass && direct.item_class) item.itemClass = direct.item_class;
      if ((!item.tags || !item.tags.length) && Array.isArray(direct.tags)) item.tags = direct.tags;
      item.identity = "metadata-path";
      continue;
    }
    const matched = byName.get(item.name);
    if (!matched) {
      coverage.unmatched += 1;
      if (coverage.unmatchedNames.length < 40) coverage.unmatchedNames.push(item.name);
      continue;
    }
    if (ambiguous.has(item.name)) {
      /* More than one Metadata path answers to this name, so the match says
         nothing about which item was priced. Report it and enrich nothing —
         a wrong item class is worse than a missing one. */
      coverage.ambiguous += 1;
      if (coverage.ambiguousNames.length < 40) coverage.ambiguousNames.push(item.name);
      if (!item.identity) item.identity = "name-ambiguous";
      continue;
    }
    coverage.byName += 1;
    if (!item.itemClass && matched.itemClass) item.itemClass = matched.itemClass;
    if ((!item.tags || !item.tags.length) && matched.tags.length) item.tags = matched.tags;
    if (!item.metadataPath && matched.metadataPath) item.metadataPath = matched.metadataPath;
    if (!item.identity) item.identity = "name";
  }
  return coverage;
}

// Historical labels from RePoE's PoE 1 exports 2570e6be (3.27) and
// 220a34f7 (3.28). Some paths have since been reused for different scarabs.
// The Cloister capitalization and Makanui article follow the exchange codes.
const legacyScarabs = new Map([
  ["Abyss Scarab of Emptiness", "ScarabAbyssNew3"],
  ["Abyss Scarab of Edifice", "ScarabAbyssNew4"],
  ["Abyss Scarab of Profound Depth", "ScarabAbyssNew5"],
  ["Betrayal Scarab of Perpetuation", "ScarabBetrayal4"],
  ["Breach Scarab", "ScarabBreachNew1"],
  ["Breach Scarab of Lordship", "ScarabBreachNew3"],
  ["Breach Scarab of Splintering", "ScarabBreachNew4"],
  ["Breach Scarab of Snares", "ScarabBreachNew5"],
  ["Divination Scarab of the Cloister", "ScarabDivinationCardsNew1"],
  ["Expedition Scarab of the Skald", "ScarabExpedition4"],
  ["Influencing Scarab of Conversion", "ScarabInfluenceNew4"],
  ["Legion Scarab of Command", "ScarabLegionNew3"],
]);

function reviewedMatch(item, family, archived) {
  if (item.gggId || item.metadataPath || item.key || item.exchangeSource === "GGG" || typeof item.name !== "string"
    || item.id !== item.name.toLowerCase().replaceAll(" ", "-")) return null;
  // Both Delve variants share a label. The exchange codes specifically trade
  // the stackable versions, in order of socket count.
  if (family === "resonators" && item.identity === "name-ambiguous") {
    const sockets = ["Primitive", "Potent", "Powerful", "Prime"]
      .findIndex((tier) => item.name === tier + " Chaotic Resonator") + 1;
    if (sockets) return {
      metadataPath: "Metadata/Items/Delve/DelveStackableSocketableCurrencyReroll" + sockets,
      itemClass: "DelveStackableSocketableCurrency",
    };
  }
  if (!archived || item.identity) return null;
  if (family === "scarabs" && legacyScarabs.has(item.name)) {
    return { metadataPath: "Metadata/Items/Scarabs/" + legacyScarabs.get(item.name), itemClass: "MapFragment", tags: ["scarab"] };
  }
  if (family === "astrolabes" && item.name === "Enshrouded Astrolabe") {
    return { metadataPath: "Metadata/Items/Currency/AstrolabeDelirium", itemClass: "StackableCurrency" };
  }
  if (family === "tattoos" && item.name === "Journey Tattoo of the Makanui") {
    return { metadataPath: "Metadata/Items/Currency/AncestralTattooSpecialUnique6", itemClass: "StackableCurrency" };
  }
  return null;
}

// Apply the same review to fresh and carried snapshots. Only move entries
// explicitly listed in the original coverage. History-only rows in an archive
// had no source observation and must stay outside the coverage denominator.
export function reviewFamilyMetadata(items, coverage, classification, archived) {
  const { family } = coverage;
  const reason = family === "resonators" ? "ambiguous" : "unmatched";
  const names = coverage[reason + "Names"];
  let repaired = 0;
  for (const item of items) {
    if (!(coverage[reason] > 0) || !Array.isArray(names) || !names.includes(item.name)) continue;
    const match = reviewedMatch(item, family, archived);
    if (!match || (item.itemClass && item.itemClass !== match.itemClass)) continue;
    if (match.tags && Array.isArray(item.tags)) match.tags = [...new Set([...item.tags, ...match.tags])];
    Object.assign(item, match, { identity: "name" });
    names.splice(names.indexOf(item.name), 1);
    coverage[reason] -= 1;
    coverage.byName += 1;
    repaired += 1;
  }
  let reclassified = 0;
  if (classification?.name && (repaired || family === "fossils")) {
    const observed = items.filter((item) => item.id != null || item.identity || item.gggId);
    const next = classificationCoverage(observed, family);
    if (next.total === classification.total && next.metadata > classification.metadata) {
      reclassified = next.metadata - classification.metadata;
      Object.assign(classification, next);
    }
  }
  return { repaired, reclassified };
}
