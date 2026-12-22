import { useMemo, useState } from "react";
import { fmtPrice } from "./bossProfit.js";
import { bossRisk, jackpot, MAX_BATCH } from "./risk.js";
import BatchOutlook from "./BatchOutlook.jsx";

export default function BossRisk({ row, initialKills, onAccess, onScenario, currency, divineExalted, chaosExalted }) {
  const batches = useMemo(() => bossRisk(row), [row]);
  const [target, setTarget] = useState("0");
  const [kills, setKills] = useState(String(initialKills ?? 10));
  const rare = jackpot(row);
  const money = n => n == null ? "Unpriced" : fmtPrice(n, currency, divineExalted, chaosExalted);
  const proxy = row.allLines.find(line => line.proxy);
  const maxCost = row.gross == null || row.missing.length || target === "" ? null : row.gross - Math.max(0,+target);
  const without = batches && row.net - (rare?.value || 0);
  return <section className="p2-plan">
    <div className="plan-title"><h3>Bankroll & risk</h3><span>{row.missing.length || !row.allLines.length ? "Incomplete data"
      : row.allLines.some(l => l.manualRate) ? "Custom drop rates" : row.estimatedCount ? "Low confidence · " + row.estimatedCount + " estimated rates" : "Sample-based rates"}</span></div>
    {row.boss.saga && <>
      <div className="plan-switch">
        <button disabled={row.manualEntry} aria-pressed={!row.manualEntry && !row.targeted} onClick={() => onScenario({useSaga:false})}>
          {row.boss.entry[0].qty} × Logbook estimate · {money(row.logbookCost)}</button>
        <button disabled={row.manualEntry} aria-pressed={!row.manualEntry && row.targeted} onClick={() => onScenario({useSaga:true})}>
          Logbook + {row.boss.saga} · {money(row.sagaCost)}</button>
      </div>
      <p>{row.manualEntry ? "Clear the full entry cost to switch methods." : <>
        <a href="https://www.poe2wiki.net/wiki/Expedition_Logbook" target="_blank" rel="noreferrer">Saga access ↗</a> guarantees the encounter.
        {row.sagaCost != null && row.logbookCost > 0 && " It costs the same as " +
          +(row.sagaCost * row.boss.entry[0].qty / row.logbookCost).toFixed(2) + " ordinary logbooks."}
        {" "}Your selection applies across this league.</>}</p>
    </>}
    {proxy && <label className="plan-check">
      <input type="checkbox" checked={!proxy.excluded} onChange={e => onScenario({includeProxy:e.target.checked})}/>
      Count {proxy.item} as {proxy.price.name} (+{money(proxy.price.exalted * proxy.quantity)} expected per kill)
    </label>}
    {proxy && <p>The wand price assumes you complete the conversion and find a buyer. Enter your own net sale price in the drop table to replace it.</p>}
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
      <div className="plan-inputs">
        <label>Simulate kills<input type="number" min="1" max={MAX_BATCH} step="1" value={kills} onChange={e => setKills(e.target.value)}/></label>
        <div><small>Upfront cost</small><strong>{Number.isInteger(+kills) && +kills >= 1 && +kills <= MAX_BATCH ? money(+kills*row.entryCost) : "—"}</strong></div>
      </div>
      <BatchOutlook row={row} runs={+kills} money={money} target={Math.max(0,+target)} />
      <details><summary>Compare standard batch sizes</summary>
      <div className="plan-scroll"><table><thead><tr><th>Kills</th><th>Budget</th><th>Mean net</th><th>Median net</th><th>Profit chance</th></tr></thead>
        <tbody>{batches.map(b => <tr key={b.runs}><td>{b.runs}</td><td>{money(b.budget)}</td><td>{money(b.mean)}</td>
          <td className={b.median < 0 ? "down" : "up"}>{money(b.median)}</td><td>{(100*b.win).toFixed(1)}%</td></tr>)}</tbody></table></div>
      </details>
    </>}
  </section>;
}
