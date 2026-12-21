import { CHAOS_ID, DIVINE_ID, EXALTED_ID, canonicalPairKey, compactQuote } from "../exchange/exchangeDesk.js";

const HOUR = 3600e3;
const bases = { exalted: EXALTED_ID, chaos: CHAOS_ID };
const excluded = new Set([DIVINE_ID, EXALTED_ID, CHAOS_ID]);

export const DEFAULT_STOCK_HOURS = 24;
export const stockBasis = currency => currency === "chaos" ? "chaos" : "exalted";

export function stockPercent(value) {
  if (value == null) return "—";
  const digits = Math.abs(value) < .01 ? 2 : 1;
  return (value > 0 ? "+" : "") + (100 * value).toLocaleString(undefined, { maximumFractionDigits:digits }) + "%";
}

// Require a real quote in this hour. Smooth the rate with up to two
// preceding hours so an isolated fill cannot determine the ranking.
function series(hours, indices, item, quote) {
  const key = canonicalPairKey(item, quote);
  const index = indices.get(key);
  if (index == null) return null;
  const raw = hours.map(hour => {
    const trade = compactQuote(hour?.get(index), key, item, quote);
    return trade?.itemVolume >= 10 && Number.isFinite(trade.rate) && trade.rate > 0 ? trade : null;
  });
  const prices = raw.slice(2).map((current, i) => {
    if (!current) return null;
    const rates = raw.slice(i, i+3).filter(Boolean).map(q => q.rate).sort((a,b) => a-b);
    if (rates.length === 3) return rates[1];
    return rates.length === 2 ? (rates[0]+rates[1])/2 : null;
  });
  return { prices, raw, volume: raw.at(-1)?.itemVolume, last: raw.at(-1)?.rate };
}

function covered(values) {
  if (!values[0] || !values.at(-1)) return false;
  let gap = 0, count = 0;
  for (const value of values) {
    if (value) { count++; gap = 0; }
    else if (++gap > 3) return false;
  }
  return count >= .75 * values.length;
}

function median(values) {
  const sorted = values.slice().sort((a,b) => a-b);
  const mid = Math.floor(sorted.length/2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2;
}

// Exclude the baseline and the two earlier smoothing hours from activity.
// Unit volume is reported per market hour, not per individual transaction.
function activity(market, divine) {
  const units = [], turnover = [];
  for (let i=3; i<market.raw.length; i++) {
    const trade = market.raw[i];
    const rate = divine ? divine.raw[i]?.rate : 1;
    if (!trade || !rate) continue;
    units.push(trade.itemVolume);
    turnover.push(trade.itemVolume * trade.rate / rate);
  }
  if (!units.length) return null;
  const typical = median(units);
  const peakShare = Math.max(...units)/units.reduce((a,b) => a+b, 0);
  return { typical, steady:typical >= 20 && median(turnover) >= 5 && peakShare <= .25 };
}

function checkTrading(market, trades, divine, activeHours, windowHours) {
  if (activeHours < .9 * windowHours) return "Infrequent trading";
  if (!market.activity.steady || !trades.activity.steady) return "Thin or concentrated volume";
  for (const pair of [market, trades, divine]) {
    // At the retention boundary only two baseline observations may survive.
    // In that case both must be close to their midpoint.
    const tolerance = pair.raw.slice(0,3).every(Boolean) ? .25 : .1;
    if (Math.abs(pair.raw[2].rate / pair.prices[0] - 1) > tolerance) return "Unusual starting price";
    if (!pair.raw.slice(-3).every(Boolean)) return "Incomplete recent prices";
    if (Math.abs(pair.last / pair.prices.at(-1) - 1) > .25) return "Unusual latest price";
  }
  if (Math.abs(market.last / divine.last / trades.last - 1) > .25 ||
      Math.abs(market.prices[0] / divine.prices[0] / trades.prices[0] - 1) > .25)
    return "Markets disagree on price";
  return null;
}

export function topTen(rows) {
  return rows.filter(row => row.confirmed && !row.warning).slice(0,10);
}

// All returns use the same currency and the same two market hours.
// Example: +20% item and +10% Divine buys 1.20/1.10 - 1 = 9.09% more Divines.
export function stockMarket(history, exchange, league, basis, windowHours, now = Date.now()) {
  const at = Date.parse(exchange?.marketHour);
  const empty = reason => ({ at, rows: [], reason });
  if (!history?.snapshots?.length || !exchange?.items || history.league !== league || exchange.league !== league)
    return empty("No matching exchange history for this league.");
  if (!Number.isFinite(at) || now-at > 3*HOUR || at-now > .25*HOUR)
    return empty("The exchange snapshot is out of date. Rankings will resume with fresh trades.");

  const start = at - windowHours*HOUR;
  const snapshots = new Map();
  for (const snapshot of history.snapshots) {
    const time = Date.parse(snapshot.at);
    if (time >= start-2*HOUR && time <= at)
      snapshots.set(time, new Map(snapshot.pairs.map(row => [row[0], row])));
  }
  const hours = Array.from({length:windowHours+3}, (_,i) => snapshots.get(start+(i-2)*HOUR));
  const indices = new Map((history.pairKeys || []).map((key,i) => [key,i]));
  const currency = bases[basis];
  const divine = series(hours, indices, DIVINE_ID, currency);
  if (!divine || !covered(divine.prices))
    return empty("Not enough matching Divine trades for this window. Try another currency or a shorter period.");

  const benchmark = divine.prices.map(value => value && value/divine.prices[0]-1);
  const rows = [];
  for (const [itemId, item] of Object.entries(exchange.items)) {
    if (!item.name || excluded.has(itemId)) continue;
    const market = series(hours, indices, itemId, currency);
    if (!market || !market.last || market.volume * market.last < 5 * divine.last) continue;
    const matched = market.prices.map((value,i) => divine.prices[i] && value);
    if (!covered(matched)) continue;
    const trades = series(hours, indices, itemId, DIVINE_ID);
    const gain = matched.at(-1)/matched[0]-1;
    const relative = (1+gain)/(1+benchmark.at(-1))-1;
    const recent = covered(matched.slice(-7))
      ? (matched.at(-1)/matched.at(-7))/(divine.prices.at(-1)/divine.prices.at(-7))-1 : null;
    const direct = trades && covered(trades.prices) ? trades.prices.at(-1)/trades.prices[0]-1 : null;
    const confirmed = gain > 0 && relative > 0 && direct > 0;
    market.activity = activity(market, divine);
    if (trades) trades.activity = activity(trades);
    const activeHours = market.raw.slice(3).filter((quote,i) =>
      quote && divine.raw[i+3] && trades?.raw[i+3]).length;
    const warning = confirmed ? checkTrading(market, trades, divine, activeHours, windowHours) : null;
    rows.push({
      itemId, name:item.name, omen:/^Omen of /i.test(item.name),
      price:market.last, volume:market.volume, divPrice:trades?.last ?? null,
      gain, relative, recent, direct, warning, activeHours,
      typical:market.activity.typical, directTypical:trades?.activity?.typical,
      confirmed, score:confirmed ? Math.min(relative, direct) : null,
      chart:matched.map((value,i) => ({ at:start+i*HOUR,
        item:value ? value/matched[0]-1 : null, divine:benchmark[i] })),
    });
  }
  // Don't let a large jump on just one pair dominate the shortlist.
  rows.sort((a,b) => Number(b.confirmed)-Number(a.confirmed) || (b.score ?? b.relative)-(a.score ?? a.relative)
    || b.activeHours-a.activeHours || b.typical-a.typical);
  return { at, rows, benchmark:benchmark.at(-1), divine:divine.last };
}
