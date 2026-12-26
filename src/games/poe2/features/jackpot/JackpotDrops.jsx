import { useEffect, useMemo, useState } from "react";
import { fmtPrice } from "../bosses/bossProfit.js";
import { leagueBosses } from "../finder/finder.js";
import { formatPriceTimestamp } from "../pricing/priceTimeline.js";
import { accessItems, dailyMove, dropRoutes, farmLeaders, filterDrops, rankDrops } from "./jackpot.js";
import "./jackpot.css";

const kinds = {
  Lineage: "Lineage gems", Unique: "Uniques", Relic: "Relics", Key: "Keys",
  Augment: "Augments", Omen: "Omens", Currency: "Currency",
};
const compact = "(max-width: 1150px)";

function ItemArt({ row }) {
  const [failed, setFailed] = useState(false);
  const icon = row.quote?.icon;
  return <span className="jd-art" aria-hidden="true">
    {!failed && /^https:\/\/(web\.poecdn\.com|assets\.poe\.ninja)\//.test(icon)
      ? <img src={icon} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      : <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M3 15 11 6h18l8 9-17 20zM3 15h34M11 6l9 29 9-29M14 15l6-9 6 9" />
      </svg>}
  </span>;
}

function FarmTarget({ route }) {
  if (route.general) return <span className="jd-target">{route.target}</span>;
  if (route.anomaly) return <span className="jd-target">
    {route.location}<em> · {route.biome}</em>
    <small>{route.mechanic} · {route.anomaly}</small>
  </span>;
  return <span className="jd-target">{route.target}
    <small>{route.mechanic}{route.condition && <em> · {route.condition}</em>}</small>
  </span>;
}

function FarmOverview({ rows, prices, league, divineExalted, money, onPick, onMechanic, onOpenTab }) {
  const [view, setView] = useState("Jackpots");
  const { jackpots, pools, profit } = useMemo(() =>
    farmLeaders(rows, leagueBosses(league, prices), divineExalted), [rows, league, prices, divineExalted]);
  if (!jackpots.length) return null;

  const boards = [
    {
      label: "Jackpots", title: "Biggest jackpots", note: "Highest-priced item from each farm",
      entries: jackpots.map(({ row, thin }) => ({
        name: row.route.target, value: money(row.value), art: row, thin,
        detail: [row.name, row.route.anomaly ? row.route.location : row.route.condition?.split(" · ")[0]].filter(Boolean).join(" · "),
        action: () => onPick(row),
      })),
    },
    {
      label: "Mechanics", title: "Value by mechanic", note: "Sum of item prices across all routes",
      entries: pools.map(p => ({
        name: p.mechanic, value: money(p.total), thin: p.thin > 0,
        detail: p.priced + (p.priced < p.tracked ? " of " + p.tracked : "") + " priced"
          + (divineExalted > 0 ? " · " + p.big + " worth 10+ div" : ""),
        action: () => onMechanic(p.mechanic),
      })),
    },
    {
      label: "Net per kill", title: "Est. profit per kill", note: "Weighted drops minus entry costs",
      entries: profit.map(({ route, net, entry, manual, thin }) => ({
        name: route.target, value: "+" + money(net), thin,
        detail: (route.anomaly ? route.location : route.condition || route.mechanic) + " · " + money(entry) + (manual ? " custom entry" : " entry"),
        action: () => onOpenTab("bosses", route.bossId),
      })),
    },
  ];
  const boardRows = 1 + Math.max(...boards.map(board => board.entries.length));
  return <section className="jd-overview" aria-label="League farm overview" style={{ "--jd-board-rows": boardRows }}>
    <div className="jd-views app-segmented">
      {boards.map(b => <button key={b.label} className={view === b.label ? "on" : ""} aria-pressed={view === b.label}
        onClick={() => setView(b.label)}>{b.label}</button>)}
    </div>
    {boards.map(b => <section key={b.label} className={"jd-board" + (view === b.label ? " jd-shown" : "")} aria-label={b.title}>
      <header><h3>{b.title}</h3><small>{b.note}</small></header>
      {b.entries.map((entry, i) => <button key={entry.name} onClick={entry.action}>
        <span className="jd-position">{i + 1}</span>
        {entry.art && <ItemArt row={entry.art} />}
        <span className="jd-leader"><b>{entry.name}</b><small>{entry.detail}</small></span>
        <strong>{entry.value}{entry.thin && <sup aria-label="Limited market data">†</sup>}</strong>
      </button>)}
      {!b.entries.length && <p>No tracked fight has both complete prices and a positive profit estimate.</p>}
    </section>)}
    {boards.some(b => b.entries.some(e => e.thin)) && <small className="jd-caution">
      † Includes prices with limited market data. Check current offers before buying entry items.
    </small>}
  </section>;
}

function RewardDetails({ row, rows, prices, money, change, onOpenTab, onPick }) {
  const { route, quote, name, value } = row;
  const items = accessItems(route, prices);
  const total = items.length > 1 && items.every(i => i.value != null) ? items.reduce((sum, i) => sum + i.value, 0) : null;
  const routes = dropRoutes(rows);
  const others = routes.filter(r => r.route === route && r.name !== name && r.value != null).slice(0, 3);
  const alternate = routes.find(r => r.name === name && r.route !== route);
  const move = change == null ? null : (change * 100).toLocaleString(undefined, { maximumFractionDigits: 1, signDisplay: "exceptZero" }) + "%";
  const review = route.bossId && !route.requires && route.bossId !== "medved";
  return <aside className="jd-detail" aria-label={"Drop details for " + name}>
    <div className="jd-feature">
      <ItemArt row={row} />
      <div>
        <span className="jd-label">{row.kind === "Lineage" ? "Lineage gem" : quote?.baseType || row.kind}</span>
        <h3>{name}</h3>
        <strong>{money(value)}</strong>
        {move && <span className={change < 0 ? "jd-loss" : change > 0 ? "jd-gain" : ""}> {move} · 24h</span>}
      </div>
    </div>
    <div className="jd-guide">
      <span className="jd-label">{route.general ? "General drop pool" : "Where to farm"}</span>
      {route.anomaly ? <>
        <h4>{route.location}</h4>
        <div className="jd-place">{route.target}</div>
        <dl className="jd-atlas">
          <dt>Atlas name</dt><dd>{route.anomaly}</dd>
          <dt>Biome</dt><dd>{route.biome}</dd>
          <dt>Waystone</dt><dd>Tier 6+</dd>
        </dl>
      </> : !route.general && <><h4>{route.target}</h4>
        <div className="jd-place">{route.mechanic} · {route.location}</div></>}
      <p>{route.how}</p>
      {alternate && <button className="p2-text-link jd-alternate" onClick={() => onPick(alternate)}>
        Also drops in {alternate.route.location} →
      </button>}
      {items.length > 0 && <div className="jd-lines">
        <span className="jd-label">Required items{total != null && " · " + money(total) + " total"}</span>
        {items.map(i => <div key={i.item}><span>{i.qty > 1 && i.qty + " × "}{i.item}</span><b>{money(i.value)}</b></div>)}
      </div>}
      {!route.general && others.length > 0 && <div className="jd-lines">
        <span className="jd-label">Other drops here</span>
        {others.map(r => <button key={r.name} onClick={() => onPick(r)}><span>{r.name}</span><b>{money(r.value)}</b></button>)}
      </div>}
      <div className="jd-links">
        {value != null && <button className="p2-action" onClick={() => onOpenTab("prices", { name })}>Price history →</button>}
        {review && <button className="p2-action" onClick={() => onOpenTab("bosses", route.bossId)}>Boss profit →</button>}
        <a href={row.source} target="_blank" rel="noopener noreferrer">{route.anomaly ? "Map on PoE 2 Wiki" : "Drop source"} ↗</a>
      </div>
      <small>{value == null ? "No current price for this item in the selected league."
        : quote.listingCount > 0 ? quote.source + " · " + quote.listingCount.toLocaleString() + " listings. Rolls and variants can affect the sale price."
        : quote.source || "Current league snapshot"}</small>
    </div>
  </aside>;
}

export default function JackpotDrops({ league, priceData, history, currency, rates, onOpenTab }) {
  const [general, setGeneral] = useState(false);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [mechanic, setMechanic] = useState("");
  const [bestOnly, setBestOnly] = useState(false);
  const [overview, setOverview] = useState(true);
  const [selected, setSelected] = useState("");
  const [inline, setInline] = useState(() => window.matchMedia(compact).matches);
  useEffect(() => {
    const media = window.matchMedia(compact);
    const resize = () => setInline(media.matches);
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);

  const prices = priceData?.prices;
  const rows = useMemo(() => rankDrops(league, prices), [league, prices]);
  const mechanics = [...new Set(dropRoutes(rows).map(r => r.route.mechanic).filter(Boolean))].sort();
  const matches = filterDrops(rows, { general, kind, query, mechanic, bestOnly });
  const priced = matches.filter(r => r.value != null);
  const active = matches.find(r => r.name === selected) || (!inline && matches[0]);
  const money = n => n == null ? "Unpriced" : fmtPrice(n, currency, rates.divineExalted, rates.chaosExalted);
  const reset = (pool = general) => {
    setGeneral(pool);
    setMechanic("");
    setKind("");
    setQuery("");
    setBestOnly(false);
    setSelected("");
  };
  const pick = r => {
    if (!matches.includes(r)) {
      reset();
      // Keep the selected farm when opening a gem shared by two mechanics.
      if (rows.find(item => item.name === r.name)?.alternates.length) setMechanic(r.route.mechanic);
    }
    setSelected(r.name);
    requestAnimationFrame(() => {
      const selectedRow = document.getElementById("jd-selected");
      selectedRow?.focus({ preventScroll: true });
      selectedRow?.scrollIntoView({ block: "start" });
    });
  };
  const openMechanic = name => {
    reset();
    setMechanic(name);
    requestAnimationFrame(() => {
      const filters = document.getElementById("jd-filters");
      filters?.querySelector("select")?.focus({ preventScroll: true });
      filters?.scrollIntoView({ block: "start" });
    });
  };
  const details = active && <RewardDetails key={active.name} row={active} rows={rows} prices={prices} money={money}
    change={dailyMove(active, history, currency, rates, priceData?.generatedAt)} onOpenTab={onOpenTab} onPick={pick} />;
  const pool = general ? "General drops" : "Target farms";
  const otherPool = general ? "Target farms" : "General drops";
  const otherHits = query.trim() && filterDrops(rows, { general: !general, query }).length;
  return <main className="jd-page">
    <div className="jd-heading">
      <div>
        <div className="jd-title"><h2>Jackpot Drops</h2>
          {!general && rows.some(r => !r.route.general && r.value != null) && <button className="p2-text-link" aria-expanded={overview}
            onClick={() => setOverview(!overview)}>{overview ? "Hide" : "Show"} farm overview</button>}
        </div>
        <p>{general ? "These chase items can drop across eligible areas. Farm another target while you hunt for them."
          : "Compare the biggest drops with what a boss can earn you per kill."}</p>
      </div>
      <div className="jd-time"><span>{league}</span><small>{prices ? "Updated " + formatPriceTimestamp(priceData.generatedAt) : "Market prices unavailable"}</small></div>
    </div>
    {!general && overview && prices && <FarmOverview rows={rows} prices={prices} league={league} divineExalted={rates.divineExalted}
      money={money} onPick={pick} onMechanic={openMechanic} onOpenTab={onOpenTab} />}
    <section id="jd-filters" className="jd-tools" aria-label="Filter jackpot drops">
      <div className="app-segmented" aria-label="Drop pool">
        {["Target farms", "General drops"].map(p => <button key={p} aria-pressed={p === pool} className={p === pool ? "on" : ""}
          onClick={() => reset(p === "General drops")}>{p}</button>)}
      </div>
      <label className="jd-search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
        <input type="search" aria-label="Search drops" value={query} placeholder={general ? "Search by item" : "Search item, boss, map or biome"}
          onChange={e => { setSelected(""); setQuery(e.target.value); }} />
      </label>
      {!general && <select aria-label="Mechanic" value={mechanic} onChange={e => { setSelected(""); setMechanic(e.target.value); }}>
        <option value="">All mechanics</option>
        {mechanics.map(m => <option key={m}>{m}</option>)}
      </select>}
      <select aria-label="Item type" value={kind} onChange={e => { setSelected(""); setKind(e.target.value); }}>
        <option value="">All item types</option>
        {Object.entries(kinds).filter(([id]) => rows.some(r => Boolean(r.route.general) === general && r.kind === id))
          .map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </section>
    <div className="jd-meta">
      <span role="status">{priced.length} priced{priced.length < matches.length && " · " + (matches.length - priced.length) + " unpriced"}
        {priced.length > 1 && " · Highest value first"}</span>
      {!general && <label><input type="checkbox" checked={bestOnly} onChange={e => { setSelected(""); setBestOnly(e.target.checked); }} /> Best drop per farm</label>}
      {(kind || mechanic || query || bestOnly) && <button className="p2-text-link" onClick={() => reset()}>Clear filters</button>}
    </div>
    <div className="jd-layout">
      <section id="jd-list" aria-label={pool}>
        <div className="jd-columns" aria-hidden="true"><span>#</span><span>Drop</span><span>{general ? "Pool" : "Farm"}</span><span>Value ↓</span></div>
        {matches.map((r, i) => <div key={r.name}>
          <button className="jd-row" id={r === active ? "jd-selected" : undefined}
            aria-pressed={r === active} aria-expanded={inline ? r === active : undefined}
            onClick={() => setSelected(inline && r === active ? "" : r.name)}>
            <span className="jd-rank">{r.value == null ? "–" : i + 1}</span>
            <span className="jd-item"><ItemArt row={r} /><span><b>{r.name}</b>
              <small>{r.kind === "Lineage" ? "Lineage gem" : r.quote?.baseType || r.kind}</small></span></span>
            <FarmTarget route={r.route} />
            <span className={"jd-value" + (r.value == null ? " jd-none" : "")}>{money(r.value)}</span>
          </button>
          {inline && r === active && details}
        </div>)}
        {!matches.length && <p className="jd-empty">No matching drops in {pool}.</p>}
        {otherHits > 0 && <button className="jd-switch p2-text-link" onClick={() => { reset(!general); setQuery(query); }}>
          {otherHits} {otherHits === 1 ? "match" : "matches"} in {otherPool} →</button>}
      </section>
      {!inline && details}
    </div>
  </main>;
}
