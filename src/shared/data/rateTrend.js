const HOUR = 3600e3;
const threshold = .02;
const direction = move => move >= threshold ? 1 : move <= -threshold ? -1 : 0;

// Every rate is units spent per one unit received. Positive means that
// buying the target has become more expensive, in either game's feed.
export function rateTrend({ points, asOf, stale = false, thin = false }, hours, now = Date.now()) {
  const confirm = hours <= 12 ? 24 : 6;
  const ordered = [...new Map(points.filter(p => Number.isFinite(p.at) && Number.isFinite(p.rate) && p.rate > 0)
    .map(p => [p.at, p])).values()].sort((a,b) => a.at-b.at);
  const last = ordered.at(-1);
  const result = { last, confirm, plot: [], action: "No signal", tone: "quiet" };
  if (!last) return { ...result, reason: "No observed exchange rate." };

  function window(size) {
    const target = last.at - size*HOUR;
    const start = ordered.reduce((a,b) => Math.abs(b.at-target) < Math.abs(a.at-target) ? b : a);
    const matches = Math.abs(start.at-target) <= .55*HOUR;
    const samples = ordered.filter(p => p.at >= (matches ? start.at : target));
    const buckets = new Set(samples.map(p => Math.round((last.at-p.at)/HOUR)));
    const covered = matches && buckets.size >= Math.ceil((size+1)*.75)
      && samples.every((p,i) => !i || p.at-samples[i-1].at <= 3.5*HOUR);
    return { start, samples, move: covered ? last.rate/start.rate-1 : null };
  }
  const main = window(hours), other = window(confirm);
  result.move = main.move;
  result.second = other.move;
  for (const p of main.samples) {
    const previous = result.plot.at(-1);
    if (previous && p.at-previous.at > 1.65*HOUR) result.plot.push({ at:(previous.at+p.at)/2, rate:null });
    result.plot.push(p);
  }
  if (stale || !Number.isFinite(asOf) || now-last.at > 3*HOUR || last.at-now > .25*HOUR || Math.abs(last.at-asOf) > .25*HOUR)
    return { ...result, reason:"Outdated rate. Check the exchange." };
  if (thin) return { ...result, reason:"Too few trades in the latest hour." };
  const prior = ordered.at(-2);
  if (main.move == null || other.move == null || !prior || last.at-prior.at > 1.65*HOUR)
    return { ...result, reason:"Waiting for more hourly prices." };
  const a = direction(main.move), b = direction(other.move);
  const anchor = hours > confirm ? main.start : other.start;
  if (a && a === b && direction(prior.rate/anchor.rate-1) === a) {
    return a > 0
      ? { ...result, action:"Convert some", tone:"convert", reason:"Buying costs more in both windows." }
      : { ...result, action:"Wait", tone:"wait", reason:"Buying costs less in both windows." };
  }
  if (a && b && a !== b) return { ...result, action:"Hold for now", reason:"Short and long trends disagree." };
  return { ...result, action:"No rush", reason:!a && !b ? "Both moves are under 2%." : "The trend lacks confirmation." };
}
