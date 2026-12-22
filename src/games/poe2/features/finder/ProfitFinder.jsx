import { useMemo, useState } from "react";
import { fmtPrice } from "../bosses/bossProfit.js";
import { MAX_BATCH } from "../bosses/risk.js";
import BatchOutlook from "../bosses/BatchOutlook.jsx";
import { candidates, defaults, finderStore, rank } from "./finder.js";

function SessionPlan({ rows, money, onOpenTab }) {
  const [id, setId] = useState("");
  const timed = rows.filter(r => r.score != null);
  const row = timed.find(r => r.id === id) || timed[0];
  const minutes = value => +value.toFixed(2) + " min";
  return <section className="p2-plan session-plan" aria-label="Session planner">
    <div className="plan-title">
      <span>Session planner · {row !== timed[0] ? "Strategy comparison" : row.forecast ? "Highest median net" : "Highest expected net"}</span>
      <button className="p2-text-link" onClick={() => onOpenTab(row.tab,row.target,row.runs)}>Review assumptions →</button>
    </div>
    <div className="plan-inputs">
      <label>Strategy<select value={row.id} onChange={e => setId(e.target.value)}>
        {timed.map((r,i) => <option key={r.id} value={r.id}>{i+1}. {r.title} · {money(r.sessionNet)}{r.log && " · Ledger"}</option>)}
      </select></label>
      <div><small>Whole runs</small><strong>{row.runs}</strong></div>
      <div><small>Upfront cost</small><strong>{money(row.cost*row.runs)}</strong></div>
      {row.model && row.runs <= MAX_BATCH ? <div><small>Time used</small><strong>{minutes(row.duration*row.runs)}</strong></div>
        : <div><small>Expected net</small><strong className={row.sessionNet > 0 ? "up" : "down"}>{money(row.sessionNet)}</strong></div>}
    </div>
    <h3>{row.title}</h3>
    <p>{row.source} · {minutes(row.duration)}/run{row.model && !row.minutes && " (shared pace)"} · {minutes(row.timeLeft)} left
      {row.budgetLimited && " · Budget limits your runs"}</p>
    {row.plan && <p>Buy {row.plan.purchases} tablets for {row.runs} maps. {row.plan.unused > 0 &&
      <>Unused map slots · {row.plan.unused}. This session pays the full tablet cost.</>}</p>}
    {row.model && !row.model.manualEntry && row.model.entryNote && <details>
      <summary>Entry assumption · {row.model.entryLines.map(l => l.qty+" × "+l.item).join(" + ")}</summary>
      <p>{row.model.entryNote}</p></details>}
    {row.model?.allLines.some(line => line.excluded) && <p>Converted loot excluded. Review assumptions to include the finished item's sale price.</p>}
    {row.model ? <BatchOutlook row={row.model} runs={row.runs} money={money} forecast={row.forecast}/> :
      <p>{row.log ? `Based on ${row.log.count} saved sessions. Removing one top item per recorded session gives ${money(row.safer*row.runs)} projected net.`
        : "Uses your map yield and planned costs. Log real runs to compare results."} No simulated odds for this strategy.</p>}
  </section>;
}

export default function ProfitFinder({ league, priceData, currency, rates, onOpenTab }) {
  const store = finderStore(league);
  const [filters,setFilters] = useState(() => ({...defaults,...store.load({})}));
  const all = useMemo(() => candidates(league,priceData?.prices || {}),[league,priceData]);
  const rows = useMemo(() => rank(all,filters), [all,filters]);
  const best = rows.find(row => row.score != null);
  const median = filters.mode === "median";
  const session = filters.mode === "session" || median;
  const money = n => n == null ? "—" : fmtPrice(n,currency,rates.divineExalted,rates.chaosExalted);
  const change = patch => { const next = {...filters,...patch}; setFilters(next); store.save(next); };
  const input = (key,label,placeholder,min) => <label>{label}<input type="number" step="any" min={min}
    value={filters[key]} placeholder={placeholder} onChange={e => change({[key]:e.target.value})}/></label>;
  const select = (key,label,options) => <label>{label}<select value={filters[key]} onChange={e => change({[key]:e.target.value})}>
    {options.map(([value,name]) => <option value={value} key={value}>{name}</option>)}</select></label>;
  return <main className="p2-profit">
    <header><small>Path of Exile 2 · {league}</small><h2>Profit finder</h2>
      <p>Compare your recorded loot, planned maps and boss estimates at the latest snapshot prices.</p></header>
    <section className="p2-plan finder-filters">
      <div className="plan-title">
        <div className="plan-switch">{[["expected","Highest net / h"],["session","Session planner"],["steady","Consistent income"],["jackpot","Jackpot farming"]].map(([key,label]) =>
          <button key={key} aria-pressed={filters.mode === key || (key === "session" && median)} onClick={() => change({mode:key})}>{label}</button>)}</div>
        <button className="p2-text-link" onClick={() => change(defaults)}>Reset filters</button>
      </div>
      <div className="plan-inputs">
        {session && <label>Rank sessions by<select value={filters.mode} onChange={e => change({mode:e.target.value})}>
          <option value="session">Expected net</option><option value="median">Boss median net</option></select></label>}
        {!median && select("type","Activity",[["all","All strategies"],["map","Mapping"],["boss","Bosses"],["other","Custom / older"]])}
        {input("budget","Budget (ex)","Unlimited",0)}
        {input("minutes","Playtime (min)","Required",1)}
        {input("speed","Your speed (%)","100",1)}
        {input("fallback","Untimed boss (min)","Optional",0)}
        {select("risk",median ? "Batch loss" : "Loss frequency",[["all","Any / unknown"],["0.25","Up to 25%"],["0.5","Up to 50%"],["0.75","Up to 75%"]])}
        {input("minimum","Min net / h (ex)","Any")}
      </div>
      <p>{median ? `Ranks boss models by median net for 1–${MAX_BATCH} kills. ` : session && "Ranks by expected net over the runs you can finish and afford. "}100% uses your logged pace, map plan or boss profile. Budget funds whole runs upfront without reinvestment.</p>
      {!filters.fallback && (median || ["all","boss"].includes(filters.type)) && all.some(r => r.model && !r.minutes) && <div className="plan-switch">
        <span>Try a full run time for untimed bosses, including setup</span>
        {[3,5,10].map(min => <button key={min} onClick={() => change({fallback:String(min)})}>{min} min</button>)}
      </div>}
      {(!(Number(filters.minutes)>0 && Number(filters.speed)>0) || +filters.budget<0 || +filters.fallback<0) &&
        <p role="alert" className="down">Enter positive playtime and speed. Budget and run time cannot be negative.</p>}
    </section>
    {best && session ? <SessionPlan key={filters.mode} rows={rows} money={money} onOpenTab={onOpenTab}/> : best ? <section className="p2-plan plan-hero">
      <div><small>{best.hourly > 0 ? "Leading strategy" : "No positive leader"} · {best.source}</small><h3>{best.title}</h3>
        <button className="p2-text-link" onClick={() => onOpenTab(best.tab,best.target)}>Review assumptions →</button></div>
      <div><small>Net / hour</small><strong>{money(best.hourly)}</strong></div>
      <div><small>Costs · {best.runs} runs</small><strong>{money(best.runs*best.cost)}</strong></div>
      <div><small>Session net</small><strong>{money(best.total)}</strong></div>
    </section> : <section className="p2-plan"><h3>{rows.some(r => r.runs > MAX_BATCH) ? "Shorten playtime to simulate smaller batches" : rows.length ? "Add your pace to compare strategies" : "No strategies match yet"}</h3>
      <p>{median ? "Set a full run time or a boss timing profile. Check your budget, batch loss limit and the 200-kill simulation limit." :
        "Log a session, set loot and minutes under Profit per map, or add a kill time in Boss profit. Bosses need complete prices and entry costs."}</p>
    </section>}
    <section className="p2-plan">
      <div className="plan-title"><h3>Strategy ranking</h3><span>{rows.length} matches</span></div>
      <div className="plan-switch">
        {[["ledger","Log a session"],["farms","Plan a map"],["bosses","Set boss times"]].map(([tab,label]) =>
          <button key={tab} onClick={() => onOpenTab(tab)}>{label} ↗</button>)}
      </div>
      {rows.some(row => row.plan?.unused) && <p>Map costs include whole tablet sets, even if your last set covers more maps than you run.</p>}
      <p>{median ? "The risk limit applies to the whole batch. Net per run and hour use mean returns." :
        "Loss frequency measures single kills or losing sessions from at least three logs. Risk limits exclude unknowns."}
        {filters.mode === "steady" && " Requires ≤25% losses. Removes the biggest rare contributor per boss or one highest-value item per logged session."}
        {filters.mode === "jackpot" && " Ranked by hourly value contributed by that boss’s top rare drop or one highest-value item per logged session."}</p>
      <div className="plan-scroll"><table><thead><tr><th>Activity</th><th>Cost / run</th><th>Net / run</th><th>{median ? "Loss / kill" : "Loss freq."}</th>
        <th>Net / hour</th><th>{median ? "Batch loss" : "Vs saved / h"}</th>{filters.mode === "jackpot" && <th>Jackpot / h</th>}<th>Runs</th><th>{median ? "Median net" : "Session net"}</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}><td><button className="p2-text-link" onClick={() => onOpenTab(row.tab,row.target,session ? row.runs : null)}>{row.title} ↗</button><small>{row.source}{row.duration ? " · " + +row.duration.toFixed(2) + " min/run" : ""}</small></td>
          <td>{money(row.cost)}</td><td>{money(row.perRun)}</td><td>{row.loss == null ? "Unknown" : (100*row.loss).toFixed(1)+"%"}</td>
          <td className={row.hourly > 0 ? "up" : row.hourly < 0 ? "down" : ""}>{row.hourly == null ? "Set time" : money(row.hourly)}</td>
          <td>{row.forecast ? (100*row.forecast.loss).toFixed(1)+"%" : row.log && row.hourly != null ? money((row.log.hourly-row.log.savedHourly)*filters.speed/100) : "—"}</td>
          {filters.mode === "jackpot" && <td>{money(row.score)}</td>}<td>{row.runs ?? "—"}</td><td className={row.sessionNet > 0 ? "up" : row.sessionNet < 0 ? "down" : ""}>
            {median && row.runs > MAX_BATCH ? "Over limit" : money(row.sessionNet)}</td></tr>)}</tbody></table></div>
    </section>
  </main>;
}
