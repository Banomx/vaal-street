import { useMemo, useState } from "react";
import ProfitChart from "../finder/ProfitChart.jsx";
import { opportunities, stale, tripHistory } from "./roundTrip.js";
import { EXALTED_ID } from "./exchangeDesk.js";

export default function TripPanel({ rows, exchange, history, onInspect, initialItemId }) {
  const [budget,setBudget] = useState("1000");
  const [slip,setSlip] = useState("1");
  const [id,setId] = useState(initialItemId);
  const [hours,setHours] = useState(24);
  const trips = useMemo(() => slip === "" ? [] : opportunities(rows,+budget,+slip/100),[rows,budget,slip]);
  const selected = trips.find(t => t.itemId === id) || trips[0];
  const points = useMemo(() => tripHistory(history,selected,+budget,+slip/100,hours),[history,selected,budget,slip,hours]);
  return <details className="p2-plan" open={!!initialItemId}>
    <summary>Round-trip calculator · {trips.filter(t => t.net > 0).length} positive estimates</summary>
    {stale(exchange?.marketHour) && <p className="down">Historical exchange hour. Refresh quotes in game before trading.</p>}
    <div className="plan-inputs">
      <label>Investment (ex)<input type="number" min="1" value={budget} onChange={e => setBudget(e.target.value)}/></label>
      <label>Slippage / leg (%)<input type="number" min="0" max="99" step=".1" value={slip} onChange={e => setSlip(e.target.value)}/></label>
      <label>Ranked item<select value={selected?.itemId || ""} onChange={e => setId(e.target.value)}>
        {trips.map(t => <option key={t.itemId} value={t.itemId}>{t.net} ex · {t.name}</option>)}</select></label>
      <label>History<select value={hours} onChange={e => setHours(+e.target.value)}>{[12,24,48,168].map(h => <option key={h} value={h}>{h}h</option>)}</select></label>
    </div>
    <p>Historical averages only. Whole orders capped at 10% of hourly volume, at least 1,000 ex and 10 units traded, high up to twice the low across Exalted, Chaos and Divine routes. Ranked by net then limiting volume. Gold is separate.</p>
    {selected ? <>
      {Math.max(selected.buy.rangePercent,selected.sell.rangePercent) > .5 && <p className="down">Wide range · observed prices varied by over 50%. Check both sides in game.</p>}
      <div className="plan-title"><h3>{selected.spent} ex → {selected.buy.quoteId !== EXALTED_ID && selected.paid + " " + selected.buy.quoteName + " → "}
        {selected.units} {selected.name} → {selected.sell.quoteId !== EXALTED_ID && selected.taken + " " + selected.sell.quoteName + " → "}{selected.received} ex</h3>
        <button className="p2-action" onClick={() => onInspect(selected.itemId)}>Inspect market →</button></div>
      <div className="plan-inputs">
        <div><small>Net / batch</small><strong className={selected.net > 0 ? "up" : "down"}>{selected.net} ex</strong></div>
        <div><small>Margin</small><strong>{(selected.margin*100).toFixed(2)}%</strong></div>
        <div><small>Limiting flow / h</small><strong>{Math.floor(selected.flow).toLocaleString()} ex</strong></div>
        <div><small>Estimated gold</small><strong>{selected.gold?.toLocaleString() ?? "Unknown"}</strong></div>
      </div>
      <p>Same route and budget at each market hour · blanks indicate insufficient evidence. <a href="https://poe2db.tw/us/Currency_Exchange" target="_blank" rel="noreferrer">Gold fees ↗</a></p>
      <ProfitChart points={points} time label="Net / batch" />
    </> : <p>No qualifying routes fit this budget and slippage.</p>}
  </details>;
}
