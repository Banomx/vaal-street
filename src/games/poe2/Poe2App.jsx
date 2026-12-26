import { useEffect, useState } from "react";
import GameSwitcher from "../../shared/ui/GameSwitcher.jsx";
import { AppHeader, AppTabs, SourceStrip, LoadingPanel } from "../../shared/ui/AppShell.jsx";
import SnapshotNotice from "../../shared/ui/SnapshotNotice.jsx";
import StockMarket from "./features/stock/StockMarket.jsx";
import CastleAtlas from "./features/castles/CastleAtlas.jsx";
import ProfitFinder from "./features/finder/ProfitFinder.jsx";
import JackpotDrops from "./features/jackpot/JackpotDrops.jsx";
import Conversions from "./features/conversions/Conversions.jsx";
import "./features/finder/profit.css";
import FarmLedger from "./features/ledger/FarmLedger.jsx";
import BossProfit from "./features/bosses/BossProfit.jsx";
import Overview from "./features/overview/Overview.jsx";
import PopularFarms from "./features/farms/PopularFarms.jsx";
import { alignedRateHistory, divineRate } from "./features/pricing/divineRate.js";
import PriceTracker from "./features/pricing/PriceTracker.jsx";
import UnusualActivity from "./features/exchange/UnusualActivity.jsx";
import CurrencyExchange from "./features/exchange/CurrencyExchange.jsx";
import { POE2_LEAGUE_FILES, POE2_SCHEMA_VERSIONS, POE2_STATIC_BASE } from "./config.js";
import { isUsable, leagueFileUrl, loadDocument, summarize } from "../../shared/data/snapshot.js";

function leagueSlug(name) {
  return String(name || "standard").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function rateNumber(value, digits = 1) {
  return Number(value).toLocaleString(undefined, { maximumFractionDigits: digits });
}

function marketRates(snapshot) {
  if (!snapshot || snapshot === "missing") return { chaosExalted: 0, divineExalted: 0, summary: "" };
  const chaosExalted = Number(snapshot.prices?.["Chaos Orb"]?.exalted) || 0;
  const divineExalted = Number(snapshot.divineExalted || snapshot.prices?.["Divine Orb"]?.exalted) || 0;
  const mirrorExalted = Number(snapshot.prices?.["Mirror of Kalandra"]?.exalted) || 0;
  const parts = [];
  if (chaosExalted > 0) parts.push(`1 Chaos ≈ ${rateNumber(chaosExalted)} Exalted`);
  if (divineExalted > 0) parts.push(`1 Divine ≈ ${rateNumber(divineExalted, 0)} Exalted`);
  if (chaosExalted > 0 && divineExalted > 0) parts.push(`1 Divine ≈ ${rateNumber(divineExalted / chaosExalted)} Chaos`);
  if (mirrorExalted > 0 && divineExalted > 0) parts.push(`1 Mirror ≈ ${rateNumber(mirrorExalted / divineExalted, 0)} Divine`);
  return { chaosExalted, divineExalted, summary: parts.join(" · ") };
}

const SCHEMA = { supported: POE2_SCHEMA_VERSIONS };

/* Every league entry names its own files, so a rename in the generator does
   not need a matching change here; these are only the fallback for an index
   written before the map existed. */
function fileUrl(base, descriptor, key) {
  return leagueFileUrl(base, descriptor, key, POE2_LEAGUE_FILES);
}

export default function Poe2App({ activeGame, onGameChange }) {
  const [leagues, setLeagues] = useState([]);
  const [league, setLeague] = useState("");
  const [prices, setPrices] = useState(null);
  const [priceHistory, setPriceHistory] = useState(null);
  const [exchangeMarkets, setExchangeMarkets] = useState(null);
  const [exchangeHistory, setExchangeHistory] = useState(null);
  const [quality, setQuality] = useState(null);
  const [verdict, setVerdict] = useState(null);
  const [currency, setCurrency] = useState("smart");
  const [tab, setTab] = useState("overview");
  const [marketTarget, setMarketTarget] = useState(null);
  const [stockTarget, setStockTarget] = useState(null);
  const [bossTarget, setBossTarget] = useState(null);
  const [farmTarget, setFarmTarget] = useState(null);
  const [activity, setActivity] = useState("custom");
  const rates = marketRates(prices);
  function openTab(next, target = null, runs = null) {
    if (next === "bosses") setBossTarget({ league, id:target, runs });
    if (next === "stocks") setStockTarget(target && { league, itemId:target });
    if (next === "prices" || next === "exchange") setMarketTarget(target);
    if (next === "farms") setFarmTarget(target);
    if (next === "ledger" && target) setActivity(target);
    setTab(next);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  const openPrice = name => openTab("prices", { name });

  useEffect(() => {
    let current = true;
    (async () => {
      /* The index is the contract: it says which leagues exist and which files
         each one has. If it cannot be read there is nothing to fall back to —
         inventing a "Standard" league here just moves the failure one step
         later and makes it look like an empty league instead of a broken
         deployment. */
      const [index, report] = await Promise.all([
        loadDocument(`${POE2_STATIC_BASE}/index.json`, { ...SCHEMA, required: ["leagues"] }),
        loadDocument(`${POE2_STATIC_BASE}/quality.json`, SCHEMA),
      ]);
      if (!current) return;
      setQuality(isUsable(report) ? report.data : null);
      if (!isUsable(index) || !Array.isArray(index.data.leagues) || !index.data.leagues.length) {
        setLeagues([]);
        setPrices("missing");
        setVerdict(summarize({
          documents: { "The PoE 2 snapshot index": index },
          required: ["The PoE 2 snapshot index"],
          quality: isUsable(report) ? report.data : null,
          game: "PoE 2",
        }));
        return;
      }
      setLeagues(index.data.leagues);
      setLeague((value) => value || index.data.leagues[0]?.name || "Standard");
    })();
    return () => { current = false; };
  }, []);

  useEffect(() => {
    if (!league || !leagues.length) return;
    const controller = new AbortController();
    let current = true;
    setPrices(null);
    setPriceHistory(null);
    setExchangeMarkets(null);
    setExchangeHistory(null);
    setVerdict(null);
    const descriptor = leagues.find((item) => item.name === league) || { name: league, slug: leagueSlug(league) };
    const load = (key, required) => {
      const url = fileUrl(POE2_STATIC_BASE, descriptor, key);
      if (!url) return Promise.resolve({ state: "missing", reason: "not listed in the index" });
      return loadDocument(url, { ...SCHEMA, required, signal: controller.signal });
    };
    Promise.all([
      load("prices", ["generatedAt", "prices"]),
      load("priceHistory", ["timestamps", "series"]),
      load("exchangeMarkets", ["generatedAt", "items"]),
      load("exchangeHistory", ["snapshots", "pairKeys"]),
    ]).then(([priceDoc, historyDoc, marketsDoc, timelineDoc]) => {
      if (!current) return;
      setPrices(isUsable(priceDoc) ? { ...priceDoc.data,
        divineExalted: divineRate(priceDoc.data.prices["Divine Orb"]?.exalted, priceDoc.data.divineExalted),
      } : "missing");
      /* A snapshot with no stored history used to be turned into a one-point
         "history" here. That reads as a flat line on every chart and as a
         percentage move of zero, which is a claim about the market rather than
         an admission that nothing has been recorded yet. The features already
         handle a null history by saying so. */
      setPriceHistory(isUsable(historyDoc) ? alignedRateHistory(historyDoc.data) : null);
      setExchangeMarkets(isUsable(marketsDoc) ? marketsDoc.data : null);
      setExchangeHistory(isUsable(timelineDoc) ? timelineDoc.data : null);
      /* A price history that simply does not exist yet gets the dedicated
         "current snapshot only" banner below, which says more than a bullet
         would; listing it here as well says the same thing twice. A history
         that failed for any other reason still belongs in the verdict. */
      const documents = {
        "Prices for this league": priceDoc,
        "The currency exchange snapshot": marketsDoc,
        "Stored exchange history": timelineDoc,
      };
      if (historyDoc.state !== "missing") documents["Stored price history"] = historyDoc;
      setVerdict(summarize({
        documents,
        required: ["Prices for this league"],
        quality,
        league: descriptor,
        generatedAt: isUsable(priceDoc) ? priceDoc.data.generatedAt : null,
        game: "PoE 2",
      }));
    });
    return () => { current = false; controller.abort(); };
  }, [league, leagues, quality]);

  /* Prices but no stored timeline is an ordinary state for a league in its
     first hours, and one the reader has to be told about explicitly — every
     "% change" on the page is blank for a reason. */
  const currentOnly = prices && prices !== "missing" && !priceHistory;

  return (
    <div className="app-shell-page app-art-theme p2-root">
      <style>{css}</style>
      <AppHeader className="p2-head" brandClassName="p2-title" controlsClassName="p2-controls"
        subtitle="Path of Exile 2 market tools">
          <GameSwitcher activeGame={activeGame} onChange={onGameChange} />
          <label className="app-control p2-control">
            <span>League</span>
            <select value={league} onChange={(event) => setLeague(event.target.value)} aria-label="Path of Exile 2 league">
              {!leagues.length && <option>{league || "Loading..."}</option>}
              {leagues.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
            </select>
          </label>
          {tab !== "castles" && <div className="app-control p2-control">
            <span>Currency</span>
            <div className="app-segmented p2-segmented" aria-label="Display currency">
              {[['exalted', 'Exalted'], ['chaos', 'Chaos'], ['divine', 'Divine'], ['smart', 'Smart']].map(([value, label]) => (
                <button key={value} className={currency === value ? "on" : ""} aria-pressed={currency === value} onClick={() => setCurrency(value)}>{label}</button>
              ))}
            </div>
          </div>}
      </AppHeader>
      <AppTabs className="p2-tabs">
        <button className={tab === "overview" ? "on" : ""} onClick={() => setTab("overview")}>Overview</button>
        <button className={tab === "stocks" ? "on" : ""} onClick={() => openTab("stocks")}>Stock Market</button>
        <button className={tab === "castles" ? "on" : ""} onClick={() => openTab("castles")}>Castle atlas</button>
        <button data-short="P/h" className={tab === "finder" ? "on" : ""} onClick={() => openTab("finder")}>Profit finder</button>
        <button className={tab === "farms" ? "on" : ""} onClick={() => setTab("farms")}>Popular farms</button>
        <button className={tab === "jackpot" ? "on" : ""} onClick={() => openTab("jackpot")}>Jackpot Drops</button>
        <button className={tab === "ledger" ? "on" : ""} onClick={() => setTab("ledger")}>Farm ledger</button>
        <button className={tab === "bosses" ? "on" : ""} onClick={() => setTab("bosses")}>Boss profit</button>
        <button className={tab === "conversions" ? "on" : ""} onClick={() => openTab("conversions")}>Conversion profit</button>
        <button className={tab === "exchange" ? "on" : ""} onClick={() => setTab("exchange")}>Exchange</button>
        <button className={tab === "prices" ? "on" : ""} onClick={() => setTab("prices")}>Price tracker</button>
        <button className={tab === "activity" ? "on" : ""} onClick={() => setTab("activity")}>Unusual activity</button>
      </AppTabs>
      {tab !== "castles" && <div className="p2-notices">
        {verdict?.level !== "notice" && <SnapshotNotice verdict={verdict} />}
        {currentOnly && (
          <SourceStrip className="app-source-strip--spaced" tone="notice">
            <strong>Current snapshot only</strong>
            <ul><li>No hourly history has been stored for {league} yet, so this page shows the latest
              market state without any trend. Charts and percentage moves start with the second
              stored snapshot.</li></ul>
          </SourceStrip>
        )}
      </div>}
      {tab === "castles" && <CastleAtlas key={league} league={league} leagues={leagues} onLeague={setLeague} />}
      {tab !== "castles" && prices === null && <LoadingPanel label={`Loading ${league || "PoE 2"} markets…`} />}
      {prices !== null && <>
      {tab === "overview" && <Overview league={league || "Standard"} priceData={prices} exchange={exchangeMarkets} history={priceHistory} exchangeHistory={exchangeHistory} currency={currency} chaosExalted={rates.chaosExalted} rateSummary={rates.summary}
        onOpenTab={openTab} />}
      {tab === "stocks" && <StockMarket key={league} league={league} exchange={exchangeMarkets} history={exchangeHistory}
        initialItemId={stockTarget?.league === league ? stockTarget.itemId : null} currency={currency} onOpenTab={openTab} />}
      {tab === "finder" && <ProfitFinder key={league} league={league} priceData={prices} currency={currency} rates={rates} onOpenTab={openTab} />}
      {tab === "jackpot" && <JackpotDrops key={league} league={league} priceData={prices} history={priceHistory}
        currency={currency} rates={rates} onOpenTab={openTab} />}
      {tab === "conversions" && <Conversions key={league} league={league} priceData={prices} exchange={exchangeMarkets} history={exchangeHistory} onOpenTab={openTab} />}
      {tab === "ledger" && <FarmLedger key={league} league={league} priceData={prices} currency={currency} rates={rates}
        activity={activity} onActivity={setActivity} onPrice={openPrice} />}
      {tab === "farms" && <PopularFarms onLedger={id => openTab("ledger", "farm-" + id)} onPrice={openPrice} initialFamily={farmTarget} league={league || "Standard"} priceData={prices} history={priceHistory} currency={currency}
        chaosExalted={rates.chaosExalted} divineExalted={rates.divineExalted} rateSummary={rates.summary} />}
      {tab === "bosses" && <BossProfit onLedger={id => openTab("ledger", "boss-" + id)}
        initialBossId={bossTarget?.id} initialKills={bossTarget?.league === league ? bossTarget.runs : null}
        league={league || "Standard"} priceData={prices} currency={currency} chaosExalted={rates.chaosExalted} rateSummary={rates.summary} />}
      {tab === "exchange" && <CurrencyExchange onPrice={openPrice} initialItemId={marketTarget?.itemId} league={league || "Standard"} priceData={prices} exchange={exchangeMarkets} history={exchangeHistory} currency={currency} chaosExalted={rates.chaosExalted} rateSummary={rates.summary} />}
      {tab === "prices" && <PriceTracker key={league} initialName={marketTarget?.name} league={league || "Standard"} priceData={prices} history={priceHistory} currency={currency} rateSummary={rates.summary} />}
      {tab === "activity" && <UnusualActivity league={league} history={exchangeHistory} onOpenMarket={openTab} />}
      </>}
      {tab !== "castles" && verdict?.level === "notice" && <div className="p2-notices"><SnapshotNotice verdict={verdict} /></div>}
      <footer className="p2-art-credit" aria-label="Artwork credit">
        <a href="https://www.pathofexile.com/forum/view-thread/3907125" target="_blank" rel="noopener noreferrer">Atziri&rsquo;s Chamber · Roman Kuprianov · © Grinding Gear Games</a>
      </footer>
    </div>
  );
}

const css = `
@font-face { font-family:"Kei"; src:url("${import.meta.env.BASE_URL}fonts/keifont.ttf") format("truetype"); font-display:swap; }
* { box-sizing:border-box; }
body { margin:0; background:#090605; }
button,select,input { font-family:inherit; }
.p2-root {
  --app-art: url("${new URL(import.meta.env.BASE_URL + "assets/poe2-atziri-chamber.jpg", document.baseURI).href}");
  --app-art-ratio: 16 / 9;
  --app-art-tint: #d8664e;
  --app-art-border: #713c31;
}
/* Keep the scene near the header, but quiet its highlights between data panels. */
.p2-root.app-art-theme::before {
  filter: saturate(.65);
  mask-image: linear-gradient(#000 0, #000b 160px, #0003 360px, #0001 650px, transparent 1000px);
}
.p2-root .p2-action { display:inline-block; padding:8px 12px; border:1px solid #874937; border-radius:5px; background:#301913; color:#ffe0c5; cursor:pointer; font:inherit; font-size:13px }
.p2-root .p2-action:hover { background:#52251a; border-color:#c67854 }
.p2-root .p2-text-link { color:#f6cbac; background:none; padding:0; border:0; cursor:pointer; text-align:left; font:inherit }
.p2-root .p2-text-link:hover { text-decoration:underline }
.p2-root .p2-tab-actions { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin:10px 0 }
.p2-tabs { background:rgba(16,10,8,.88); backdrop-filter:blur(3px); }
.p2-notices { margin:0 auto; max-width:1180px; padding:0 18px; }
.p2-notices:empty { display:none; }
.p2-boss-page { margin-top:0; }
.p2-art-credit {
  max-width:1180px;
  margin:28px auto -20px;
  padding:13px 18px 0;
  border-top:1px solid rgba(150,86,61,.28);
  color:#e2e2e0;
  font-size:12.5px;
  letter-spacing:.08em;
  text-align:right;
  text-transform:uppercase;
}
.p2-art-credit strong { color:#e2e2e0; font-weight:500; }
@media (max-width:720px) {
  .p2-art-credit { text-align:center; }
}
`;
