import { useMemo } from "react";
import { bossRisk, jackpot, MAX_BATCH } from "./risk.js";

const percent = n => (n * 100).toFixed(1) + "%";

export default function BatchOutlook({ row, runs, money, forecast, target = 0 }) {
  const batch = useMemo(() => forecast || (Number.isInteger(runs) && runs >= 1 && runs <= MAX_BATCH
    ? bossRisk(row, [runs])?.[0] : null), [row, runs, forecast]);
  if (!batch) return <p>Batch simulation covers 1–{MAX_BATCH} whole kills.</p>;
  const rare = jackpot(row);
  const limit = Math.floor((batch.entryAt75 - target) * 100 + 1e-8) / 100;
  const even = Math.max(0, 1 - batch.loss - batch.win);
  const metric = (label, value) => <div><span>{label}</span>
    <strong className={value < 0 ? "down" : value > 0 ? "up" : ""}>{money(value)}</strong></div>;
  return <section className="p2-outlook" aria-label="Simulated boss outcomes">
    <div className="outlook-values">
      {metric("Mean net", batch.mean)}
      {metric("Median net", batch.median)}
      {metric("10th percentile", batch.low)}
      {metric("90th percentile", batch.high)}
    </div>
    <div className="outlook-bar" aria-hidden="true">
      <i style={{width:percent(batch.loss)}}/><i style={{width:percent(even)}}/><i style={{width:percent(batch.win)}}/>
    </div>
    <div className="outlook-key">
      <b className="down">{percent(batch.loss)} loss</b>
      {even > .00001 && <span>{percent(even)} break-even</span>}
      <b className="up">{percent(batch.win)} profit</b>
    </div>
    {batch.mean > 0 && batch.loss > .5 && <p className="down">Most simulated batches lost currency despite a positive average.</p>}
    <p className={limit < row.entryCost ? "down" : "up"}>
      {limit < 0 ? "Even free entry missed your target in over 25% of batches." :
        <>At least 75% of simulated batches {target ? "earned " + money(target) + " per kill or more" : "broke even or better"} at an entry cost of up to <b>{limit.toLocaleString(undefined,{maximumFractionDigits:2})} ex per kill</b>.</>}
    </p>
    {rare && <p><b>{rare.item}</b>{rare.price.name !== rare.item && ` (priced as ${rare.price.name})`} accounts for {percent(rare.value / row.gross)} of expected loot.
      {" "}Chance of missing it in {runs} {runs === 1 ? "kill" : "kills"} · <b>{percent((1-rare.quantity)**runs)}</b></p>}
    <p>6,000 simulated batches of {runs} at fixed prices. Assumes independent, successful kills.
      {" "}The 10th and 90th percentiles show the lower and upper ends of the middle 80% of results.</p>
  </section>;
}
