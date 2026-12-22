import { exchangeRouteTimelineFromPrepared, recentSignalHistory, median, EXALTED_ID, DIVINE_ID, CHAOS_ID } from "./exchangeDesk.js";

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
  const age = Date.now()-Date.parse(at);
  return !Number.isFinite(age) || age < -5*60e3 || age > 3*3600e3;
}

export function roundTrip(name, buy, sell, budget, slip, fixedUnits = null) {
  if (!Number.isFinite(budget) || !(budget > 0 && slip >= 0 && slip < 1) || buy.quoteId === sell.quoteId) return null;
  const indirectBuy = buy.quoteId !== EXALTED_ID, indirectSell = sell.quoteId !== EXALTED_ID;
  const flow = Math.min(buy.limitingTurnoverExalted,sell.limitingTurnoverExalted);
  const limit = Math.min(budget, .1 * flow);
  // Cap both legs at 10% of observed hourly flow. Round payments up
  // and receipts down at every conversion, including the intermediate orb.
  const buyEx = indirectBuy ? buy.normalizationRate * (1+slip) : 1;
  const sellEx = indirectSell ? sell.normalizationRate * (1-slip) : 1;
  const ask = buy.rateQuotePerItem * (1+slip), bid = sell.rateQuotePerItem * (1-slip);
  if (![buyEx,sellEx,ask,bid].every(n => Number.isFinite(n) && n > 0)) return null;
  const funds = Math.floor(Math.floor(limit) / buyEx);
  const capacity = Math.floor(Math.min(.1*buy.itemVolume,.1*sell.itemVolume,
    .1*flow/sell.priceExalted, funds / ask));
  const size = fixedUnits ?? capacity;
  if (!Number.isSafeInteger(capacity) || !Number.isSafeInteger(size) || size < 1 || size > capacity) return null;

  // Rounding can charge for extra items without earning another whole orb.
  // Stop when even the unrounded proceeds cannot match the best net so far.
  let best = null;
  const spread = bid*sellEx - ask*buyEx;
  for (let n = size; n > 0; n--) {
    const paid = Math.ceil(n * ask), taken = Math.floor(n * bid);
    const spent = Math.ceil(paid * buyEx), received = Math.floor(taken * sellEx);
    if (!received) break;
    if (spent <= limit && (!best || (received-spent > 0 && received-spent >= best.net))) {
      best = { units:n, paid, taken, spent, received, net:received-spent };
    }
    if (fixedUnits != null || (n-1)*spread < Math.max(1,best?.net ?? 0) - 1e-8) break;
  }
  if (!best) return null;
  const { units, paid, taken, spent, received } = best;
  const gold = fees[name]*units + (indirectBuy ? fees[buy.quoteName]*paid : 0)
    + (indirectSell ? fees[sell.quoteName]*taken : 0) + received*fees["Exalted Orb"];
  return { name,buy,sell,...best,flow,capacity,buyEx,sellEx,
    margin:(received-spent)/spent, gold:Number.isFinite(gold) ? gold : null };
}

// These are final whole-orb offers for the stack. Only intermediate
// currency conversions still use the slippage-adjusted exchange rate.
export function checkOrders(trip, pay, take) {
  if (![pay,take].every(n => Number.isSafeInteger(n) && n > 0)) return null;
  const spent = Math.ceil(pay * trip.buyEx), received = Math.floor(take * trip.sellEx);
  if (![spent,received].every(Number.isSafeInteger)) return null;
  return { spent, received, net:received-spent,
    maxPay:Math.floor((received-1) / trip.buyEx), minTake:Math.ceil((spent+1) / trip.sellEx) };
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

export function tripHistory(history, trip, budget, slip, hours, prepared = recentSignalHistory(history,hours)) {
  if (!trip || prepared.latestAt == null) return [];
  const series = route => new Map(exchangeRouteTimelineFromPrepared(prepared,trip.itemId,route.quoteId,hours)
    .points.map(p => [p.at,{ ...p,priceExalted:p.price,quoteId:route.quoteId,quoteName:route.quoteName }]));
  const buy = series(trip.buy), sell = series(trip.sell);
  return Array.from({length:hours}, (_,i) => {
    const at = prepared.latestAt - (hours-1-i)*3600e3;
    const a=buy.get(at), b=sell.get(at);
    const valid = [a,b].every(r => r?.limitingTurnoverExalted >= 1000 && r.itemVolume >= 10 && r.high/r.low <= 2);
    return {at,value:valid ? roundTrip(trip.name,a,b,budget,slip,trip.units)?.net ?? null : null};
  });
}

export function tripEvidence(points) {
  const values = points.map(p => p.value).filter(Number.isFinite);
  const wins = values.filter(v => v > 0).length;
  const repeated = points.at(-1)?.value > 0 && values.length >= Math.max(6,points.length/2)
    && wins >= values.length * .75;
  return { samples:values.length, wins, medianNet:median(values), repeated };
}

// Hold today's legs and quantity fixed. Optimizing each historical hour
// separately would overstate how often this specific order worked.
export function rankedTrips(rows, history, exchange, budget = 1000, slip = .01, hours = 24) {
  const trips = opportunities(rows,budget,slip);
  if (!trips.length) return [];
  const prepared = recentSignalHistory(history,hours);
  const aligned = history?.league && history.league === exchange?.league && prepared.latestAt === Date.parse(exchange.marketHour);
  return trips.map(trip => {
    const points = aligned ? tripHistory(history,trip,budget,slip,hours,prepared) : [];
    const evidence = tripEvidence(points);
    return { ...trip, points, ...evidence, repeated:trip.net > 0 && evidence.repeated };
  }).sort((a,b) => Number(b.repeated) - Number(a.repeated)
    || (a.repeated ? b.medianNet - a.medianNet : 0) || b.net - a.net);
}
