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
  /** Most probable score inside the picked 1X2 outcome (shown alongside, never replacing, the modal score). */
  pickScore: { score: [number, number]; p: number };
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
  // ESPN soccer records are wins-losses-draws.
  const [w = 0, l = 0, d = 0] = p;
  const g = w + d + l;
  if (!g) return null;
  return (3 * w + d) / (3 * g); // 0..1
}

/** Last-five form string such as "WWDLW" -> 0..1 points ratio. */
export function formStrength(form?: string | null): number | null {
  const f = (form ?? "").toUpperCase().replace(/[^WDL]/g, "");
  if (!f) return null;
  let pts = 0;
  for (const c of f) pts += c === "W" ? 3 : c === "D" ? 1 : 0;
  return pts / (3 * f.length);
}

// Dixon-Coles low-score dependence (negative rho: more 0-0/1-1, fewer 1-0/0-1).
const RHO = -0.08;
function dc(i: number, j: number, lh: number, la: number) {
  if (i === 0 && j === 0) return 1 - lh * la * RHO;
  if (i === 0 && j === 1) return 1 + lh * RHO;
  if (i === 1 && j === 0) return 1 + la * RHO;
  if (i === 1 && j === 1) return 1 - RHO;
  return 1;
}

function outcome(lh: number, la: number) {
  let h = 0, d = 0, a = 0;
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
    const p = poisson(i, lh) * poisson(j, la) * dc(i, j, lh, la);
    if (i > j) h += p; else if (i === j) d += p; else a += p;
  }
  const s = h + d + a;
  return { h: h / s, d: d / s, a: a / s };
}

/** Expected goals implied by an over/under line and the de-vigged probability of "over". */
export function totalFromOverUnder(line: number, pOver: number): number {
  const over = (t: number) => {
    let below = 0, at = 0;
    for (let k = 0; k <= 30; k++) { const p = poisson(k, t); if (k < line) below += p; else if (k === line) at += p; }
    return (1 - below - at) / (1 - at);
  };
  let lo = 0.3, hi = 9;
  for (let n = 0; n < 50; n++) { const mid = (lo + hi) / 2; if (over(mid) < pOver) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/** Finds the home/away goal rates whose Poisson (Dixon-Coles) 1X2 best reproduces the market. */
export function fitMarket(h: number, d: number, a: number, total: number | null): { lh: number; la: number } {
  const totals = total ? [total] : Array.from({ length: 61 }, (_, i) => 1.5 + i * 0.05);
  let best = { lh: 1.3, la: 1.1, err: Infinity };
  for (const t of totals) for (let s = 0.06; s <= 0.94; s += 0.01) {
    const o = outcome(t * s, t * (1 - s));
    const err = (o.h - h) ** 2 + (o.d - d) ** 2 + (o.a - a) ** 2;
    if (err < best.err) best = { lh: t * s, la: t * (1 - s), err };
  }
  return { lh: best.lh, la: best.la };
}

export function predict(input: {
  homeProb?: number | null;
  awayProb?: number | null;
  drawProb?: number | null;
  /** Explicit expected total goals (overrides the over/under market). */
  total?: number | null;
  ouLine?: number | null;
  overProb?: number | null;
  underProb?: number | null;
  homeRecord?: string | null;
  awayRecord?: string | null;
  homeForm?: string | null;
  awayForm?: string | null;
}): Prediction {
  const { homeProb: h, awayProb: a, drawProb: d } = input;
  let marketTotal: number | null = input.total && Number.isFinite(input.total) && input.total > 0 ? Math.min(input.total, 12) : null;
  if (!marketTotal && input.ouLine && input.overProb && input.underProb) {
    marketTotal = totalFromOverUnder(input.ouLine, input.overProb / (input.overProb + input.underProb));
  }
  let lambdaHome: number, lambdaAway: number;
  if (h && a) {
    const dd = d ?? Math.max(0.16, 0.3 - Math.abs(h - a) * 0.2);
    const s = h + a + dd;
    const fit = fitMarket(h / s, dd / s, a / s, marketTotal);
    lambdaHome = fit.lh; lambdaAway = fit.la;
  } else {
    const strength = (rec?: string | null, form?: string | null) => {
      const r = recordStrength(rec), f = formStrength(form);
      return r !== null && f !== null ? r * 0.6 + f * 0.4 : r ?? f;
    };
    const hs = strength(input.homeRecord, input.homeForm), as = strength(input.awayRecord, input.awayForm);
    const diff = hs !== null && as !== null ? (hs - as) * 0.9 + 0.08 : 0.08;
    // Mismatches produce more goals on average when no total market exists.
    const total = marketTotal ?? 2.6 + Math.min(0.6, Math.abs(diff) * 0.8);
    const share = Math.min(0.85, Math.max(0.15, 0.5 + diff * 0.55));
    lambdaHome = total * share; lambdaAway = total * (1 - share);
  }

  let pHome = 0, pDraw = 0, pAway = 0, over25 = 0, over15 = 0, btts = 0, best = 0;
  const grid: { score: [number, number]; p: number }[] = [];
  let exact: [number, number] = [1, 1];
  for (let i = 0; i <= 40; i++) {
    for (let j = 0; j <= 40; j++) {
      const p = poisson(i, lambdaHome) * poisson(j, lambdaAway) * dc(i, j, lambdaHome, lambdaAway);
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
  // Modal score and most probable 1X2 outcome are independent.
  const exactScoreProb = best / s;
  const tier = max >= 0.7 ? "diamond" : max >= 0.58 ? "vip" : "standard";
  over15 /= s; over25 /= s; btts /= s;
  for (const g of grid) g.p /= s;
  const sorted = grid.sort((x, y) => y.p - x.p);
  const inPick = (g: { score: [number, number] }) => (pick === "1" ? g.score[0] > g.score[1] : pick === "2" ? g.score[0] < g.score[1] : g.score[0] === g.score[1]);
  const ps = sorted.find(inPick) ?? sorted[0]!;
  const pickScore = { score: ps.score, p: ps.p };
  const cover = sorted.slice(0, 3).map((g) => ({ score: g.score, p: g.p }));
  const _unused = grid.sort((x, y) => y.p - x.p).slice(0, 3).map((g) => ({ score: g.score, p: g.p }));
  const picks = [
    { label: "Victoire domicile (1)", p: pHome }, { label: "Match nul (X)", p: pDraw }, { label: "Victoire extérieur (2)", p: pAway },
    { label: "Double chance 1X", p: pHome + pDraw }, { label: "Double chance X2", p: pAway + pDraw }, { label: "Double chance 12", p: pHome + pAway },
    { label: "Plus de 1.5 buts", p: over15 }, { label: "Moins de 3.5 buts", p: 1 - grid.filter((g) => g.score[0] + g.score[1] > 3).reduce((a, g) => a + g.p, 0) },
    { label: "Plus de 2.5 buts", p: over25 }, { label: "Moins de 2.5 buts", p: 1 - over25 },
    { label: "Les 2 équipes marquent", p: btts }, { label: "Au moins une équipe ne marque pas", p: 1 - btts },
  ].filter((x) => x.p >= 0.5).sort((x, y) => y.p - x.p).slice(0, 5);
  return { lambdaHome, lambdaAway, pHome, pDraw, pAway, exactScore: exact, exactScoreProb, pick, confidence: max, over25, over15, btts, tier, cover, picks };
}

export type LiveProjection = { exactScore: [number, number]; exactScoreProb: number; pHome: number; pDraw: number; pAway: number; cover: { score: [number, number]; p: number }[] };

/** In-play projection: current score + Poisson goals for the remaining time (pre-match rates scaled by minutes left). */
export function livePredict(lambdaHome: number, lambdaAway: number, goalsHome: number, goalsAway: number, minute: number): LiveProjection {
  const left = Math.max(0, Math.min(1, (90 - minute) / 90));
  const rh = lambdaHome * left, ra = lambdaAway * left;
  let pHome = 0, pDraw = 0, pAway = 0, s = 0;
  const grid: { score: [number, number]; p: number }[] = [];
  for (let i = 0; i <= 15; i++) for (let j = 0; j <= 15; j++) {
    const p = poisson(i, rh) * poisson(j, ra);
    const fh = goalsHome + i, fa = goalsAway + j;
    s += p;
    if (fh > fa) pHome += p; else if (fh === fa) pDraw += p; else pAway += p;
    grid.push({ score: [fh, fa], p });
  }
  for (const g of grid) g.p /= s;
  const cover = grid.sort((x, y) => y.p - x.p).slice(0, 3);
  const top = cover[0] ?? { score: [goalsHome, goalsAway] as [number, number], p: 1 };
  return { exactScore: top.score, exactScoreProb: top.p, pHome: pHome / s, pDraw: pDraw / s, pAway: pAway / s, cover };
}

/** Parses ESPN live clocks such as "67'", "45'+2'" or half-time labels. */
export function liveMinute(clock: string, status: string): number | null {
  if (/mi-temps|half|^ht$/i.test(status.trim())) return 45;
  const n = parseInt(clock, 10);
  return Number.isFinite(n) ? Math.min(n, 90) : null;
}
