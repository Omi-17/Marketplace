import { getText } from "../lib.mjs";

// Headlines per section from Google News RSS (keyless). We store only the
// headline, publisher, link and time, and link out to the publisher.
export const NEWS_QUERIES = {
  market: "Sensex Nifty stock market India",
  metals: "gold silver prices MCX outlook India",
  funds: "mutual fund SIP equity funds returns India",
  loans: "RBI repo rate loan interest rates India",
  crypto: "bitcoin crypto market news India",
};

// Drop auto-generated quote/price pages and listicles; keep real news.
const JUNK = /rate today|share price|stock price|price live|live price|price today|best apps|bids offers|todays? (gold|silver)|\bin [A-Z][a-z]+ \d{1,2}(st|nd|rd|th)? /i;

const decode = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
const tag = (block, name) => {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : "";
};

async function one(query, max) {
  const q = encodeURIComponent(query + " when:2d");
  const xml = await getText(`https://news.google.com/rss/search?q=${q}&hl=en-IN&gl=IN&ceid=IN:en`);
  const items = [];
  const seen = new Set();
  for (const block of xml.split("<item>").slice(1)) {
    let title = tag(block, "title");
    const source = tag(block, "source");
    if (source && title.endsWith(" - " + source)) title = title.slice(0, -(source.length + 3));
    const link = tag(block, "link");
    const t = Date.parse(tag(block, "pubDate"));
    if (!title || JUNK.test(title) || !/^https:\/\//.test(link) || !t) continue;
    const norm = title.toLowerCase().replace(/[^a-z0-9]+/g, " ").slice(0, 60);
    if (seen.has(norm)) continue;
    seen.add(norm);
    items.push({ title: title.slice(0, 180), source: source.slice(0, 40), link, published: new Date(t).toISOString() });
  }
  // Google already ranks by relevance/prominence; keep the top few, newest first.
  return items.slice(0, max).sort((a, b) => b.published.localeCompare(a.published));
}

export async function fetchNews(prior, max = 6) {
  const sections = { ...(prior?.sections || {}) };
  let fresh = 0;
  const keys = Object.keys(NEWS_QUERIES);
  const results = await Promise.allSettled(keys.map((k) => one(NEWS_QUERIES[k], max)));
  results.forEach((r, i) => {
    if (r.status === "fulfilled" && r.value.length) {
      sections[keys[i]] = r.value;
      fresh++;
    } else {
      console.warn(`  news: ${keys[i]} failed: ${r.reason?.message || "no items"}`);
    }
  });
  if (!fresh) throw new Error("no news fetched");
  return { fetchedAt: new Date().toISOString(), sections };
}
