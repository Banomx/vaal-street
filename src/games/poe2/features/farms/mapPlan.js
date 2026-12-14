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
  const cost = other + stone + (tablets ? unit * tablets / maps : 0);
  const net = gross - cost;
  return { cost, gross, net, minutes, ceiling: tablets ? (gross - other - stone) * maps / tablets : null,
    hourly: minutes > 0 ? net * 60 / minutes : null };
}
