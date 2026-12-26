import { dropCatalogue } from "./dropSources.js";
import { BOSSES } from "../bosses/bossData.js";
import { buildPriceTimeline } from "../pricing/priceTimeline.js";
import { windowEvidence } from "../../shared/marketWindow.js";

const OVERVIEW_LIMIT = 5;

function price(quote) {
  return Number.isFinite(quote?.exalted) && quote.exalted > 0 ? quote.exalted : null;
}

function searchable(value) {
  return value.normalize("NFD").replace(/\p{M}|['’]/gu, "").toLowerCase();
}

export function rankDrops(league, prices = {}) {
  const items = new Map();
  for (const drop of dropCatalogue(league)) {
    const { name, kind, route } = drop;
    const quote = prices[name];
    const search = searchable([name, kind, route.mechanic, route.target, route.location, route.condition,
      route.anomaly, route.biome, route.how, quote?.baseType].join(" "));
    const row = { ...drop, quote, search, value: price(quote), alternates: [] };
    if (items.has(name)) items.get(name).alternates.push(row);
    else items.set(name, row);
  }
  return [...items.values()].sort((a, b) => (b.value ?? 0) - (a.value ?? 0) || a.name.localeCompare(b.name));
}

// A shared gem has one price but can be found through more than one farm.
export function dropRoutes(rows) {
  return rows.flatMap(row => [row, ...row.alternates]);
}

export function filterDrops(rows, { general = false, mechanic = "", kind = "", query = "", bestOnly = false } = {}) {
  const tokens = searchable(query).trim().split(/\s+/);
  const items = new Set();
  const targets = new Set();
  return dropRoutes(rows).filter(({ name, route, kind: type, search, value }) => {
    if (Boolean(route.general) !== general || (kind && kind !== type)
        || (mechanic && mechanic !== route.mechanic) || !tokens.every(token => search.includes(token))) return false;
    if (bestOnly && !general) {
      if (value == null || targets.has(route.target)) return false;
      // If the same gem wins two farms, neither farm's runner-up is a winner.
      targets.add(route.target);
    }
    if (items.has(name)) return false;
    items.add(name);
    return true;
  });
}

function thinQuote(quote) {
  return quote?.thin || (quote?.source === "PoE2Scout" && !quote.listingCount)
    || (quote?.source === "poe.ninja stash" && quote.listingCount < 3);
}

// Each target gets one place in the jackpot ranking. A mechanic can span
// multiple bosses and mutually exclusive routes, so its sum is a catalogue
// comparison only. Net per kill comes independently from the Boss profit model.
export function farmLeaders(rows, models, divineExalted) {
  const jackpots = filterDrops(rows, { bestOnly: true }).slice(0, OVERVIEW_LIMIT);
  const mechanics = new Map();
  const fights = new Map();
  for (const { route, quote, value } of dropRoutes(rows)) {
    if (route.general) continue;
    const { mechanic, bossId } = route;
    const pool = mechanics.get(mechanic) || { mechanic, tracked: 0, priced: 0, total: 0, big: 0, thin: 0 };
    mechanics.set(mechanic, pool);
    pool.tracked++;
    if (value == null) continue;
    pool.priced++;
    pool.total += value;
    if (divineExalted > 0 && value >= 10 * divineExalted) pool.big++;
    if (thinQuote(quote)) pool.thin++;
    if (bossId && !route.requires) fights.set(bossId, route);
  }
  const pools = [...mechanics.values()].filter(p => p.priced)
    .sort((a, b) => b.total - a.total || a.mechanic.localeCompare(b.mechanic)).slice(0, OVERVIEW_LIMIT);
  const profit = models.filter(m => fights.has(m.boss.id) && Number.isFinite(m.net) && m.net > 0
      && !m.entryUnknown && !m.missing.length)
    .sort((a, b) => b.net - a.net || a.boss.id.localeCompare(b.boss.id)).slice(0, OVERVIEW_LIMIT)
    .map(m => ({
      route: fights.get(m.boss.id), net: m.net, entry: m.entryCost, manual: m.manualEntry,
      thin: (!m.manualEntry && m.entryLines.some(l => thinQuote(l.price)))
        || m.allLines.some(l => l.value > 0 && thinQuote(l.price)),
    }));
  return { jackpots: jackpots.map(row => ({ row, thin: thinQuote(row.quote) })), pools, profit };
}

// Only quote specific access items. A logbook by itself doesn't buy a
// particular boss, and a single relic doesn't include the cost of the Barya.
export function accessItems(route, prices) {
  const boss = BOSSES.find(b => b.id === route.bossId);
  const items = route.requires?.map(item => ({ item, qty: 1 })) ?? boss?.entry ?? [];
  return items.filter(({ item }) => item !== "Expedition Logbook").map(({ item, qty }) => {
    const unit = price(prices?.[item]);
    return { item, qty, value: unit == null ? null : unit * qty };
  });
}

export function dailyMove(row, history, currency, rates, generatedAt) {
  if (row.value == null) return null;
  const unit = currency === "smart"
    ? (rates.divineExalted > 0 && row.value >= rates.divineExalted * .5 ? "divine" : "exalted")
    : currency;
  const { points, change } = buildPriceTimeline(history, row.name, { currency: unit, rangeHours: 24 });
  const latest = Date.parse(generatedAt);
  const evidence = windowEvidence(points, 24, latest);
  if (!Number.isFinite(latest) || evidence.stale || evidence.partial || points.at(-1)?.at > latest + 3600e3) return null;
  return change;
}
