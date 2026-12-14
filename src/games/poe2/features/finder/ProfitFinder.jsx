import { useMemo, useState } from "react";
import { fmtPrice } from "../bosses/bossProfit.js";
import { candidates, defaults, finderStore, rank } from "./finder.js";

export default function ProfitFinder({ league, priceData, currency, rates, onOpenTab }) {
  const store = finderStore(league);
  const [filters,setFilters] = useState(() => ({...defaults,...store.load({})}));
  const all = useMemo(() => candidates(league,priceData?.prices || {}),[league,priceData]);
  const rows = rank(all,filters);
  const best = rows.find(row => row.hourly != null);
  const money = n => n == null ? "—" : fmtPrice(n,currency,rates.divineExalted,rates.chaosExalted);
  const change = patch => { const next = {...filters,...patch}; setFilters(next); store.save(next); };
  const input = (key,label,placeholder,min) => <label>{label}<input type="number" step="any" min={min}
    value={filters[key]} placeholder={placeholder} onChange={e => change({[key]:e.target.value})}/></label>;
  const select = (key,label,options) => <label>{label}<select value={filters[key]} onChange={e => change({[key]:e.target.value})}>
    {options.map(([value,name]) => <option value={value} key={value}>{name}</option>)}</select></label>;
  return <main className="p2-profit">
    <header><small>Path of Exile 2 · {league}</small><h2>Profit finder</h2>
      <p>Compare your recorded loot, planned maps and boss estimates at the latest snapshot prices.</p></header>
    <section className="p2-plan">
      <div className="plan-title">
        <div className="plan-switch">{[["expected","Highest net / h"],["steady","Consistent income"],["jackpot","Jackpot farming"]].map(([key,label]) =>
          <button key={key} aria-pressed={filters.mode === key} onClick={() => change({mode:key})}>{label}</button>)}</div>
        <button className="p2-text-link" onClick={() => change(defaults)}>Reset filters</button>
      </div>
      <div className="plan-inputs">
        {select("type","Activity",[["all","All strategies"],["map","Mapping"],["boss","Bosses"],["other","Custom / older"]])}
        {input("budget","Budget (ex)","Unlimited",0)}
        {input("minutes","Playtime (min)","Required",1)}
        {input("speed","Your speed (%)","100",1)}
        {input("fallback","Untimed boss (min)","Optional",0)}
        {select("risk","Loss frequency",[["all","Any / unknown"],["0.25","Up to 25%"],["0.5","Up to 50%"],["0.75","Up to 75%"]])}
        {input("minimum","Min net / h (ex)","Any")}
      </div>
      <p>100% uses your logged pace, map plan or boss profile. Untimed bosses can share a full-run time including setup. Budget funds whole runs upfront without reinvestment.</p>
    </section>
    {best ? <section className="p2-plan plan-hero">
      <div><small>{best.hourly > 0 ? "Leading strategy" : "No positive leader"} · {best.source}</small><h3>{best.title}</h3>
        <button className="p2-text-link" onClick={() => onOpenTab(best.tab,best.target)}>Review assumptions →</button></div>
      <div><small>Net / hour</small><strong>{money(best.hourly)}</strong></div>
      <div><small>Costs · {best.runs} runs</small><strong>{money(best.runs*best.cost)}</strong></div>
      <div><small>Session net</small><strong>{money(best.total)}</strong></div>
    </section> : <section className="p2-plan"><h3>{rows.length ? "Add your pace to rank by profit per hour" : "No strategies match yet"}</h3>
      <p>Log a session, set loot and minutes under Profit per map, or add a kill time in Boss profit. Bosses need complete prices and entry costs.</p>
    </section>}
    <section className="p2-plan">
      <div className="plan-title"><h3>Strategy ranking</h3><span>{rows.length} matches</span></div>
      <div className="plan-switch">
        {[["ledger","Log a session"],["farms","Plan a map"],["bosses","Set boss times"]].map(([tab,label]) =>
          <button key={tab} onClick={() => onOpenTab(tab)}>{label} ↗</button>)}
      </div>
      <p>Loss frequency uses simulated single kills or losing sessions from at least three logs. Unknown risk is excluded by risk limits.
        {filters.mode === "steady" && " Requires ≤25% losses. Removes the biggest rare contributor per boss or one highest-value item per logged session."}
        {filters.mode === "jackpot" && " Ranked by hourly value contributed by that boss’s top rare drop or one highest-value item per logged session."}</p>
      <div className="plan-scroll"><table><thead><tr><th>Activity</th><th>Cost / run</th><th>Net / run</th><th>Loss freq.</th>
        <th>Net / hour</th><th>Vs saved / h</th>{filters.mode === "jackpot" && <th>Jackpot / h</th>}<th>Runs</th><th>Session net</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}><td><button className="p2-text-link" onClick={() => onOpenTab(row.tab,row.target)}>{row.title} ↗</button><small>{row.source}{row.duration ? " · " + +row.duration.toFixed(2) + " min/run" : ""}</small></td>
          <td>{money(row.cost)}</td><td>{money(row.perRun)}</td><td>{row.loss == null ? "Unknown" : (100*row.loss).toFixed(1)+"%"}</td>
          <td className={row.hourly > 0 ? "up" : row.hourly < 0 ? "down" : ""}>{row.hourly == null ? "Set time" : money(row.hourly)}</td>
          <td>{row.log && row.hourly != null ? money((row.log.hourly-row.log.savedHourly)*filters.speed/100) : "—"}</td>
          {filters.mode === "jackpot" && <td>{money(row.score)}</td>}<td>{row.runs ?? "—"}</td><td>{money(row.total)}</td></tr>)}</tbody></table></div>
    </section>
  </main>;
}
