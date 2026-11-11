import { describe, expect, it } from "vitest";
import type { Match } from "./matches.functions";
import { predict } from "./predict";
import { isFeedFresh, pollingDelay, scanMatches } from "./match-monitor";

const team = { name: "Équipe", short: "EQ", logo: null, color: null, record: null, score: "0" };
const fixture = (id = "a"): Match => ({ id, date: "2026-11-11T15:00:00Z", league: "Ligue 1", state: "pre", clock: "", statusText: "", home: team, away: team, venue: null, hasOdds: true, odds: null, movement: null, prediction: { ...predict({}), picks: [{ label: "Double chance 1X", p: 0.8 }] } });

describe("automatic match monitor", () => {
  it("accepts a feed for two minutes, never beyond or from the future", () => {
    const stamp = "2026-11-11T04:28:00Z", now = Date.parse(stamp);
    expect(isFeedFresh(stamp, now + 120000, true, false)).toBe(true);
    expect(isFeedFresh(stamp, now + 120001, true, false)).toBe(false);
    expect(isFeedFresh(stamp, now - 1, true, false)).toBe(false);
  });
  it("suspends signals offline or after a failed source read", () => {
    const stamp = "2026-11-11T04:28:00Z";
    expect(isFeedFresh(stamp, Date.parse(stamp), false, false)).toBe(false);
    expect(isFeedFresh(stamp, Date.parse(stamp), true, true)).toBe(false);
    expect(scanMatches([fixture()], false)).toEqual([]);
  });
  it("polls live every ten seconds, pre-match every thirty, with capped backoff", () => {
    expect(pollingDelay(true)).toBe(10000);
    expect(pollingDelay(false)).toBe(30000);
    expect(pollingDelay(true, 1)).toBe(20000);
    expect(pollingDelay(false, 10)).toBe(120000);
  });
  it("requires market coverage and excludes finished matches", () => {
    expect(scanMatches([{ ...fixture(), hasOdds: false }, { ...fixture("b"), state: "post" }], true)).toEqual([]);
  });
  it("ranks one pick per match at seventy percent or above", () => {
    const a = fixture(), b = fixture("b"), c = fixture("c");
    b.prediction.picks = [{ label: "BTTS", p: 0.9 }, { label: "1X", p: 0.85 }];
    c.prediction.picks = [{ label: "1X", p: 0.699 }];
    expect(scanMatches([a, b, c], true).map(s => [s.match.id, s.probability])).toEqual([["b", 0.9], ["a", 0.8]]);
  });
  it("requires a verified pre-match observation for live signals", () => {
    expect(scanMatches([{ ...fixture(), state: "in", clock: "20'" }], true)).toEqual([]);
  });
  it("keeps live projections separate and excludes invalid scores and late play", () => {
    const live: Match = { ...fixture(), state: "in", observedPre: true, clock: "20'" };
    const base = JSON.stringify(live.prediction);
    expect(scanMatches([live], true, "in").length).toBe(1);
    expect(JSON.stringify(live.prediction)).toBe(base);
    expect(scanMatches([live], true, "pre")).toEqual([]);
    expect(scanMatches([{ ...live, clock: "81'" }], true)).toEqual([]);
    expect(scanMatches([{ ...live, home: { ...team, score: "bad" } }], true)).toEqual([]);
  });
});