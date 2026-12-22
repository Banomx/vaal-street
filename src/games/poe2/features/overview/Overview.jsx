import { useMemo } from "react";
import { candidates, finderStore, leagueBosses, rank } from "../finder/finder.js";
import { fees, rankedTrips, stale } from "../exchange/roundTrip.js";
import { conversions } from "../conversions/recipes.js";
import { SourceStrip } from "../../../../shared/ui/AppShell.jsx";
import { evaluateWatch, sanitizeWatchlist, watchlistStore } from "../watchlist/watchlist.js";
import { ledgerStore, readLedger, sessionStats } from "../ledger/ledger.js";
import { fmtPrice, summarizePriceCoverage } from "../bosses/bossProfit.js";
import SpotlightBoard from "../../../../shared/ui/SpotlightBoard.jsx";
import ConversionGuide from "../../../../shared/ui/ConversionGuide.jsx";
import "./divine-route.css";
import { buildFarmHighlights, currencyPairs, divineRoute, stockHighlights } from "./overviewHighlights.js";
import { stockBasis } from "../stock/stockMarket.js";
import { useStockMarket } from "../stock/useStockMarket.js";
import { assessExchangeMarket, buildExchangeOverview, buildExchangeRows, buildUnusualActivity, filterExchangeRowsByTurnover } from "../exchange/exchangeDesk.js";


function DivineRoute({ pairs, now }) {
  const route = divineRoute(pairs, now);
  if (route.reason) return <div className="divine-route unavailable">
    <strong>Exalted to Divine · Route comparison</strong> {route.reason}
  </div>;

  const { directCost, viaCost, chaos, saved, cheaper, discount } = route;
  const format = (n, digits = 0) => n.toLocaleString(undefined, { maximumFractionDigits:digits });
  const gold = fees["Divine Orb"];
  const extraGold = chaos * fees["Chaos Orb"];
  const direct = cheaper === "direct";
  return <section className="divine-route" aria-label="Routes to one Divine">
    <div>
      <span>Cheapest way to buy 1 Divine · latest hour</span>
      <strong>{!saved ? `Both routes cost ${format(directCost)} Exalted`
        : direct ? "Trade Exalted directly for Divine" : "Trade Exalted for Chaos, then Divine"}</strong>
      <span>{saved
        ? `Save ≈ ${format(saved)} Exalted (${format(discount*100, 1)}%) vs. ${direct ? "going through Chaos" : "buying directly"}`
        : `Skip Chaos to save ≈ ${format(extraGold)} gold`}</span>
    </div>
    <div className={direct ? "cheaper" : ""}>
      <span>{direct && <b>Cheapest · </b>}1 trade · {format(route.direct, 2)} ex/div avg.</span>
      <strong>{format(directCost)} Exalted → 1 Divine</strong>
      <span>≈ {format(gold)} gold</span>
    </div>
    <div className={cheaper === "chaos" ? "cheaper" : ""}>
      <span>{cheaper === "chaos" && <b>Cheapest · </b>}2 trades · {format(route.via, 2)} ex/div avg.</span>
      <strong>{format(viaCost)} Exalted → {format(chaos)} Chaos → 1 Divine</strong>
      <span>≈ {format(gold + extraGold)} gold</span>
    </div>
    <small>Savings compare whole-orb costs for 1 Divine. Each payment rounds up. Check current offers in-game.</small>
  </section>;
}

function sourceText(league, priceData) {
  if (!priceData) return "Loading PoE 2 market prices…";
  if (priceData === "missing") return `PoE 2 market snapshot unavailable · ${league}`;
  return `Prices via GGG trades + poe.ninja + PoE2Scout gap-fill · ${league} · updated ${new Date(priceData.generatedAt).toLocaleString()}`;
}

export default function Overview({ league, priceData, exchange, history, exchangeHistory, currency, chaosExalted, rateSummary, onOpenTab }) {
  const divineExalted = priceData && priceData !== "missing" ? priceData.divineExalted || 0 : 0;
  const summary = useMemo(() => {
    if (!priceData || priceData === "missing") return null;
    const rows = leagueBosses(league, priceData.prices || {});
    const choices = candidates(league,priceData.prices || {},rows);
    const filters = finderStore(league).load({});
    const bosses = rank(choices.filter(r => r.tab === "bosses"),{ budget:filters.budget ?? "" });
    const logs = choices.filter(r => r.log && r.log.hourly > 0);
    const steady = rank(choices, {mode:"steady",fallback:filters.fallback,budget:filters.budget ?? ""}).filter(r => r.hourly > 0);
    const ranked = bosses.map(b => ({ ...b.model, loss:b.loss }))
      .sort((a, b) => b.net - a.net);
    return {
      logs, steady, budget:filters.budget,
      increases: choices.filter(r => r.delta > 0).sort((a,b) => b.delta-a.delta),
      efficient:ranked.filter(r => r.gross > 0 && r.entryCost > 0).sort((a,b)=>a.entryCost/a.gross-b.entryCost/b.gross),
      shortlist: ranked.slice(0, 3),
      coverage: summarizePriceCoverage(rows),

    };
  }, [league, priceData]);

  const markets = priceData && priceData !== "missing" ? priceData.prices || {} : {};
  const farms = useMemo(() => buildFarmHighlights(markets, history), [priceData, history]);
  const basis = stockBasis(currency);
  const stocks = useStockMarket(exchangeHistory, exchange, league, basis);
  const exchangeRows = useMemo(() => filterExchangeRowsByTurnover(buildExchangeRows(exchange, priceData), 1000, { minItemVolume: 10 }), [exchange, priceData]);
  const exchangeSummary = useMemo(() => buildExchangeOverview(exchangeRows, exchangeHistory, { minTurnoverExalted: 1000, limit: 3 }), [exchangeRows, exchangeHistory]);
  const activity = useMemo(() => buildUnusualActivity(exchangeHistory), [exchangeHistory]);
  const price = (value) => fmtPrice(value, currency, divineExalted, chaosExalted);
  const number = (value, digits = 1) => Number(value).toLocaleString(undefined, { maximumFractionDigits: digits });
  const pct = (value) => `${value > 0 ? "+" : ""}${number(value * 100)}%`;
  const tone = (value) => value > 0 ? "gain" : value < 0 ? "loss" : "";
  const marketTarget = (row) => ({ name: row.name, itemId: row.itemId });
  const activityOld = activity.latestAt != null && Date.now() - activity.latestAt > 3 * 3600e3;
  const watches = useMemo(() => sanitizeWatchlist(watchlistStore(league).load([])), [league]);
  const targets = watches.filter(entry => evaluateWatch(entry, priceData).reached);
  const sessions = useMemo(() => readLedger(ledgerStore(league).load()).sessions, [league]);
  const pairs = useMemo(() => currencyPairs(exchangeHistory, exchange, league), [exchangeHistory, exchange, league]);
  const repeated = useMemo(() => rankedTrips(exchangeRows, exchangeHistory, exchange).filter(t => t.repeated),
    [exchangeRows, exchangeHistory, exchange]);
  const trips = stale(exchange?.marketHour) ? [] : repeated;
  const recipes = conversions(markets,1,.01,true).filter(r => r.net > 0 && r.qualified && !stale(r.hour));
  const personal = (id,title,unit,rows,metric) => ({
    id, title, ranking:title + " · top 3", unit, action:"Compare strategies", open:() => onOpenTab("finder"),
    rows:rows.slice(0,3).map(row => ({ id:row.id,title:row.title,value:price(metric(row))+"/h",tone:"gain",
      evidence:row.source + " · " + unit, open:() => onOpenTab(row.tab,row.target) })),
  });
  const categories = [
    stockHighlights(stocks.rows, basis, onOpenTab),
    personal("personal","Your best strategies","Repriced loot less recorded costs",summary?.logs || [],r=>r.log.hourly),
    personal("consistent","Consistent income","Trimmed net · ≤25% losses",summary?.steady || [],r=>r.hourly),
    personal("improved","Profit increases","Hourly gain vs saved quotes",summary?.increases || [],r=>r.delta),
    {
      id: "boss", title: summary?.budget ? "Bosses in budget" : "Boss profit", ranking: "Top 3 by estimated net per kill", unit: "Estimated net per kill", action: "Inspect the encounter",
      emptyNote: "No boss has enough entry pricing for a ranked estimate.", open: () => onOpenTab("bosses"),
      rows: (summary?.shortlist || []).map((row) => ({ id: row.boss.id, title: row.boss.name, value: price(row.net), tone: tone(row.net),
        unit: "Average per kill after entry cost", evidence: `${row.allLines.some(line => line.manualRate) ? "Custom rates" : row.estimatedCount ? "Estimated rates" : "Sample rates"} · ${(100*row.loss).toFixed(1)}% simulated loss per kill`,
        warning: row.allLines.some(line => line.proxy && !line.excluded) ? "Includes conversion" : row.loss > .5 ? "Most kills lost currency" : null,
        open: () => onOpenTab("bosses", row.boss.id) })),
    },
    {
      id:"routes",title:"Exchange opportunities",unit:"24h median net per batch",ranking:"Top 3 repeated routes by median net",action:"Check route & gold",
      open:()=>onOpenTab("exchange"),rows:trips.slice(0,3).map(t=>({id:t.itemId,title:t.name,value:price(t.medianNet),tone:"gain",
        evidence:`${t.units} units · ${t.wins}/${t.samples} comparable hours positive · 1,000 ex budget · 1% per leg before gold`,warning:"Verify fills",
        open:()=>onOpenTab("exchange",{itemId:t.itemId})})),
    },
    {
      id:"recipes",title:"Conversion profit",unit:"Estimated net per output",ranking:"Top 3 by net with verified volume",action:"Check recipes",
      open:()=>onOpenTab("conversions"),rows:recipes.slice(0,3).map(r=>({id:r.input,title:r.output,value:price(r.net),tone:"gain",
        evidence:r.qty+" × "+r.input+" · whole ex · 1% per side · "+r.maxSets+" sets within volume limit"})),
    },
    {
      id:"entry",title:"Lowest relative entry",unit:"Entry as a share of expected loot",ranking:"Lowest 3 cost / gross EV ratios",action:"Review boss costs",
      open:()=>onOpenTab("bosses"),rows:(summary?.efficient || []).slice(0,3).map(r=>({id:r.boss.id,title:r.boss.name,value:number(100*r.entryCost/r.gross)+"%",
        evidence:price(r.entryCost)+" entry · "+price(r.gross)+" average loot", warning:r.estimatedCount ? "Estimated rates" : null,open:()=>onOpenTab("bosses",r.boss.id)})),
    },
    {
      id: "activity", title: "Unusual activity", ranking: "Top 3 by volume / preceding-hour median", unit: "Completed units vs usual volume", action: "Inspect market history",
      emptyTitle: "No qualifying volume surge", emptyNote: "Needs at least six prior hours, 10 units and a 2× volume increase.", open: () => onOpenTab("activity"),
      rows: activity.rows.slice(0, 3).map((row) => ({ id: row.itemId, title: row.name, value: `${number(row.multiple)}×`,
        unit: "Latest completed hour / prior-hour median", evidence: `${number(row.units, 0)} units vs ${number(row.baseline, 0)} median · ${row.samples} baseline hours. Volume is not a buy signal.`,
        warning: activityOld ? "Historical snapshot" : row.baseline < 10 ? "Small baseline" : null,
        open: () => onOpenTab("prices", marketTarget(row)) })),
    },
    {
      id: "movers", title: "Market movers", ranking: "Top 3 by absolute 24h move · liquid exchange markets", unit: "24h movement in Exalted", action: "Inspect price history",
      emptyTitle: "Building comparable history", emptyNote: "A full, recent 24h window is required; thin markets do not rank.", open: () => onOpenTab("prices"),
      rows: exchangeSummary.movers.map((row) => ({ id: row.itemId, title: row.name, value: pct(row.change), tone: tone(row.change),
        unit: "24h price movement · Exalted basis", evidence: `${row.historyPoints} observed prices · ${number(row.itemVolume, 0)} units/h · movement is not profit.`,
        warning: assessExchangeMarket(row).level === "low" ? "Limited route evidence" : null,
        open: () => onOpenTab("prices", marketTarget(row)) })),
    },
    {
      id: "pressure", title: "Farming pressure", ranking: "Top 3 output / entry relative moves · 24h", unit: "Output basket relative to tablet entry", action: "Inspect Popular farms",
      emptyNote: "Needs a priced tablet and overlapping histories for at least three output markets.", open: () => onOpenTab("farms"),
      rows: farms.pressure.map((row) => ({ id: row.id, title: row.label, value: pct(row.spread), tone: tone(row.spread),
        unit: "Output / entry relative price movement", evidence: `${row.evidence.label} · ${row.index.included.length}/${row.members} output markets. This is not profit per map.`,
        warning: row.limited ? "Limited basket evidence" : null,
        open: () => onOpenTab("farms", row.id) })),
    },
    {
      id: "flow", title: "Farming market flow", ranking: "Top 3 by output-market traded value / hour", unit: "Completed output-market value / hour", action: "Inspect the farming markets",
      emptyNote: "No mechanic has observed completed output flow in this snapshot.", open: () => onOpenTab("farms"),
      rows: farms.flow.map((row) => ({ id: row.id, title: row.label, value: price(row.flow),
        unit: "Completed output-market value / hour", evidence: `${row.members} curated output markets · traded value is market activity, not farming yield.`,
        open: () => onOpenTab("farms", row.id) })),
    },
    {
      id: "liquidity", title: "Currency Exchange", ranking: "Top 3 by completed traded value / hour", unit: "Completed traded value / hour", action: "Inspect the exchange market",
      emptyNote: "No exchange route meets 1,000 Exalted per leg and 10 units per hour.", open: () => onOpenTab("exchange"),
      rows: exchangeSummary.liquidity.map((row) => ({ id: row.itemId, title: row.name, value: price(row.turnoverExalted),
        unit: "Completed traded value / hour", evidence: `${number(row.itemVolume, 0)} units/h · ${row.quoteRoute} · ${assessExchangeMarket(row).label}. Past trades are not executable orders.`,
        warning: assessExchangeMarket(row).level === "low" ? "Limited route evidence" : null,
        open: () => onOpenTab("exchange", marketTarget(row)) })),
    },
    {
      id: "references", title: "Currency references", references: true, ranking: "Three currency references · not ranked", unit: "Snapshot currency value", action: "Open the price tracker",
      emptyNote: "Waiting for actual currency quotes.", open: () => onOpenTab("prices"),
      rows: ["Divine Orb", "Chaos Orb", "Exalted Orb"].flatMap((name) => {
        const value = Number(markets[name]?.exalted);
        return value > 0 ? [{ id: name, title: name, value: price(value), unit: "Snapshot currency value",
          evidence: `${markets[name]?.source || "Normalized snapshot"} · conversion uses your selected currency.`,
          open: () => onOpenTab("prices", { name }) }] : [];
      }),
    },
  ].filter(category => category.rows.length || ["boss","activity","pressure","references"].includes(category.id));
  return <main className="market-overview p2ov-main">
    <div className="overview-heading p2ov-head"><div className="p2ov-kicker">Path of Exile 2 · market desk</div>
      <h2>Market overview</h2><p>Track farming costs, boss returns and completed trades in {league}.</p></div>
    <div className="overview-provenance"><SourceStrip>{sourceText(league, priceData)}</SourceStrip></div>
    {targets.length > 0 && <div className="p2-tab-actions">
      <strong>{targets.length} watchlist {targets.length === 1 ? "target" : "targets"} met</strong>
      {targets.slice(0,3).map(entry => <button key={entry.name} className="p2-action" onClick={() => onOpenTab("prices", { name: entry.name })}>
        {entry.name} · {price(markets[entry.name].exalted)} ↗</button>)}
    </div>}
    <ConversionGuide pairs={pairs} label="Direct trades · hourly averages"
      source="Each rate uses completed GGG trades for that pair. At least 10 target orbs must trade in the latest hour."
      reference={rateSummary} renderFooter={now => <DivineRoute pairs={pairs} now={now} />} />
    <SpotlightBoard key={league} categories={categories} />
    {sessions.length > 0 && <div className="p2-tab-actions">
      <button className="p2-action" onClick={() => onOpenTab("ledger")}>
        Farm ledger · {sessions.length} saved · {price(sessionStats(sessions).hourly)}/h overall →
      </button>
    </div>}
    <details className="overview-health"><summary>Price coverage and assumptions{summary ? ` · ${summary.coverage.priced}/${summary.coverage.total} boss-market items priced` : ""}</summary>
      <p>Boss estimates use saved settings. Profit/hour requires a custom timing profile. Farming pressure compares prices, not returns per map.</p>
      <p>Exchange highlights use at least 1,000 Exalted per leg and 10 units per hour. Missing prices and history remain unknown.</p>
      <button type="button" onClick={() => onOpenTab("bosses")}>Review boss price coverage →</button>
    </details>
  </main>;
}
