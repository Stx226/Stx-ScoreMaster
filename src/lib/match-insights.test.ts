import { describe, expect, it } from "vitest";
import type { Match } from "./matches.functions";
import { predict } from "./predict";
import { comebackWatch, rankMatches, masterclassSelections } from "./match-insights";

const team = { name: "Équipe", short: "EQ", logo: null, color: null, record: null, score: "0" };
const fixture = (id: string, confidence: number): Match => ({ id, date: "2026-11-07T15:00:00Z", league: "Ligue 1", state: "pre", clock: "", statusText: "", home: team, away: team, venue: null, hasOdds: true, odds: null, movement: null, prediction: { ...predict({}), confidence } });

describe("global ranking", () => {
  it("puts the highest percentage first across competitions without mutating input", () => {
    const ms = [fixture("a", 0.61), { ...fixture("b", 0.83), league: "LaLiga" }, fixture("c", 0.72)];
    expect(rankMatches(ms).map(m => m.id)).toEqual(["b", "c", "a"]);
    expect(ms[0]?.id).toBe("a");
  });
  it("ranks the exact score category by exact-score probability", () => {
    const a = fixture("a", 0.9), b = fixture("b", 0.6);
    a.prediction.exactScoreProb = 0.12; b.prediction.exactScoreProb = 0.2;
    expect(rankMatches([a, b], true)[0]?.id).toBe("b");
  });
});
describe("comeback watch", () => {
  const fav: Match = { ...fixture("fav", 0.8), observedPre: true, state: "in", clock: "20'", home: { ...team, name: "Favori", score: "0" }, away: { ...team, score: "1" }, prediction: predict({ homeProb: 0.9, awayProb: 0.04, drawProb: 0.06, total: 4 }) };
  it("signals a trailing favourite and keeps the base prediction unchanged", () => {
    const copy = JSON.stringify(fav.prediction);
    expect(comebackWatch(fav)?.team).toBe("Favori");
    expect(comebackWatch(fav)?.win).toBeGreaterThanOrEqual(0.25);
    expect(JSON.stringify(fav.prediction)).toBe(copy);
  });
  it("never signals a leading favourite", () => expect(comebackWatch({ ...fav, home: { ...fav.home, score: "2" } })).toBeNull());
  it("does not signal without market odds", () => expect(comebackWatch({ ...fav, hasOdds: false })).toBeNull());
  it("does not signal an unverified pre-match baseline", () => expect(comebackWatch({ ...fav, observedPre: false })).toBeNull());
  it("does not signal a deficit greater than one goal", () => expect(comebackWatch({ ...fav, away: { ...fav.away, score: "2" } })).toBeNull());
  it("does not signal after minute 85 or when finished", () => {
    expect(comebackWatch({ ...fav, clock: "86'" })).toBeNull();
    expect(comebackWatch({ ...fav, state: "post" })).toBeNull();
  });
  it("does not signal a weak favourite", () => expect(comebackWatch({ ...fav, prediction: { ...fav.prediction, confidence: 0.59 } })).toBeNull());
});

describe("Masterclass", () => {
  const selected = (id: string, p: number) => ({ ...fixture(id, 0.65), prediction: { ...fixture(id, 0.65).prediction, picks: [{ label: "Double chance 1X", p }, { label: "Plus de 0,5 but", p: 0.69 }] } });
  it("keeps every eligible match instead of truncating to twelve", () => {
    expect(masterclassSelections(Array.from({ length: 25 }, (_, i) => selected(String(i), 0.8)))).toHaveLength(25);
  });
  it("orders by the retained market probability, not the exact score", () => {
    const a = selected("a", 0.75), b = selected("b", 0.9);
    a.prediction.exactScoreProb = 0.3; b.prediction.exactScoreProb = 0.1;
    expect(masterclassSelections([a, b]).map(x => x.match.id)).toEqual(["b", "a"]);
  });
  it("excludes live, finished and matches without odds", () => {
    expect(masterclassSelections([{ ...selected("a", 0.8), state: "in" }, { ...selected("b", 0.8), state: "post" }, { ...selected("c", 0.8), hasOdds: false }])).toEqual([]);
  });
  it("keeps all markets at seventy percent or above without modifying predictions", () => {
    const m = selected("a", 0.7); m.prediction.picks.push({ label: "BTTS non", p: 0.85 });
    const before = JSON.stringify(m);
    expect(masterclassSelections([m])[0]?.picks.map(x => x.p)).toEqual([0.85, 0.7]);
    expect(JSON.stringify(m)).toBe(before);
  });
});