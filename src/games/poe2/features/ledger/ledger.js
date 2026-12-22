import { createJsonStore } from "../../../../shared/storage/jsonStore.js";

export const SESSION_LIMIT = 30;
export const ITEM_LIMIT = 60;

export function ledgerStore(league, storage) {
  return createJsonStore({ game: "poe2", feature: "ledger." + encodeURIComponent(league), storage });
}

const valid = (value) => Number.isFinite(value) && value >= 0;
const positive = (value) => valid(value) && value > 0;
const entered = (value) => String(value ?? "").trim() !== "" && valid(Number(value));

export function readLedger(value) {
  const sessions = (Array.isArray(value?.sessions) ? value.sessions : []).filter((row) =>
    typeof row?.label === "string" && Number.isFinite(row.hourly) && Number.isFinite(row.net)
    && positive(row.runs) && positive(row.minutes) && valid(row.cost) && valid(row.gross)
    && Array.isArray(row.lines) && row.lines.every(line => typeof line?.name === "string"
      && positive(line.quantity) && positive(line.unit))).slice(0, SESSION_LIMIT);
  const drafts = {};
  for (const [key, draft] of Object.entries(value?.drafts || {})) {
    if (!/^(custom|farm-.+|boss-.+)$/.test(key) || !Array.isArray(draft?.items)) continue;
    const field = (x) => typeof x === "string" ? x : "";
    drafts[key] = { label: field(draft.label), runs: field(draft.runs), minutes: field(draft.minutes),
      cost: field(draft.cost), empty: draft.empty === true,
      items: draft.items.filter(item => typeof item?.name === "string" && typeof item.qty === "string").slice(0, ITEM_LIMIT) };
  }
  return { drafts, sessions };
}

// Costs cover the whole session. An explicit empty haul can record a loss.
// Unpriced drops never silently turn a partly priced basket into a result.
export function valueSession(draft, prices) {
  const runs = Number(draft.runs), minutes = Number(draft.minutes);
  const cost = entered(draft.cost) ? Number(draft.cost) : null;
  const lines = draft.items.map(({ name, qty }) => {
    const quantity = Number(qty);
    const unit = prices[name]?.exalted;
    const value = Number.isSafeInteger(quantity) && quantity > 0 && positive(unit) ? unit * quantity : null;
    return { name, quantity, unit, value };
  });
  const complete = (lines.length > 0 || draft.empty) && lines.every(line => positive(line.value));
  const gross = complete ? lines.reduce((sum, line) => sum + line.value, 0) : null;
  const net = valid(gross) && cost != null ? gross - cost : null;
  const perRun = net != null && Number.isSafeInteger(runs) && runs > 0 ? net / runs : null;
  const hourly = net != null && positive(minutes) ? net * 60 / minutes : null;
  return { lines, runs, minutes, cost, gross, net, perRun, hourly,
    ready: Number.isFinite(hourly) && Number.isFinite(perRun) };
}

export function sessionStats(sessions) {
  const minutes = sessions.reduce((sum, row) => sum + row.minutes, 0);
  const net = sessions.reduce((sum, row) => sum + row.net, 0);
  return { net, hourly: minutes > 0 ? net * 60 / minutes : null };
}

// Compare the same set of sessions on both sides. A recorded zero is a sale
// result, while a blank receipt tells us nothing about realized profit.
export function soldStats(sessions) {
  const sold = sessions.filter(row => valid(row.sold));
  if (!sold.length) return null;
  const minutes = sold.reduce((n,row) => n + row.minutes, 0);
  const net = sold.reduce((n,row) => n + row.sold - row.cost, 0);
  const difference = net - sessionStats(sold).net;
  return { count:sold.length, net, hourly:net*60/minutes, difference };
}
