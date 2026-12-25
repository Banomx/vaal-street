import { useEffect, useMemo, useRef, useState } from "react";
import { WIDTH as W, HEIGHT as H, fortressPosition, projectBlocks, markerSize, placeLabels } from "./terrain.js";
import { FACTIONS } from "./castles.js";
import { Fortress, FortressDefs } from "./Fortress.jsx";
import PrecursorFortress from "./PrecursorFortress.jsx";
import AtlasImage from "./AtlasImage.jsx";
import landscape from "./wraeclast-relief.webp";
import landscape4K from "./wraeclast-relief-4k.webp";
import landscapeHD from "./wraeclast-relief-hd.webp";
import highlands from "./wraeclast-highlands.webp";
import highlands4K from "./wraeclast-highlands-4k.webp";
import highlandsHD from "./wraeclast-highlands-hd.webp";

const terrainArt = {
  Highlands: { base: highlands, uhd: highlands4K, full: highlandsHD },
  Painted: { base: landscape, uhd: landscape4K, full: landscapeHD },
};
const HOME = { x: 0, y: 0, z: 1 };
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
function viewport(x, y, z) {
  return { x: clamp(x, 0, W - W / z), y: clamp(y, 0, H - H / z), z };
}

function MapArt({ atlas, points, background, detail }) {
  // A single backdrop and a single set of symbols, independent of pan and zoom.
  const routes = atlas.edges.map(({ a, b }) => {
    const start = points.get(a.index), end = points.get(b.index);
    return "M" + start.x + " " + start.y + "L" + end.x + " " + end.y;
  }).join("");
  return <g pointerEvents="none" aria-hidden="true">
    <FortressDefs />
    <defs>
      <radialGradient id="ca-shade" cx=".5" cy=".45" r=".72">
        <stop stopColor="#0d0a08" stopOpacity=".09" />
        <stop offset=".7" stopColor="#0c0a08" stopOpacity=".17" />
        <stop offset="1" stopColor="#060406" stopOpacity=".72" />
      </radialGradient>
      {FACTIONS.map((f) => <radialGradient key={f} className={"ca-" + f} id={"ca-zone-" + f}>
        <stop stopColor="currentColor" stopOpacity=".37" />
        <stop offset=".43" stopColor="currentColor" stopOpacity=".12" />
        <stop offset="1" stopColor="currentColor" stopOpacity="0" />
      </radialGradient>)}
    </defs>
    <AtlasImage key={background} src={terrainArt[background].base} detail={detail}
      width={W} height={H} preserveAspectRatio="xMidYMid slice" />
    <rect width={W} height={H} fill="url(#ca-shade)" />
    {atlas.nodes.map((c) => <ellipse key={c.index} cx={points.get(c.index).x} cy={points.get(c.index).y}
      rx="69" ry="47" fill={"url(#ca-zone-" + c.faction + ")"} />)}
    <path d={routes} stroke="#100a05" fill="none" opacity=".63" strokeWidth="3" vectorEffect="non-scaling-stroke" />
  </g>;
}

function Miniature({ castle, active, linked, event, screenScale, crowded }) {
  const scale = active ? .32 : .29;
  // The widest silhouette spans 88.2 units before scaling to its map position.
  const small = 89 * scale * screenScale <= 112;
  return <>
    <ellipse rx="12" ry="5.5" stroke={linked ? "#ffe9a7" : "currentColor"} strokeWidth={linked ? 2 : 1.5}
      fill="#170f08" fillOpacity=".87" />
    {active && <g pointerEvents="none" fill="#ffdb83" stroke="#ffe8a6">
      <ellipse rx="19" ry="10" strokeWidth="1.7" fill="none" />
      <path d="M-21 0l-5-3v6ZM21 0l5-3v6ZM0-29l-4-7h8Z" />
    </g>}
    {/* In stacked rows the roof crosses the next castle's base. Use the fixed hit ellipse below. */}
    <g transform={"scale(" + scale + ")"} pointerEvents={crowded ? "none" : undefined}>
      <Fortress faction={castle.faction} raised={active} small={small} />
    </g>
    {castle.flags.includes("Under attack") && <g pointerEvents="none" className="ca-siege">
      <circle cx="7" cy="-10" r="13" fill="url(#ca-light)" />
      <path d="M4-7Q1-12 8-20Q7-14 10-15Q14-8 8-7Z" fill="#ff611c" />
      <path d="M6-7L8-14L10-8Z" fill="#fff2a1" />
      <circle className="ca-spark" cx="9" cy="-15" r="1.1" />
      <circle className="ca-spark" cx="6" cy="-13" r=".85" />
      <circle className="ca-spark" cx="11" cy="-12" r="1" />
    </g>}
    {event && <g transform="translate(-10 -20)">
      <path className="ca-signal" d="M0-7L6 0L0 7L-6 0Z" fill={event} stroke="#fff4cc" strokeWidth="1.3" />
    </g>}
    <ellipse cy="-8" rx="12" ry="13" fill="transparent" />
  </>;
}

function MapTools({ locate, zoom, reset, z }) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const change = () => setExpanded(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  return <>
    <div className="ca-locate">
      <button onClick={locate} title="Centre the Precursor Fortress" aria-label="Locate Precursor Fortress">
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.5" aria-hidden="true">
          <path d="M2 9V5H5V8H8L9 2H11L12 8H15V5H18V9L17 11V17H12V13Q10 10 8 13V17H3V11Z" />
        </svg>Fortress
      </button>
    </div>
    <div className="ca-tools">
      <button aria-label="Zoom in" disabled={z >= 7} onClick={() => zoom(1.5)}>+</button>
      <button aria-label="Zoom out" disabled={z <= 1} onClick={() => zoom(1 / 1.5)}>−</button>
      <button aria-label="Fit all castles" title="Reset map" onClick={reset}>
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M4 9a6 6 0 1 1 2 6M4 3v6h6" />
        </svg>
      </button>
      {document.fullscreenEnabled && <button aria-label={expanded ? "Exit full screen" : "Full screen"} title={expanded ? "Exit full screen" : "Full screen"}
        onClick={(e) => expanded ? document.exitFullscreen() : e.currentTarget.closest(".ca-layout").requestFullscreen()}>
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <path d={expanded ? "M7 2V7H2M13 2V7H18M7 18V13H2M13 18V13H18" : "M2 7V2H7M13 2H18V7M18 13V18H13M7 18H2V13"} />
        </svg>
      </button>}
    </div>
  </>;
}

export default function AtlasMap({ atlas, league, matches, selected, onSelect, terrain }) {
  const svg = useRef(null);
  const drag = useRef(null);
  const [view, setView] = useState(HOME);
  const [hover, setHover] = useState(null);
  const points = useMemo(() => projectBlocks(atlas.nodes), [atlas]);
  const ordered = useMemo(() => [...atlas.nodes].sort((a, b) => b.y - a.y), [atlas]);
  const { x, y, z } = view;
  const [unit, setUnit] = useState(null);
  const pixel = (unit ?? 1) / z;
  const [density, setDensity] = useState(() => window.devicePixelRatio);
  const physicalScale = unit ? density / pixel : 1;
  const width = W * physicalScale;
  const detail = width > 4050 ? terrainArt[terrain].full : width > 1920 && terrainArt[terrain].uhd;
  const art = useMemo(() => <MapArt atlas={atlas} points={points} background={terrain} detail={detail} />,
    [atlas, points, terrain, detail]);
  const fortress = fortressPosition(league);
  const labels = useMemo(() => placeLabels(points, z, pixel, fortress), [points, z, pixel, fortress]);
  const visible = new Set(matches);
  const focus = hover || selected;

  // Moving the window between monitors can change pixel density without resizing the board.
  useEffect(() => {
    const query = window.matchMedia(`(resolution: ${density}dppx)`);
    const update = () => setDensity(window.devicePixelRatio);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [density]);

  function locate() {
    const z = 2.9;
    setHover(null);
    setView(viewport(fortress.x - W / (2 * z), fortress.y - H / (2 * z), z));
  }
  function zoom(factor, anchor) {
    setView((v) => {
      const next = clamp(v.z * factor, 1, 7);
      const cx = anchor?.x ?? v.x + W / v.z / 2;
      const cy = anchor?.y ?? v.y + H / v.z / 2;
      return viewport(cx - (cx - v.x) * v.z / next, cy - (cy - v.y) * v.z / next, next);
    });
  }
  useEffect(() => {
    const el = svg.current;
    const resize = new ResizeObserver(([{ contentRect: r }]) => {
      if (r.width && r.height) setUnit(Math.max(W / r.width, H / r.height));
    });
    resize.observe(el);
    const wheel = (event) => {
      if (!el.contains(document.activeElement) && !event.ctrlKey) return;
      event.preventDefault();
      const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(el.getScreenCTM().inverse());
      zoom(event.deltaY < 0 ? 1.25 : .8, p);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => { resize.disconnect(); el.removeEventListener("wheel", wheel); };
  }, []);

  useEffect(() => {
    if (!selected) return;
    const p = points.get(selected.index);
    setView((v) => {
      // Allow for the selection arrow above the scaled castle when zoomed in.
      const top = p.y - 38 * markerSize(p, v.z);
      if (p.x > v.x + 30 && p.x < v.x + W / v.z - 30 && top > v.y && p.y < v.y + H / v.z - 30) return v;
      return viewport(p.x - W / v.z / 2, p.y - H / v.z / 2, v.z);
    });
  }, [selected, points]);

  function pointerDown(e) {
    if (e.button !== 0 || !e.isPrimary) return;
    svg.current.focus({ preventScroll: true });
    drag.current = { x: e.clientX, y: e.clientY, view, scale: svg.current.getScreenCTM().a, moved: false };
  }
  function pointerMove(e) {
    const start = drag.current;
    if (!start || !e.isPrimary || !e.buttons || start.view.z === 1) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 4) return;
    start.moved = true;
    svg.current.setPointerCapture(e.pointerId);
    setHover(null);
    setView(viewport(start.view.x - dx / start.scale, start.view.y - dy / start.scale, start.view.z));
  }
  function keyDown(e) {
    const i = matches.indexOf(selected);
    if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(e.key) && matches.length) {
      const direction = ["ArrowRight", "ArrowDown"].includes(e.key) ? 1 : -1;
      onSelect(matches[(i + direction + matches.length) % matches.length]);
    } else if (e.key === "+" || e.key === "=") zoom(1.5);
    else if (e.key === "-") zoom(1 / 1.5);
    else if (e.key === "Home") setView(HOME);
    else return;
    e.preventDefault();
  }
  const lines = [[], []];
  for (const { a, b } of atlas.edges) {
    const start = points.get(a.index), end = points.get(b.index);
    const hot = focus && (focus === a || focus === b);
    const allied = a.faction === b.faction;
    lines[hot ? 1 : 0].push(<line key={a.index + "-" + b.index}
      x1={start.x} y1={start.y} x2={end.x} y2={end.y} className={allied ? "ca-" + a.faction : ""}
      stroke={hot ? "#fff2bc" : allied ? "currentColor" : "#cdb591"} strokeWidth={hot ? 2.4 : 1.4}
      strokeDasharray={allied ? undefined : "4 3"} vectorEffect="non-scaling-stroke"
      opacity={hot ? 1 : !visible.has(a) && !visible.has(b) ? .1 : allied ? .83 : .72} />);
  }
  const label = hover && points.get(hover.index);
  const tooltip = Math.min(1.35, unit ?? 1) / z;
  const above = label && label.y - 40 * markerSize(label, z) - 23 * tooltip;
  return <div className="ca-map">
    <svg ref={svg} className="ca-board" viewBox={[x, y, W / z, H / z].join(" ")}
      style={{ touchAction: z > 1 ? "none" : "pan-y", cursor: z > 1 ? "grab" : "default" }}
      role="group" tabIndex={0} aria-label="Castle map. Arrow keys select castles. Plus and minus zoom. Home resets the view."
      onKeyDown={keyDown} onPointerDown={pointerDown} onPointerMove={pointerMove}
      onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => setHover(null)}>
      {art}
      <PrecursorFortress position={fortress} pixel={pixel} zoom={z} physicalScale={physicalScale}
        onLocate={() => { if (!drag.current?.moved) locate(); }} />
      <g pointerEvents="none">{lines}</g>
      {ordered.map((c) => {
        const p = points.get(c.index), active = selected === c;
        const linked = focus?.neighbours.includes(c);
        const attack = c.flags.includes("Under attack"), blood = c.flags.includes("Blood moon");
        const event = attack || blood ? "#fc3521" : c.flags.includes("Weapon") ? "#ffae25" : null;
        const size = markerSize(p, z);
        return <g key={c.index} className={"ca-pin ca-" + c.faction} role="button"
          aria-label={"Castle " + c.index + ", " + c.faction + ", " + (c.account || "unclaimed")}
          aria-pressed={active} transform={"translate(" + p.x + " " + p.y + ") scale(" + size + ")"}
          opacity={visible.has(c) ? 1 : .22}
          onClick={() => { if (!drag.current?.moved) onSelect(c); }}
          onPointerEnter={(e) => { if (e.pointerType === "mouse" && !e.buttons) setHover(c); }}
          onPointerLeave={() => setHover(null)}>
          <Miniature castle={c} active={active || c === hover} linked={linked} event={event}
            screenScale={size * physicalScale} crowded={p.clearance < size} />
        </g>;
      })}
      <g pointerEvents="none" aria-hidden="true">
        {matches.map((c) => {
          const pos = labels.get(c.index);
          if (!pos || pos.x - x < 12 * pixel || pos.x - x > W / z - 12 * pixel
            || pos.y - y < 9 * pixel || pos.y - y > H / z - 9 * pixel) return null;
          return <text key={c.index} className="ca-id" dominantBaseline="central"
            transform={"translate(" + pos.x + " " + pos.y + ") scale(" + pixel + ")"}>{c.index}</text>;
        })}
      </g>
      {label && <g pointerEvents="none" transform={"translate(" + clamp(label.x, x + 120 * tooltip, x + W / z - 120 * tooltip)
        + " " + (above - y < 21 * tooltip ? label.y + 43 * tooltip : above) + ") scale(" + tooltip + ")"}>
        <rect x="-111" y="-19" width="222" height="38" rx="3" fill="#160f0c" stroke="#cc9c61" />
        <text y="6" fontSize="18" fill="#fff1d2" textAnchor="middle">#{hover.index} · {hover.faction} · {Math.round(hover.strength * 100)}%</text>
      </g>}
    </svg>
    <MapTools locate={locate} z={z} reset={() => setView(HOME)}
      zoom={(factor) => {
        const p = selected && points.get(selected.index);
        const inView = p && p.x >= x && p.x <= x + W / z && p.y >= y && p.y <= y + H / z;
        zoom(factor, factor > 1 && inView ? p : null);
      }} />
    <div className="ca-scale">{Math.round(z * 100)}%</div>
  </div>;
}
