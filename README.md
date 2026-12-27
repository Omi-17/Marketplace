# Marketplace

A static India market dashboard hosted on GitHub Pages. A scheduled GitHub Action fetches data, commits it to `data/*.json`, and redeploys the site. `index.html` just reads those JSON files.

## How it works

| Data | Source | Cadence |
|---|---|---|
| SENSEX, NIFTY 50, BANK NIFTY, Brent, USD/INR | Yahoo Finance chart endpoint (unofficial); USD/INR falls back to open.er-api.com | 15 min in market hours, hourly otherwise |
| Gold 22K/24K, silver | goodreturns.in (Indian retail, scraped); falls back to global spot (gold-api.com) x USD/INR x duty x GST, marked "Estimate" | same |
| Copper, aluminium | Yahoo futures (`HG=F`, `ALI=F`) converted to INR per kg at the current USD/INR. Indicative only; MCX prices differ | same |
| RBI repo rate | rbi.org.in homepage | same |
| Mutual funds | mfapi.in (AMFI NAV history); returns computed in the script | same (NAVs change daily) |
| Crypto | CoinGecko public API | same |
| News (per section) | Google News RSS search per section; headline, publisher and link only, with quote/price-page junk filtered out (`scripts/sources/news.mjs`) | same |
| Loan rates | Claude API with web search, validated, max once per 20 h | daily |

If a source fails, the previous value is kept and flagged `stale` (dashed card in the UI). The run fails only if nothing at all could be refreshed.

## Setup

1. Create a **public** GitHub repo and push this folder to `main`.
2. **Settings > Pages > Build and deployment > Source: GitHub Actions**.
3. (Loan rates) **Settings > Secrets and variables > Actions > New repository secret** `ANTHROPIC_API_KEY`. Without it, loan rates are simply not shown.
4. (Optional) secret `COINGECKO_API_KEY` (free demo key) to avoid rate limits.
5. **Actions > Update data and deploy > Run workflow**. Tick "force_loans" once to populate loans.

## Local run

```powershell
node scripts/update.mjs          # writes data/*.json (Node 20+, no dependencies)
npx serve .                      # or any static server; open index.html via http://, not file://
```

## Customise

`scripts/config.mjs`: mutual fund list (AMFI scheme codes), coins, gold-estimate duty/GST, loan types.

## Notes

- Scheduled workflows can be delayed by several minutes and GitHub pauses them after 60 days without repo activity; data commits count as activity, but check the Actions tab if the page goes stale.
- Data commits only happen when values change, so expect roughly 25-30 per trading day.
- Yahoo and goodreturns are unofficial/scraped; they can change or block without notice. Respect each source's terms. This is not a trading feed and not financial advice.
