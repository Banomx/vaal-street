import { useEffect, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { SourceStrip } from "../../../../shared/ui/AppShell.jsx";
import { fmtPrice } from "../bosses/bossProfit.js";
import Watchlist, { useWatchlist } from "../watchlist/Watchlist.jsx";
import MarketBrowser from "../../shared/MarketBrowser.jsx";
import { marketCategory, marketSubcategory, MARKET_CATEGORIES, MARKET_SUBCATEGORIES } from "./marketCategories.js";
import { chartSamples } from "./chartSamples.js";
import { windowEvidence } from "../../shared/marketWindow.js";
import { buildPriceTimeline, formatPriceTimestamp } from "./priceTimeline.js";

const RANGES = [
  [4, "4h"], [8, "8h"], [12, "12h"], [24, "24h"], [48, "48h"],
  [168, "7d"],
  [720, "30d"],
  [null, "All"],
];

function number(value, digits = 2) {
  return Number(value).toLocaleString(undefined, { maximumFractionDigits: digits });
}

function sourceText(league, priceData, history, rateSummary) {
  if (!priceData) return "Loading the current PoE 2 market catalogue…";
  if (priceData === "missing") return `PoE 2 market snapshot unavailable · ${league}`;
  const count = history?.timestamps?.length || 0;
  return `Stored PoE 2 market timeline · ${league} · ${count} ${count === 1 ? "snapshot" : "snapshots"} · updated ${formatPriceTimestamp(priceData.generatedAt)}${rateSummary ? ` · ${rateSummary}` : ""}`;
}

export default function PriceTracker({ initialName = "", league, priceData, history, currency, rateSummary }) {
  const markets = useMemo(() => priceData && priceData !== "missing" ? priceData.prices || {} : {}, [priceData]);
  const names = useMemo(() => [...new Set([
    ...Object.keys(markets),
    ...Object.keys(history?.series || {}),
  ])].sort((a, b) => a.localeCompare(b)), [history, markets]);
  const [item, setItem] = useState(initialName);
  const [rangeHours, setRangeHours] = useState(24);
  const [divineAdjusted, setDivineAdjusted] = useState(false);

  useEffect(() => {
    if (!names.length) setItem("");
  }, [names]);

  const timeline = useMemo(() => buildPriceTimeline(history, item, { currency, rangeHours }), [currency, history, item, rangeHours]);
  const latestAt = Date.parse(history?.timestamps?.at(-1));
  const evidence = windowEvidence(timeline.points, rangeHours, latestAt);
  const chart = useMemo(() => chartSamples(timeline.points, latestAt), [timeline, latestAt]);
  const values = timeline.points.map(point => point.value);
  const watchlist = useWatchlist(league);
  const watch = watchlist.entries.find(entry => entry.name === item && entry.target != null);
  const onChart = watch && watch.unit === timeline.unit.toLowerCase()
    && watch.target >= Math.min(...values) && watch.target <= Math.max(...values);
  const current = markets[item];
  const currentCategoryId = marketCategory(item, current);
  const currentCategory = MARKET_CATEGORIES.find(([id]) => id === currentCategoryId)?.[1] || "Other";
  const currentSubcategoryId = marketSubcategory(currentCategoryId, item, current);
  const currentSubcategory = MARKET_SUBCATEGORIES[currentCategoryId]?.find(([id]) => id === currentSubcategoryId)?.[1];
  const last = timeline.points[timeline.points.length - 1];
  const dateOnlyTicks = last && last.at - timeline.points[0].at > 7 * 24 * 60 * 60 * 1000;
  const change = divineAdjusted ? timeline.divineAdjustedChange : timeline.change;

  useEffect(() => {
    if (!timeline.canDivineAdjust) setDivineAdjusted(false);
  }, [timeline.canDivineAdjust]);

  return (
    <main className="p2pt-main">
      <style>{css}</style>
      <SourceStrip>{sourceText(league, priceData, history, rateSummary)}</SourceStrip>
      <header className="p2pt-head">
        <div><span>PoE 2 market history</span><h2>Price tracker</h2><p>Search a market, compare its range and set a price target for this league.</p></div>
      </header>

      <Watchlist league={league} item={item} priceData={priceData} onSelect={setItem} watchlist={watchlist}/>
      <div className="p2pt-workspace">
        <MarketBrowser names={names} entries={markets} selectedName={item} onSelect={setItem} sticky />

        <section className="p2pt-card">
        <div className="p2pt-card-head">
          <div><span>Selected market</span><h3>{item || (names.length ? "Choose a market" : "No priced items available")}</h3>
            {current && <p>{currentCategory}{currentSubcategory ? ` · ${currentSubcategory}` : ""} · {current.source}{current.listingCount ? ` · ${number(current.listingCount, 0)} listings` : ""}{current.volume1H ? ` · ${number(current.volume1H, 0)} traded in source hour` : ""}</p>}
          </div>
          <div className="p2pt-stats">
            <div><span>{last ? "Last observed" : "Current price"}</span><strong>{last ? `${number(last.value, 4)} ${timeline.unit}` : current?.exalted > 0 ? fmtPrice(current.exalted, currency, priceData.divineExalted, markets["Chaos Orb"]?.exalted) : "—"}</strong></div>
            <div><span>{divineAdjusted ? "Divine-adjusted move" : "Selected move"}</span><strong className={change > 0 ? "gain" : change < 0 ? "loss" : ""}>{change == null ? "—" : `${change >= 0 ? "+" : ""}${number(change * 100, 1)}%`}</strong></div>
          </div>
        </div>
        <div className="p2pt-chart-tools">
          <div className="p2pt-ranges" aria-label="Price timeline range">
            {RANGES.map(([hours, label]) => <button type="button" key={label} aria-pressed={rangeHours === hours} className={rangeHours === hours ? "on" : ""} onClick={() => setRangeHours(hours)}>{label}</button>)}
          </div>
          <label className={`p2pt-adjust ${!timeline.canDivineAdjust ? "disabled" : ""}`} title={timeline.canDivineAdjust ? "Measure the item's move after accounting for the Divine-to-Exalted rate at both ends" : "Two snapshots with Divine rates are required"}>
            <input type="checkbox" checked={divineAdjusted} disabled={!timeline.canDivineAdjust} onChange={(event) => setDivineAdjusted(event.target.checked)} />
            <span>Divine-adjusted</span>
          </label>
        </div>
        {last && <div className="p2pt-observed">
          <span>Low <b>{number(Math.min(...values), 4)}</b> · High <b>{number(Math.max(...values), 4)} {timeline.unit}</b></span>
          {watch && <span>Target <b>{watch.direction === "above" ? "≥" : "≤"} {number(watch.target,6)} {watch.unit}</b>
            {!onChart && (watch.unit !== timeline.unit.toLowerCase() ? " · Different currency" : " · Outside range")}</span>}
          <span>{evidence.label}</span>
          <span>Last quote {formatPriceTimestamp(last.at)}</span>
        </div>}
        <div className="p2pt-chart">
          {timeline.points.length ? (
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={chart} margin={{ top: 14, right: 20, bottom: 4, left: 4 }}>
                <CartesianGrid stroke="#35231c" strokeDasharray="2 5" vertical={false} />
                <XAxis dataKey="at" type="number" scale="time" domain={["dataMin", "dataMax"]} stroke="#806b62" fontSize={11}
                  tickCount={6} interval="preserveStartEnd" minTickGap={28} tickMargin={10} height={42}
                  padding={{ left: 12, right: 12 }}
                  tickFormatter={(value) => formatPriceTimestamp(value, { axis: true, dateOnly: dateOnlyTicks })} />
                <YAxis stroke="#806b62" fontSize={11} width={58} tickFormatter={(value) => number(value, value < 10 ? 2 : 0)} domain={["auto", "auto"]} />
                {onChart && <ReferenceLine y={watch.target} stroke="#8be2bd" strokeDasharray="5 4"
                  label={{value:"Target", position:"insideTopRight", fill:"#8be2bd", fontSize:12}}/>}
                {divineAdjusted && <YAxis yAxisId="rate" orientation="right" stroke="#8f7eaf" fontSize={11} width={58} tickFormatter={(value) => number(value, 0)} domain={["auto", "auto"]} />}
                <Tooltip contentStyle={{ background: "#160e0b", border: "1px solid #63351f", color: "#ead8cf" }}
                  labelFormatter={(value) => formatPriceTimestamp(value)}
                  formatter={(value, name) => name === "Divine rate" ? [`${number(value)} Exalted / Divine`, name] : [`${number(value)} ${timeline.unit}`, item]} />
                <Line type="monotone" dataKey="value" stroke="#e36f3f" strokeWidth={2} dot={timeline.points.length < 40 || chart.length > timeline.points.length} activeDot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
                {divineAdjusted && <Line yAxisId="rate" type="monotone" dataKey="rate" name="Divine rate" stroke="#8f7eaf" strokeWidth={1.5} strokeDasharray="5 4" dot={false} connectNulls={false} isAnimationActive={false} />}
              </LineChart>
            </ResponsiveContainer>
          ) : <div className="p2pt-empty">{!item && names.length ? "Select an item from the market browser to see its price history." : history ? "This item has no stored points in the selected range." : "Price history starts with the next market snapshot."}</div>}
        </div>
        <footer>Timeline in UTC. {chart.length > timeline.points.length && "Gaps indicate missing observations. "} {timeline.points.length < 2 ? "A trend appears after a second stored snapshot." : `${timeline.points.length} stored points shown.`} {divineAdjusted ? "The move compares Exalted price / Divine rate at both ends; the dashed line is Exalted per Divine. " : ""}The latest 7 days stay hourly; older history uses one point per UTC day.</footer>
        </section>
      </div>
    </main>
  );
}

const css = `
.p2pt-main{display:grid;gap:14px}.p2pt-head{padding:20px 22px;border:1px solid #3e201f;border-radius:8px;background:linear-gradient(105deg,#170e0d,#0d0908)}.p2pt-head>div>span,.p2pt-card-head>div>span,.p2pt-stats span{color:#e2e2e0;font-size:12.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase}.p2pt-head h2{margin:4px 0;color:#e2e2e0;font-size:27px}.p2pt-head p{margin:0;color:#e2e2e0;font-size:13.5px}.p2pt-workspace{display:grid;grid-template-columns:minmax(340px,400px) minmax(0,1fr);gap:14px;align-items:start}.p2pt-card{display:grid;gap:12px;min-width:0;padding:20px;border:1px solid #4a2321;border-radius:8px;background:#110c0a}.p2pt-card-head{display:flex;justify-content:space-between;gap:20px}.p2pt-card h3{margin:4px 0;color:#e2e2e0;font-size:21px}.p2pt-card-head p{margin:0;color:#e2e2e0;font-size:12.5px}.p2pt-stats{display:flex;gap:24px;text-align:right}.p2pt-stats div{display:grid;align-content:start;gap:5px}.p2pt-stats strong{color:#e2e2e0;font-size:18px}.p2pt-observed{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:13px;color:#d9bfae}.p2pt-observed b{color:#fff}.p2pt-ranges{display:flex;flex-wrap:wrap;gap:5px}.p2pt-ranges button{padding:6px 10px;border:1px solid #452120;border-radius:4px;background:#160c0b;color:#e2e2e0;cursor:pointer}.p2pt-ranges button.on{border-color:#a43431;background:#2a0f0e;color:#efa29f}.p2pt-chart{min-height:300px;border-top:1px solid #301a1a;border-bottom:1px solid #301a1a}.p2pt-empty{display:grid;min-height:300px;place-items:center;color:#e2e2e0;font-size:13px}.p2pt-card footer{color:#e2e2e0;font-size:12.5px}.p2pt-stats .gain{color:#a0d8a2!important}.p2pt-stats .loss{color:#ff9d92!important}@media(max-width:1100px){.p2pt-card-head{align-items:stretch;flex-direction:column}.p2pt-stats{justify-content:space-between;text-align:left}}@media(max-width:780px){.p2pt-workspace{grid-template-columns:1fr}.p2pt-workspace>.p2mb-browser.sticky{position:static}}@media(max-width:500px){.p2pt-stats{gap:12px}}
.p2pt-chart-tools{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}.p2pt-adjust{display:flex;align-items:center;gap:7px;color:#e2e2e0;font-size:12.5px;cursor:pointer}.p2pt-adjust input{accent-color:#a43431}.p2pt-adjust.disabled{opacity:.45;cursor:not-allowed}@media(max-width:500px){.p2pt-chart-tools{align-items:flex-start;flex-direction:column}}
`;
