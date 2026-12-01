import type { Match } from "./matches.functions";
import type { Prediction } from "./predict";

export type SnapshotRow = {
  match_id: string; match_date: string; league: string; home_name: string; away_name: string;
  prediction: Prediction; observed_pre: boolean; state: string; final_home: number | null; final_away: number | null;
};

const score = (s: string | null) => { const n = Number(s); return s !== null && Number.isInteger(n) && n >= 0 ? n : null; };

/**
 * Shared freeze for every visitor: pre-match rows follow the latest pre-match
 * estimate; once kicked off, the stored version replaces the recomputed one.
 */
export function mergeSnapshots(matches: Match[], rows: SnapshotRow[]): { matches: Match[]; writes: SnapshotRow[] } {
  const byId = new Map(rows.map(r => [r.match_id, r]));
  const writes: SnapshotRow[] = [];
  const merged = matches.map(m => {
    const row = byId.get(m.id);
    const base = { match_id: m.id, match_date: m.date, league: m.league, home_name: m.home.name, away_name: m.away.name, state: m.state, final_home: m.state === "post" ? score(m.home.score) : null, final_away: m.state === "post" ? score(m.away.score) : null };
    if (m.state === "pre") {
      if (!row || row.state === "pre") {
        if (!row || JSON.stringify(row.prediction) !== JSON.stringify(m.prediction)) writes.push({ ...base, prediction: m.prediction, observed_pre: true });
        return { ...m, observedPre: true };
      }
      return m; // ESPN regressed a started match to "pre": keep the frozen row untouched.
    }
    if (!row) { writes.push({ ...base, prediction: m.prediction, observed_pre: false }); return { ...m, observedPre: false }; }
    if (row.state !== m.state || row.final_home !== base.final_home || row.final_away !== base.final_away) writes.push({ ...row, state: m.state, final_home: base.final_home, final_away: base.final_away });
    return { ...m, prediction: row.prediction, observedPre: row.observed_pre };
  });
  return { matches: merged, writes };
}
