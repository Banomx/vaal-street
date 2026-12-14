// Preserve the original session. Only the loot is marked to market here.
export function reprice(row, prices) {
  const values = row.lines.map(line => prices[line.name]?.exalted);
  if (!values.every(unit => Number.isFinite(unit) && unit > 0)) return null;
  const gross = row.lines.reduce((sum,line,i) => sum + line.quantity * values[i], 0);
  const net = gross - row.cost;
  const largest = Math.max(0, ...values);
  return { gross, net, hourly: net * 60 / row.minutes, perRun: net / row.runs,
    trimmed: net - largest, change: net - row.net };
}

export function strategies(sessions, prices) {
  const groups = new Map();
  for (const row of sessions) {
    const key = JSON.stringify([row.activity || "legacy", row.label]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups].map(([key, rows]) => {
    const current = rows.map(row => reprice(row, prices));
    const sum = field => rows.reduce((total,row) => total + row[field],0);
    const runs = sum("runs"), minutes = sum("minutes"), cost = sum("cost");
    const units = new Map();
    for (const row of rows) for (const line of row.lines) units.set(line.name,(units.get(line.name) || 0) + line.quantity);
    const drops = [...units].map(([name,quantity]) => ({ name, quantity, perRun: quantity / runs,
      value: prices[name]?.exalted * quantity })).sort((a,b) => b.value - a.value);
    const complete = current.every(Boolean);
    const net = complete ? current.reduce((total,s) => total + s.net, 0) : null;
    const sold = rows.every(row => Number.isFinite(row.sold) && row.sold >= 0);
    return { key, label: rows[0].label, activity: rows[0].activity, count: rows.length, drops, runs, minutes, cost,
      savedHourly: sum("net") * 60 / minutes, soldHourly: sold ? (sum("sold")-cost)*60/minutes : null,
      hourly: complete ? net * 60 / minutes : null, gross: complete ? net + cost : null,
      trimmed: complete ? current.reduce((total,s) => total + s.trimmed, 0) * 60 / minutes : null,
      loss: complete ? current.filter(s => s.net < 0).length / rows.length : null };
  }).sort((a,b) => (b.hourly ?? -Infinity) - (a.hourly ?? -Infinity));
}
