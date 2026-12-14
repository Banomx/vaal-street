// A snapshot can contain a separate feed conversion and a selected Orb quote.
// Keep the numeraire consistent with the final market price at that instant.
export function divineRate(quote, fallback) {
  return Number.isFinite(quote) && quote > 0 ? quote : fallback;
}

export function alignedRateHistory(history) {
  const quotes = history?.series?.["Divine Orb"];
  if (!Array.isArray(quotes)) return history;
  return { ...history, divineExalted: history.timestamps.map((_, index) =>
    divineRate(quotes[index], history.divineExalted?.[index] ?? null)) };
}
