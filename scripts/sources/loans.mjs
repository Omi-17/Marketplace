import { getJson, isNum, istLabel } from "../lib.mjs";
import { LOAN_TYPES, LOANS_MAX_AGE_HOURS } from "../config.mjs";

// Loan rates have no public API and every bank publishes them differently.
// This uses the Claude API with web search (needs the ANTHROPIC_API_KEY secret)
// and runs at most once per LOANS_MAX_AGE_HOURS. Output is validated before it
// replaces the previous values. Without the key, loans.json is left untouched.

const MODEL = process.env.LOANS_MODEL || "claude-sonnet-5-6";

function prompt() {
  const today = new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long" });
  return (
    `Today's date in India: ${today}.\n` +
    `Use web search to find current indicative interest rates offered by major Indian lenders (SBI, HDFC Bank, ICICI Bank, Axis Bank, Bank of Baroda, Kotak). ` +
    `Use official bank pages where possible. Never guess: skip a lender or use null if you cannot find a rate.\n` +
    `Return ONLY JSON (no markdown) in this shape:\n` +
    `{"asOf":"date the rates were published or checked","loans":[{"type":"Home loan","low":number,"high":number,"lenders":[{"bank":"SBI","rate":"7.50% – 8.70%"}],"url":"https://source page"}]}\n` +
    `Include exactly these loan types in this order: ${LOAN_TYPES.join(", ")} (for Fixed deposit use low/high as the range of general FD rates for 1-3 years). ` +
    `low and high are the lowest and highest annual percentage across lenders, as plain numbers. Give 3 to 4 lenders each, with the rate as a short range in percent per annum.`
  );
}

function extractJson(text) {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("no JSON in model reply");
  return JSON.parse(text.slice(a, b + 1));
}

function valid(l) {
  const [min, max] = l.type === "Fixed deposit" ? [1, 12] : [3, 30];
  return (
    l && LOAN_TYPES.includes(l.type) && isNum(l.low) && isNum(l.high) && l.low <= l.high && l.low >= min && l.high <= max
  );
}

export async function fetchLoans(prior, { force = false } = {}) {
  if (!force && prior?.fetchedAt) {
    const age = (Date.now() - new Date(prior.fetchedAt).getTime()) / 3600000;
    if (age < LOANS_MAX_AGE_HOURS) return null; // fresh enough
  }
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    console.log("  loans: ANTHROPIC_API_KEY not set; keeping previous loans.json (if any)");
    return null;
  }
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 4000,
      tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 8 }],
      messages: [{ role: "user", content: prompt() }],
    }),
    signal: AbortSignal.timeout(180000),
  });
  if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = await res.json();
  const text = (body.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
  const parsed = extractJson(text);
  const priorBy = Object.fromEntries((prior?.loans || []).map((l) => [l.type, l]));
  const out = [];
  for (const type of LOAN_TYPES) {
    const fresh = (parsed.loans || []).find((l) => l?.type === type);
    if (valid(fresh)) {
      out.push({
        type,
        low: fresh.low,
        high: fresh.high,
        lenders: (fresh.lenders || []).filter((x) => x?.bank).slice(0, 5),
        url: typeof fresh.url === "string" && fresh.url.startsWith("https://") ? fresh.url : null,
      });
    } else {
      console.warn(`  loans: ${type} missing/invalid in model output`);
      if (priorBy[type]) out.push({ ...priorBy[type], stale: true });
    }
  }
  if (!out.length) throw new Error("no valid loan data");
  return { asOf: String(parsed.asOf || istLabel()).slice(0, 60), fetchedAt: new Date().toISOString(), loans: out };
}
