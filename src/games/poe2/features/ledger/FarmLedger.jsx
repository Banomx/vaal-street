import { useMemo, useState } from "react";
import { BOSSES } from "../bosses/bossData.js";
import { fmtPrice } from "../bosses/bossProfit.js";
import { FAMILY_LABELS, mechanicPools } from "../farms/mechanics.js";
import { formatPriceTimestamp } from "../pricing/priceTimeline.js";
import { ITEM_LIMIT, SESSION_LIMIT, ledgerStore, readLedger, sessionStats, soldStats, valueSession } from "./ledger.js";
import { reprice } from "./analysis.js";
import LedgerStats from "./LedgerStats.jsx";
import "./ledger.css";

const emptyDraft = { label: "", runs: "1", minutes: "", cost: "", items: [], empty: false };
const common = ["Divine Orb", "Exalted Orb", "Chaos Orb", "Orb of Annulment"];
const sign = value => value > 0 ? "positive" : value < 0 ? "negative" : "";

export default function FarmLedger({ league, priceData, currency, rates, activity, onActivity, onPrice }) {
  const store = useMemo(() => ledgerStore(league), [league]);
  const [book, setBook] = useState(() => readLedger(store.load()));
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("recent");
  const [removed, setRemoved] = useState(null);
  const prices = priceData?.prices || {};
  const pools = useMemo(() => mechanicPools(prices), [prices]);
  const names = useMemo(() => Object.keys(prices).filter(name => prices[name].exalted > 0)
    .sort((a,b) => a.localeCompare(b)), [prices]);
  const boss = BOSSES.find(row => "boss-" + row.id === activity);
  const family = activity.startsWith("farm-") ? activity.slice(5) : "";
  const title = boss?.name || FAMILY_LABELS[family] || "Custom farm";
  const draft = book.drafts[activity] || emptyDraft;
  const result = valueSession(draft, prices);
  const money = value => Number.isFinite(value) ? fmtPrice(value, currency, rates.divineExalted, rates.chaosExalted) : "—";
  const covered = result.gross > 0 && result.cost != null ? Math.min(1, result.cost / result.gross) : null;
  const signed = value => (value > 0 ? "+" : "") + money(value);
  const suggestions = [...new Set([
    ...(pools[family]?.members || []).map(row => row.name),
    ...(boss?.groups || []).flatMap(group => group.drops.map(drop => drop.item)),
    ...common,
  ])].filter(name => prices[name]?.exalted > 0);
  const terms = query.toLowerCase().trim().split(/\s+/);
  const matches = query.trim() ? names.filter(name => terms.every(term => name.toLowerCase().includes(term))) : suggestions;
  const sessions = sort === "recent" ? book.sessions : [...book.sessions].sort((a,b) => b[sort] - a[sort]);
  const totals = sessionStats(sessions);
  const sales = soldStats(sessions);

  function save(next) {
    setBook(next);
    store.save(next);
    setError(JSON.stringify(store.load()) !== JSON.stringify(next));
  }
  function update(patch) {
    save({ ...book, drafts: { ...book.drafts, [activity]: { ...draft, ...patch } } });
  }
  function add(name) {
    const found = draft.items.some(row => row.name === name);
    const items = found ? draft.items.map(row => row.name === name ? { name, qty: String(Number(row.qty) + 1) } : row)
      : [...draft.items, { name, qty: "1" }];
    update({ items, empty: false });
    setQuery("");
  }
  function commit() {
    if (!result.ready || sessions.length >= SESSION_LIMIT) return;
    const session = { ...result, activity, divine: rates.divineExalted, label: draft.label.trim() || title, saved: Date.now(), snapshot: priceData?.generatedAt };
    save({ drafts: { ...book.drafts, [activity]: emptyDraft }, sessions: [session, ...book.sessions] });
    setRemoved(null);
    setQuery("");
  }

  return <main className="p2-ledger">
    <header className="ledger-head">
      <div><small>Path of Exile 2 · {league}</small><h2>Farm ledger</h2>
        <p>Enter what dropped and what you spent. Compare sessions at the prices you saved.</p></div>
      <div className="ledger-stamp">Market snapshot<strong>{formatPriceTimestamp(priceData?.generatedAt)}</strong></div>
    </header>
    <div className="ledger-fields">
      <label>Activity<select value={activity} onChange={event => { onActivity(event.target.value); setQuery(""); }}>
        <option value="custom">Custom farm</option>
        <optgroup label="Mechanics">{Object.entries(FAMILY_LABELS).map(([id,label]) => <option key={id} value={"farm-" + id}>{label}</option>)}</optgroup>
        <optgroup label="Bosses">{BOSSES.map(row => <option key={row.id} value={"boss-" + row.id}>{row.name}</option>)}</optgroup>
      </select></label>
      <label>Session name<input maxLength={54} value={draft.label} placeholder={title} onChange={e => update({ label: e.target.value })} /></label>
      <label>Runs<input type="number" min="1" step="1" value={draft.runs} onChange={e => update({ runs: e.target.value })} /></label>
      <label>Total minutes<input type="number" min="0" step="any" placeholder="Time played" value={draft.minutes} onChange={e => update({ minutes: e.target.value })} /></label>
      <label>Total cost (ex)<input type="number" min="0" step="any" placeholder="0 if free" value={draft.cost} onChange={e => update({ cost: e.target.value })} /></label>
    </div>
    <div className="ledger-workspace">
      <section className="ledger-loot">
        <header><h3>Loot</h3><span>{draft.items.length} / {ITEM_LIMIT} items</span></header>
        <input type="search" aria-label="Find loot" placeholder={"Search " + names.length.toLocaleString() + " priced items…"} value={query} onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === "Enter" && matches.length === 1 && draft.items.length < ITEM_LIMIT) add(matches[0]); }} />
        <div className="ledger-picks" aria-label="Add loot">
          {matches.slice(0, query.trim() ? 30 : 6).map(name => <button key={name} type="button" onClick={() => add(name)}
            disabled={draft.items.length >= ITEM_LIMIT && !draft.items.some(item => item.name === name)}>
            <span>+ {name}</span><b>{money(prices[name].exalted)}</b></button>)}
          {!matches.length && <p>{names.length ? "No matching items in this league." : "No market prices available."}</p>}
        </div>
        {query.trim() && matches.length > 30 && <p>Showing 30 matches. Type more to narrow the list.</p>}
        {!draft.items.length ? <label className="ledger-empty"><input type="checkbox" checked={draft.empty} onChange={e => update({ empty: e.target.checked })} />No loot this session</label>
        : <div className="ledger-lines">{result.lines.map((line,index) => <div key={line.name}>
          <div><button className="ledger-link" onClick={() => onPrice(line.name)} title="Inspect price history">{line.name} ↗</button>
            <small>{line.unit > 0 ? money(line.unit) + " each" : "Quote unavailable"}</small></div>
          <input type="number" min="1" step="1" aria-label={"Quantity of " + line.name} value={draft.items[index].qty}
            onChange={e => update({ items: draft.items.map((row,i) => i === index ? { ...row, qty: e.target.value } : row) })} />
          <strong>{money(line.value)}</strong>
          <button aria-label={"Remove " + line.name} onClick={() => update({ items: draft.items.filter((_,i) => i !== index) })}>×</button>
        </div>)}</div>}
      </section>
      <section className="ledger-result">
        <small>Estimated net / hour</small><strong className={sign(result.hourly)}>{signed(result.hourly)}</strong>
        <dl>{[["Loot value",money(result.gross)],["Total cost",money(result.cost)],["Net profit",signed(result.net)],["Net / run",signed(result.perRun)]].map(([key,value]) =>
          <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
        {covered != null && <div className="ledger-breakdown">
          <div className="ledger-bar" aria-hidden="true"><i style={{width: covered * 100 + "%"}} /></div>
          <div><span>{result.net < 0 ? "All loot spent" : "Costs · " + Math.round(covered * 100) + "%"}</span><span>{result.net < 0
            ? money(-result.net) + " short" : "Kept · " + (100 - Math.round(covered * 100)) + "%"}</span></div>
        </div>}
        <p>{result.lines.some(line => line.value == null) ? "Check quantities or remove items without a quote."
          : !result.ready ? "Enter runs, time and total costs, then add drops or mark no loot." : "Based on market prices. Actual sales may differ."}</p>
        <button type="button" className="ledger-save" disabled={!result.ready || sessions.length >= SESSION_LIMIT} onClick={commit}>Save session</button>
        {sessions.length >= SESSION_LIMIT && <p>Remove a saved session to make room.</p>}
      </section>
    </div>
    {sessions.length > 0 && <LedgerStats sessions={sessions} prices={prices} money={money} />}
    <section className="ledger-saved">
      <header><h3>Saved sessions · {sessions.length}</h3>
        <select aria-label="Sort sessions" value={sort} onChange={event => setSort(event.target.value)}>
          <option value="recent">Newest first</option><option value="hourly">Best net / hour</option><option value="perRun">Best net / run</option><option value="net">Highest net</option>
        </select></header>
      {error && <p role="alert">Browser storage unavailable. Changes may be lost when leaving this tab.</p>}
      <p>Drafts and up to {SESSION_LIMIT} sessions stay in this browser for {league}. Saved values are fixed in Exalted. Conversions use current rates.</p>
      {removed && <button onClick={() => { save({ ...book, sessions: [...book.sessions, removed].sort((a,b) => b.saved - a.saved) }); setRemoved(null); }}>Undo removal</button>}
      {sessions.length > 0 && <p className="ledger-total">Saved estimate <b>{signed(totals.net)}</b> · Across all play time <b>{signed(totals.hourly)}/h</b></p>}
      {sales ? <p className="ledger-total">Actual sales · {sales.count}/{sessions.length} sessions · Net <b>{signed(sales.net)}</b> · <b>{signed(sales.hourly)}/h</b>
        {" · "}<b className={sign(sales.difference)}>{signed(sales.difference)}</b> vs the same sessions’ saved estimates</p>
        : sessions.length > 0 && <p>Open a saved session and enter total sales to see your realized net.</p>}
      {sessions.map(row => {
        const current = reprice(row, prices);
        return <details key={row.saved}>
        <summary><strong>{row.label}</strong><span>{row.runs} {row.runs === 1 ? "run" : "runs"} · {row.minutes} min</span><span>{signed(row.perRun)}/run</span><b className={sign(row.hourly)}>{signed(row.hourly)}/h</b></summary>
        <p>{row.activity ? (BOSSES.find(b => "boss-"+b.id === row.activity)?.name || FAMILY_LABELS[row.activity.slice(5)] || "Custom") + " · " : "Earlier log · Select an activity above to link it · "}Saved {formatPriceTimestamp(row.saved)} · Market {formatPriceTimestamp(row.snapshot)} · Loot {money(row.gross)} · Cost {money(row.cost)} · Net {signed(row.net)}</p>
        {!row.activity && activity !== "custom" && <button onClick={() =>
          save({ ...book, sessions: book.sessions.map(s => s === row ? { ...s, activity } : s) })}>
          Link earlier log to {title}</button>}
        <p>Repriced net {signed(current?.net)} · Change {signed(current?.change)} · {signed(current?.hourly)}/h
          {!current && " · A current quote is missing"}</p>
        <div className="p2-plan plan-inputs">
          <label>Actual total sales (ex)<input type="number" step="any" min="0" value={row.sold ?? ""} placeholder="Unrecorded"
            onChange={event => {
              const sold = event.target.value === "" ? null : Math.max(0,+event.target.value);
              save({ ...book, sessions: book.sessions.map(s => s === row ? { ...s, sold } : s) });
            }} /></label>
          {Number.isFinite(row.sold) && <p>Realized net {signed(row.sold-row.cost)} · {signed(row.sold-row.gross)} vs estimate</p>}
        </div>
        {row.lines.map(line => <p key={line.name}>{line.quantity} × {line.name} · {money(line.quantity * line.unit)}</p>)}
        <button onClick={() => { setRemoved(row); save({ ...book, sessions: book.sessions.filter(item => item !== row) }); }}>Remove session</button>
      </details>; })}
    </section>
  </main>;
}
