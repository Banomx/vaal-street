import { buildTabletFamilies, tabletFamilyTimeline } from "../farms/tabletFarms.js";
import { FAMILY_LABELS, FAMILY_ORDER, mechanicPools } from "../farms/mechanics.js";
import { buildBasketIndex, poolFlow } from "../farms/farmIndex.js";
import { windowEvidence } from "../../shared/marketWindow.js";
import { canonicalPairKey, compactQuote, CHAOS_ID, DIVINE_ID, EXALTED_ID } from "../exchange/exchangeDesk.js";
import { DEFAULT_STOCK_HOURS, stockPercent, topTen } from "../stock/stockMarket.js";

export function stockHighlights(rows, basis, onOpenTab) {
  const unit = basis === "chaos" ? "Chaos" : "Exalted";
  return {
    id: "stocks", title: "Stock Market", action: "Open Stock Market",
    unit: `${DEFAULT_STOCK_HOURS}h gain vs holding Divine · priced in ${unit}`,
    ranking: "Top 3 · ranked by the lower of both gains",
    rows: topTen(rows).slice(0, 3).map(row => ({
      id: row.itemId, title: row.name, value: stockPercent(row.relative), tone: "gain",
      evidence: `${row.activeHours}/${DEFAULT_STOCK_HOURS} active hours · ${stockPercent(row.direct)} in direct Divine trades`,
      open: () => onOpenTab("stocks", row.itemId),
    })),
  };
}

// Read the native pair in each hour. A Divine/Chaos cross-rate derived
// from Exalted legs can differ materially from completed direct trades.
export function currencyPairs(history, exchange, league) {
  const sameLeague = history?.league === league && exchange?.league === league;
  const asOf = Date.parse(exchange?.marketHour);
  return [
    ["Exalted", "Divine", EXALTED_ID, DIVINE_ID],
    ["Chaos", "Divine", CHAOS_ID, DIVINE_ID],
    ["Exalted", "Chaos", EXALTED_ID, CHAOS_ID],
  ].map(([from, to, source, target]) => {
    const key = canonicalPairKey(source, target);
    const index = history?.pairKeys?.indexOf(key) ?? -1;
    const points = [];
    if (sameLeague && index >= 0) for (const snapshot of history.snapshots || []) {
      const at = Date.parse(snapshot.at);
      if (at > asOf || at < asOf - 50*3600e3) continue;
      const quote = compactQuote(snapshot.pairs?.find(p => p[0] === index), key, target, source);
      if (quote?.rate) points.push({ at, rate:quote.rate, volume:quote.itemVolume });
    }
    return { from, to, asOf, points, thin: !points.some(p => p.at === asOf && p.volume >= 10) };
  });
}

// Compare one Divine at the same market hour. The two-hop average uses
// fractional rates, but the order estimate pays whole orbs on each leg.
export function divineRoute(pairs, now = Date.now()) {
  const pair = (from, to) => pairs.find(p => p.from === from && p.to === to);
  const legs = [pair("Exalted", "Divine"), pair("Exalted", "Chaos"), pair("Chaos", "Divine")];
  const at = legs[0]?.asOf;
  if (!Number.isFinite(at) || legs.some(p => p?.asOf !== at))
    return { reason: "Waiting for all three pairs from the same hour." };
  if (now-at > 3*3600e3 || at-now > .25*3600e3 || legs.some(p => p.stale))
    return { reason: "Exchange rates are out of date." };
  const quotes = legs.map(p => p.points.find(q => q.at === at));
  if (quotes.some(q => !Number.isFinite(q?.rate) || q.rate <= 0))
    return { reason: "Missing a trade price for this hour." };
  if (legs.some(p => p.thin))
    return { reason: "Too few trades to compare both routes." };

  const [direct, exPerChaos, chaosPerDivine] = quotes.map(q => q.rate);
  // Remove floating-point noise around exact whole-orb multiples.
  const whole = n => Math.ceil(n - Number.EPSILON*n);
  const chaos = whole(chaosPerDivine);
  if (quotes[1].volume < chaos)
    return { reason: "Too little Chaos traded to price one Divine." };
  const directCost = whole(direct), viaCost = whole(exPerChaos * chaos);
  const saved = Math.abs(viaCost - directCost);
  return { direct, via: exPerChaos * chaosPerDivine, chaos, directCost, viaCost, saved,
    cheaper: viaCost === directCost ? "tie" : viaCost < directCost ? "chaos" : "direct",
    discount: saved / Math.max(directCost, viaCost) };
}

// Reuse the farm tab's basket, entry alignment and evidence rules. This is
// relative price pressure, not a yield or profit estimate.
export function buildFarmHighlights(markets = {}, history = null) {
  const families = new Map(buildTabletFamilies(markets).map((family) => [family.id, family]));
  const pools = mechanicPools(markets);
  const ids = [...new Set([...FAMILY_ORDER, ...families.keys()])];
  const rows = ids.filter((id) => families.has(id) || pools[id]?.members.length).map((id) => {
    const family = families.get(id);
    const pool = pools[id];
    const timeline = family?.baselineName
      ? tabletFamilyTimeline(history, family, { currency: "exalted", rangeHours: 24, divineAdjusted: false }) : null;
    const index = pool ? buildBasketIndex(history, pool.members, {
      mode: "supply", rangeHours: 24, divineAdjusted: false,
      entryName: timeline?.points.length >= 2 ? family.baselineName : null,
    }) : null;
    const entryChange = index?.entryChange;
    const spread = index?.change != null && entryChange != null && entryChange > -1
      ? (1 + index.change) / (1 + entryChange) - 1 : null;
    const evidence = windowEvidence(index?.points || [], 24, Date.parse(history?.timestamps?.at(-1)));
    return {
      id, label: family?.label || FAMILY_LABELS[id] || id, spread, index, evidence,
      limited: evidence.samples < 4 || evidence.partial || evidence.stale || !!index?.equalFallback || !!index?.concentration.heavy,
      members: pool?.members.length || 0, flow: pool ? poolFlow(pool.members) : 0,
    };
  });
  return {
    pressure: rows.filter((row) => Number.isFinite(row.spread)).sort((a, b) => b.spread - a.spread).slice(0, 3),
    flow: rows.filter((row) => row.flow > 0).sort((a, b) => b.flow - a.flow).slice(0, 3),
  };
}
