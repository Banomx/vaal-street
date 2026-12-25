import assert from "node:assert/strict";
import { collectAtlas, validAtlas } from "../../poe2/castles.mjs";
import { POE2_SCHEMA_VERSION } from "../../poe2/validate.mjs";
import { fortressPosition, projectBlocks, markerSize, placeLabels, WIDTH, HEIGHT } from "../../../src/games/poe2/features/castles/terrain.js";
import { buildAtlas, castleLeague, castleMatches, CASTLE_LEAGUES, validCastles } from "../../../src/games/poe2/features/castles/castles.js";

const [league, hc] = CASTLE_LEAGUES;
const at = new Date(Date.now() - 600000).toISOString();
const raw = {
  index: 0, block_x: -1, block_y: 4, faction: "Karui", account: "Example#1234",
  captured: at, commanders: 0, relative_strength: 0, adjacent_castle_indices: [7],
  flags: { HasWeapon: true, WeaponPreparing: true, BloodMoon: false }, weapon_ready_at: at,
};
const other = { ...raw, index: 7, block_x: 1, faction: "Maraketh", account: null,
  flags: { UnderAttack: true, BloodMoon: true }, adjacent_castle_indices: [0] };
const rows = [other, raw];
let payload = { data: rows, meta: { last_update: at } };
let requested;
const original = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  requested = url;
  assert.ok(new Headers(options.headers).get("User-Agent"));
  return new Response(JSON.stringify(payload), { status: 200 });
};
try {
  assert.equal(castleLeague("Standard"), null);
  assert.equal(castleLeague("Hardcore Conquerors of Wraeclast"), hc);
  assert.equal(await collectAtlas("Hardcore", null, POE2_SCHEMA_VERSION), null);
  assert.equal(requested, undefined);
  const doc = await collectAtlas(league, null, POE2_SCHEMA_VERSION);
  assert.equal(requested, "https://web.poecdn.com/api/endgame-castles/Conquerors%20of%20Wraeclast");
  assert.ok(validAtlas(doc, league));
  assert.equal(doc.generatedAt, at);
  assert.equal(doc.sources[0].accepted, 2);
  assert.equal(doc.sources[0].observedAt, at);
  assert.equal(validAtlas(doc, hc), false);
  assert.equal((await collectAtlas(hc, null, POE2_SCHEMA_VERSION)).league, hc);
  assert.match(requested, /\/HC%20Conquerors%20of%20Wraeclast$/);

  const atlas = buildAtlas(doc.castles);
  const c = atlas.byIndex.get(0);
  assert.equal(atlas.edges.length, 1, "bidirectional routes render once even with nonconsecutive IDs");
  assert.equal(c.neighbours[0].index, 7);
  const points = projectBlocks(atlas.nodes);
  assert.ok(points.get(0).x < points.get(7).x);
  assert.equal(points.get(0).y, points.get(7).y, "same block row");
  assert.ok(points.get(0).y > 0 && points.get(0).y < HEIGHT);
  assert.equal(projectBlocks([c]).get(0).x, WIDTH / 2);
  assert.equal(placeLabels(points, 1, 1).size, 0);
  assert.equal(placeLabels(points, 7, 1 / 7).size, 2);
  const row = projectBlocks([0, 1, 44].map((x, index) => ({ index, x, y: 1 })));
  assert.equal(markerSize(row.get(0), 1), row.get(0).scale, "keep tight neighbours at their original size");
  assert.ok(markerSize(row.get(2), 1) > markerSize(row.get(1), 1), "use space around isolated castles");
  assert.equal(markerSize(row.get(0), 3), markerSize(row.get(2), 3), "zoom makes room for both");
  const stacked = new Map([[0, { x: 120, y: 120, scale: 1 }], [7, { x: 120, y: 144, scale: 1 }]]);
  const labels = placeLabels(stacked, 2.25, .6);
  assert.notEqual(labels.get(0).x, 120, "move the label clear of the next roof");
  assert.equal(labels.get(7).x, 120);
  // Keep the projected castle positions fixed when the landmark moves.
  const hcPosition = fortressPosition(hc);
  assert.equal(fortressPosition("Hardcore " + league), hcPosition);
  assert.ok(fortressPosition(league).y < hcPosition.y);
  const north = new Map([[79, { x: 638, y: 439, scale: 1.03 }]]);
  assert.ok(placeLabels(north, 2.9, .45, hcPosition).get(79).x > north.get(79).x, "keep the Hardcore rampart clear");
  const east = new Map([[18, { x: 715, y: 542, scale: 1.05 }]]);
  assert.ok(placeLabels(east, 2.9, 1.2, hcPosition).get(18).x > east.get(18).x, "avoid the Ash caption on phones");
  const border = new Map([
    [48, { x: 637, y: 389, scale: 1.01 }],
    [75, { x: 688, y: 439, scale: 1.03 }], [63, { x: 385, y: 490, scale: 1.04 }],
    [62, { x: 460, y: 516, scale: 1.04 }], [30, { x: 461, y: 490, scale: 1.04 }],
  ]);
  const mobile = placeLabels(border, 2.9, 1.4);
  assert.ok(mobile.get(48).x > border.get(48).x, "keep the eastern wall clear");
  for (const id of [30, 62, 75]) assert.ok(mobile.has(id), "show fortress reference #" + id);
  assert.equal(c.commanders, 0);
  assert.equal(c.strength, 0);
  assert.equal(c.flags.includes("Blood moon"), false);
  assert.ok(castleMatches(c, "#0", "Karui", "Weapon"));
  assert.ok(castleMatches(c, "example#1234", "", "Front line"));
  assert.ok(castleMatches(c, "-1, 4", "", ""));
  assert.ok(!castleMatches(c, "1, 4", "", ""), "signed block coordinates are exact");
  assert.ok(castleMatches(atlas.byIndex.get(7), "1,4", "", ""));
  assert.ok(!castleMatches(c, "7", "", ""));
  assert.ok(!castleMatches(c, "", "Ezomyte", ""));
  assert.ok(castleMatches(atlas.byIndex.get(7), "", "", "Under attack"));
  assert.ok(castleMatches(atlas.byIndex.get(7), "", "", "Blood moon"));
  assert.ok(!validCastles([doc.castles[0], doc.castles[0]]));
  assert.ok(!validCastles([{ ...doc.castles[0], links: [99] }]));

  for (const data of [[], [raw], [{ ...raw, adjacent_castle_indices: [] }], [other, { ...raw, commanders: -1 }]]) {
    payload = { data, meta: { last_update: at } };
    const kept = await collectAtlas(league, doc, POE2_SCHEMA_VERSION);
    assert.deepEqual(kept.castles, doc.castles);
    assert.equal(kept.generatedAt, at);
    assert.equal(kept.sources[1].ok, false);
  }
  payload = { data: rows, meta: { last_update: "2020-01-01T00:00:00Z" } };
  assert.equal((await collectAtlas(league, doc, POE2_SCHEMA_VERSION)).generatedAt, at);
  globalThis.fetch = async () => new Response("No data", { status: 404 });
  assert.equal((await collectAtlas(hc, doc, POE2_SCHEMA_VERSION)).failure.status, 404, "cannot reuse another league");
  assert.ok(validAtlas(await collectAtlas(league, doc, POE2_SCHEMA_VERSION), league));
} finally {
  globalThis.fetch = original;
}
console.log("PoE 2 castle collection, recovery and navigation passed.");
