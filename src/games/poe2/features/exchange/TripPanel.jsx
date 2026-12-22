import { useMemo, useState } from "react";
import ProfitChart from "../finder/ProfitChart.jsx";
import { checkOrders, rankedTrips, stale } from "./roundTrip.js";
import { EXALTED_ID } from "./exchangeDesk.js";

function OrderCheck({ trip, budget }) {
  const [pay,setPay] = useState("");
  const [take,setTake] = useState("");
  const result = checkOrders(trip, +(pay || trip.paid), +(take || trip.taken));
  const offer = (name,value,set,estimate) => <label>{name}
    <input type="number" step="1" min="1" value={value} placeholder={String(estimate)} onChange={e => set(e.target.value)}/>
  </label>;
  return <details className="order-check">
    <summary>Check in-game orders for {trip.units} × {trip.name}</summary>
    <p>Enter the total orbs on each side for this exact stack. Blanks use the estimates above. Any conversion back to or from Exalted still uses the model.</p>
    <div className="plan-inputs">
      {offer("Pay · " + trip.buy.quoteName,pay,setPay,trip.paid)}
      {offer("Receive · " + trip.sell.quoteName,take,setTake,trip.taken)}
      <div><small>Net before gold</small><strong className={result?.net > 0 ? "up" : "down"}>{result ? result.net + " ex" : "—"}</strong></div>
      <button className="p2-action" onClick={() => {setPay(""); setTake("");}}>Reset offers</button>
    </div>
    {result ? <>
      <p>{result.spent} ex spent · {result.received} ex returned. To earn at least 1 ex, receive <b>{result.minTake} {trip.sell.quoteName}</b> or more at this cost.
        {result.maxPay > 0 && <> At the proposed sale, pay at most <b>{result.maxPay} {trip.buy.quoteName}</b>.</>}</p>
      {result.spent > budget && <p className="down">Over budget by {result.spent-budget} ex.</p>}
      {Math.max(result.spent,result.received) > trip.flow*.1 && <p className="down">Offers exceed the modeled 10% turnover limit.</p>}
    </> : <p className="down">Use positive whole-orb totals.</p>}
  </details>;
}

export default function TripPanel({ rows, exchange, history, onInspect, initialItemId }) {
  const [budget,setBudget] = useState("1000");
  const [slip,setSlip] = useState("1");
  const [id,setId] = useState(initialItemId);
  const [hours,setHours] = useState(24);
  const [repeatOnly,setRepeatOnly] = useState(false);
  const all = useMemo(() => slip === "" ? [] : rankedTrips(rows,history,exchange,+budget,+slip/100,hours),
    [rows,history,exchange,budget,slip,hours]);
  const repeated = all.filter(t => t.repeated);
  const trips = repeatOnly ? repeated : all;
  const selected = id ? trips.find(t => t.itemId === id) : trips[0];
  const target = rows.find(row => row.itemId === id)?.name;
  return <details className="p2-plan" open={!!initialItemId}>
    <summary>Round-trip calculator · {repeated.length} repeated over {hours}h · {all.filter(t => t.net > 0).length} positive in the latest hour</summary>
    {stale(exchange?.marketHour) && <p className="down">Historical exchange hour. Refresh quotes in game before trading.</p>}
    <div className="plan-inputs">
      <label>Investment (ex)<input type="number" min="1" value={budget} onChange={e => setBudget(e.target.value)}/></label>
      <label>Slippage / leg (%)<input type="number" min="0" max="99" step=".1" value={slip} onChange={e => setSlip(e.target.value)}/></label>
      <label>Ranked item<select value={selected?.itemId || ""} onChange={e => setId(e.target.value)}>
        {!selected && <option value="">Select a route</option>}
        {trips.map(t => <option key={t.itemId} value={t.itemId}>{t.name} · {t.net} ex · {t.repeated ? "Repeated" : "Unconfirmed"}</option>)}</select></label>
      <label>History<select value={hours} onChange={e => setHours(+e.target.value)}>{[12,24,48,168].map(h => <option key={h} value={h}>{h}h</option>)}</select></label>
      <label className="plan-check"><input type="checkbox" checked={repeatOnly} onChange={e => { setRepeatOnly(e.target.checked); setId(""); }}/>Repeated only</label>
    </div>
    <p>Repeated routes were positive in the latest hour and at least 75% of comparable hours, with coverage of at least half the window. Ranked first by median net, then other routes by latest net.</p>
    {selected ? <>
      {Math.max(selected.buy.rangePercent,selected.sell.rangePercent) > .5 && <p className="down">Wide range · observed prices varied by over 50%. Check both sides in game.</p>}
      <div className="plan-title"><h3>{selected.spent} ex → {selected.buy.quoteId !== EXALTED_ID && selected.paid + " " + selected.buy.quoteName + " → "}
        {selected.units} {selected.name} → {selected.sell.quoteId !== EXALTED_ID && selected.taken + " " + selected.sell.quoteName + " → "}{selected.received} ex</h3>
        <button className="p2-action" onClick={() => onInspect(selected.itemId)}>Inspect market →</button></div>
      <div className="plan-inputs">
        <div><small>Latest net / batch</small><strong className={selected.net > 0 ? "up" : "down"}>{selected.net} ex</strong></div>
        <div><small>Median net / batch</small><strong>{selected.medianNet == null ? "—" : selected.medianNet+" ex"}</strong></div>
        <div><small>Positive / comparable</small><strong>{selected.samples ? selected.wins+" / "+selected.samples+" h" : "—"}</strong></div>
        <div><small>Margin</small><strong>{(selected.margin*100).toFixed(2)}%</strong></div>
        <div><small>Estimated gold</small><strong>{selected.gold?.toLocaleString() ?? "Unknown"}</strong></div>
      </div>
      {selected.capacity > selected.units && <p>Buying {selected.units} instead of the full {selected.capacity} leaves {+budget-selected.spent} ex unspent while matching or improving net after rounding.</p>}
      <OrderCheck key={[selected.itemId,selected.buy.quoteId,selected.sell.quoteId,selected.units,slip].join(":")} trip={selected} budget={+budget}/>
      <p className={selected.repeated ? "up" : ""}>{selected.repeated ? "Repeated" : "Unconfirmed"} · {selected.samples}/{hours} comparable hours · {Math.floor(selected.flow).toLocaleString()} ex/h limiting flow</p>
      <ProfitChart points={selected.points} time label="Net / batch" />
      <p>Same {selected.units} units, route and budget each hour. Gaps include missing quotes, insufficient volume and unaffordable orders. Whole orders use up to 10% of hourly volume, with at least 1,000 ex and 10 units traded and a high at most twice the low. Check current orders and <a href="https://poe2db.tw/us/Currency_Exchange" target="_blank" rel="noreferrer">gold fees ↗</a> separately.</p>
    </> : <p>{id ? `No qualifying round trip for ${target || "the selected market"} at these settings. Choose another item or inspect the individual routes below.` :
      repeatOnly ? "No repeated routes. Broaden the window or clear Repeated only." : "No qualifying routes fit this budget and slippage."}</p>}
  </details>;
}
