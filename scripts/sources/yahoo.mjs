import { getJson, getText, isNum, round } from "../lib.mjs";

// Unofficial Yahoo Finance chart endpoint (no key). Returns value + change vs previous session close.
export async function yahoo(symbol) {
  let lastErr;
  for (const host of ["query1", "query2"]) {
    try {
      const j = await getJson(
        `https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`
      );
      const r = j.chart.result[0];
      const m = r.meta;
      const value = m.regularMarketPrice;
      if (!isNum(value)) throw new Error("no price for " + symbol);
      const t = m.regularMarketTime;
      const off = m.gmtoffset || 0;
      const day = (x) => Math.floor((x + off) / 86400);
      const ts = r.timestamp || [];
      const cl = r.indicators?.quote?.[0]?.close || [];
      const pts = ts.map((x, i) => [x, cl[i]]).filter((p) => p[1] != null);
      let prev = null;
      for (let i = pts.length - 1; i >= 0; i--) {
        if (day(pts[i][0]) < day(t)) {
          prev = pts[i][1];
          break;
        }
      }
      if (prev == null) prev = m.chartPreviousClose ?? m.previousClose ?? null;
      const change = isNum(prev) ? value - prev : null;
      return {
        value: round(value, 2),
        change: round(change, 2),
        changePct: isNum(prev) && prev ? round((change / prev) * 100, 2) : null,
        time: t ? new Date(t * 1000) : null,
        url: `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}`,
      };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

// Fallback for USD/INR when Yahoo is unavailable (daily rate, no change).
export async function usdInrFallback() {
  const j = await getJson("https://open.er-api.com/v6/latest/USD");
  const v = j?.rates?.INR;
  if (!isNum(v)) throw new Error("no INR rate");
  return { value: round(v, 2), change: null, changePct: null, time: null, url: "https://open.er-api.com/" };
}
