import type { Match } from "./matches.functions";
import { parseMinute, projectLive } from "./predict";

/** Global 1X2 ranking; exact-score view uses the modal score probability. */
export function rankMatches(matches: Match[], exact = false): Match[] {
  return [...matches].sort((a, b) => {
    const delta = exact ? b.prediction.exactScoreProb - a.prediction.exactScoreProb : b.prediction.confidence - a.prediction.confidence;
    return delta || a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
  });
}

/** Daily pre-match selection, not a promise of a winning bet. */
export function masterclassSelections(matches: Match[]) {
  return matches.flatMap(match => {
    if (match.state !== "pre" || !match.hasOdds) return [];
    const picks = match.prediction.picks.filter(pick => Number.isFinite(pick.p) && pick.p >= 0.7 && pick.p <= 1).sort((a, b) => b.p - a.p);
    const best = picks[0];
    return best ? [{ match, picks, probability: best.p }] : [];
  }).sort((a, b) => b.probability - a.probability || b.match.prediction.exactScoreProb - a.match.prediction.exactScoreProb || a.match.date.localeCompare(b.match.date) || a.match.id.localeCompare(b.match.id));
}

/** A watch signal, not a promise of a comeback or a market opportunity. */
export function comebackWatch(m: Match) {
  if (m.state !== "in" || !m.observedPre || !m.hasOdds || m.prediction.confidence < 0.6 || m.prediction.pick === "X") return null;
  if (m.home.score === null || m.away.score === null) return null;
  const home = Number(m.home.score), away = Number(m.away.score);
  if (!Number.isInteger(home) || !Number.isInteger(away) || home < 0 || away < 0) return null;
  const minute = parseMinute(m.clock, m.statusText);
  if (minute < 15 || minute > 80) return null;
  const isHome = m.prediction.pick === "1";
  if (isHome ? home >= away : away >= home) return null;
  if (Math.abs(home - away) !== 1) return null;
  const live = projectLive(m.prediction, home, away, minute);
  const win = isHome ? live.pHome : live.pAway;
  if (win < 0.25 || win + live.pDraw < 0.6) return null;
  return { team: isHome ? m.home.name : m.away.name, win, avoidLoss: win + live.pDraw, minute };
}