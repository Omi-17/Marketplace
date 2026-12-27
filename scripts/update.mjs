// Fetches all market data and writes data/*.json. Run: node scripts/update.mjs
// Env: ANTHROPIC_API_KEY (loans), COINGECKO_API_KEY (optional), FORCE_LOANS=1.
import { readJson, writeIfChanged, istLabel, marketOpenIST, withDayChange, isNum, round } from "./lib.mjs";
import { yahoo, usdInrFallback } from "./sources/yahoo.mjs";
import { scrapeMetals, estimateMetals } from "./sources/metals.mjs";
import { repoRate } from "./sources/repo.mjs";
import { fetchFunds } from "./sources/funds.mjs";
import { fetchCrypto } from "./sources/crypto.mjs";
import { fetchLoans } from "./sources/loans.mjs";
import { fetchNews } from "./sources/news.mjs";

let freshCount = 0;
const log = (...a) => console.log(...a);

async function safe(label, fn) {
  try {
    const r = await fn();
    if (r) freshCount++;
    return r;
  } catch (e) {
    console.warn(`! ${label} failed: ${e.message}`);
    return null;
  }
}

async function buildMarket() {
  const prior = await readJson("market.json");
  const priorBy = Object.fromEntries((prior?.items || []).map((i) => [i.key, i]));
  const got = {}; // key -> {value, change, changePct, note, url, dayRef?}
  let latestTime = null;

  const yahooItem = (key, symbol) =>
    safe(key, async () => {
      const r = await yahoo(symbol);
      if (r.time && (!latestTime || r.time > latestTime) && key !== "brent" && key !== "usdinr") latestTime = r.time;
      got[key] = { ...r, note: "" };
      return r;
    });

  await Promise.all([
    yahooItem("sensex", "^BSESN"),
    yahooItem("nifty50", "^NSEI"),
    yahooItem("banknifty", "^NSEBANK"),
    yahooItem("brent", "BZ=F"),
    safe("usdinr", async () => {
      let r;
      try {
        r = await yahoo("INR=X");
      } catch {
        r = await usdInrFallback();
      }
      got.usdinr = { ...r, note: "" };
      return r;
    }),
    safe("repo", async () => {
      const r = await repoRate();
      got.repo = { value: r.value, change: 0, changePct: null, note: "", url: r.url };
      return r;
    }),
  ]);

  // Metals: scrape Indian retail page, fall back to a spot-price estimate.
  const metals = await safe("metals", async () => {
    try {
      return await scrapeMetals();
    } catch (e) {
      console.warn("  metals scrape failed (" + e.message + "); using spot estimate");
      return await estimateMetals(got.usdinr?.value ?? priorBy.usdinr?.value);
    }
  });
  if (metals) {
    for (const k of ["gold24", "gold22", "silver"]) {
      // Prefer the source's own 1-day change; otherwise track it ourselves.
      got[k] = isNum(metals[k].change) ? { ...metals[k] } : { ...metals[k], ...withDayChange(priorBy[k], metals[k].value) };
    }
  }

  // Base metals: global futures converted to INR per kg at the current USD/INR.
  // (Indicative only: MCX/spot prices in India include duties and local premiums.)
  const usd = got.usdinr?.value ?? priorBy.usdinr?.value;
  const baseMetal = (key, symbol, perKgFactor) =>
    safe(key, async () => {
      if (!isNum(usd)) throw new Error("need USD/INR");
      const r = await yahoo(symbol);
      const k = perKgFactor * usd;
      got[key] = {
        value: round(r.value * k, 2),
        change: round(r.change * k, 2),
        changePct: r.changePct,
        note: "",
        url: r.url,
      };
      return r;
    });
  await Promise.all([
    baseMetal("copper", "HG=F", 2.20462), // USD per lb -> per kg
    baseMetal("aluminium", "ALI=F", 0.001), // USD per tonne -> per kg
  ]);

  // Merge: keep the previous value (flagged stale) for anything that failed.
  const keys = ["sensex", "nifty50", "banknifty", "gold24", "gold22", "silver", "copper", "aluminium", "usdinr", "brent", "repo"];
  const items = keys
    .map((key) => {
      if (got[key]) {
        const { time, ...rest } = got[key];
        return { key, ...rest };
      }
      return priorBy[key] ? { ...priorBy[key], stale: true } : null;
    })
    .filter(Boolean);
  if (!items.length) throw new Error("no market data at all");

  const open = marketOpenIST() && latestTime && Date.now() - latestTime.getTime() < 45 * 60000;
  return {
    asOf: istLabel(latestTime || new Date()),
    marketStatus: open ? "Market open" : "Market closed (last close)",
    fetchedAt: new Date().toISOString(),
    items,
  };
}

async function main() {
  const jobs = [
    ["market.json", buildMarket],
    ["funds.json", async () => fetchFunds(await readJson("funds.json"))],
    ["crypto.json", fetchCrypto],
    ["news.json", async () => fetchNews(await readJson("news.json"))],
    [
      "loans.json",
      async () => fetchLoans(await readJson("loans.json"), { force: process.env.FORCE_LOANS === "1" }),
    ],
  ];
  const results = await Promise.all(jobs.map(([name, fn]) => safe(name, fn)));
  for (let i = 0; i < jobs.length; i++) {
    const name = jobs[i][0];
    if (!results[i]) {
      log(`- ${name}: unchanged`);
      continue;
    }
    log(`- ${name}: ${(await writeIfChanged(name, results[i])) ? "updated" : "no change"}`);
  }
  // Fail the run only if nothing at all could be refreshed.
  if (freshCount === 0) {
    console.error("Nothing could be refreshed.");
    process.exit(1);
  }
}

main();
