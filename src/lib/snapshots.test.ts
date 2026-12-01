import { describe, expect, it } from "vitest";
import type { Match } from "./matches.functions";
import { predict } from "./predict";
import { mergeSnapshots, type SnapshotRow } from "./snapshots";

const team = (score: string | null) => ({ name: "Équipe", short: "EQ", logo: null, color: null, record: null, score });
const match = (state: Match["state"], p = predict({ homeProb: 0.6, awayProb: 0.2 })): Match => ({ id: "m1", date: "2026-12-01T15:00:00Z", league: "Ligue 1", state, clock: "", statusText: "", home: team("2"), away: team("1"), venue: null, hasOdds: true, odds: null, movement: null, prediction: p });

describe("shared prediction freeze", () => {
  const frozen = predict({ homeProb: 0.7, awayProb: 0.1 });
  const row: SnapshotRow = { match_id: "m1", match_date: "2026-12-01T15:00:00Z", league: "Ligue 1", home_name: "A", away_name: "B", prediction: frozen, observed_pre: true, state: "pre", final_home: null, final_away: null };
  it("keeps the stored pre-match prediction once the match is live", () => {
    const { matches } = mergeSnapshots([match("in")], [row]);
    expect(matches[0]?.prediction).toEqual(frozen);
    expect(matches[0]?.observedPre).toBe(true);
  });
  it("records the final score without changing the frozen prediction", () => {
    const { writes } = mergeSnapshots([match("post")], [{ ...row, state: "in" }]);
    expect(writes[0]?.final_home).toBe(2);
    expect(writes[0]?.final_away).toBe(1);
    expect(writes[0]?.prediction).toEqual(frozen);
  });
  it("marks a match first seen after kickoff as not observed before kickoff", () => {
    expect(mergeSnapshots([match("in")], []).matches[0]?.observedPre).toBe(false);
  });
  it("updates the stored version while the match has not started", () => {
    expect(mergeSnapshots([match("pre")], [row]).writes).toHaveLength(1);
  });
});
