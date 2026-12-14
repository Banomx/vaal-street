import { useMemo, useState } from "react";
import { recipes, conversions } from "./recipes.js";
import { opportunities, stale } from "../exchange/roundTrip.js";
import { buildExchangeRows } from "../exchange/exchangeDesk.js";

const ex = n => +n.toFixed(4) + " ex";
export default function Conversions({ priceData, league, exchange, onOpenTab }) {
  const [type,setType] = useState("All");
  const [batches,setBatches] = useState("1");
  const [slip,setSlip] = useState("1");
  const [deep,setDeep] = useState(false);
  const [positive,setPositive] = useState(false);
  const all = conversions(priceData?.prices || {},+batches,slip === "" ? NaN : +slip/100);
  const rows = all.filter(r => (type === "All" || r.type === type) && (!deep || r.qualified) && (!positive || r.net>0));
  const trades = useMemo(() => opportunities(buildExchangeRows(exchange,priceData)).filter(t => t.net>0).slice(0,3),[exchange,priceData]);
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
      </div>
      <p>Volume verified means at most 10% of the same hour’s completed units on both sides. Unverified prices can mix feeds. Estimates exclude gold and time.</p>
      {stale(priceData?.generatedAt) && <p className="down">Historical prices · verify the market in game.</p>}
      <div className="plan-scroll"><table><thead><tr><th>Buy</th><th>Produce</th><th>Cost</th><th>Sale</th><th>Net</th><th>Margin</th><th>Volume</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.input}>
          <td>{r.amount} × {pick(r.input)}<small>{r.step || (r.qty === 3 ? "Reforging Bench" : "Combine stack")}</small></td>
          <td>{batches} × {pick(r.output)}</td><td>{ex(r.cost)}</td><td>{ex(r.proceeds)}</td>
          <td className={r.net > 0 ? "up" : "down"}>{ex(r.net)}</td><td>{(100*r.margin).toFixed(1)}%</td>
          <td>{r.qualified ? "Verified" : r.hour && r.depth != null ? "Thin" : "Unverified"}
            {r.hour && r.depth != null && <small>{stale(r.hour) ? "Historical" : +r.depth.toFixed(1) + " sets/h"}</small>}</td>
        </tr>)}</tbody></table></div>
      {!rows.length && <p>No matching conversions. Check quantities, quotes and filters.</p>}
      <p><a href="https://poe2db.tw/us/Reforging_Bench" target="_blank" rel="noreferrer">Reforge recipes ↗</a> · <a href="https://www.poe2wiki.net/wiki/Splinter" target="_blank" rel="noreferrer">Splinters ↗</a></p>
    </section>
    <section className="p2-plan"><div className="plan-title"><h3>Currency routes</h3>
      <button className="p2-action" onClick={() => onOpenTab("exchange")}>Open Exchange →</button></div>
      <p>Top completed-trade estimates · 1,000 ex budget · 1% slippage per leg. {stale(exchange?.marketHour) && "Historical market hour."} Check wide ranges and gold before trading.</p>
      <div className="plan-switch">{trades.map(t => <button key={t.itemId} onClick={() => onOpenTab("exchange",{itemId:t.itemId})}>{t.name} · +{t.net} ex ↗</button>)}</div>
      {!trades.length && <p>No positive routes at these settings.</p>}
    </section>
  </main>;
}
