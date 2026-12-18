import assert from "node:assert/strict";
import { rateTrend } from "../../../src/shared/data/rateTrend.js";
import { divineCost } from "../../../src/games/poe1/features/overview/overviewTrends.js";
import { currencyPairs } from "../../../src/games/poe2/features/overview/overviewHighlights.js";
import { canonicalPairKey, CHAOS_ID, DIVINE_ID, EXALTED_ID } from "../../../src/games/poe2/features/exchange/exchangeDesk.js";

const HOUR = 3600e3;
const asOf = Date.UTC(2026, 11, 18, 18);
const make = getRate => Array.from({length:49}, (_,i) => ({ at:asOf-(48-i)*HOUR, rate:getRate(i) }));
const signal = (points, options={}, hours=24) => rateTrend({points,asOf,...options},hours,asOf+HOUR);
const rising = make(i=>100+i);
assert.equal(signal(rising).action,"Convert some");
assert.equal(signal(make(i=>200-i)).action,"Wait");
assert.equal(signal(make(i=>100+i/100)).action,"No rush");
assert.equal(signal(make(i=>i>42 ? 135 : 100+i)).action,"Hold for now");
assert.equal(signal(make(i=>i===48 ? 125 : 100)).action,"No rush","One spike cannot trigger a buy");
assert.equal(signal(rising,{},6).confirm,24);
assert.equal(signal(rising,{},48).plot.length,49);
assert.equal(signal(rising,{},1).plot.length,2);
assert.equal(signal(rising,{thin:true}).action,"No signal");
assert.equal(signal(rising,{stale:true}).action,"No signal");
assert.equal(rateTrend({points:rising,asOf},24,asOf+4*HOUR).action,"No signal");
assert.equal(signal(rising.slice(0,-1)).action,"No signal");
assert.equal(signal(rising.slice(-8)).action,"No signal");
assert.equal(signal(rising.filter((_,i)=>i<29 || i>34)).action,"No signal");
assert.ok(signal(rising.filter((_,i)=>i!==37)).plot.some(p => p.rate===null));
assert.equal(signal([]).last,undefined);
assert.equal(signal([...rising, ...rising]).plot.length,25);

const league="Test";
const origin = new Date(asOf-48*HOUR).toISOString();
const history = rising.map((p,i)=>({ day:Math.round(i/24*100)/100,rate:p.rate }));
const info = {league,historyOrigin:origin,generatedAt:new Date(asOf).toISOString()};
assert.equal(rateTrend(divineCost(history,info,league),24,asOf).action,"Convert some");
assert.deepEqual(divineCost(history,info,"Other").points,[]);
assert.deepEqual(divineCost(history,{league},league).points,[]);

const exchange = { league,marketHour:info.generatedAt };
const pairs = { league, pairKeys:[canonicalPairKey(EXALTED_ID,DIVINE_ID),canonicalPairKey(CHAOS_ID,DIVINE_ID),
  canonicalPairKey(EXALTED_ID,CHAOS_ID)], snapshots:[{at:info.generatedAt,
  pairs:[[0,2000,10,.005,.004,.006],[1,10,250,25,24,26],[2,100,9,.09,.08,.1]]}] };
const costs = currencyPairs(pairs,exchange,league);
assert.equal(costs[0].points[0].rate,200);
assert.equal(costs[1].points[0].rate,25,"Use actual Chaos per Divine, even when indirect prices differ");
assert.equal(costs[2].points[0].rate,1/.09);
assert.equal(costs[2].thin,true);
assert.equal(costs[0].thin,false);
assert.ok(currencyPairs(pairs,exchange,"Other").every(row=>!row.points.length));
assert.ok(currencyPairs(null,null,league).every(row=>!row.points.length));
console.log("Overview currency directions, pair orientation, gaps and stale data passed.");
