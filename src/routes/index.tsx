import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { getMatches, type Match } from "@/lib/matches.functions";

import { Button } from "@/components/ui/button";
import { parseMinute, projectLive, type Prediction } from "@/lib/predict";
const FootballScene = lazy(() => import("@/components/FootballScene"));

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "STX ScoreMaster — Pronostics & Scores Exacts du jour" },
      { name: "description", content: "Pronostics football et score exact pour chaque match du jour, tous championnats, avec suivi en direct et logos officiels." },
      { property: "og:title", content: "STX ScoreMaster — Pronostics & Scores Exacts" },
      { property: "og:description", content: "Tous les matchs du jour classés par date, score exact, probabilités et direct." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const EMPTY: Match[] = [];
const WHATSAPP = "https://wa.me/22674823324";
const todayUTC = () => new Date().toISOString().slice(0, 10);
const addDays = (d: string, n: number) => new Date(new Date(d + "T00:00:00Z").getTime() + n * 86400000).toISOString().slice(0, 10);
const fmtDay = (d: string, opts: Intl.DateTimeFormatOptions) => new Date(d + "T12:00:00Z").toLocaleDateString("fr-FR", { timeZone: "UTC", ...opts });
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { timeZone: "UTC", hour: "2-digit", minute: "2-digit" });
const pct = (n: number) => `${Math.round(n * 100)}%`;

function Particles() {
  const items = useMemo(() => Array.from({ length: 22 }, (_, i) => ({
    left: (i * 37) % 100, delay: (i * 1.7) % 18, dur: 14 + (i % 7) * 3, size: 6 + (i % 4) * 4, diamond: i % 3 === 0,
  })), []);
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden" style={{ perspective: 600 }}>
      {items.map((p, i) => (
        <span key={i} className="particle" style={{ left: `${p.left}%`, animationDelay: `-${p.delay}s`, animationDuration: `${p.dur}s` }}>
          {p.diamond ? (
            <svg width={p.size * 1.6} height={p.size * 1.6} viewBox="0 0 24 24"><path d="M6 3h12l4 6-10 12L2 9z" fill="var(--diamond)" opacity=".8" /><path d="M2 9h20M12 21 8 9l4-6 4 6z" stroke="oklch(1 0 0 / 60%)" fill="none" strokeWidth=".8" /></svg>
          ) : (
            <span className="block rounded-full btn-gold" style={{ width: p.size, height: p.size }} />
          )}
        </span>
      ))}
    </div>
  );
}

function Logo({ src, name }: { src: string | null; name: string }) {
  const [err, setErr] = useState(false);
  if (!src || err) return <div className="grid size-12 place-items-center rounded-full bg-muted font-display text-sm text-gold">{name.slice(0, 2).toUpperCase()}</div>;
  return <img src={src} alt={name} loading="lazy" onError={() => setErr(true)} className="size-12 object-contain drop-shadow-lg" />;
}

function Move({ v }: { v: number }) {
  if (Math.abs(v) < 0.005) return <span className="text-muted-foreground">=</span>;
  return <span className={v > 0 ? "text-up" : "text-down"}>{v > 0 ? "▲" : "▼"} {Math.abs(v * 100).toFixed(1)}</span>;
}

// Pre-match predictions are frozen at kickoff: the last pre-match version is kept
// and never replaced while the match is live or finished.
const LOCK_KEY = "stx-locked-predictions-v1";
type Locked = Record<string, { p: Prediction; at: string; locked: boolean }>;
function useLockedPredictions(raw: Match[]) {
  const [store, setStore] = useState<Locked>({});
  useEffect(() => { try { setStore(JSON.parse(localStorage.getItem(LOCK_KEY) || "{}")); } catch { setStore({}); } }, []);
  useEffect(() => {
    if (!raw.length) return;
    setStore((prev) => {
      let changed = false;
      const next: Locked = { ...prev };
      for (const m of raw) {
        const cur = next[m.id];
        if (m.state === "pre") {
          if (!cur || JSON.stringify(cur.p) !== JSON.stringify(m.prediction)) { next[m.id] = { p: m.prediction, at: m.date, locked: false }; changed = true; }
        } else if (!cur) { next[m.id] = { p: m.prediction, at: m.date, locked: true }; changed = true; }
        else if (!cur.locked) { next[m.id] = { ...cur, locked: true }; changed = true; }
      }
      const limit = Date.now() - 12 * 86400000;
      for (const [id, v] of Object.entries(next)) if (new Date(v.at).getTime() < limit) { delete next[id]; changed = true; }
      if (!changed) return prev;
      try { localStorage.setItem(LOCK_KEY, JSON.stringify(next)); } catch { /* stockage plein */ }
      return next;
    });
  }, [raw]);
  return useMemo(() => raw.map((m) => (m.state !== "pre" && store[m.id] ? { ...m, prediction: store[m.id]!.p } : m)), [raw, store]);
}

function LiveSection({ m }: { m: Match }) {
  const minute = parseMinute(m.clock, m.statusText);
  const pr = projectLive(m.prediction, Number(m.home.score ?? 0), Number(m.away.score ?? 0), minute);
  return (
    <div className="mt-3 rounded-xl border border-live/40 bg-live/10 p-3 text-xs">
      <div className="mb-2 flex items-center justify-between font-bold uppercase tracking-wider text-live"><span className="flex items-center gap-1"><span className="live-dot size-2 rounded-full bg-live" />Projection en direct</span><span className="font-mono">{minute}'</span></div>
      <div className="flex items-center justify-between"><span className="text-muted-foreground">Score final projeté</span><span className="font-mono text-lg font-extrabold">{pr.finalScore[0]} - {pr.finalScore[1]} <span className="text-xs font-normal text-muted-foreground">{pct(pr.finalScoreProb)}</span></span></div>
      <div className="mt-1 flex justify-between font-mono text-[11px]"><span>1 {pct(pr.pHome)}</span><span>X {pct(pr.pDraw)}</span><span>2 {pct(pr.pAway)}</span></div>
      <div className="mt-2 grid grid-cols-2 gap-1">
        <span>Prochain but {m.home.short || m.home.name} : <b className="font-mono">{pct(pr.nextGoal.home)}</b></span>
        <span>Prochain but {m.away.short || m.away.name} : <b className="font-mono">{pct(pr.nextGoal.away)}</b></span>
        <span>Plus de but : <b className="font-mono">{pct(pr.nextGoal.none)}</b></span>
        <span>Plus de 2.5 (final) : <b className="font-mono">{pct(pr.over25)}</b></span>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1 text-center">
        <Stat k="1X" v={pct(pr.pHome + pr.pDraw)} /><Stat k="X2" v={pct(pr.pAway + pr.pDraw)} /><Stat k="12" v={pct(pr.pHome + pr.pAway)} />
      </div>
      <div className="mt-1 flex justify-between"><span>Les 2 marquent : <b className="font-mono">Oui {pct(pr.btts)}</b></span><span className="font-mono">Non {pct(1 - pr.btts)}</span></div>
      <div className="mt-1 flex flex-wrap gap-1 text-[11px]"><span className="text-muted-foreground">Total de buts final :</span>{pr.totalGoals.map((t) => <span key={t.goals} className="rounded bg-muted px-1.5 font-mono">{t.goals} but{t.goals > 1 ? "s" : ""} · {pct(t.p)}</span>)}</div>
      {pr.picks.length > 0 && <div className="mt-2 space-y-1 rounded-lg bg-muted/50 p-2">
        <div className="font-bold text-gold">👑 Paris les plus solides en direct</div>
        {pr.picks.map((k) => <div key={k.label} className="flex justify-between"><span>{k.label}</span><b className="font-mono text-gold">{pct(k.p)}</b></div>)}
      </div>}
      <div className="mt-2 flex flex-wrap gap-1 text-[11px]"><span className="text-muted-foreground">Scores exacts finaux :</span>{pr.cover.map((c) => <span key={c.score.join()} className="rounded bg-muted px-1.5 font-mono">{c.score[0]}-{c.score[1]} · {pct(c.p)}</span>)}</div>
    </div>
  );
}

function MatchCard({ m }: { m: Match }) {
  const p = m.prediction;
  const [open, setOpen] = useState(false);
  const pickLabel = p.pick === "1" ? m.home.name : p.pick === "2" ? m.away.name : "Match nul";
  const tierClass = p.tier === "diamond" ? "card-diamond" : p.tier === "vip" ? "card-vip" : "";
  const live = m.state === "in";
  const actual = m.state !== "pre" ? `${m.home.score ?? 0} - ${m.away.score ?? 0}` : null;
  const hit = m.state === "post" && m.home.score !== null && m.away.score !== null && Number(m.home.score) === p.exactScore[0] && Number(m.away.score) === p.exactScore[1];
  return (
    <article className={`card-lux ${tierClass} relative rounded-2xl p-4 pt-6 transition-transform duration-300 hover:-translate-y-1`}>
      {p.tier !== "standard" && (
        <div className="absolute -top-4 left-1/2 -translate-x-1/2 text-2xl"><span className="crown-3d">{p.tier === "diamond" ? "💎" : "👑"}</span></div>
      )}
      <header className="mb-3 flex items-center justify-between gap-2 text-xs">
        <span className="min-w-0 flex-1 truncate font-semibold uppercase tracking-wider text-diamond">{m.league}</span>
        {live ? (
          <span className="flex items-center gap-1 rounded-full bg-live/20 px-2 py-0.5 font-mono font-bold text-live"><span className="live-dot size-2 rounded-full bg-live" />{m.clock}</span>
        ) : m.state === "post" ? (
          <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">Terminé</span>
        ) : (
          <span className="rounded-full border border-gold/40 px-2 py-0.5 font-mono text-gold">{fmtTime(m.date)} GMT</span>
        )}
      </header>
      <div className="mb-2 text-center text-[11px] text-muted-foreground">{fmtDay(m.date.slice(0, 10), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div className="flex flex-col items-center gap-1 text-center"><div className="grid size-16 place-items-center rounded-full border border-diamond/30 bg-muted/60 shadow-[inset_0_1px_0_var(--diamond)]"><Logo src={m.home.logo} name={m.home.name} /></div><span className="line-clamp-2 text-sm font-semibold">{m.home.name}</span></div>
        <div className="text-center">
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{m.state === "pre" ? "Score estimé" : "🔒 Pronostic d'avant-match"}</div>
          <div className="mt-1 rounded-xl border border-gold/40 bg-background/50 px-3 py-1 font-mono text-4xl font-extrabold text-gold-gradient">{p.exactScore[0]} - {p.exactScore[1]}</div>
          {actual && <div className={`mt-1 font-mono text-sm ${live ? "text-live" : hit ? "text-up" : "text-muted-foreground"}`}>{live ? "Direct " : "Final "}{actual}{hit && " ✓"}</div>}
        </div>
        <div className="flex flex-col items-center gap-1 text-center"><div className="grid size-16 place-items-center rounded-full border border-diamond/30 bg-muted/60 shadow-[inset_0_1px_0_var(--diamond)]"><Logo src={m.away.logo} name={m.away.name} /></div><span className="line-clamp-2 text-sm font-semibold">{m.away.name}</span></div>
      </div>
      {live && <LiveSection m={m} />}
      <div className="mt-4 flex items-center justify-between rounded-xl border border-royal/40 bg-royal/15 px-3 py-2 text-sm">
        <span>Pronostic : <b className="text-gold">{pickLabel}</b></span>
        <span className="font-mono font-bold">{pct(p.confidence)}</span>
      </div>
      <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="bg-gold" style={{ width: pct(p.pHome) }} /><div className="bg-muted-foreground/50" style={{ width: pct(p.pDraw) }} /><div className="bg-diamond" style={{ width: pct(p.pAway) }} />
      </div>
      <div className="mt-1 flex justify-between font-mono text-[11px] text-muted-foreground"><span>1 {pct(p.pHome)}</span><span>X {pct(p.pDraw)}</span><span>2 {pct(p.pAway)}</span></div>
      <div className="mt-3 space-y-2">
        {p.picks.slice(0, 3).map((k, i) => (
          <div key={k.label} className="text-xs"><div className="flex items-center justify-between"><span>{i === 0 ? "👑 " : "• "}{k.label}</span><span className="font-mono font-bold text-gold">{pct(k.p)}</span></div><div className="mt-0.5 h-1 overflow-hidden rounded-full bg-muted"><div className="h-full bg-gradient-to-r from-royal to-gold" style={{ width: pct(k.p) }} /></div></div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-1 text-[11px]"><span className="text-muted-foreground">Couverture :</span>{p.cover.map((c) => <span key={c.score.join()} className="rounded bg-muted px-1.5 font-mono">{c.score[0]}-{c.score[1]} · {pct(c.p)}</span>)}</div>
      {m.movement && Math.max(m.movement.home, m.movement.away) >= 0.03 && (
        <div className="mt-2 rounded-lg bg-diamond/15 px-2 py-1 text-[11px]">↘ Cote en baisse pour <b>{m.movement.home > m.movement.away ? m.home.name : m.away.name}</b> (cote en baisse)</div>
      )}
      <Button variant="ghost" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-3 w-full text-xs text-muted-foreground hover:text-gold">{open ? "Masquer l'analyse ▲" : "Voir l'analyse ▼"}</Button>
      {open && (
        <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
          <Stat k="Buts attendus" v={`${p.lambdaHome.toFixed(2)} – ${p.lambdaAway.toFixed(2)}`} />
          <Stat k="Proba score exact" v={pct(p.exactScoreProb)} />
          <Stat k="Plus de 2.5 buts" v={pct(p.over25)} />
          <Stat k="Les 2 marquent" v={pct(p.btts)} />
          {m.movement && <div className="col-span-2 rounded-lg bg-muted/50 p-2"><div className="text-muted-foreground">Mouvement des cotes (ouverture → actuel)</div><div className="mt-1 flex justify-between font-mono">
            <span>{m.home.short} <Move v={m.movement.home} /></span><span>{m.away.short} <Move v={m.movement.away} /></span></div></div>}
          {!m.hasOdds && <div className="col-span-2 text-muted-foreground">Cotes indisponibles : estimation indicative, données limitées.</div>}
          {m.venue && <div className="col-span-2 text-muted-foreground">🏟 {m.venue}</div>}
        </div>
      )}
    </article>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return <div className="rounded-lg bg-muted/50 p-2"><div className="text-muted-foreground">{k}</div><div className="font-mono font-bold">{v}</div></div>;
}

function Index() {
  const [today, setToday] = useState(todayUTC);
  const [date, setDate] = useState(today);
  const [filter, setFilter] = useState<"all" | "live" | "vip" | "exact" | "coupon" | "history">("all");
  useEffect(() => { const t = setInterval(() => { const next = todayUTC(); setToday(previous => { if (previous !== next) setDate(selected => selected === previous ? next : selected); return next; }); }, 60000); return () => clearInterval(t); }, []);

  const q = useQuery({
    queryKey: ["matches", date],
    queryFn: () => getMatches({ data: { date } }),
    refetchInterval: (query) => (query.state.data?.matches.some((m) => m.state === "in") || date === today ? 20000 : 120000),
    retry: 5,
    retryDelay: (n) => Math.min(1000 * 2 ** n, 15000),
  });

  const all = useLockedPredictions(q.data?.matches ?? EMPTY);
  const history = all.filter((m) => m.state === "post");
  const matches = all.filter((m) => m.state !== "post");
  const live = matches.filter((m) => m.state === "in");
  const matchesWithScores = history.filter(m => m.home.score !== null && m.away.score !== null);
  const hits = history.filter((m) => m.home.score !== null && m.away.score !== null && Number(m.home.score) === m.prediction.exactScore[0] && Number(m.away.score) === m.prediction.exactScore[1]).length;
  const upcoming = matches.filter((m) => m.state === "pre");
  const exactTop = [...upcoming].sort((a, b) => b.prediction.exactScoreProb - a.prediction.exactScoreProb).slice(0, 12);
  const coupon = upcoming.flatMap(m => { const k = m.prediction.picks[0]; return m.hasOdds && k && k.p >= 0.75 ? [{ m, k }] : []; }).sort((a, b) => b.k.p - a.k.p).slice(0, 5);
  const couponProb = coupon.reduce((a, x) => a * x.k.p, 1);
  const shown = filter === "history" ? history : filter === "exact" ? exactTop : filter === "coupon" ? [] : matches.filter((m) => filter === "all" || (filter === "live" ? m.state === "in" : m.prediction.tier !== "standard"));
  const byLeague = useMemo(() => {
    const g = new Map<string, Match[]>();
    for (const m of shown) g.set(m.league, [...(g.get(m.league) ?? []), m]);
    return [...g.entries()].sort((a, b) => Math.max(...b[1].map((m) => m.prediction.confidence)) - Math.max(...a[1].map((m) => m.prediction.confidence)));
  }, [shown]);
  const featured = live.length ? [...live].sort((a, b) => b.prediction.confidence - a.prediction.confidence)[0] : [...matches].filter((m) => m.state === "pre").sort((a, b) => b.prediction.confidence - a.prediction.confidence)[0];
  const days = Array.from({ length: 10 }, (_, i) => addDays(today, i - 2));

  return (
    <div className="relative min-h-screen">
      <Particles />
      <div className="relative mx-auto max-w-6xl px-4 pb-16">
        <nav className="flex items-center justify-between py-5">
          <div className="font-display text-2xl font-extrabold tracking-[0.3em] text-gold-gradient">STX<span className="ml-2 text-xs tracking-widest text-muted-foreground">SCOREMASTER</span></div>
          <a href={WHATSAPP} target="_blank" rel="noreferrer" className="btn-royal rounded-full px-4 py-2 text-sm font-bold">👑 Accès VIP</a>
        </nav>

        <section className="py-4 text-center">
          <ClientOnly><Suspense fallback={<div className="football-scene" />}><FootballScene /></Suspense></ClientOnly>
          <h1 className="font-display text-3xl font-extrabold md:text-5xl"><span className="text-gold-gradient">STX ScoreMaster</span></h1>
          <div className="royal-rule mx-auto mt-3 w-40" /><p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground">Matchs réels · heure GMT (Ouagadougou)</p>
        </section>

        <div className="sticky top-0 z-10 -mx-4 bg-background/80 px-4 py-3 backdrop-blur">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {days.map((d) => (
              <Button variant="ghost" key={d} onClick={() => setDate(d)} aria-pressed={d === date} className={`h-auto flex-col gap-0 shrink-0 rounded-lg border px-3 py-2 text-center ${d === date ? "btn-gold border-transparent" : "card-lux"}`}>
                <div className="text-[10px] uppercase">{d === today ? "Aujourd'hui" : fmtDay(d, { weekday: "short" })}</div>
                <div className="font-mono text-sm font-bold">{fmtDay(d, { day: "2-digit", month: "short" })}</div>
              </Button>
            ))}
          </div>
          <div className="mt-2 flex gap-2 overflow-x-auto whitespace-nowrap text-xs">
            {([["all", `À venir & direct (${matches.length})`], ["live", `🔴 En direct (${live.length})`], ["vip", "👑 VIP & 💎"], ["exact", "🎯 Scores les plus probables"], ["coupon", "🎟 Coupon"], ["history", `📜 Historique (${history.length})`]] as const).map(([k, l]) => (
              <Button variant="ghost" size="sm" key={k} aria-pressed={filter === k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1.5 ${filter === k ? "btn-gold" : "bg-muted text-muted-foreground"}`}>{l}</Button>
            ))}
            {q.isFetching && <span className="ml-auto self-center text-muted-foreground">Sync…</span>}
          </div>
        </div>

        <h2 className="mt-6 font-display text-lg capitalize text-gold">{fmtDay(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</h2>
        {filter === "history" && history.length > 0 && <p className="mt-1 text-sm text-muted-foreground">Correspondances avec l’estimation recalculée : <b className="text-up">{hits}</b> / {matchesWithScores.length} · pas un bilan de pronostics archivés</p>}

        {featured && filter === "all" && (
          <section className="mt-4">
            <div className="mb-2 text-xs uppercase tracking-widest text-muted-foreground">{featured.state === "in" ? "🔴 Alerte direct — prédiction principale" : "⭐ Meilleure probabilité 1X2 du jour"}</div>
            <div className="mx-auto max-w-md"><MatchCard m={featured} /></div>
          </section>
        )}

        {filter === "coupon" && (
          <section className="mx-auto mt-6 max-w-lg p-5">
            <h3 className="text-center font-display text-xl text-gold-gradient">👑 Coupon du jour</h3>
            {coupon.length ? <>
              <ul className="mt-4 divide-y divide-border">{coupon.map(({ m, k }) => (
                <li key={m.id} className="py-2 text-sm"><div className="flex justify-between"><b>{m.home.name} – {m.away.name}</b><span className="font-mono text-gold">{pct(k.p)}</span></div>
                <div className="text-xs text-muted-foreground">{fmtTime(m.date)} GMT · {m.league} · {k.label} · score {m.prediction.exactScore.join("-")}</div></li>))}</ul>
              <p className="mt-3 text-center text-sm">Probabilité combinée estimée (indépendance supposée) : <b className="text-gold">{pct(couponProb)}</b></p>
            </> : <p className="mt-4 text-center text-sm text-muted-foreground">Aucun pick à 75 % ou plus pour l'instant.</p>}
          </section>
        )}
        {q.isLoading && <p className="mt-10 text-center text-muted-foreground">Chargement des matchs…</p>}
        {q.isError && <p role="alert" className="mt-10 text-center text-down">Chargement interrompu, nouvel essai automatique en cours.</p>}
        {q.data?.error && <p className="mt-10 text-center text-down">{q.data.error}</p>}
        {!q.isLoading && filter !== "coupon" && !shown.length && !q.data?.error && <p className="mt-10 text-center text-muted-foreground">Aucun match pour ce filtre.</p>}

        {byLeague.map(([league, ms]) => (
          <section key={league} className="mt-8">
            <h3 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wider"><span className="royal-rule w-10" />{league}<span className="text-muted-foreground">({ms.length})</span></h3>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{ms.map((m) => <MatchCard key={m.id} m={m} />)}</div>
          </section>
        ))}

        <footer className="mt-16 border-t pt-6 text-center text-xs text-muted-foreground">
          <p>Les pronostics sont des estimations statistiques, pas des garanties. Pariez de façon responsable (18+).</p>
          <p className="mt-2">VIP & support : <a href={WHATSAPP} className="text-gold">+226 74 82 33 24</a> · <span className="font-display tracking-widest text-gold">Engineered by STX</span></p>
        </footer>
      </div>
    </div>
  );
}
