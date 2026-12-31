// How many minutes until the next update should start. Prints "wait=N" for the workflow; N empty means leave it to the schedule.
// GitHub often skips scheduled runs, so during games each update starts the next one.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const EVERY = 9, LEAD = 45, MAX = 330; // minutes: gap between updates (each takes about 1), head start before the first tip, longest wait a job can hold
export function nextWait(tips, now) {
  const [h, mi] = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now).split(":").map(Number);
  if (h * 60 + mi < 75) return EVERY; // late games finish after midnight
  const date = t => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(t), all = Object.values(tips).sort((a, b) => a - b);
  if (all.some(t => date(t) === date(now) && now >= t - LEAD * 6e4)) return EVERY; // from just before today's first tip until 1:15 AM
  const next = all.find(t => t - LEAD * 6e4 > now), mins = next ? Math.ceil((next - LEAD * 6e4 - now) / 6e4) : Infinity;
  return mins <= MAX ? Math.max(1, mins) : null;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const m = JSON.parse(readFileSync(process.argv[2], "utf8"))[0];
  console.log("wait=" + (nextWait(m.tips || {}, Date.now()) ?? ""));
}
