import { expect, it } from "vitest";
import { competitionName } from "./competitions";
it("identifies LaLiga by the official league ID rather than the season", () => {
  expect(competitionName("s:600~l:740~e:401882851")).toBe("Espagne · LaLiga");
});
it("distinguishes the English second division", () => {
  expect(competitionName("s:600~l:3914~e:401880233")).toBe("Angleterre · Championship");
});
it("does not invent an unknown competition", () => {
  expect(competitionName("s:600~l:999999~e:1")).toBe("Compétition non identifiée");
});import { isExcludedCompetition } from "./competitions";
it("removes NCAA men's and women's soccer", () => {
  expect(isExcludedCompetition("s:600~l:5487~e:1")).toBe(true);
  expect(isExcludedCompetition("s:600~l:5499~e:1")).toBe(true);
  expect(isExcludedCompetition("s:600~l:9999~e:1", "2026-ncaa-division-ii-men")).toBe(true);
});
it("keeps regular leagues", () => {
  expect(isExcludedCompetition("s:600~l:740~e:1", "2026-27-laliga")).toBe(false);
});
