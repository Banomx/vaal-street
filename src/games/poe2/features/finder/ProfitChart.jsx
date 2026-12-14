import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export default function ProfitChart({ points, label, unit = "ex", time = false }) {
  if (!points.some(p => Number.isFinite(p.value))) return <p>No comparable history yet.</p>;
  const stamp = at => new Date(at).toLocaleString(undefined,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});
  return <div style={{ minWidth: 0 }} aria-label={label}>
    <ResponsiveContainer width="100%" height={175}>
      <LineChart data={points} margin={{top:12,right:25,bottom:0,left:0}}>
        <CartesianGrid stroke="#492e25" vertical={false}/>
        <XAxis dataKey="at" tickFormatter={stamp} type={time ? "number" : "category"}
          domain={time ? ["dataMin","dataMax"] : undefined} minTickGap={32} tick={{fontSize:11}} stroke="#cfb7a4"/>
        <YAxis width={62} tickFormatter={n => Number(n.toPrecision(3)).toString()} tick={{fontSize:11}} stroke="#cfb7a4"/>
        <ReferenceLine y={0} stroke="#aa7660" strokeDasharray="4 4"/>
        <Tooltip labelFormatter={stamp} contentStyle={{background:"#170e0b",border:"1px solid #774332"}}
          formatter={value => [value.toFixed(2) + " " + unit,label]} />
        <Line dataKey="value" stroke="#f6ad71" strokeWidth={2} dot={{r:2}} isAnimationActive={false} connectNulls={false}/>
      </LineChart>
    </ResponsiveContainer>
  </div>;
}
