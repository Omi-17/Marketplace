import { getJson, getText, isNum, round } from "../lib.mjs";
import { ESTIMATE } from "../config.mjs";

const num = (s) => Number(String(s).replace(/,/g, ""));

// Primary: Indian retail rates as published by goodreturns.in (scraped).
// Per-gram prices are converted to INR per 10 g (gold) and INR per kg (silver).
export async function scrapeMetals() {
  const [gold, silver] = await Promise.all([
    getText("https://www.goodreturns.in/gold-rates/"),
    getText("https://www.goodreturns.in/silver-rates/"),
  ]);
  const grab = (html, id) => {
    const m = html.match(new RegExp(`id="${id}"[^>]*>\\s*(?:&#x20b9;|₹)\\s*([\\d,]+(?:\\.\\d+)?)`, "i"));
    return m ? num(m[1]) : null;
  };
  const g24 = grab(gold, "24K-price");
  const g22 = grab(gold, "22K-price");
  const s1kg = grab(silver, "silver-1kg-price");
  if (![g24, g22, s1kg].every(isNum)) throw new Error("gold/silver markup changed");
  const ratio = g22 / g24;
  if (ratio < 0.89 || ratio > 0.94) throw new Error("gold 22K/24K ratio implausible: " + ratio);

  // 1-day change from the site's own history: gold's "last 10 days" table
  // (newest first, per gram) and silver's Today/Yesterday table (per kg).
  let prev22 = null, prev24 = null, prevSilver = null;
  const hist = gold.slice(Math.max(0, gold.indexOf("Last 10 Days")));
  const rows = [...hist.matchAll(/<td>([A-Z][a-z]{2} \d{1,2}, \d{4})<\/td>\s*<td>\s*(?:&#x20b9;|₹)([\d,]+)[\s\S]*?<\/td>\s*<td>\s*(?:&#x20b9;|₹)([\d,]+)/g)];
  if (rows.length >= 2 && num(rows[0][2]) === g24) {
    prev24 = num(rows[1][2]);
    prev22 = num(rows[1][3]);
  }
  const sm = silver.match(/<td>1000<\/td>\s*<td>(?:&#x20b9;|₹)([\d,]+)<\/td>\s*<td>(?:&#x20b9;|₹)([\d,]+)<\/td>/);
  if (sm && num(sm[1]) === s1kg) prevSilver = num(sm[2]);

  const mk = (value, prev, url) => {
    const ok = isNum(prev) && prev > 0 && Math.abs(value / prev - 1) < 0.2;
    return {
      value: round(value, 0),
      ...(ok ? { change: round(value - prev, 0), changePct: round((value / prev - 1) * 100, 2) } : {}),
      url,
      note: "",
    };
  };
  const gu = "https://www.goodreturns.in/gold-rates/";
  return {
    gold24: mk(g24 * 10, prev24 && prev24 * 10, gu),
    gold22: mk(g22 * 10, prev22 && prev22 * 10, gu),
    silver: mk(s1kg, prevSilver, "https://www.goodreturns.in/silver-rates/"),
  };
}

// Fallback: global spot x USD/INR x duty x GST. Clearly labelled as an estimate.
export async function estimateMetals(usdinr) {
  if (!isNum(usdinr)) throw new Error("need USD/INR for estimate");
  const [xau, xag] = await Promise.all([
    getJson("https://api.gold-api.com/price/XAU"),
    getJson("https://api.gold-api.com/price/XAG"),
  ]);
  const OZ = 31.1035;
  const k = usdinr * (1 + ESTIMATE.importDuty) * (1 + ESTIMATE.gst);
  const g24 = (xau.price / OZ) * 10 * k;
  const sKg = (xag.price / OZ) * 1000 * k;
  if (![g24, sKg].every(isNum)) throw new Error("bad spot price");
  const note = "Estimate from global spot";
  const url = "https://gold-api.com/";
  return {
    gold24: { value: round(g24, 0), url, note },
    gold22: { value: round((g24 * 22) / 24, 0), url, note },
    silver: { value: round(sKg, 0), url, note },
  };
}
