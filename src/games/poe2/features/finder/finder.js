import { createJsonStore } from "../../../../shared/storage/jsonStore.js";
import { BOSSES } from "../bosses/bossData.js";
import { computeBosses, sanitizeSettings } from "../bosses/bossProfit.js";
import { bossRisk, jackpot } from "../bosses/risk.js";
import { FAMILY_LABELS } from "../farms/mechanics.js";
import { buildTabletFamilies } from "../farms/tabletFarms.js";
import { planStore, mapPlan } from "../farms/mapPlan.js";
import { strategies } from "../ledger/analysis.js";
import { ledgerStore, readLedger } from "../ledger/ledger.js";

export const finderStore = league => createJsonStore({game:"poe2",feature:"finder." + encodeURIComponent(league)});
export const defaults = { mode:"expected", type:"all", budget:"", minutes:"60", risk:"all", minimum:"", speed:"100", fallback:"" };
export function leagueBosses(league, prices) {
  const settings = sanitizeSettings(createJsonStore({ game:"poe2",feature:"boss-profit" }).load({}));
  const overrides = Object.fromEntries(Object.entries(settings.priceOverrides)
    .filter(([key]) => key.startsWith(league + ":")).map(([key,v]) => [key.slice(league.length+1),v]));
  return computeBosses(BOSSES, prices, { ...settings, league, priceOverrides: overrides });
}

export function candidates(league, prices, bosses = leagueBosses(league, prices)) {
  const logs = strategies(readLedger(ledgerStore(league).load()).sessions, prices);
  const plans = planStore(league).load({});
  const tablets = buildTabletFamilies(prices);
  const rows = [];
  for (const log of logs) {
    if (log.gross == null) continue;
    const type = log.activity?.startsWith("boss-") ? "boss" : log.activity?.startsWith("farm-") ? "map" : "other";
    rows.push({ id:"log"+log.key, title:log.label, type, tab:"ledger", target:log.activity || "custom",
      source:"Ledger · " + log.runs + " runs", cost:log.cost/log.runs, minutes:log.minutes/log.runs,
      net:log.hourly*log.minutes/60/log.runs, safer:log.trimmed*log.minutes/60/log.runs,
      loss:log.count >= 3 ? log.loss : null, delta:log.hourly-log.savedHourly, log });
  }
  for (const [id,plan] of Object.entries(plans)) {
    const tablet = tablets.find(r => r.id === id)?.baseline?.entry?.exalted;
    const result = mapPlan(plan, tablet, logs.find(s => s.key === plan.source && s.activity === "farm-"+id));
    if (result?.hourly == null) continue;
    rows.push({ id:"farm-"+id, type:"map", title:FAMILY_LABELS[id] || id, tab:"farms", target:id,
      source:plan.source ? "Logged yield · planned costs" : "Your map estimate", ...result, loss:null, safer:null });
  }
  for (const row of bosses) {
    if (row.net == null || row.missing.length) continue;
    const risk = bossRisk(row,[1],4000)[0];
    const rare = jackpot(row);
    rows.push({ id:"boss-"+row.boss.id, title:row.boss.name, type:"boss", tab:"bosses", target:row.boss.id,
      cost:row.entryCost, minutes:row.runSeconds ? row.runSeconds / 60 : null, net:row.net,
      safer:row.net - (rare?.value || 0), loss:risk.loss, source:row.allLines.some(line => line.manualRate) ? "Model · custom rates" : row.estimatedCount ? "Model · estimated rates" : "Model · sample rates" });
  }
  return rows;
}

export function rank(rows, options) {
  const { mode, type, risk, budget, minutes, speed, fallback, minimum } = { ...defaults, ...options };
  if (!(+minutes > 0 && +speed > 0)) return [];
  return rows.flatMap(row => {
    if (type !== "all" && row.type !== type) return [];
    if (risk !== "all" && (row.loss == null || row.loss > +risk)) return [];
    if (mode === "steady" && (row.safer == null || row.loss == null || row.loss > .25)) return [];
    if (mode === "jackpot" && !(row.safer != null && row.net > row.safer)) return [];
    const pace = row.minutes || (row.tab === "bosses" ? +fallback : 0);
    const duration = pace > 0 ? pace * 100 / speed : null;
    const available = budget !== "" && row.cost > 0 ? Math.floor(+budget / row.cost) : Infinity;
    const runs = duration ? Math.min(available,Math.floor(+minutes / duration)) : null;
    if (available < 1 || runs === 0) return [];
    const perRun = mode === "steady" ? row.safer : row.net;
    const hourly = duration ? perRun * 60 / duration : null;
    if (minimum !== "" && (hourly == null || hourly < +minimum)) return [];
    const score = hourly == null ? null : mode === "jackpot" ? (row.net-row.safer)*60/duration : hourly;
    return [{ ...row, perRun, duration, runs, hourly, score, total:runs ? runs*perRun : null }];
  }).sort((a,b) => (b.score ?? -Infinity)-(a.score ?? -Infinity) || b.perRun-a.perRun);
}
