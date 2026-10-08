// Pure prediction model: Poisson exact-score from market odds or team records.
export type Prediction = {
  lambdaHome: number;
  lambdaAway: number;
  pHome: number;
  pDraw: number;
  pAway: number;
  exactScore: [number, number];
  exactScoreProb: number;
  pick: "1" | "X" | "2";
  confidence: number; // prob of picked outcome, 0-1
  over25: number;
  btts: number;
  tier: "diamond" | "vip" | "standard";
  over15: number;
  cover: { score: [number, number]; p: number }[];
  picks: { label: string; p: number }[];
};

export function americanToProb(odds: string | number | undefined | null): number | null {
  if (odds === undefined || odds === null || odds === "") return null;
  const n = typeof odds === "number" ? odds : Number(String(odds).replace("+", ""));
  if (!isFinite(n) || n === 0) return null;
  return n > 0 ? 100 / (n + 100) : -n / (-n + 100);
}

function poisson(k: number, l: number) {
  let f = 1;
  for (let i = 2; i <= k; i++) f *= i;
  return (Math.exp(-l) * Math.pow(l, k)) / f;
}

export function recordStrength(summary?: string | null): number | null {
  if (!summary) return null;
  const p = summary.split("-").map(Number);
  if (p.length !== 3 || p.some((x) => !isFinite(x))) return null;
  const [w = 0, d = 0, l = 0] = p;
  const g = w + d + l;
  if (!g) return null;
  return (3 * w + d) / (3 * g); // 0..1
}

export function predict(input: {
  homeProb?: number | null;
  awayProb?: number | null;
  drawProb?: number | null;
  total?: number | null;
  homeRecord?: string | null;
  awayRecord?: string | null;
}): Prediction {
  let diff = 0.08; // home advantage default
  const { homeProb: h, awayProb: a, drawProb: d } = input;
  if (h && a) {
    const s = h + a + (d ?? 0.27);
    diff = h / s - a / s;
  } else {
    const hs = recordStrength(input.homeRecord);
    const as = recordStrength(input.awayRecord);
    if (hs !== null && as !== null) diff = (hs - as) * 0.9 + 0.08;
  }
  const total = input.total && input.total > 0 ? input.total : 2.6;
  const share = Math.min(0.85, Math.max(0.15, 0.5 + diff * 0.55));
  const lambdaHome = total * share;
  const lambdaAway = total * (1 - share);

  let pHome = 0, pDraw = 0, pAway = 0, over25 = 0, over15 = 0, btts = 0, best = 0;
  const grid: { score: [number, number]; p: number }[] = [];
  let exact: [number, number] = [1, 1];
  for (let i = 0; i <= 7; i++) {
    for (let j = 0; j <= 7; j++) {
      const p = poisson(i, lambdaHome) * poisson(j, lambdaAway);
      if (i > j) pHome += p;
      else if (i === j) pDraw += p;
      else pAway += p;
      grid.push({ score: [i, j], p });
      if (i + j > 1) over15 += p;
      if (i + j > 2) over25 += p;
      if (i > 0 && j > 0) btts += p;
      if (p > best) { best = p; exact = [i, j]; }
    }
  }
  const s = pHome + pDraw + pAway;
  pHome /= s; pDraw /= s; pAway /= s;
  const max = Math.max(pHome, pDraw, pAway);
  const pick = max === pHome ? "1" : max === pAway ? "2" : "X";
  // Make the exact score consistent with the pick
  if (pick === "1" && exact[0] <= exact[1]) exact = bestWhere(lambdaHome, lambdaAway, (i, j) => i > j);
  if (pick === "2" && exact[1] <= exact[0]) exact = bestWhere(lambdaHome, lambdaAway, (i, j) => j > i);
  const exactScoreProb = poisson(exact[0], lambdaHome) * poisson(exact[1], lambdaAway);
  const tier = max >= 0.7 ? "diamond" : max >= 0.58 ? "vip" : "standard";
  over15 /= s; over25 /= s; btts /= s;
  const cover = grid.sort((x, y) => y.p - x.p).slice(0, 3).map((g) => ({ score: g.score, p: g.p / s }));
  const picks = [
    { label: "Victoire domicile (1)", p: pHome }, { label: "Match nul (X)", p: pDraw }, { label: "Victoire extérieur (2)", p: pAway },
    { label: "Double chance 1X", p: pHome + pDraw }, { label: "Double chance X2", p: pAway + pDraw }, { label: "Double chance 12", p: pHome + pAway },
    { label: "Plus de 1.5 buts", p: over15 }, { label: "Moins de 3.5 buts", p: 1 - grid.filter((g) => g.score[0] + g.score[1] > 3).reduce((a, g) => a + g.p, 0) },
    { label: "Plus de 2.5 buts", p: over25 }, { label: "Moins de 2.5 buts", p: 1 - over25 },
    { label: "Les 2 équipes marquent", p: btts }, { label: "Les 2 ne marquent pas", p: 1 - btts },
  ].filter((x) => x.p >= 0.5).sort((x, y) => y.p - x.p).slice(0, 5);
  return { lambdaHome, lambdaAway, pHome, pDraw, pAway, exactScore: exact, exactScoreProb, pick, confidence: max, over25, over15, btts, tier, cover, picks };
}

function bestWhere(lh: number, la: number, ok: (i: number, j: number) => boolean): [number, number] {
  let best = -1, r: [number, number] = [1, 0];
  for (let i = 0; i <= 7; i++) for (let j = 0; j <= 7; j++) {
    if (!ok(i, j)) continue;
    const p = poisson(i, lh) * poisson(j, la);
    if (p > best) { best = p; r = [i, j]; }
  }
  return r;
}
