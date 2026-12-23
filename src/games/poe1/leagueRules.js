// GGG replaced scarabs with Threads of Creation starting with 3.30.
const THREADS_ERA = Date.parse("2026-11-13T00:00:00Z");
const UMBRA = /^(?:(?:hardcore|ssf|ruthless|hc) )*(?:covens(?: of umbra)?|umbra)(?: (?:hardcore|ssf|ruthless|hc))*$/i;

export function isPermanentLeague(name) {
  return /^(standard|hardcore)$/i.test(name);
}

export function usesThreads(name, start, group) {
  if (UMBRA.test((name || "").trim().replace(/\s+/g, " "))) return true;
  const at = typeof start === "string" ? Date.parse(start) : NaN;
  if (Number.isFinite(at)) return at >= THREADS_ERA;
  // The live league catalogue can omit start dates. Archived markets still
  // need their original date or an existing Threads snapshot as evidence.
  return group === "current" && !isPermanentLeague(name);
}
