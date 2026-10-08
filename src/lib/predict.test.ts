import { describe, it, expect } from "vitest";
import { predict, americanToProb } from "./predict";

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
});
