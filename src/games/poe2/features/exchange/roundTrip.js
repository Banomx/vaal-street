import { buildExchangeRouteTimeline, EXALTED_ID, DIVINE_ID, CHAOS_ID } from "./exchangeDesk.js";

// Gold per unit requested, from https://poe2db.tw/us/Currency_Exchange.
// Unknown fees leave the entire estimate blank.
export const fees = {
  "Expedition Logbook":1500, "Ancient Rib":1500, "Ancient Jawbone":1500, "Ancient Collarbone":1500,
  "Perfect Orb of Augmentation":180, "Perfect Orb of Transmutation":450, "Breachstone":1500, "Omen of Bartering":120,
  "Exalted Orb":120, "Divine Orb":800, "Chaos Orb":160, "Regal Orb":120, "Orb of Chance":1000,
  "Vaal Orb":160, "Orb of Alchemy":200, "Orb of Annulment":1000, "Orb of Augmentation":20,
  "Orb of Transmutation":50, "Artificer's Orb":1000, "Fracturing Orb":1000, "Simulacrum":1000,
  "Breach Splinter":3, "Simulacrum Splinter":3, "Gemcutter's Prism":1000, "Regal Shard":12,
  "Lesser Jeweller's Orb":200, "Greater Jeweller's Orb":600, "Perfect Jeweller's Orb":1000,
  "Greater Exalted Orb":360, "Perfect Exalted Orb":1000, "Greater Chaos Orb":500, "Perfect Chaos Orb":1500,
};

export function stale(at) {
  return !Number.isFinite(Date.parse(at)) || Date.now()-Date.parse(at) > 3*3600e3;
}

export function roundTrip(name, buy, sell, budget, slip) {
  if (!(budget > 0 && slip >= 0 && slip < 1) || buy.quoteId === sell.quoteId) return null;
  const indirectBuy = buy.quoteId !== EXALTED_ID, indirectSell = sell.quoteId !== EXALTED_ID;
  const flow = Math.min(buy.limitingTurnoverExalted,sell.limitingTurnoverExalted);
  const limit = Math.min(budget, .1 * flow);
  // Cap both legs at 10% of observed hourly flow. Round payments up
  // and receipts down at every conversion, including the intermediate orb.
  const funds = indirectBuy ? Math.floor(limit / (buy.normalizationRate * (1+slip))) : Math.floor(limit);
  const units = Math.floor(Math.min(.1*buy.itemVolume,.1*sell.itemVolume,
    .1*flow/sell.priceExalted, funds / (buy.rateQuotePerItem * (1+slip))));
  const paid = Math.ceil(units * buy.rateQuotePerItem * (1+slip));
  const spent = indirectBuy ? Math.ceil(paid * buy.normalizationRate * (1+slip)) : paid;
  const taken = Math.floor(units * sell.rateQuotePerItem * (1-slip));
  const received = indirectSell ? Math.floor(taken * sell.normalizationRate * (1-slip)) : taken;
  if (!units || !received || spent > limit) return null;
  const gold = fees[name]*units + (indirectBuy ? fees[buy.quoteName]*paid : 0)
    + (indirectSell ? fees[sell.quoteName]*taken : 0) + received*fees["Exalted Orb"];
  return { name,buy,sell,units,spent,received,paid,taken,flow,net:received-spent,
    margin:(received-spent)/spent, gold:Number.isFinite(gold) ? gold : null };
}

export function opportunities(rows, budget = 1000, slip = .01) {
  const results = [];
  for (const row of rows) {
    const routes = row.routeOptions.filter(r => r.limitingTurnoverExalted >= 1000 && r.itemVolume >= 10 && r.rangePercent <= 1 && [EXALTED_ID,DIVINE_ID,CHAOS_ID].includes(r.quoteId));
    let best;
    for (const buy of routes) for (const sell of routes) {
      if (buy.priceExalted >= sell.priceExalted) continue;
      const trip = roundTrip(row.name,buy,sell,budget,slip);
      if (trip && (!best || trip.net > best.net)) best = trip;
    }
    if (best) results.push({...best,itemId:row.itemId});
  }
  return results.sort((a,b) => b.net-a.net || b.flow-a.flow);
}

export function tripHistory(history, trip, budget, slip, hours) {
  if (!trip) return [];
  const series = route => new Map(buildExchangeRouteTimeline(history,trip.itemId,route.quoteId,{rangeHours:hours})
    .points.map(p => [p.at,{ ...p,priceExalted:p.price,quoteId:route.quoteId,quoteName:route.quoteName }]));
  const buy = series(trip.buy), sell = series(trip.sell);
  const times = (history?.snapshots || []).map(s => Date.parse(s.at)).filter(Number.isFinite).sort((a,b)=>a-b);
  const points = [];
  for (const at of times.filter(t => t >= times.at(-1)-hours*3600e3)) {
    const a=buy.get(at), b=sell.get(at);
    const valid = [a,b].every(r => r?.limitingTurnoverExalted >= 1000 && r.itemVolume >= 10 && r.high/r.low <= 2);
    if (at-points.at(-1)?.at > 5400e3) points.push({at:at-3600e3,value:null});
    points.push({at,value:valid ? roundTrip(trip.name,a,b,budget,slip)?.net ?? null : null});
  }
  return points;
}
