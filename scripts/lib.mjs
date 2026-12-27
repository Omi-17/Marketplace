// Shared helpers for the data-fetch scripts (Node 20+, no dependencies).
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";

export const DATA_DIR = fileURLToPath(new URL("../data/", import.meta.url));

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

export async function getText(url, { headers = {}, timeout = 25000, retries = 1 } = {}) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, {
        headers: { "user-agent": UA, accept: "*/*", ...headers },
        signal: AbortSignal.timeout(timeout),
        redirect: "follow",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.text();
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 800));
    }
  }
  throw lastErr;
}

export async function getJson(url, opts) {
  return JSON.parse(await getText(url, { ...opts, headers: { accept: "application/json", ...(opts?.headers || {}) } }));
}

export async function readJson(name) {
  try {
    return JSON.parse(await fs.readFile(DATA_DIR + name, "utf8"));
  } catch {
    return null;
  }
}

// Write only when the content changed (ignoring fetchedAt) so the repo
// doesn't collect a commit for every run while markets are closed.
export async function writeIfChanged(name, obj) {
  const strip = (o) => JSON.stringify(o, (k, v) => (k === "fetchedAt" ? undefined : v));
  const old = await readJson(name);
  if (old && strip(old) === strip(obj)) return false;
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DATA_DIR + name, JSON.stringify(obj, null, 2) + "\n");
  return true;
}

export const round = (n, d = 2) => (typeof n === "number" && isFinite(n) ? Number(n.toFixed(d)) : null);
export const isNum = (n) => typeof n === "number" && isFinite(n);

export function istDate(d = new Date()) {
  return new Date(d.getTime() + 19800000).toISOString().slice(0, 10);
}

export function istLabel(d = new Date()) {
  const s = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
  return s.replace(/\bam\b/, "AM").replace(/\bpm\b/, "PM") + " IST";
}

// Items without a native "change" (gold, silver, repo) get day change vs the
// last value seen on a previous IST date, tracked in `dayRef`.
export function withDayChange(prior, value) {
  const today = istDate();
  let ref = prior?.dayRef;
  if (!ref || ref.date !== today) ref = { date: today, value: isNum(prior?.value) ? prior.value : null };
  const change = isNum(ref.value) ? value - ref.value : null;
  return {
    dayRef: ref,
    change: round(change, 2),
    changePct: isNum(ref.value) && ref.value ? round((change / ref.value) * 100, 2) : null,
  };
}

export function marketOpenIST(now = new Date()) {
  const ist = new Date(now.getTime() + 19800000);
  const dow = ist.getUTCDay();
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return dow >= 1 && dow <= 5 && mins >= 9 * 60 + 15 && mins <= 15 * 60 + 30;
}
