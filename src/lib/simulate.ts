/** Seeded Monte Carlo of final scores from the frozen expected goals; actually executed, reproducible. */
export type Simulation = { runs: number; top: { score: [number, number]; p: number }[]; pHome: number; pDraw: number; pAway: number; modalAgrees: boolean };

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
}
function poissonSample(l: number, r: () => number) {
  const L = Math.exp(-l); let k = 0, p = 1;
  do { k++; p *= r(); } while (p > L && k < 30);
  return k - 1;
}
export function simulate(lambdaHome: number, lambdaAway: number, modal: [number, number], runs = 100_000, seed = 7): Simulation {
  const r = rng(seed); const counts = new Map<string, number>(); let h = 0, d = 0, a = 0;
  for (let i = 0; i < runs; i++) {
    const x = poissonSample(lambdaHome, r), y = poissonSample(lambdaAway, r);
    if (x > y) h++; else if (x === y) d++; else a++;
    const k = `${x}-${y}`; counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const top = [...counts.entries()].sort((p, q) => q[1] - p[1]).slice(0, 5).map(([k, n]) => { const [x = 0, y = 0] = k.split("-").map(Number); return { score: [x, y] as [number, number], p: n / runs }; });
  return { runs, top, pHome: h / runs, pDraw: d / runs, pAway: a / runs, modalAgrees: top[0]?.score[0] === modal[0] && top[0]?.score[1] === modal[1] };
}
