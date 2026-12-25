export const CASTLE_LEAGUES = ["Conquerors of Wraeclast", "HC Conquerors of Wraeclast"];
export const FACTIONS = ["Ezomyte", "Maraketh", "Karui"];

export function castleLeague(name) {
  return CASTLE_LEAGUES.find((league) => league === name?.replace(/^Hardcore /, "HC ")) || null;
}

// Coordinates and links come from the Atlas. Never guess a path from distance.
export function validCastles(rows) {
  if (!Array.isArray(rows) || !rows.length) return false;
  const ids = new Set(rows.map((c) => c?.index));
  if (ids.size !== rows.length) return false;
  const blocks = new Set();
  for (const c of rows) {
    if (!c || !Number.isSafeInteger(c.index) || c.index < 0
      || !Number.isSafeInteger(c.x) || !Number.isSafeInteger(c.y)
      || !c.faction || typeof c.faction !== "string"
      || !(c.account == null || typeof c.account === "string")
      || !(c.captured == null || Number.isFinite(Date.parse(c.captured)))
      || !(c.weaponReady == null || Number.isFinite(Date.parse(c.weaponReady)))
      || !(c.type == null || typeof c.type === "string")
      || !Number.isFinite(c.strength) || c.strength < 0
      || !Number.isSafeInteger(c.commanders) || c.commanders < 0
      || !Array.isArray(c.flags) || c.flags.some((f) => typeof f !== "string")
      || !Array.isArray(c.links) || new Set(c.links).size !== c.links.length
      || c.links.some((i) => i === c.index || !ids.has(i))) return false;
    blocks.add(c.x + "," + c.y);
  }
  return blocks.size === rows.length;
}

export function buildAtlas(castles) {
  const nodes = castles.map((c) => ({ ...c, neighbours: [], flags: c.flags.map(flagLabel) }));
  const byIndex = new Map(nodes.map((c) => [c.index, c]));
  const edges = [];
  for (const a of nodes) {
    for (const id of a.links) {
      const b = byIndex.get(id);
      if (a.neighbours.includes(b)) continue;
      a.neighbours.push(b);
      b.neighbours.push(a);
      edges.push({ a, b });
    }
  }
  for (const c of nodes) {
    c.front = c.neighbours.some((n) => n.faction !== c.faction);
    c.neighbours.sort((a, b) => a.index - b.index);
  }
  nodes.sort((a, b) => (Date.parse(b.captured) || 0) - (Date.parse(a.captured) || 0) || a.index - b.index);
  return { nodes, byIndex, edges };
}

function flagLabel(flag) {
  const key = flag.toLowerCase().replace(/[^a-z]/g, "");
  if (key.includes("bloodmoon")) return "Blood moon";
  if (key.includes("underattack") || key === "attacked") return "Under attack";
  if (key === "hasweapon") return "Weapon";
  if (key === "weaponpreparing") return "Weapon preparing";
  return flag.replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ");
}

export function castleMatches(c, query, faction, status) {
  if (faction && c.faction !== faction) return false;
  if (status === "Front line" ? !c.front : status && !c.flags.includes(status)) return false;
  const term = query.trim().toLowerCase();
  if (/^#?\d+$/.test(term)) return c.index === Number(term.replace("#", ""));
  const block = term.match(/^(-?\d+)\s*,\s*(-?\d+)$/);
  if (block) return c.x === Number(block[1]) && c.y === Number(block[2]);
  return !term || [c.faction, c.account, c.type].some((v) =>
    v?.toLowerCase().replaceAll(" ", "").includes(term.replaceAll(" ", "")));
}
