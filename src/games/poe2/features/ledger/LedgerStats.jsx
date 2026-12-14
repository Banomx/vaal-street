import ProfitChart from "../finder/ProfitChart.jsx";
import { strategies } from "./analysis.js";

export default function LedgerStats({ sessions, prices, money }) {
  const groups = strategies(sessions, prices);
  const points = [...sessions].sort((a,b) => a.saved-b.saved).map(row => ({
    at: row.saved, value: row.divine > 0 ? row.hourly / row.divine : null,
  }));
  const best = groups[0];
  return <section className="p2-plan">
    <div className="plan-title"><h3>Strategy comparison</h3>
      <span>{best.hourly != null ? "Best at current prices · " + best.label + " · " + money(best.hourly) + "/h" : "Missing current quotes"}</span></div>
    <p>Reuse a session name within an activity to pool its runs. Current estimates keep original spending. Trimmed removes one most valuable item per session.</p>
    <div className="plan-scroll"><table><thead><tr><th>Strategy</th><th>Runs</th><th>Cost / run</th><th>Saved / h</th><th>Now / h</th><th>Trimmed / h</th><th>Sold net / h</th></tr></thead>
      <tbody>{groups.map(s => <tr key={s.key}><td><details><summary>{s.label} · {s.count} {s.count === 1 ? "session" : "sessions"}</summary>
        <p>{s.activity || "Older log"} · Observed units per run</p>
        {s.drops.map(d => <p key={d.name}>{d.name} · {+d.perRun.toFixed(4)} / run</p>)}</details></td>
        <td>{s.runs}</td><td>{money(s.cost/s.runs)}</td><td>{money(s.savedHourly)}</td>
        <td>{money(s.hourly)}</td><td>{money(s.trimmed)}</td><td>{money(s.soldHourly)}</td></tr>)}</tbody></table></div>
    <h3>Saved profit · div / hour</h3>
    <p>One point per session at its saved Divine rate. Older logs without a saved rate are omitted. Sold totals require receipts for every session in a strategy.</p>
    <ProfitChart points={points} label="Net / hour" unit="div" />
  </section>;
}
