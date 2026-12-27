import { getJson, istLabel, isNum, round } from "../lib.mjs";
import { COINS } from "../config.mjs";

// CoinGecko public API. Optional COINGECKO_API_KEY (free "demo" key) avoids rate limits.
export async function fetchCrypto() {
  const ids = COINS.map((c) => c[0]).join(",");
  const headers = process.env.COINGECKO_API_KEY ? { "x-cg-demo-api-key": process.env.COINGECKO_API_KEY } : {};
  const j = await getJson(
    `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=inr,usd&include_24hr_change=true`,
    { headers }
  );
  const coins = [];
  for (const [id, symbol, name] of COINS) {
    const d = j[id];
    if (!d || !isNum(d.inr)) continue;
    coins.push({
      symbol,
      name,
      priceInr: d.inr,
      priceUsd: isNum(d.usd) ? d.usd : null,
      changePct24h: round(isNum(d.usd_24h_change) ? d.usd_24h_change : d.inr_24h_change, 2),
      url: `https://www.coingecko.com/en/coins/${id}`,
    });
  }
  if (!coins.length) throw new Error("no coins returned");
  return { asOf: istLabel(), fetchedAt: new Date().toISOString(), coins };
}
