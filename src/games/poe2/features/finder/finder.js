import { createJsonStore } from "../../../../shared/storage/jsonStore.js";
import { BOSSES } from "../bosses/bossData.js";
import { computeBosses, sanitizeSettings } from "../bosses/bossProfit.js";
import { bossRisk, jackpot, MAX_BATCH } from "../bosses/risk.js";
import { FAMILY_LABELS } from "../farms/mechanics.js";
import { buildTabletFamilies } from "../farms/tabletFarms.js";
import { planStore, mapPlan, mapSession } from "../farms/mapPlan.js";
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
    const rates = row.allLines.some(line => line.manualRate) ? "custom rates" : row.estimatedCount ? "estimated rates" : "sample rates";
    const proxy = row.allLines.find(line => line.proxy);
    rows.push({ id:"boss-"+row.boss.id, title:row.boss.name, type:"boss", tab:"bosses", target:row.boss.id, model:row,
      cost:row.entryCost, minutes:row.runSeconds ? row.runSeconds / 60 : null, net:row.net,
      safer:row.net - (rare?.value || 0), loss:risk.loss, source:"Model · " + rates
        + (row.manualEntry ? " · manual entry" : row.targeted ? " · Saga" : "")
        + (proxy ? (proxy.excluded ? " · conversion excluded" : " · conversion included") : "") });
  }
  return rows;
}

export function rank(rows, options) {
  const { mode, type, risk, budget, minutes, speed, fallback, minimum } = { ...defaults, ...options };
  if (!(+minutes > 0 && +speed > 0) || ![minutes,speed,budget,fallback].every(n => Number.isFinite(+n) && +n >= 0)) return [];
  return rows.flatMap(row => {
    if (mode === "median" ? !row.model : type !== "all" && row.type !== type) return [];
    if (mode === "steady" && (row.safer == null || row.loss == null || row.loss > .25)) return [];
    if (mode === "jackpot" && !(row.safer != null && row.net > row.safer)) return [];
    const pace = row.minutes || (row.tab === "bosses" ? +fallback : 0);
    const duration = pace > 0 ? pace * 100 / speed : null;
    const available = budget !== "" && row.cost > 0 ? Math.floor(+budget / row.cost) : Infinity;
    const timeLimit = duration ? Math.floor(+minutes / duration) : null;
    const plan = row.tabletCost > 0 && duration ? mapSession(row,timeLimit,budget === "" ? Infinity : +budget) : null;
    const runs = plan ? plan.runs : duration ? Math.min(available,timeLimit) : null;
    if (available < 1 || runs === 0 || (runs != null && !Number.isSafeInteger(runs))) return [];
    const cost = plan ? plan.upfront / runs : row.cost;
    const perRun = plan ? row.gross - cost : mode === "steady" ? row.safer : row.net;
    const hourly = duration ? perRun * 60 / duration : null;
    if (minimum !== "" && (hourly == null || hourly < +minimum)) return [];
    const total = runs ? runs*perRun : null;
    const forecast = mode === "median" && runs && runs <= MAX_BATCH ? bossRisk(row.model, [runs])?.[0] : null;
    const loss = mode === "median" ? forecast?.loss : row.loss;
    if (risk !== "all" && (loss == null || loss > +risk)) return [];
    const sessionNet = mode === "median" ? forecast?.median ?? null : total;
    const score = mode === "session" || mode === "median" ? sessionNet
      : mode === "jackpot" && duration ? (row.net-row.safer)*60/duration : hourly;
    return [{ ...row, cost, perRun, duration, runs, hourly, score, total, sessionNet, forecast, plan,
      budgetLimited: duration != null && runs < timeLimit,
      timeLeft: duration ? Math.max(0, +minutes - runs*duration) : null }];
  }).sort((a,b) => (b.score ?? -Infinity)-(a.score ?? -Infinity) || b.perRun-a.perRun);
}
