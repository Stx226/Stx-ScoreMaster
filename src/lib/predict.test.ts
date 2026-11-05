import { describe, it, expect } from "vitest";
import { predict, americanToProb, recordStrength } from "./predict";

describe("predict", () => {
  it("converts american odds", () => {
    expect(americanToProb("+100")).toBeCloseTo(0.5);
    expect(americanToProb("-300")).toBeCloseTo(0.75);
  });
  it("strong home favourite gets home pick and home-winning exact score", () => {
    const p = predict({ homeProb: americanToProb("-400"), awayProb: americanToProb("+900"), drawProb: americanToProb("+450"), total: 3 });
    expect(p.pick).toBe("1");
    expect(p.exactScore[0]).toBeGreaterThan(p.exactScore[1]);
  });
  it("probabilities sum to 1", () => {
    const p = predict({});
    expect(p.pHome + p.pDraw + p.pAway).toBeCloseTo(1);
  });
  it("picks sorted by probability, all >= 50%", () => {
    const p = predict({ total: 2.8 });
    for (let i = 1; i < p.picks.length; i++) expect(p.picks[i - 1]?.p ?? 0).toBeGreaterThanOrEqual(p.picks[i]?.p ?? 0);
    expect(p.picks.every((x) => x.p >= 0.5)).toBe(true);
    expect(p.cover).toHaveLength(3);
  });
});

it("keeps the modal exact score even when the 1X2 pick is home", () => {
 const p = predict({});
 expect(p.pick).toBe("1");
 expect(p.exactScore).toEqual([1, 1]);
 expect(p.exactScoreProb).toBeCloseTo(p.cover[0]?.p ?? 0, 10);
});
it("normalizes under 3.5 and retains the high-scoring tail", () => {
 const p = predict({ total: 8 });
 const low = predict({ total: 1 });
 expect(low.picks.find(k => k.label === "Moins de 3.5 buts")?.p).toBeCloseTo(Math.exp(-1) * (1 + 1 + 1/2 + 1/6), 10);
 expect(p.pHome + p.pDraw + p.pAway).toBeCloseTo(1, 10);
 expect(p.cover[0]?.p).toBeCloseTo(p.exactScoreProb, 10);
});
it("reads ESPN wins losses draws", () => { expect(recordStrength("2-1-3")).toBe(0.5); });

import { projectLive, parseMinute } from "./predict";
describe("live projection", () => {
  it("keeps the base prediction untouched", () => {
    const base = predict({ total: 3 });
    const copy = JSON.stringify(base);
    projectLive(base, 2, 0, 70);
    expect(JSON.stringify(base)).toBe(copy);
  });
  it("at full time the projection equals the current score", () => {
    const pr = projectLive(predict({}), 2, 1, 120);
    expect(pr.finalScore).toEqual([2, 1]);
    expect(pr.pHome).toBeCloseTo(1, 10);
  });
  it("a 2-0 lead late in the match makes the home win very likely", () => {
    const pr = projectLive(predict({}), 2, 0, 80);
    expect(pr.pHome).toBeGreaterThan(0.9);
    expect(pr.pHome + pr.pDraw + pr.pAway).toBeCloseTo(1, 10);
  });
  it("parses ESPN clocks", () => {
    expect(parseMinute("67'")).toBe(67);
    expect(parseMinute("45'+2'")).toBe(47);
    expect(parseMinute("", "HT")).toBe(45);
  });
});
describe("live picks", () => {
  it("includes double chance, BTTS and goal lines sorted, all >= 60%", () => {
    const pr = projectLive(predict({}), 1, 0, 60);
    expect(pr.picks.every((k) => k.p >= 0.6)).toBe(true);
    for (let i = 1; i < pr.picks.length; i++) expect(pr.picks[i - 1]!.p).toBeGreaterThanOrEqual(pr.picks[i]!.p);
    expect(pr.picks.some((k) => k.label === "Double chance 1X")).toBe(true);
    expect(pr.totalGoals.reduce((a, t) => a + t.p, 0)).toBeLessThanOrEqual(1 + 1e-9);
  });
  it("a goal already scored by both makes BTTS certain", () => {
    expect(projectLive(predict({}), 1, 1, 50).btts).toBeCloseTo(1, 10);
  });
});
