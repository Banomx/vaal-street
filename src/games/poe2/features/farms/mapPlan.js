import { createJsonStore } from "../../../../shared/storage/jsonStore.js";

export const planStore = league => createJsonStore({game:"poe2", feature:"map-costs." + encodeURIComponent(league)});

export function mapPlan(plan, tablet, strategy) {
  const logged = plan.source && plan.source === strategy?.key;
  const gross = logged ? strategy.gross == null ? null : strategy.gross / strategy.runs
    : !plan.source && String(plan.loot ?? "").trim() ? +plan.loot : null;
  const minutes = logged ? strategy.minutes / strategy.runs : +plan.minutes;
  const maps = +(plan.maps ?? 1), tablets = +(plan.tablets ?? 1);
  const unit = String(plan.price ?? "").trim() ? +plan.price : tablet;
  const other = +(plan.extra || 0), stone = +(plan.stone || 0);
  if (!Number.isInteger(maps) || maps < 1 || !Number.isInteger(tablets) || tablets < 0 ||
    ![stone,other,gross].every(n => Number.isFinite(n) && n >= 0) ||
    (tablets && !(unit >= 0 && Number.isFinite(unit)))) return null;
  const tabletCost = tablets ? unit * tablets : 0;
  const cost = other + stone + tabletCost / maps;
  if (!Number.isFinite(cost)) return null;
  const net = gross - cost;
  const target = String(plan.target ?? "").trim() ? +plan.target : null;
  const required = minutes > 0 && Number.isFinite(target) && target >= 0 ? target*minutes/60 : null;
  return { cost, gross, net, minutes, tabletCost, maps, tablets, otherCost:other+stone,
    ceiling: tablets ? (gross - other - stone) * maps / tablets : null,
    requiredLoot: required == null ? null : cost+required,
    targetCeiling: required == null || !tablets ? null : (gross-other-stone-required)*maps/tablets,
    hourly: minutes > 0 ? net * 60 / minutes : null };
}

// Each set of tablets must be paid for before using the first map it covers.
export function mapSession(plan, maxRuns, budget) {
  const { maps, tablets, tabletCost, otherCost } = plan;
  if (!tabletCost) {
    const runs = otherCost ? Math.min(maxRuns, Math.floor(budget/otherCost)) : maxRuns;
    return { runs, upfront:runs * otherCost, purchases:0, unused:0 };
  }
  const setCost = tabletCost + maps * otherCost;
  const fullSets = Math.min(Math.floor(maxRuns / maps), Math.floor(budget / setCost));
  const left = budget - fullSets * setCost - tabletCost;
  const extra = left < 0 ? 0 : otherCost ? Math.floor(left / otherCost) : maps;
  const runs = Math.min(maxRuns, fullSets * maps + Math.min(maps,extra));
  const sets = Math.ceil(runs / maps);
  return { runs, upfront:sets * tabletCost + runs * otherCost,
    purchases:sets * tablets, unused:sets * maps - runs };
}
