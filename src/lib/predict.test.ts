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
