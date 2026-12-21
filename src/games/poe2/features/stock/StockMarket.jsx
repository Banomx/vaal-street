import { useEffect, useMemo, useRef, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatPriceTimestamp } from "../pricing/priceTimeline.js";
import { stockMarket, topTen } from "./stockMarket.js";
import "./stock-market.css";

const number = (value, digits = 2) => value.toLocaleString(undefined, { maximumFractionDigits:digits });
const pct = value => value == null ? "—" : (value > 0 ? "+" : "") + number(100*value, Math.abs(value)<.01 ? 2 : 1) + "%";
const tone = value => value > 0 ? "positive" : value < 0 ? "negative" : "";
const price = value => number(value, value < 1 ? 4 : 2);
const windows = [[12,"12h"],[24,"24h"],[48,"48h"],[168,"7d"]];
const funding = [["exalted","Exalted"],["chaos","Chaos"]];

function Switch({ label, options, value, onChange }) {
  return <div className="app-segmented" role="group" aria-label={label}>
    {options.map(([id,text]) => <button key={id} type="button" className={id===value ? "on" : ""}
      aria-pressed={id===value} onClick={() => onChange(id)}>{text}</button>)}
  </div>;
}

function Comparison({ row, benchmark, unit, period, onOpenTab }) {
  const target = { name:row.name, itemId:row.itemId };
  const last = row.chart.at(-1).at;
  const ticks = row.chart.filter((_,i)=>i % (period==="7d" ? 24 : (row.chart.length-1)/4)===0).map(p=>p.at);
  const tickLabel = at => {
    const hours = (last-at)/3600e3;
    if (!hours) return "Latest";
    return period==="7d" ? "−"+hours/24+"d" : "−"+hours+"h";
  };
  return <section className="stock-comparison" aria-label="Selected item performance">
    <div className="stock-focus">
      <small>{row.warning || (row.confirmed ? "Passed trading checks" : "Outside the shortlist")}</small>
      <h3>{row.name}</h3>
      <div className="stock-lead"><strong className={tone(row.relative)}>{pct(row.relative)}</strong> vs holding Divine</div>
      <p>{row.direct == null ? "Direct Divine trend unavailable" : <>Direct Divine trades <b className={tone(row.direct)}>{pct(row.direct)}</b></>}
        {" · "}6h vs Divine <b className={tone(row.recent)}>{pct(row.recent)}</b></p>
      <p className="stock-evidence">Active in both markets for <b>{row.activeHours}/{row.chart.length-1} hours</b>.
        {" "}Typical hourly units traded for {unit} <b>{number(row.typical,1)}</b>
        {" · "}for Divine <b>{row.directTypical == null ? "—" : number(row.directTypical,1)}</b>.</p>
      <div className="stock-actions">
        <button className="p2-action" onClick={()=>onOpenTab("prices",target)}>Price tracker & watchlist ↗</button>
        <button className="p2-action" onClick={()=>onOpenTab("exchange",target)}>Exchange ↗</button>
      </div>
    </div>
    <div className="stock-plot">
      <div className="stock-key">
        <span>Item <b>{pct(row.gain)}</b></span>
        <span>Divine <b>{pct(benchmark)}</b></span>
        <small>Price change in {unit} · {period}</small>
      </div>
      <ResponsiveContainer width="100%" height={166}>
        <LineChart data={row.chart} margin={{top:8,right:28,bottom:3,left:1}} accessibilityLayer>
          <CartesianGrid stroke="#51332a" vertical={false} strokeDasharray="3 5"/>
          <XAxis type="number" domain={["dataMin","dataMax"]} dataKey="at" axisLine={false} tickLine={false}
            tick={{fill:"#ceb5a3",fontSize:12}} minTickGap={12} ticks={ticks} tickFormatter={tickLabel}/>
          <YAxis tickFormatter={pct} width={66} tickLine={false} axisLine={false} tick={{fill:"#ceb5a3",fontSize:12}}/>
          <Tooltip isAnimationActive={false} labelFormatter={at=>formatPriceTimestamp(at)} formatter={v=>pct(v)}
            contentStyle={{background:"#1a100d",border:"1px solid #8a5039",borderRadius:6,fontSize:13}}/>
          <Line dataKey="divine" name="Divine" stroke="#f2b66f" strokeDasharray="6 4" strokeWidth={2} dot={false} isAnimationActive={false}/>
          <Line dataKey="item" name={row.name} stroke="#8be2bd" strokeWidth={2.5} dot={false} isAnimationActive={false}/>
        </LineChart>
      </ResponsiveContainer>
    </div>
  </section>;
}

export default function StockMarket({ league, exchange, history, currency, onOpenTab }) {
  const [basis,setBasis] = useState(currency==="chaos" ? "chaos" : "exalted");
  const [hours,setHours] = useState(24);
  const [view,setView] = useState("top");
  const [omens,setOmens] = useState(false);
  const [premium,setPremium] = useState(false);
  const [rising,setRising] = useState(false);
  const [query,setQuery] = useState("");
  const [selected,setSelected] = useState(null);
  const [limit,setLimit] = useState(15);
  const [now,setNow] = useState(Date.now);
  const focus = useRef(null);
  useEffect(()=>{
    const timer=setInterval(()=>setNow(Date.now()),60000);
    return ()=>clearInterval(timer);
  },[]);
  useEffect(()=>{
    if (currency==="chaos" || currency==="exalted") setBasis(currency);
  },[currency]);

  const report = useMemo(()=>stockMarket(history,exchange,league,basis,hours,now),
    [history,exchange,league,basis,hours,now]);
  const unit = basis==="chaos" ? "Chaos" : "Exalted";
  const suffix = basis==="chaos" ? "chaos" : "ex";
  const period = hours===168 ? "7d" : hours+"h";
  const needle = query.trim().toLowerCase();
  const top = view==="top", all = view==="all";
  const filtered = report.rows.filter(row=>(all || row.confirmed) && (!omens || row.omen)
    && (!premium || row.divPrice>=1) && (!rising || row.recent>0) && row.name.toLowerCase().includes(needle));
  const rows = top ? topTen(filtered) : filtered;
  const active = rows.find(row=>row.itemId===selected) || rows[0];
  const count = report.rows.filter(row=>row.confirmed && !row.warning).length;
  function resetView() { setSelected(null); setLimit(15); }
  function inspect(row) {
    setSelected(row.itemId);
    if (focus.current.getBoundingClientRect().top < 0) focus.current.scrollIntoView({block:"start"});
  }
  return <main className="p2-stock">
    <header>
      <div><small>{league} · PoE 2</small>
        <h2>Stock Market</h2>
        <p>Which items gained more than holding Divines? Measured in {unit}.</p>
      </div>
      <div className="stock-controls">
        <Switch label="Compare prices in" options={funding} value={basis} onChange={v=>{setBasis(v);resetView();}}/>
        <Switch label="Performance window" options={windows} value={hours} onChange={v=>{setHours(v);resetView();}}/>
      </div>
    </header>
    {report.reason ? <p className="stock-empty">{report.reason}</p> : <>
      <div className="stock-summary">
        <span>1 Divine ≈ <b>{price(report.divine)} {suffix}</b> <b className={tone(report.benchmark)}>{pct(report.benchmark)} · {period}</b></span>
        <span><b>{count} of {report.rows.length}</b> items beat Divine and passed trading checks</span>
        <span>GGG trades · {formatPriceTimestamp(report.at)}</span>
      </div>
      <div className="stock-tools">
        <Switch label="Items to include" options={[["top","Top 10"],["winners","Outperformers"],["all","All liquid"]]} value={view} onChange={v=>{setView(v);resetView();}}/>
        {[[omens,setOmens,"Omens"],[premium,setPremium,"≥ 1 Divine"],[rising,setRising,"Beating Divine over 6h"]].map(([value,set,label])=>
          <label key={label}><input type="checkbox" checked={value} onChange={e=>{set(e.target.checked);resetView();}}/>{label}</label>)}
        <input type="search" aria-label="Search Stock Market" placeholder="Search items…" value={query} onChange={e=>{setQuery(e.target.value);resetView();}}/>
      </div>
      {!active ? <div className="stock-empty">
        {top && filtered.length ? "No matching items passed the Top 10 trading checks." :
          report.rows.length ? "No items match these filters. Try All liquid or a broader selection." : "No items have enough liquid trades across this period."}
        {report.rows.length>0 && <button className="p2-action" onClick={()=>{setView("all");setOmens(false);setPremium(false);setRising(false);setQuery("");resetView();}}>Show all liquid items</button>}
      </div> : <>
        <div ref={focus} className="stock-anchor">
          <Comparison row={active} benchmark={report.benchmark} unit={unit} period={period} onOpenTab={onOpenTab}/>
        </div>
        <section className="stock-ranking" aria-label="Item rankings">
          <div className="stock-caption"><h3>{top ? `Top ${rows.length} · consistent trading` : (all ? "Liquid items" : "Outperformers")+" · "+rows.length}</h3>
            <span>{top ? "Active in ≥90% of hours. Ranked by the lower gain vs Divine." :
              all ? "Outperformers first, then other items by gain vs Divine." : "Includes items that failed the Top 10 trading checks."} Select a row to compare.</span></div>
          <div className="stock-row stock-labels" aria-hidden="true">
            <span>Item</span><span>Price</span><span>{period} in {suffix}</span><span>vs Divine</span>
            <span>Direct in div</span><span>6h vs Divine</span><span>Typical units/h</span>
          </div>
          {rows.slice(0,limit).map((row,i)=>{
            const showDivine = row.divPrice && (currency==="divine" || (currency==="smart" && row.divPrice>=1));
            const native = price(row.price)+" "+suffix, div = row.divPrice && price(row.divPrice)+" div";
            return <button key={row.itemId} className="stock-row" aria-pressed={row===active} onClick={()=>inspect(row)}>
              <span className="stock-name"><small>{row.confirmed ? i+1 : "–"}</small><span>{row.name}
                <small className={row.warning ? "stock-alert" : ""}>{row.warning || `${row.activeHours}/${hours} active hours`}</small></span></span>
              <span><small className="stock-mobile">Price</small>{showDivine ? div : native}
                <small>{showDivine ? native : div}</small></span>
              {[[period+" in "+suffix,row.gain],["vs Divine",row.relative],["Direct in div",row.direct],["6h vs Divine",row.recent]].map(([label,value])=>
                <span key={label} className={tone(value)}><small className="stock-mobile">{label}</small>{pct(value)}</span>)}
              <span><small className="stock-mobile">Typical units/h</small>{number(row.typical,1)}
                <small>{number(row.volume,0)} last hour</small></span>
            </button>;
          })}
          {rows.length>limit && <button className="p2-action stock-more" onClick={()=>setLimit(limit+15)}>Show more items</button>}
        </section>
      </>}
    </>}
    <details className="stock-method">
      <summary>How the rankings work</summary>
      <p>We compare completed item and Divine trades in {unit}. If the item rises 20% and Divine rises 10%, the item buys 9.1% more Divines (1.20 ÷ 1.10 − 1). The chart starts both at 0%.</p>
      <p>Outperformers must rise in {unit}, beat holding Divine, and rise in direct Divine trades (“Direct in div”). The smaller of those last two gains sets the rank. All liquid also lists unconfirmed markets, including items without a direct Divine trend. A dash means insufficient evidence.</p>
      <p>Top 10 requires both item markets to trade at least 10 units in 90% of the same hours. Each needs median hourly volume of at least 20 units and median turnover worth 5 Divines. No single hour can supply more than 25% of either market’s volume. We also exclude large price discrepancies and incomplete recent quotes. Fewer than ten items may qualify.</p>
      <p>Typical units/h is the median in active {unit} hours. The exchange reports units, not individual order counts. Prices are from the latest hour. Changes use trailing three-hour medians with at least two observations, including the measured hour. We require 10 units per hourly quote, at least 75% coverage, no gaps over three missing hours and latest {unit} turnover worth at least 5 Divines.</p>
      <p>These are historical comparisons. Spreads, gold and market depth can erase gains. Check live offers before buying.</p>
    </details>
  </main>;
}
