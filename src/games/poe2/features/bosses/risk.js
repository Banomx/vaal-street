// Repeatable Monte Carlo samples keep results stable across renders.
// A pool rolls once. Independent extras roll separately. Fractional fixed
// quantities (e.g. 1.2 reflections) roll the fractional copy independently.
export function bossRisk(row, counts = [10, 20, 25, 50, 100], trials = 6000) {
  if (row.net == null || row.missing.length || !counts.length) return null;
  let seed = 7243;
  const roll = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const groups = row.groups.map(group => {
    let cumulative = 0;
    return { kind: group.kind, lines: group.lines.map(line => ({
      unit: line.price.exalted, qty: line.quantity, cutoff: cumulative += line.chance,
    })) };
  });
  const samples = counts.map(() => []);
  for (let i = 0; i < trials; i++) {
    let gross = 0, index = 0;
    for (let kill = 1; kill <= counts.at(-1); kill++) {
      for (const group of groups) {
        if (group.kind === "pool") {
          const draw = roll();
          for (const line of group.lines) {
            if (draw < line.cutoff) { gross += line.unit; break; }
          }
        } else {
          for (const { unit, qty } of group.lines) {
            const fixed = Math.floor(qty);
            gross += unit * (fixed + (roll() < qty - fixed ? 1 : 0));
          }
        }
      }
      if (kill === counts[index]) samples[index++].push(gross - row.entryCost * kill);
    }
  }
  return samples.map((values, i) => {
    values.sort((a,b) => a-b);
    const runs = counts[i];
    return { runs, median: values[Math.floor(trials / 2)], mean: row.net * runs,
      budget: row.entryCost * runs, win: values.filter(v => v > 1e-8).length / trials,
      loss: values.filter(v => v < -1e-8).length / trials };
  });
}

export function jackpot(row) {
  return row.allLines.filter(line => line.quantity > 0 && line.quantity <= .1 && line.value > 0)
    .sort((a,b) => b.value - a.value)[0];
}
