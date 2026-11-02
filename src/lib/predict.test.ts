import { describe, it, expect } from "vitest";
import { predict, americanToProb, recordStrength, livePredict, liveMinute, totalFromOverUnder, formStrength } from "./predict";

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
it("live projection keeps the current score when the match is at 90 minutes", () => {
  const l = livePredict(1.6, 1.1, 2, 1, 90);
  expect(l.exactScore).toEqual([2, 1]);
  expect(l.pHome).toBeCloseTo(1, 10);
});
it("live projection never predicts fewer goals than already scored", () => {
  const l = livePredict(2, 1, 0, 3, 30);
  expect(l.cover.every(c => c.score[0] >= 0 && c.score[1] >= 3)).toBe(true);
  expect(l.pHome + l.pDraw + l.pAway).toBeCloseTo(1, 10);
});
it("parses live minutes", () => { expect(liveMinute("67'", "")).toBe(67); expect(liveMinute("45'+2'", "")).toBe(45); expect(liveMinute("", "HT")).toBe(45); });
it("over 2.5 priced as favourite means more than 2.5 expected goals", () => {
  expect(totalFromOverUnder(2.5, 0.57)).toBeGreaterThan(2.5);
  expect(totalFromOverUnder(2.5, 0.4)).toBeLessThan(2.5);
});
it("fitted rates reproduce the market 1X2 within 2 points", () => {
  const h = americanToProb("-200")!, d = americanToProb("+320")!, a = americanToProb("+550")!, s = h + d + a;
  const p = predict({ homeProb: h, drawProb: d, awayProb: a, ouLine: 2.5, overProb: americanToProb("-160"), underProb: americanToProb("+130") });
  expect(Math.abs(p.pHome - h / s)).toBeLessThan(0.02);
  expect(Math.abs(p.pDraw - d / s)).toBeLessThan(0.02);
  expect(p.lambdaHome + p.lambdaAway).toBeGreaterThan(2.7);
});
it("a high-scoring market moves a clear favourite away from 1-0", () => {
  const p = predict({ homeProb: americanToProb("-300"), drawProb: americanToProb("+450"), awayProb: americanToProb("+800"), ouLine: 3.5, overProb: americanToProb("-150"), underProb: americanToProb("+120") });
  expect(p.exactScore).not.toEqual([1, 0]);
  expect(p.exactScore[0] + p.exactScore[1]).toBeGreaterThanOrEqual(3);
});
it("reads last-five form", () => { expect(formStrength("WWDLW")).toBeCloseTo(10 / 15); });
it("score within the pick matches the pick outcome", () => {
  const p = predict({ homeProb: americanToProb("-150"), drawProb: americanToProb("+260"), awayProb: americanToProb("+400") });
  expect(p.pick).toBe("1");
  expect(p.pickScore.score[0]).toBeGreaterThan(p.pickScore.score[1]);
  expect(p.pickScore.p).toBeLessThanOrEqual(p.exactScoreProb);
});
