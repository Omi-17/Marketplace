import { getText, isNum } from "../lib.mjs";

// RBI publishes the policy repo rate on its homepage.
export async function repoRate() {
  const html = await getText("https://www.rbi.org.in/");
  const text = html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const m = text.match(/Policy Repo Rate\s*:?\s*([\d.]+)\s*%/i);
  const v = m ? Number(m[1]) : NaN;
  if (!isNum(v) || v <= 0 || v > 15) throw new Error("repo rate not found on rbi.org.in");
  return { value: v, url: "https://www.rbi.org.in/" };
}
