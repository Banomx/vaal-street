import assert from "node:assert/strict";
import { stockBasis, stockMarket, stockPercent, topTen } from "../../../src/games/poe2/features/stock/stockMarket.js";
import { stockHighlights } from "../../../src/games/poe2/features/overview/overviewHighlights.js";
import { CHAOS_ID, DIVINE_ID, EXALTED_ID, canonicalPairKey } from "../../../src/games/poe2/features/exchange/exchangeDesk.js";

const HOUR = 3600e3, end = Date.UTC(2026,11,20,20);
const exchange = { league:"Test", marketHour:new Date(end).toISOString(), items:{
  A:{name:"Omen of Light"}, B:{name:"Rune"}, C:{name:"Catalyst"},
  [DIVINE_ID]:{name:"Divine Orb"}, [CHAOS_ID]:{name:"Chaos Orb"}, [EXALTED_ID]:{name:"Exalted Orb"}
} };
const pairs = [
  [DIVINE_ID, EXALTED_ID, 100,110], [DIVINE_ID, CHAOS_ID,10,13],
  ["A",EXALTED_ID,200,240], ["A",DIVINE_ID,2,2.2], ["A",CHAOS_ID,20,24],
  ["B",EXALTED_ID,50,100], ["B",DIVINE_ID,.5,.51],
  ["C",EXALTED_ID,100,105], ["C",DIVINE_ID,1,.95],
];
const history = {
  league:"Test", pairKeys:pairs.map(([item,quote])=>canonicalPairKey(item,quote)),
  snapshots:Array.from({length:27}, (_,i)=>({
    at:new Date(end-(26-i)*HOUR).toISOString(),
    pairs:pairs.map(([item,quote,start,last],idx)=>{
      const rate = i < 18 ? start : last;
      const ratio = item < quote ? rate : 1/rate;
      return [idx,1000,1000,ratio,ratio,ratio];
    }),
  })),
};
const run = (h=history, basis="exalted", now=end) => stockMarket(h,exchange,"Test",basis,24,now);
const report = run();
assert.deepEqual(report.rows.map(r=>r.itemId), ["A","B","C"],"rank by weaker confirmation and exclude benchmark currencies");
const [a,b,c] = report.rows;
assert.ok(a.omen && a.confirmed);
assert.ok(Math.abs(a.relative - (1.2/1.1 - 1)) < 1e-10);
assert.ok(Math.abs(a.score-a.relative) < 1e-10);
assert.ok(Math.abs(b.score-.02)<1e-10);
assert.ok(c.gain>0 && !c.confirmed && c.relative<0);
assert.equal(a.recent,0);
assert.equal(a.chart[0].item,0);
assert.equal(a.chart.at(-1).divine,report.benchmark);
assert.equal(run(history,"chaos").rows[0].confirmed,false,"same item trails a faster Chaos benchmark");
assert.ok(run(null).reason);
assert.ok(run({...history,league:"Other"}).reason);
assert.ok(run(history,"exalted",end+4*HOUR).reason);
assert.ok(run({...history,snapshots:history.snapshots.slice(0,-1)}).reason);
const gap = structuredClone(history);
gap.snapshots.splice(10,1);
assert.equal(run(gap).rows[0].chart[8].item,null,"don't draw through a missing hour");
gap.snapshots.splice(10,4);
assert.ok(run(gap).reason);
const sparse = structuredClone(history);
sparse.snapshots.splice(-5,2);
assert.equal(run(sparse).rows[0].recent,null,"6h performance requires its own coverage");
const thin = structuredClone(history);
thin.snapshots.at(-1).pairs[2][1] = 1;
assert.ok(!run(thin).rows.some(row=>row.itemId==="A"));
const missing = structuredClone(history);
missing.snapshots.at(-1).pairs.splice(3,1);
assert.equal(run(missing).rows.find(row=>row.itemId==="A").confirmed,false);
const spike = structuredClone(history);
spike.snapshots.at(-1).pairs[2][3] = 20000;
assert.equal(run(spike).rows[0].relative,a.relative,"one spike does not distort the three-hour median");
assert.deepEqual(topTen(report.rows),[a],"inconsistent Divine and Exalted quotes are not ranked");
assert.equal(a.activeHours,24,"exclude the baseline and smoothing hours");
assert.equal(a.typical,1000);
assert.equal(a.directTypical,1000);
assert.equal(topTen(run(spike).rows).length,0,"a dislocated last quote fails even if the median is sound");

const burst = structuredClone(history);
burst.snapshots.at(-1).pairs[3][1] = 100000;
const burstRow = run(burst).rows.find(row=>row.itemId==="A");
assert.equal(burstRow.directTypical,1000);
assert.equal(burstRow.warning,"Thin or concentrated volume","a single hour dominates the Divine market");
const quiet = structuredClone(history);
for (const snapshot of quiet.snapshots.slice(3,-1)) snapshot.pairs[2][1]=12;
assert.equal(topTen(run(quiet).rows).length,0,"one liquid hour does not establish a typical market");
const intermittent = structuredClone(history);
for (const i of [6,12,16]) intermittent.snapshots[i].pairs[3][1]=2;
const inactive = run(intermittent).rows.find(row=>row.itemId==="A");
assert.equal(inactive.activeHours,21);
assert.equal(inactive.warning,"Infrequent trading");
const many = Array.from({length:12},(_,i)=>({...a,itemId:String(i)}));
assert.deepEqual(topTen([b,...many]),many.slice(0,10),"filter outliers before taking the top ten");
assert.deepEqual(topTen([c]),[]);
const source = [b, many[0], c, ...many.slice(1)];
let destination;
const panel = stockHighlights(source, stockBasis("smart"), (...args) => { destination = args; });
assert.deepEqual(panel.rows.map(row => row.id), topTen(source).slice(0,3).map(row => row.itemId));
assert.match(panel.unit, /24h.*Exalted/);
assert.equal(panel.rows[0].value, stockPercent(a.relative));
assert.match(panel.rows[0].evidence, /24\/24 active hours/);
panel.rows[2].open();
assert.deepEqual(destination, ["stocks", "2"]);
assert.equal(stockHighlights(report.rows, "exalted").rows.length, 1, "never pad a short ranking");
const chaos = stockHighlights(run(history, stockBasis("chaos")).rows, "chaos");
assert.match(chaos.unit, /Chaos/);
assert.deepEqual(chaos.rows, []);
assert.deepEqual(stockHighlights(run(history, "exalted", end+4*HOUR).rows, "exalted").rows, []);
console.log("Stock Market returns, liquidity, coverage, outliers and top ten passed.");
