export const MAX_BATCH = 200;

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
      unit: line.excluded ? 0 : line.price.exalted, qty: line.quantity, cutoff: cumulative += line.chance,
    })) };
  });
  // Advance every trial one kill at a time. Asking for an extra batch size
  // must not change the sample for an existing size in another view.
  const samples = [];
  const totals = new Float64Array(trials);
  for (let kill = 1; kill <= counts.at(-1); kill++) {
    for (let i = 0; i < trials; i++) {
      let gross = totals[i];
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
      totals[i] = gross;
    }
    if (kill === counts[samples.length]) {
      samples.push(totals.map(gross => gross - row.entryCost * kill));
    }
  }
  return samples.map((values, i) => {
    values.sort();
    const runs = counts[i];
    return { runs, median: (values[Math.floor((trials-1)/2)] + values[Math.floor(trials/2)])/2,
      low: values[Math.floor(trials * .1)], high: values[Math.ceil(trials * .9)-1], mean: row.net * runs,
      // At least three quarters of simulated batches covered this cost per kill.
      entryAt75: Math.max(0, row.entryCost + values[Math.floor(trials * .25)] / runs),
      budget: row.entryCost * runs, win: values.filter(v => v > 1e-8).length / trials,
      loss: values.filter(v => v < -1e-8).length / trials };
  });
}

export function jackpot(row) {
  return row.allLines.filter(line => line.quantity > 0 && line.quantity <= .1 && line.value > 0)
    .sort((a,b) => b.value - a.value)[0];
}
