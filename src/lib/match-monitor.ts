import type { Match } from "./matches.functions";
import { parseMinute, projectLive } from "./predict";

export const FRESHNESS_LIMIT_MS = 120_000;
export function isFeedFresh(updatedAt: string | undefined, now: number, online: boolean, failed: boolean) {
  if (!online || failed || !updatedAt) return false;
  const age = now - Date.parse(updatedAt);
  return Number.isFinite(age) && age >= 0 && age <= FRESHNESS_LIMIT_MS;
}

export function pollingDelay(live: boolean, failures = 0) {
  return Math.min((live ? 10_000 : 30_000) * 2 ** Math.min(failures, 3), 120_000);
}

export type RadarSignal = { match: Match; label: string; probability: number; mode: "pre" | "in" };

/** Probability watchlist only: no measured live prices, liquidity or expected profit. */
export function scanMatches(matches: Match[], fresh: boolean, mode: "all" | "pre" | "in" = "all"): RadarSignal[] {
  if (!fresh) return [];
  return matches.flatMap((match): RadarSignal[] => {
    if (match.state === "post" || !match.hasOdds || (mode !== "all" && match.state !== mode)) return [];
    let picks = match.prediction.picks;
    if (match.state === "in") {
      if (!match.observedPre || match.home.score === null || match.away.score === null) return [];
      const home = Number(match.home.score), away = Number(match.away.score);
      const minute = parseMinute(match.clock, match.statusText);
      if (![home, away].every(n => Number.isInteger(n) && n >= 0) || minute <= 0 || minute > 80) return [];
      picks = projectLive(match.prediction, home, away, minute).picks;
    }
    const best = [...picks].filter(p => Number.isFinite(p.p) && p.p >= 0.7 && p.p < 0.995).sort((a, b) => b.p - a.p)[0];
    return best ? [{ match, label: best.label, probability: best.p, mode: match.state }] : [];
  }).sort((a, b) => b.probability - a.probability || a.match.date.localeCompare(b.match.date) || a.match.id.localeCompare(b.match.id));
}