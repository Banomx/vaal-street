// Preserve missing quotes without counting them as market observations.
// Older retained samples are daily, so their normal spacing is much wider.
export function chartSamples(points, latestAt) {
  const rows = [];
  for (const point of points) {
    const previous = rows.at(-1);
    const hourly = previous && latestAt - previous.at <= 7 * 86400e3;
    if (previous && (point.index > previous.index + 1 || point.at - previous.at > (hourly ? 2.25 : 48) * 3600e3)) {
      rows.push({ at: (point.at + previous.at) / 2, value: null, rate: null });
    }
    rows.push(point);
  }
  return rows;
}
