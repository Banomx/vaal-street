import assert from "node:assert/strict";
import { computeBoss, makePriceResolver, sanitizeSettings } from "../../../src/games/poe2/features/bosses/bossProfit.js";
import { bossRisk, jackpot } from "../../../src/games/poe2/features/bosses/risk.js";
import { reprice, strategies } from "../../../src/games/poe2/features/ledger/analysis.js";
import { mapPlan } from "../../../src/games/poe2/features/farms/mapPlan.js";
import { rank } from "../../../src/games/poe2/features/finder/finder.js";
import { conversions, recipes } from "../../../src/games/poe2/features/conversions/recipes.js";
import { opportunities, roundTrip, tripHistory } from "../../../src/games/poe2/features/exchange/roundTrip.js";
import { EXALTED_ID, DIVINE_ID } from "../../../src/games/poe2/features/exchange/exchangeDesk.js";

const boss = { id:"b", groups:[
  { id:"a", kind:"pool", drops:[{item:"A",rate:3},{item:"B",rate:1}] },
  { id:"b", kind:"independent", drops:[{item:"Rare",rate:.02}] },
  { id:"c", kind:"fixed", drops:[{item:"C",rate:1.2}] },
]};
const resolve = makePriceResolver({ A:{exalted:1}, B:{exalted:1}, Rare:{exalted:1000}, C:{exalted:1} });
assert.equal(computeBoss(boss,resolve).net,null);
const row = computeBoss(boss,resolve,{access:5,ttkSeconds:40,overhead:20});
assert.equal(row.runSeconds,60);
assert.equal(row.profitPerHour,row.net*60);
assert.equal(jackpot(row).item,"Rare");
const [one,batch] = bossRisk(row,[1,20]);
assert.ok(Math.abs(one.loss-.98)<.015);
assert.equal(one.median,-3);
assert.ok(Math.abs(batch.win-(1-.98**20))<.025);
assert.ok(batch.median < 0 && batch.mean > 0);
assert.deepEqual(bossRisk(row,[1,20]),[one,batch]);
assert.equal(bossRisk(computeBoss(boss,makePriceResolver({}),{access:0})),null);
const custom = sanitizeSettings({ rateOverrides:{[row.allLines[2].key]:0} });
assert.equal(computeBoss(boss,resolve,{...custom,access:0}).gross,2.2);

const log = {label:"A",activity:"farm-a",runs:2,minutes:20,cost:8,net:6,sold:10,lines:[{name:"A",quantity:2,unit:7}]};
const prices = {A:{exalted:11}};
assert.equal(reprice(log,{}),null);
assert.equal(reprice(log,prices).hourly,42);
assert.equal(log.net,6);
const [group,other] = strategies([log,{...log,minutes:40},{...log,activity:"farm-b",minutes:60}],prices);
assert.equal(group.count,2);
assert.equal(group.hourly,28);
assert.equal(group.soldHourly,4);
assert.equal(group.trimmed,6);
assert.equal(group.loss,0);
assert.equal(group.drops[0].perRun,1);
assert.equal(other.count,1);
const plan = mapPlan({source:group.key,tablets:2,maps:4,stone:1,extra:2},4,group);
assert.deepEqual([plan.cost,plan.net,plan.ceiling,plan.hourly],[5,6,16,24]);
assert.equal(mapPlan({loot:60},undefined),null);
assert.equal(mapPlan({source:group.key},4),null);
assert.equal(mapPlan({loot:60,maps:0},4),null);
const strategy = {type:"map",minutes:10,net:12,cost:15,loss:.2,safer:3};
assert.equal(rank([strategy],{budget:"31"})[0].total,24);
assert.equal(rank([strategy],{minutes:"9"}).length,0);
assert.equal(rank([strategy],{speed:"200",mode:"steady"})[0].hourly,36);
assert.equal(rank([{...strategy,loss:null}],{risk:".25"}).length,0);
assert.equal(rank([{...strategy,minutes:null,tab:"bosses"}],{fallback:"5"})[0].hourly,144);
assert.equal(rank([strategy],{minimum:"73"}).length,0);

assert.equal(new Set(recipes.map(r=>r.input)).size,53);
const quote = (exalted,volume1H) => ({exalted,volume1H,marketHour:"2026-01-01T00:00:00Z"});
const shards = {"Regal Shard":quote(1,1000),"Regal Orb":quote(13,100)};
const [recipe] = conversions(shards,2,0);
assert.deepEqual([recipe.amount,recipe.net,recipe.qualified],[20,6,true]);
assert.equal(conversions(shards,11,.01)[0].qualified,false);
assert.equal(conversions(shards,1.5,0).length,0);
assert.equal(conversions({},1,0).length,0);

const a = {priceExalted:10,rateQuotePerItem:10,normalizationRate:1,itemVolume:500,limitingTurnoverExalted:5000,quoteId:EXALTED_ID,rangePercent:.25};
const b = {...a,priceExalted:15,rateQuotePerItem:.15,normalizationRate:100,quoteId:DIVINE_ID,quoteName:"Divine Orb"};
const trip = roundTrip("Chaos Orb",a,b,205,0);
assert.deepEqual([trip.units,trip.spent,trip.received,trip.gold],[20,200,300,41600]);
assert.equal(roundTrip("Chaos Orb",a,a,100,0),null);
assert.equal(roundTrip("Missing",a,b,205,0).gold,null);
assert.ok(roundTrip("Chaos Orb",a,b,205,.01).net < trip.net);
assert.equal(roundTrip("Chaos Orb",a,b,5,0),null);
assert.equal(opportunities([{routeOptions:[a,{...b,itemVolume:1}]}]).length,0);
assert.deepEqual(tripHistory(null,trip,200,0,24),[]);
console.log("PoE 2 risk, strategy ranking, map plans, ledger repricing, recipes and exchange sizing passed.");
