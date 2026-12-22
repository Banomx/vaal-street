import assert from "node:assert/strict";
import { ledgerStore, readLedger, sessionStats, soldStats, valueSession } from "../../../src/games/poe2/features/ledger/ledger.js";
import { buildPriceTimeline } from "../../../src/games/poe2/features/pricing/priceTimeline.js";
import { chartSamples } from "../../../src/games/poe2/features/pricing/chartSamples.js";

const draft = { runs: "4", cost: "8", minutes: "30", items: [{ name: "A", qty: "2" }, { name: "B", qty: "1" }] };
const prices = { A: { exalted: 10 }, B: { exalted: 4 } };
const session = valueSession(draft, prices);
assert.equal(soldStats([session]),null);
assert.deepEqual(soldStats([session,{...session,sold:0},{...session,sold:26,minutes:90}]),
  {count:2,net:10,hourly:5,difference:-22},"compare only sessions with receipts, including zero sales");
assert.deepEqual([session.gross, session.net, session.perRun, session.hourly], [24,16,4,32]);
assert.equal(valueSession(draft, { A: prices.A }).net, null);
assert.equal(valueSession({ ...draft, cost: "" }, prices).ready, false);
assert.equal(valueSession({ ...draft, minutes: "0" }, prices).hourly, null);
assert.equal(valueSession({ ...draft, runs: "1.5" }, prices).perRun, null);
assert.equal(valueSession({ ...draft, items: [] }, prices).net, null);
const loss = valueSession({ ...draft, items: [], empty: true, minutes: "90" }, prices);
assert.equal(loss.net, -8);
assert.equal(sessionStats([session, loss]).hourly, 4, "Total time weights the combined hourly rate");
const storage = new Map();
const adapter = { getItem: key => storage.get(key), setItem: (key,v) => storage.set(key,v) };
const saved = ledgerStore("A", adapter);
saved.save({ drafts: { custom: draft }, sessions: [{ ...session, label: "Trial", saved: 1 }] });
assert.equal(ledgerStore("B", adapter).load(), null);
prices.A.exalted = 88;
assert.equal(readLedger(saved.load()).sessions[0].net, 16, "Saved sessions retain original prices");
assert.equal(readLedger(saved.load()).drafts.custom.items.length, 2);
assert.deepEqual(readLedger({ sessions: [null, 4], drafts: { custom: false } }), { drafts: {}, sessions: [] });

const timestamps = [0,1,2,3,4,5].map(hour => new Date(hour * 3600e3).toISOString());
const history = { timestamps, series: { A: [2,null,5,6,null,null] } };
assert.equal(buildPriceTimeline(history, "A", {rangeHours: 1}).points.length, 0, "A stale item cannot shift the window backwards");
const { points } = buildPriceTimeline(history, "A");
assert.deepEqual(chartSamples(points, Date.parse(timestamps.at(-1))).map(row => row.value), [2,null,5,6]);
console.log("PoE 2 session valuation, storage and price gaps passed.");
