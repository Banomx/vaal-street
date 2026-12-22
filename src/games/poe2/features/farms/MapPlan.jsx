import { useState } from "react";
import { mapPlan, planStore } from "./mapPlan.js";

export default function MapPlan({ league, row, groups, money, onLedger }) {
  const store = planStore(league);
  const [plan, setPlan] = useState(() => store.load({})[row.id] || {});
  const [error,setError] = useState(false);
  const tablet = row.baseline?.entry?.exalted;
  const strategy = groups.find(s => s.key === plan.source);
  const result = mapPlan(plan, tablet, strategy);
  function set(key,value) {
    const next = { ...plan, [key]:value };
    setPlan(next);
    store.save({ ...store.load({}), [row.id]: next });
    setError(store.load({})[row.id]?.[key] !== value);
  }
  const input = (key,label,initial = "",placeholder = "") => <label>{label}
    <input type="number" min={key === "maps" ? 1 : 0} step={["maps","tablets"].includes(key) ? 1 : "any"}
      value={plan[key] ?? initial} placeholder={placeholder} onChange={e => set(key,e.target.value)} /></label>;
  return <details className="p2-plan">
    <summary>Profit per map · {result ? money(result.net) + (result.hourly != null ? " · " + money(result.hourly) + "/h" : "") : "Plan your costs"}</summary>
    <div className="plan-inputs">
      <label>Yield source<select value={plan.source || ""} onChange={e => set("source",e.target.value)}>
        <option value="">My estimate</option>
        {plan.source && !strategy && <option value={plan.source}>Log removed</option>}
        {groups.map(s => <option key={s.key} value={s.key}>{s.label} · {s.runs} runs</option>)}
      </select></label>
      {!plan.source && <>{input("loot","Loot / map (ex)")}{input("minutes","Minutes / map")}</>}
      {input("tablets","Tablets used","1")}{input("maps","Maps covered","1")}
      {input("price","Per tablet (ex)","",tablet ? "Normal · " + +tablet.toFixed(3) : "Enter price")}
      {input("stone","Waystone / map (ex)","0")}{input("extra","Other / map (ex)","0")}
      {input("target","Target net / h (ex)","","Optional")}
    </div>
    <p>These costs replace recorded spending. Enter rolled tablet prices or leave blank for the Normal floor. Set tablets to zero for free access.</p>
    {result && <p>Loot {money(result.gross)} · Cost {money(result.cost)} per map
      {result.ceiling != null && (result.ceiling < 0 ? " · Loss even with free tablets" : " · Break-even per tablet " + money(result.ceiling))}</p>}
    {result?.tabletCost > 0 && result.maps > 1 && <p>First map needs {money(result.tabletCost + result.otherCost)} upfront.
      {" "}The per-map estimate uses all {result.maps} maps. Profit finder budgets for whole tablet sets.</p>}
    {result?.requiredLoot != null && <p className={result.gross >= result.requiredLoot ? "up" : "down"}>
      Need {money(result.requiredLoot)} loot per map for your target · {money(Math.abs(result.gross-result.requiredLoot))}
      {result.gross >= result.requiredLoot ? " above target" : " short per map"}.
      {result.targetCeiling != null && (result.targetCeiling < 0 ? " Even free tablets fall short." :
        " Pay up to " + money(result.targetCeiling) + " per tablet.")}</p>}
    {plan.target && result && !(result.minutes > 0) && <p>Enter minutes per map to check your target.</p>}
    {strategy && (strategy.gross == null ? <p>Missing quotes for logged loot.</p> :
      <p>Top rewards per map · {strategy.drops.slice(0,3).map(d => d.name + " " + money(d.value/strategy.runs)).join(" · ") || "No drops"}</p>)}
    {error && <p role="alert">Cannot save this plan in browser storage.</p>}
    <button className="p2-action" onClick={() => onLedger(row.id)}>Log actual drops →</button>
  </details>;
}
