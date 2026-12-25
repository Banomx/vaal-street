import { sourceRecord, USER_AGENT, isIsoTimestamp, isNotFuture } from "../shared/dataset.mjs";
import { fetchResource } from "../shared/http.mjs";
import { castleLeague, validCastles } from "../../src/games/poe2/features/castles/castles.js";
import { CASTLE_API } from "./endpoints.mjs";

export function validAtlas(doc, league) {
  return doc?.league === league && isIsoTimestamp(doc.generatedAt) && isNotFuture(doc.generatedAt)
    && validCastles(doc.castles) && doc.sources?.[0]?.ok === true;
}

// A partial graph is not useful for navigation. Reject the entire observation
// if even one castle is corrupt, without blocking the separate price feed.
export async function collectAtlas(league, previous, schemaVersion) {
  const name = castleLeague(league);
  if (!name) return null;
  const url = CASTLE_API + encodeURIComponent(name);
  const requestedAt = new Date().toISOString();
  const request = { id: "ggg.poe2.castles", endpointFamily: "castles", requestedType: name, url, requestedAt };
  let status, rawRows = 0;
  try {
    const payload = await fetchResource(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, timeoutMs: 15000,
      onResponse: (response) => { status = response.status; },
    });
    const observedAt = payload?.meta?.last_update;
    const rows = payload?.data;
    rawRows = Array.isArray(rows) ? rows.length : 0;
    if (!rawRows || !isIsoTimestamp(observedAt) || !isNotFuture(observedAt)) throw new Error("Missing castles or invalid update time");
    const castles = rows.map((r) => ({
      index: r.index, x: r.block_x, y: r.block_y, faction: r.faction,
      account: r.account ?? null, captured: r.captured ?? null, type: r.castle_type ?? r.type ?? null,
      strength: r.relative_strength, commanders: r.commanders, links: r.adjacent_castle_indices,
      flags: Object.keys(r.flags || {}).filter((key) => r.flags[key] === true),
      weaponReady: r.weapon_ready_at ?? null,
    }));
    if (!validCastles(castles)) throw new Error("Invalid castle or broken connection");
    if (validAtlas(previous, league)) {
      if (Date.parse(observedAt) < Date.parse(previous.generatedAt)) throw new Error("Older than the saved atlas");
      if (castles.length < previous.castles.length) throw new Error("Incomplete castle list");
    }
    const source = sourceRecord({ ...request, status, observedAt, rawRows, accepted: rawRows, rejected: 0 });
    return { schemaVersion, league, generatedAt: observedAt, castles, sources: [source] };
  } catch (error) {
    const failure = sourceRecord({ ...request, status, ok: false, rawRows, rejected: rawRows, accepted: 0,
      rejectedReasons: rawRows ? { invalid_atlas: rawRows } : {}, warnings: [error.message] });
    if (validAtlas(previous, league)) return { ...previous, sources: [previous.sources[0], failure] };
    return { failure };
  }
}
