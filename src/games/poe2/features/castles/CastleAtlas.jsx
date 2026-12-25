import { useEffect, useMemo, useState } from "react";
import { POE2_STATIC_BASE, POE2_SCHEMA_VERSIONS, POE2_FILE_CONTRACTS } from "../../config.js";
import { isUsable, leagueFileUrl, loadDocument } from "../../../../shared/data/snapshot.js";
import { createJsonStore } from "../../../../shared/storage/jsonStore.js";
import { buildAtlas, castleLeague, castleMatches, FACTIONS, validCastles } from "./castles.js";
import AtlasMap from "./AtlasMap.jsx";
import { Fortress } from "./Fortress.jsx";
import "./castle-atlas.css";

const terrainStore = createJsonStore({ game: "poe2", feature: "castle-terrain" });

function dateTime(value) {
  return value ? new Date(value).toLocaleString(undefined, {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short",
  }) : "Unknown";
}

function CastlePortrait({ faction, className, raised = false }) {
  return <svg viewBox="-51 -94 102 113" className={className} aria-hidden="true">
    <Fortress faction={faction} raised={raised} />
  </svg>;
}

function Details({ castle: c, onSelect }) {
  if (!c) return <aside className="ca-detail ca-empty">No castles match the current filters.</aside>;
  return <aside className={"ca-detail ca-" + c.faction} aria-label="Castle details">
    <div className="ca-mast" aria-live="polite">
      <CastlePortrait faction={c.faction} className="ca-model" raised />
      <div><small>{c.faction}{c.type && " · " + c.type}</small>
        <h3>Castle #{c.index}</h3>
        <span>Block {c.x}, {c.y}</span>
      </div>
    </div>
    <div className="ca-inside">
      <div className="ca-owner"><small>Held by</small><strong>{c.account || "Unclaimed"}</strong>
        <span>Captured {dateTime(c.captured)}</span></div>
      <div className="ca-stats">
        <div><small>Relative strength</small><strong>{Math.round(c.strength * 100)}%</strong></div>
        <div><small>Commanders</small><strong>{c.commanders.toLocaleString()}</strong></div>
        <div className="ca-meter"><i style={{ width: Math.min(100, c.strength * 100) + "%" }} /></div>
      </div>
      <div className="ca-badges">
        <span>{c.front ? "Front line" : "Interior"}</span>
        {c.flags.filter((flag) => !(flag === "Weapon" && c.flags.includes("Weapon preparing")))
          .map((flag) => <span className="ca-alert" key={flag}>{flag}</span>)}
      </div>
      {c.weaponReady && <div className="ca-ready">Weapon ready {dateTime(c.weaponReady)}</div>}
      <div className="ca-links"><small>Connected castles · {c.neighbours.length}</small>
        <div>{c.neighbours.map((n) => <button key={n.index} className={"ca-" + n.faction} onClick={() => onSelect(n)}
          title={n.faction + " · " + (n.account || "Unclaimed")} aria-label={"Go to " + n.faction + " castle " + n.index}>
          <i />#{n.index}</button>)}</div>
      </div>
    </div>
  </aside>;
}

function WarTable({ doc, archived }) {
  const atlas = useMemo(() => buildAtlas(doc.castles), [doc]);
  const { nodes } = atlas;
  const [query, setQuery] = useState("");
  const [faction, setFaction] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("Recent captures");
  const [terrain, setTerrain] = useState(() => terrainStore.load() === "Painted" ? "Painted" : "Highlands");
  const [picked, setPicked] = useState(null);
  const factions = [...new Set([...FACTIONS, ...nodes.map((c) => c.faction)])];
  const matches = nodes.filter((c) => castleMatches(c, query, faction, status));
  if (sort === "Lowest strength") matches.sort((a, b) => a.strength - b.strength);
  if (sort === "Fewest commanders") matches.sort((a, b) => a.commanders - b.commanders);
  if (sort === "Castle number") matches.sort((a, b) => a.index - b.index);
  const selected = matches.find((c) => c.index === picked) || matches[0];
  const index = matches.indexOf(selected);
  const reset = () => { setQuery(""); setFaction(""); setStatus(""); setPicked(null); };
  function choose(c) {
    if (!matches.includes(c)) reset();
    setPicked(c.index);
  }
  const filters = ["Front line", "Under attack", "Blood moon", "Weapon"];
  const stale = doc.sources.some((s) => !s.ok) || Date.now() - Date.parse(doc.generatedAt) > 2 * 3600000;
  return <>
    <div className="ca-top">
      <div className="ca-title"><small>Conquerors of Wraeclast</small><h2>Castle atlas</h2>
        <div>{archived ? "Archived" : stale ? "Last known state" : "GGG snapshot"} · {dateTime(doc.generatedAt)}</div>
      </div>
      <div className="ca-houses" aria-label="Filter by faction">
        {factions.map((name) => {
          const count = nodes.filter((c) => c.faction === name).length;
          return <button key={name} className={"ca-house ca-" + name} aria-pressed={name === faction}
            onClick={() => { setFaction(faction === name ? "" : name); setPicked(null); }}>
            <CastlePortrait faction={name} className="ca-crest" /><span><b>{name}</b><strong>{count}</strong> <em>castles</em></span>
            <i style={{ width: count * 100 / nodes.length + "%" }} />
          </button>;
        })}
      </div>
    </div>
    <div className="ca-filters">
      <label className="ca-search">
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <circle cx="8" cy="8" r="6" /><path d="M12 12L18 18" />
        </svg>
        <input type="search" value={query} aria-label="Find a castle, account or block" placeholder="Castle #, account or block"
          onChange={(e) => { setQuery(e.target.value); setPicked(null); }} />
      </label>
      <div className="ca-status">
        <button aria-pressed={!query && !faction && !status} onClick={reset}>All <b>{nodes.length}</b></button>
        {filters.map((name) => <button key={name} aria-pressed={status === name}
          onClick={() => { setStatus(status === name ? "" : name); setPicked(null); }}>
          {name} <b>{nodes.filter((c) => castleMatches(c, "", faction, name)).length}</b></button>)}
      </div>
    </div>
    <div className={"ca-layout ca-" + terrain}>
      <section className="ca-chart" aria-label="Atlas">
        <AtlasMap atlas={atlas} league={doc.league} matches={matches} selected={selected} onSelect={choose} terrain={terrain} />
        <div className="ca-key"><span><i />Allied</span><span><i />Contested</span><span>◇ Event</span>
          <span className="ca-hint">Drag when zoomed · Click a castle to inspect</span>
          <label className="ca-terrain"><span>Terrain</span>
            <select aria-label="Terrain" value={terrain} onChange={(e) => setTerrain(terrainStore.save(e.target.value))}>
              <option>Highlands</option>
              <option>Painted</option>
            </select>
          </label>
        </div>
      </section>
      <Details castle={selected} onSelect={choose} />
    </div>
    <div className="ca-browse">
      <select aria-label="Order castles" value={sort} onChange={(e) => { setSort(e.target.value); setPicked(null); }}>
        {["Recent captures", "Lowest strength", "Fewest commanders", "Castle number"].map((s) => <option key={s}>{s}</option>)}
      </select>
      <button aria-label="Previous castle" disabled={matches.length < 2}
        onClick={() => choose(matches[(index - 1 + matches.length) % matches.length])}>‹</button>
      <span>{index + 1} of {matches.length}</span>
      <button aria-label="Next castle" disabled={matches.length < 2}
        onClick={() => choose(matches[(index + 1) % matches.length])}>›</button>
      <select aria-label="Jump to castle" value={selected?.index ?? ""} disabled={!selected} onChange={(e) => choose(atlas.byIndex.get(Number(e.target.value)))}>
        {!selected && <option value="">No matches</option>}
        {matches.map((c) => <option key={c.index} value={c.index}>#{c.index} · {c.faction} · {c.account || "Unclaimed"}</option>)}
      </select>
    </div>
    <div className="ca-note">Front line castles border a rival faction. The fortress is an approximate landmark. Castle positions and links come from GGG.
      {" "}<a href={doc.sources[0].url} target="_blank" rel="noreferrer">GGG castle feed ↗</a>
      {!archived && " · Checked hourly"} · Castle art © Grinding Gear Games</div>
  </>;
}

export default function CastleAtlas({ league, leagues, onLeague }) {
  const [doc, setDoc] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const options = leagues.filter((l) => castleLeague(l.name));
  const descriptor = options.find((l) => l.name === league);
  const url = leagueFileUrl(POE2_STATIC_BASE, descriptor, "castles");
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    loadDocument(url, { supported: POE2_SCHEMA_VERSIONS, required: POE2_FILE_CONTRACTS.castles,
      signal: controller.signal, allowLegacy: false }).then((result) => {
      if (controller.signal.aborted) return;
      const data = isUsable(result) && result.data;
      setDoc(data?.league === league && validCastles(data.castles)
        && Number.isFinite(Date.parse(data.generatedAt)) && data.sources?.[0]?.ok ? data : false);
    });
    return () => controller.abort();
  }, [url, league, attempt]);
  return <section className="ca-atlas">
    {doc ? <WarTable doc={doc} archived={descriptor.group === "previous"} /> :
      <div className="ca-empty">
        <h2>Castle atlas</h2>
        {!descriptor ? <>
          <p>Castle control is available in Conquerors of Wraeclast and its Hardcore league.</p>
          {options.map((l) => <button className="p2-action" key={l.slug} onClick={() => onLeague(l.name)}>{l.name} →</button>)}
        </> : !url ? <p>Waiting for the first castle snapshot for {league}.</p>
          : doc === false ? <><p>Castle data for {league} is unavailable.</p>
            <button onClick={() => { setDoc(null); setAttempt(attempt + 1); }}>Retry</button></>
          : <p role="status">Loading {league} castles…</p>}
      </div>}
  </section>;
}
