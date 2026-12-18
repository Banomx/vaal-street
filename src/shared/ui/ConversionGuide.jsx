import { useEffect, useState } from "react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { rateTrend } from "../data/rateTrend.js";
import "./conversion-guide.css";

const format = rate => rate.toLocaleString(undefined, { maximumFractionDigits:2 });
const time = at => new Date(at).toLocaleString(undefined, { month:"short", day:"numeric", hour:"2-digit", minute:"2-digit" });

function Move({ hours, change }) {
  const sign = change > 0 ? "+" : "";
  return <span>{hours}h <b>{change == null ? "—" : sign + (change*100).toFixed(2) + "%"}</b></span>;
}

function Pair({ pair, hours, now }) {
  const { from, to } = pair;
  const trend = rateTrend(pair, hours, now);
  const { last, plot, reason, action, tone } = trend;
  const color = tone === "convert" ? "#8fddbc" : tone === "wait" ? "#98c4ef" : "#edb678";
  return <article className="conversion-pair" style={{"--rate-color":color}}>
    <div className="conversion-quote">
      <h4>{from} <span>→</span> {to}</h4>
      <span>{last ? "1 " + to + " ≈ " + format(last.rate) + " " + from : "Rate unavailable"}</span>
    </div>
    <div className="conversion-call"><strong>{action}</strong><span>{reason}</span></div>
    <div className="conversion-line" aria-label={to + " cost in " + from + " over " + hours + " hours"}>
      {plot.length > 1 && <ResponsiveContainer width="100%" height={42}>
        <LineChart data={plot} margin={{ left:5, right:5, top:5, bottom:5 }} accessibilityLayer>
          <XAxis dataKey="at" type="number" domain={["dataMin","dataMax"]} hide />
          <YAxis hide domain={["auto","auto"]} />
          <Tooltip isAnimationActive={false} labelFormatter={time} formatter={v => [format(v) + " " + from, "1 " + to]}
            allowEscapeViewBox={{y:true}} contentStyle={{background:"#180e0b",border:"1px solid #874834",borderRadius:5,fontSize:13}} />
          <Line type="linear" dataKey="rate" strokeWidth={2} stroke={color} dot={plot.length < 6 ? {r:2} : false}
            activeDot={{r:4}} connectNulls={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>}
    </div>
    <div className="conversion-moves">
      <Move hours={hours} change={trend.move} /><Move hours={trend.confirm} change={trend.second} />
    </div>
    <small>{last && <time dateTime={new Date(last.at).toISOString()}>{time(last.at)}</time>}</small>
  </article>;
}

export default function ConversionGuide({ pairs, windowHours, source, label, reference, renderFooter }) {
  const [selected, setSelected] = useState(24);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);
  const hours = windowHours || selected;
  return <section className="conversion-guide" aria-label="Currency timing">
    <header>
      <h3>Currency timing</h3>
      {label && <span className="conversion-source">{label}</span>}
      {!windowHours && <div className="app-segmented" role="group" aria-label="Currency window">
        {[6,12,24,48].map(n => <button key={n} type="button" className={n === hours ? "on" : ""}
          aria-pressed={n === hours} onClick={() => setSelected(n)}>{n}h</button>)}
      </div>}
      <details>
        <summary>How to read this</summary>
        <p>{source} The line shows the cost of buying one target orb over {hours}h. A positive move means it costs more.
          We check {hours}h against {hours <= 12 ? 24 : 6}h. Both moves must reach 2% in the same direction and the prior
          quote must confirm the longer move. Fewer than 75% of hourly samples, large gaps or rates over three hours old block the signal.
          Trends can reverse. Keep enough currency for your next runs and check the in-game quote before trading.</p>
        {reference && <p>Other tools value items using selected market quotes, which can differ from direct exchange rates. Current valuations · {reference}</p>}
      </details>
    </header>
    <div className={"conversion-grid" + (pairs.length === 1 ? " single" : "")}>
      {pairs.map(pair => <Pair key={pair.from+pair.to} pair={pair} hours={hours} now={now} />)}
    </div>
    {renderFooter?.(now)}
  </section>;
}
