import { castleLeague, CASTLE_LEAGUES } from "./castles.js";

// The oblique projection preserves the order of GGG's blocks. The
// backdrop has no bearing on the coordinates or adjacency.
export const WIDTH = 1200, HEIGHT = 640;

// The feed omits the fortress. The two leagues have different castle
// layouts, so each needs its own fixed landmark in the southern gap.
const FORTRESS = { x: 558.8, y: 457.65 };
const HC_FORTRESS = { x: 586, y: 518 };

export function fortressPosition(league) {
  return castleLeague(league) === CASTLE_LEAGUES[1] ? HC_FORTRESS : FORTRESS;
}

export function showArbiters(zoom, pixel) {
  return zoom >= 2 && pixel < 1.6;
}

export function projectBlocks(nodes) {
  function normalize(key) {
    const values = nodes.map((c) => c[key]);
    const lo = Math.min(...values), span = Math.max(...values) - lo;
    return (value) => span ? (value - lo) / span : .5;
  }
  const u = normalize("x"), v = normalize("y");
  const points = new Map();
  for (const c of nodes) {
    const depth = 1 - v(c.y);
    // Slight foreshortening at the far edge. Keep the two extremities
    // inset so that flags and selection rings stay inside the frame.
    const scale = .94 + .12 * depth;
    const x = WIDTH / 2 + (u(c.x) - .5) * 1050 * scale;
    const y = 74 + 520 * depth * (.94 + .06 * depth);
    points.set(c.index, { x, y, scale });
  }
  // Measure the clearance for each 25 × 30 marker once per snapshot.
  // Adjacent rows can be only 24 units apart on the overview.
  for (const p of points.values()) {
    p.clearance = Infinity;
    for (const q of points.values()) {
      if (p === q) continue;
      const gap = Math.max(Math.abs(p.x - q.x) / 25, Math.abs(p.y - q.y) / 30);
      p.clearance = Math.min(p.clearance, gap);
    }
  }
  return points;
}

export function markerSize(point, zoom) {
  const normal = point.scale * Math.pow(zoom, -.3);
  return Math.max(normal, Math.min(1.22 * normal, point.clearance ?? normal));
}

// Reserve the miniatures first, then try below, beside or above each
// one. Labels stay the same size on screen and never move while panning.
export function placeLabels(points, zoom, pixel, fortress = FORTRESS) {
  const labels = new Map();
  if (zoom < 1.65) return labels;
  // Keep castle IDs clear of the northeast corner and both Arbiter captions.
  const occupied = [
    { x: fortress.x + 54, y: fortress.y - 65, w: 19, h: 10 },
    { x: fortress.x + 78, y: fortress.y - 46, w: 10, h: 16 },
  ];
  if (showArbiters(zoom, pixel)) occupied.push(
    { x: fortress.x - 56, y: fortress.y - 64, w: 69, h: 10 },
    { x: fortress.x + 64, y: fortress.y + 51, w: 55, h: 13 },
  );
  for (const p of points.values()) {
    const s = markerSize(p, zoom);
    occupied.push({ x: p.x, y: p.y - 10 * s, w: 14 * s, h: 17 * s });
  }
  const w = 10 * pixel, h = 9 * pixel;
  for (const [index, p] of points) {
    const s = markerSize(p, zoom);
    const side = (p.x < fortress.x ? -1 : 1) * (15 * s + w), row = p.y - 8 * s;
    const choices = [
      [p.x, p.y + 9 * s + h], [p.x + side, row],
      [p.x - side, row], [p.x, p.y - 29 * s - h],
    ];
    for (const [x, y] of choices) {
      if (x < w || x > WIDTH - w || y < h || y > HEIGHT - h) continue;
      if (occupied.some((b) => Math.abs(x - b.x) < w + b.w && Math.abs(y - b.y) < h + b.h)) continue;
      occupied.push({ x, y, w, h });
      labels.set(index, { x, y });
      break;
    }
  }
  return labels;
}
