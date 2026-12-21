import { useEffect, useMemo, useState } from "react";
import { DEFAULT_STOCK_HOURS, stockMarket } from "./stockMarket.js";

// Expire stale rankings even when a player leaves the same tab open.
export function useStockMarket(history, exchange, league, basis, hours = DEFAULT_STOCK_HOURS) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  return useMemo(() => stockMarket(history, exchange, league, basis, hours, now),
    [history, exchange, league, basis, hours, now]);
}
