import { describe, expect, it } from "vitest";
import { predict } from "./predict";
import { simulate } from "./simulate";
describe("simulation", () => {
  it("runs the requested number of scenarios and matches the Poisson 1X2 within 1 %", () => {
    const p = predict({ homeProb: 0.6, awayProb: 0.2 });
    const s = simulate(p.lambdaHome, p.lambdaAway, p.exactScore);
    expect(s.runs).toBe(100_000);
    expect(Math.abs(s.pHome - p.pHome)).toBeLessThan(0.01);
    expect(s.pHome + s.pDraw + s.pAway).toBeCloseTo(1, 6);
  });
  it("is reproducible", () => { expect(simulate(1.5, 1, [1, 0])).toEqual(simulate(1.5, 1, [1, 0])); });
});
