import { useMemo, useState } from "react";
import { fmtPrice } from "./bossProfit.js";
import { bossRisk, jackpot } from "./risk.js";

export default function BossRisk({ row, onAccess, currency, divineExalted, chaosExalted }) {
  const batches = useMemo(() => bossRisk(row), [row]);
  const [target, setTarget] = useState("0");
  const rare = jackpot(row);
  const money = n => fmtPrice(n, currency, divineExalted, chaosExalted);
  const maxCost = row.gross == null || row.missing.length || target === "" ? null : row.gross - Math.max(0,+target);
  const without = batches && row.net - (rare?.value || 0);
  return <section className="p2-plan">
    <div className="plan-title"><h3>Bankroll & risk</h3><span>{row.missing.length || !row.allLines.length ? "Incomplete data"
      : row.allLines.some(l => l.manualRate) ? "Custom drop rates" : row.estimatedCount ? "Low confidence · " + row.estimatedCount + " estimated rates" : "Sample-based rates"}</span></div>
    <div className="plan-inputs">
      <label>Full entry / kill (ex)<input type="number" min="0" step="any" key={row.boss.id + String(row.manualEntry) + row.entryCost}
        defaultValue={row.manualEntry ? row.entryCost : ""} placeholder={row.entryUnknown ? "Set cost" : "Auto · " + row.entryCost.toFixed(2)}
        onBlur={e => onAccess(row.boss.id, e.target.value === "" ? null : Math.max(0, +e.target.value))}
        onKeyDown={e => { if (e.key === "Enter") e.target.blur(); }} /></label>
      <label>Target net / kill (ex)<input type="number" min="0" step="any" value={target} onChange={e => setTarget(e.target.value)} /></label>
      <div><small>Max entry at target</small><strong>{maxCost == null ? "—" : maxCost < 0 ? "Unreachable" : money(maxCost)}</strong></div>
      <div><small>EV / kill without jackpot</small><strong>{without == null ? "—" : money(without)}</strong></div>
    </div>
    <p>{row.manualEntry ? "Manual total replaces all entry items. Clear to restore automatic costs. " : ""}
      {rare ? "Excludes " + rare.item + " from the jackpot-free estimate only. " : "No rare contributor at ≤10% chance. "}
      {batches ? "Budget covers every entry upfront." : "Set full entry and all missing prices to simulate a batch."}</p>
    {batches && <>
      <div className="plan-scroll"><table><thead><tr><th>Kills</th><th>Budget</th><th>Mean net</th><th>Median net</th><th>Profit chance</th></tr></thead>
        <tbody>{batches.map(b => <tr key={b.runs}><td>{b.runs}</td><td>{money(b.budget)}</td><td>{money(b.mean)}</td>
          <td className={b.median < 0 ? "down" : "up"}>{money(b.median)}</td><td>{(100*b.win).toFixed(1)}%</td></tr>)}</tbody></table></div>
      <p>6,000 simulated batches per size at fixed prices. Assumes successful kills and independent runs. Rates and sale prices can vary.</p>
    </>}
  </section>;
}
