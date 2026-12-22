import { useMemo, useState } from "react";
import { recipes, conversions } from "./recipes.js";
import { rankedTrips, stale } from "../exchange/roundTrip.js";
import { buildExchangeRows } from "../exchange/exchangeDesk.js";

const ex = n => +n.toFixed(4) + " ex";
export default function Conversions({ priceData, league, exchange, history, onOpenTab }) {
  const [type,setType] = useState("All");
  const [batches,setBatches] = useState("1");
  const [slip,setSlip] = useState("1");
  const [deep,setDeep] = useState(false);
  const [positive,setPositive] = useState(false);
  const [whole,setWhole] = useState(true);
  const all = conversions(priceData?.prices || {},+batches,slip === "" ? NaN : +slip/100,whole);
  const rows = all.filter(r => (type === "All" || r.type === type) && (!deep || (r.qualified && !stale(r.hour))) && (!positive || r.net>0));
  const repeated = useMemo(() => rankedTrips(buildExchangeRows(exchange,priceData),history,exchange)
    .filter(t => t.repeated).slice(0,3),[exchange,history,priceData]);
  const trades = stale(exchange?.marketHour) ? [] : repeated;
  const pick = name => <button className="p2-text-link" onClick={() => onOpenTab("prices",{name})}>{name} ↗</button>;
  return <main className="p2-profit">
    <header><small>Path of Exile 2 · {league}</small><h2>Conversion profit</h2>
      <p>Compare the cost of a stack with its finished item. Select an item to inspect its price history.</p></header>
    <section className="p2-plan">
      <div className="plan-title"><h3>Recipe scanner</h3><span>{all.length} of {recipes.length} recipes priced</span></div>
      <div className="plan-inputs">
        <label>Recipe type<select value={type} onChange={e => setType(e.target.value)}>
          {["All","Splinters","Shards","Emotions","Essences"].map(t => <option key={t}>{t}</option>)}</select></label>
        <label>Output quantity<input type="number" step="1" min="1" value={batches} onChange={e => setBatches(e.target.value)}/></label>
        <label>Slippage / side (%)<input type="number" min="0" max="99" step=".1" value={slip} onChange={e => setSlip(e.target.value)}/></label>
        <label className="plan-check"><input type="checkbox" checked={deep} onChange={e => setDeep(e.target.checked)}/>Volume verified</label>
        <label className="plan-check"><input type="checkbox" checked={positive} onChange={e => setPositive(e.target.checked)}/>Positive net only</label>
        <label className="plan-check"><input type="checkbox" checked={whole} onChange={e => setWhole(e.target.checked)}/>Whole Exalted</label>
      </div>
      <p>Volume verified limits your order to 10% of completed units on both sides in the same recent hour. Unverified prices can mix feeds. Select a volume limit to size the batch.</p>
      <p>Break-even prices are per item, including slippage. Change one quote at a time and allow for gold and trading time.</p>
      {whole && <p>Whole Exalted rounds the full purchase up and the full sale down. First profit shows the smallest positive batch within the volume limit, checking up to 10,000 sets.</p>}
      {stale(priceData?.generatedAt) && <p className="down">Historical prices · verify the market in game.</p>}
      <div className="plan-scroll"><table><thead><tr><th>Buy</th><th>Produce</th><th>Cost</th><th>Sale</th><th>Net</th><th>Margin</th><th>Volume</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.input}>
          <td>{r.amount} × {pick(r.input)}<small>Max buy · {ex(r.maxBuy)} each</small></td>
          <td>{batches} × {pick(r.output)}<small>Min sale · {ex(r.minSell)} each</small>
            <small>{r.step || (r.qty === 3 ? "Reforging Bench" : "Combine stack")}</small></td><td>{ex(r.cost)}</td><td>{ex(r.proceeds)}</td>
          <td className={r.net > 0 ? "up" : "down"}>{ex(r.net)}
            {r.firstProfit != null && !stale(r.hour) && r.firstProfit !== +batches && <small>
              <button className="p2-text-link" aria-label={`First profitable batch for ${r.output} · ${r.firstProfit}`}
                onClick={() => setBatches(String(r.firstProfit))}>First profit · {r.firstProfit} ↗</button></small>}</td>
          <td>{(100*r.margin).toFixed(1)}%</td>
          <td>{r.maxSets == null ? "Unverified" : stale(r.hour) ? "Historical" : r.qualified ? "Verified" : "Thin"}
            {r.maxSets != null && !stale(r.hour) && <small>{r.maxSets === 0 ? "Below 1 set" :
              <button className="p2-text-link" aria-label={`Set output to ${r.maxSets} for ${r.output}`} onClick={() => setBatches(String(r.maxSets))}>Limit · {r.maxSets} ↗</button>}</small>}</td>
        </tr>)}</tbody></table></div>
      {!rows.length && <p>No matching conversions. Check quantities, quotes and filters.</p>}
      <p><a href="https://poe2db.tw/us/Reforging_Bench" target="_blank" rel="noreferrer">Reforge recipes ↗</a> · <a href="https://www.poe2wiki.net/wiki/Splinter" target="_blank" rel="noreferrer">Splinters ↗</a></p>
    </section>
    <section className="p2-plan"><div className="plan-title"><h3>Currency routes</h3>
      <button className="p2-action" onClick={() => onOpenTab("exchange")}>Open Exchange →</button></div>
      <p>Repeated routes by 24h median net · 1,000 ex budget · 1% slippage per leg. {stale(exchange?.marketHour) && "Historical market hour."} Check current orders and gold before trading.</p>
      <div className="plan-switch">{trades.map(t => <button key={t.itemId} onClick={() => onOpenTab("exchange",{itemId:t.itemId})}>{t.name} · +{t.medianNet} ex · {t.wins}/{t.samples} h positive ↗</button>)}</div>
      {!trades.length && <p>No positive routes passed the 24h repeat check.</p>}
    </section>
  </main>;
}
