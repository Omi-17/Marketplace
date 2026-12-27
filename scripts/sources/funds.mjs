import { getJson, isNum, round } from "../lib.mjs";
import { FUNDS } from "../config.mjs";

const parseDate = (s) => {
  const [d, m, y] = s.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const DAY = 86400000;

// NAV history from mfapi.in (a mirror of AMFI data). Returns are computed here.
async function one({ category, code }) {
  const j = await getJson(`https://api.mfapi.in/mf/${code}`, { timeout: 40000 });
  const rows = (j.data || [])
    .map((r) => ({ t: parseDate(r.date), nav: Number(r.nav), date: r.date }))
    .filter((r) => isNum(r.nav) && r.nav > 0);
  if (rows.length < 2) throw new Error("no NAV history for " + code);
  const latest = rows[0];
  const at = (years) => {
    const target = new Date(latest.t);
    target.setUTCFullYear(target.getUTCFullYear() - years);
    const row = rows.find((r) => r.t <= target.getTime());
    return row && target.getTime() - row.t <= 10 * DAY ? row : null;
  };
  const y1 = at(1);
  const y3 = at(3);
  return {
    category,
    fund: j.meta?.scheme_name || String(code),
    nav: round(latest.nav, 4),
    navDate: latest.date,
    change1d: round((latest.nav / rows[1].nav - 1) * 100, 2),
    ret1y: y1 ? round((latest.nav / y1.nav - 1) * 100, 2) : null,
    ret3y: y3 ? round((Math.pow(latest.nav / y3.nav, 1 / 3) - 1) * 100, 2) : null,
    url: "https://www.amfiindia.com/net-asset-value",
  };
}

export async function fetchFunds(prior) {
  const priorBy = Object.fromEntries((prior?.funds || []).map((f) => [f.category, f]));
  const out = [];
  let fresh = 0;
  const results = await Promise.allSettled(FUNDS.map(one));
  results.forEach((r, i) => {
    const cat = FUNDS[i].category;
    if (r.status === "fulfilled") {
      out.push(r.value);
      fresh++;
    } else {
      console.warn(`  funds: ${cat} failed: ${r.reason?.message}`);
      if (priorBy[cat]) out.push({ ...priorBy[cat], stale: true });
    }
  });
  if (!fresh) throw new Error("all fund lookups failed");
  const asOf = out.map((f) => f.navDate).filter(Boolean).sort((a, b) => parseDate(b) - parseDate(a))[0];
  return { asOf, fetchedAt: new Date().toISOString(), funds: out };
}
