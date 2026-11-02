import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { getMatches, type Match } from "@/lib/matches.functions";
import { liveMinute, livePredict } from "@/lib/predict";

import { Button } from "@/components/ui/button";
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

const WHATSAPP = "https://wa.me/22674823324";
const todayUTC = () => new Date().toISOString().slice(0, 10);
const addDays = (d: string, n: number) => new Date(new Date(d + "T00:00:00Z").getTime() + n * 86400000).toISOString().slice(0, 10);
const fmtDay = (d: string, opts: Intl.DateTimeFormatOptions) => new Date(d + "T12:00:00Z").toLocaleDateString("fr-FR", { timeZone: "UTC", ...opts });
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { timeZone: "UTC", hour: "2-digit", minute: "2-digit" });
const pct = (n: number) => `${Math.round(n * 100)}%`;

function Coin({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className="coin-3d">
      <defs>
        <radialGradient id="cg" cx="35%" cy="30%" r="75%"><stop offset="0" stopColor="var(--gold-light)" /><stop offset=".45" stopColor="var(--gold)" /><stop offset="1" stopColor="var(--gold-deep)" /></radialGradient>
        <linearGradient id="cr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--gold-light)" /><stop offset="1" stopColor="var(--gold-deep)" /></linearGradient>
      </defs>
      <circle cx="20" cy="20" r="19" fill="url(#cr)" />
      <circle cx="20" cy="20" r="15.5" fill="url(#cg)" stroke="var(--gold-deep)" strokeWidth=".8" />
      <path d="M13 24l2-8 5 4 5-4 2 8z" fill="var(--gold-deep)" opacity=".75" />
      <ellipse cx="14" cy="12" rx="5" ry="2.2" fill="var(--gold-light)" opacity=".7" transform="rotate(-30 14 12)" />
    </svg>
  );
}

function Gem({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 36" className="gem-3d">
      <defs>
        <linearGradient id="gm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--diamond-light)" /><stop offset=".5" stopColor="var(--diamond)" /><stop offset="1" stopColor="var(--diamond-deep)" /></linearGradient>
      </defs>
      <path d="M8 2h24l7 10L20 34 1 12z" fill="url(#gm)" />
      <path d="M1 12h38M8 2l5 10 7-10 7 10 5-10M13 12l7 22 7-22" fill="none" stroke="var(--diamond-light)" strokeWidth=".7" opacity=".85" />
      <path d="M13 12l7-10 7 10z" fill="var(--diamond-light)" opacity=".55" />
      <circle cx="11" cy="7" r="1.4" fill="var(--diamond-light)" className="sparkle" />
    </svg>
  );
}

function Particles() {
  const items = useMemo(() => Array.from({ length: 26 }, (_, i) => ({
    left: (i * 37 + (i % 5) * 7) % 100, delay: (i * 1.7) % 20, dur: 16 + (i % 7) * 3, size: 12 + (i % 4) * 5, diamond: i % 3 === 0, depth: i % 3,
  })), []);
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden" style={{ perspective: 700 }}>
      {items.map((p, i) => (
        <span key={i} className="particle" style={{ left: `${p.left}%`, animationDelay: `-${p.delay}s`, animationDuration: `${p.dur}s`, opacity: 1 - p.depth * 0.25, filter: p.depth === 2 ? "blur(1px)" : undefined }}>
          {p.diamond ? <Gem size={p.size * 1.3} /> : <Coin size={p.size} />}
        </span>
      ))}
    </div>
  );
}

function Logo({ src, name }: { src: string | null; name: string }) {
  const [err, setErr] = useState(false);
  return (
    <div className="logo-ring grid size-16 place-items-center rounded-full">
      {!src || err
        ? <span className="font-display text-sm text-gold">{name.slice(0, 2).toUpperCase()}</span>
        : <img src={src} alt={name} loading="lazy" onError={() => setErr(true)} className="size-11 object-contain drop-shadow-lg" />}
    </div>
  );
}

function Move({ v }: { v: number }) {
  if (Math.abs(v) < 0.005) return <span className="text-muted-foreground">=</span>;
  return <span className={v > 0 ? "text-up" : "text-down"}>{v > 0 ? "▲" : "▼"} {Math.abs(v * 100).toFixed(1)}</span>;
}

const fmtRecord = (r: string | null) => { const [w, l, d] = (r ?? "").split("-"); return w && l && d ? `${w}V ${d}N ${l}D` : null; };
const SOURCE = { odds: ["Cotes du marché", "text-up"], form: ["Forme des équipes", "text-gold"], base: ["Données limitées", "text-down"] } as const;
const TIER = { diamond: "💎 Diamant", vip: "👑 VIP", standard: "Standard" } as const;

function MatchCard({ m }: { m: Match }) {
  const p = m.prediction;
  const [open, setOpen] = useState(false);
  const tierClass = p.tier === "diamond" ? "card-diamond" : p.tier === "vip" ? "card-vip" : "";
  const live = m.state === "in";
  const gh = Number(m.home.score ?? 0), ga = Number(m.away.score ?? 0);
  const minute = live ? liveMinute(m.clock, m.statusText) : null;
  const proj = live && minute !== null ? livePredict(p.lambdaHome, p.lambdaAway, gh, ga, minute) : null;
  const pickKey = proj ? (proj.pHome >= proj.pDraw && proj.pHome >= proj.pAway ? "1" : proj.pAway >= proj.pDraw ? "2" : "X") : p.pick;
  const pickLabel = pickKey === "1" ? m.home.name : pickKey === "2" ? m.away.name : "Match nul";
  const hit = m.state === "post" && m.home.score !== null && m.away.score !== null && gh === p.exactScore[0] && ga === p.exactScore[1];
  const [srcLabel, srcClass] = SOURCE[m.source];
  const smart = m.movement && Math.max(m.movement.home, m.movement.away) >= 0.03 ? (m.movement.home > m.movement.away ? { team: m.home.name, v: m.movement.home } : { team: m.away.name, v: m.movement.away }) : null;
  return (
    <article className={`card-lux card-pattern ${tierClass} relative rounded-2xl p-4 pt-5`}>
      {p.tier !== "standard" && (
        <div className="absolute -top-4 left-1/2 -translate-x-1/2 text-2xl"><span className="crown-3d">{p.tier === "diamond" ? "💎" : "👑"}</span></div>
      )}
      <header className="flex items-center justify-between gap-2 text-[11px]">
        <span className="min-w-0 flex-1 truncate font-semibold uppercase tracking-wide text-muted-foreground">{m.league}</span>
        {live ? (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-live/20 px-2 py-0.5 font-mono font-bold text-live"><span className="live-dot size-2 rounded-full bg-live" />{m.clock || "Direct"}</span>
        ) : m.state === "post" ? (
          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-muted-foreground">Terminé</span>
        ) : (
          <span className="shrink-0 rounded-full bg-gold/15 px-2 py-0.5 font-mono font-bold text-gold">{fmtTime(m.date)} GMT</span>
        )}
      </header>
      <div className="mt-1 text-[11px] capitalize text-muted-foreground">{fmtDay(m.date.slice(0, 10), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>

      <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-start gap-2">
        <div className="flex flex-col items-center gap-1.5 text-center"><Logo src={m.home.logo} name={m.home.name} /><span className="line-clamp-2 text-sm font-semibold leading-tight">{m.home.name}</span>{fmtRecord(m.home.record) && <span className="font-mono text-[10px] text-muted-foreground">{fmtRecord(m.home.record)}</span>}</div>
        <div className="score-medallion min-w-[7.5rem] rounded-2xl px-3 py-2 text-center">
          <div className="text-[9px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Score exact</div>
          <div className="font-mono text-4xl font-extrabold leading-none text-gold-gradient">{p.exactScore[0]}<span className="mx-1 text-2xl">-</span>{p.exactScore[1]}</div>
          <div className="mt-1 font-mono text-[10px] text-muted-foreground">proba {pct(p.exactScoreProb)}</div>
          {p.pickScore.score.join() !== p.exactScore.join() && <div className="mt-1.5 border-t border-gold/20 pt-1 text-[10px] leading-tight text-muted-foreground">Si {p.pick === "X" ? "nul" : `victoire ${p.pick === "1" ? m.home.short || m.home.name : m.away.short || m.away.name}`}<br /><b className="font-mono text-xs text-gold">{p.pickScore.score[0]}-{p.pickScore.score[1]}</b> · {pct(p.pickScore.p)}</div>}
        </div>
        <div className="flex flex-col items-center gap-1.5 text-center"><Logo src={m.away.logo} name={m.away.name} /><span className="line-clamp-2 text-sm font-semibold leading-tight">{m.away.name}</span>{fmtRecord(m.away.record) && <span className="font-mono text-[10px] text-muted-foreground">{fmtRecord(m.away.record)}</span>}</div>
      </div>

      {m.state !== "pre" && (
        <div className={`mt-3 flex items-center justify-between rounded-xl px-3 py-2 text-xs ${live ? "bg-live/10" : hit ? "bg-up/10" : "bg-muted/50"}`}>
          <span>{live ? "Score actuel" : "Score final"} <b className={`font-mono text-sm ${live ? "text-live" : hit ? "text-up" : ""}`}>{gh} - {ga}</b>{hit && <b className="text-up"> ✓ exact</b>}</span>
          {proj && <span>Final projeté <b className="font-mono text-sm text-gold">{proj.exactScore[0]}-{proj.exactScore[1]}</b> <span className="text-muted-foreground">({pct(proj.exactScoreProb)})</span></span>}
        </div>
      )}

      <div className="mt-3 rounded-xl bg-muted/60 p-3">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="min-w-0 truncate">Pronostic <b className="text-gold">{pickLabel}</b></span>
          <span className="shrink-0 font-mono text-lg font-extrabold">{pct(proj ? Math.max(proj.pHome, proj.pDraw, proj.pAway) : p.confidence)}</span>
        </div>
        <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-background/60">
          <div className="bg-gold" style={{ width: pct(proj?.pHome ?? p.pHome) }} /><div className="bg-muted-foreground/50" style={{ width: pct(proj?.pDraw ?? p.pDraw) }} /><div className="bg-diamond" style={{ width: pct(proj?.pAway ?? p.pAway) }} />
        </div>
        <div className="mt-1 flex justify-between font-mono text-[11px] text-muted-foreground"><span>1 · {pct(proj?.pHome ?? p.pHome)}</span><span>X · {pct(proj?.pDraw ?? p.pDraw)}</span><span>2 · {pct(proj?.pAway ?? p.pAway)}</span></div>
      </div>

      {m.state !== "pre" && <div className="mt-3 text-[10px] uppercase tracking-widest text-muted-foreground">Pronostics d'avant-match</div>}
      <ul className="mt-2 space-y-1.5">
        {p.picks.slice(0, 3).map((k, i) => (
          <li key={k.label} className="text-xs">
            <div className="flex items-center justify-between"><span className={i === 0 ? "font-bold" : ""}>{i === 0 ? "👑 " : ""}{k.label}</span><span className="font-mono font-bold text-gold">{pct(k.p)}</span></div>
            <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-muted"><div className="h-full btn-gold" style={{ width: pct(k.p) }} /></div>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex flex-wrap items-center gap-1 text-[11px]">
        <span className="text-muted-foreground">Couverture</span>
        {(proj?.cover ?? p.cover).map((c, i) => <span key={c.score.join()} className={`rounded-md px-1.5 py-0.5 font-mono ${i === 0 ? "bg-gold/20 text-gold" : "bg-muted"}`}>{c.score[0]}-{c.score[1]} · {pct(c.p)}</span>)}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px]">
        <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">Base : <b className={srcClass}>{srcLabel}</b></span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">Niveau : <b className="text-foreground">{TIER[p.tier]}</b></span>
        {smart && <span className="rounded-full bg-diamond/15 px-2 py-0.5">💰 Argent du marché : <b>{smart.team}</b> <span className="text-up">+{(smart.v * 100).toFixed(1)} pts</span></span>}
      </div>

      <Button variant="ghost" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-2 w-full text-xs text-muted-foreground hover:text-gold">{open ? "Masquer l'analyse ▲" : "Voir l'analyse ▼"}</Button>
      {open && (
        <div className="grid grid-cols-2 gap-2 text-xs">
          <Stat k="Buts attendus" v={`${p.lambdaHome.toFixed(2)} – ${p.lambdaAway.toFixed(2)}`} />
          <Stat k="Proba score exact" v={pct(p.exactScoreProb)} />
          <Stat k="Plus de 1.5 buts" v={pct(p.over15)} />
          <Stat k="Plus de 2.5 buts" v={pct(p.over25)} />
          <Stat k="Les 2 marquent" v={pct(p.btts)} />
          <Stat k="Double chance 1X / X2" v={`${pct(p.pHome + p.pDraw)} / ${pct(p.pAway + p.pDraw)}`} />
          {m.movement && <div className="col-span-2 rounded-lg bg-muted/50 p-2"><div className="text-muted-foreground">Mouvement des cotes (ouverture → actuel)</div><div className="mt-1 flex justify-between font-mono">
            <span>{m.home.short} <Move v={m.movement.home} /></span><span>{m.away.short} <Move v={m.movement.away} /></span></div></div>}
          <div className="col-span-2 text-muted-foreground">Calcul exact de Poisson sur toutes les combinaisons de 0 à 40 buts par équipe{proj ? ", recalculé en direct selon la minute et le score" : ""}.</div>
          {m.source !== "odds" && <div className="col-span-2 text-down">Cotes indisponibles : estimation indicative.</div>}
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

  const all = q.data?.matches ?? [];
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
          <a href={WHATSAPP} target="_blank" rel="noreferrer" className="btn-gold rounded-full px-4 py-2 text-sm font-bold">👑 Accès VIP</a>
        </nav>

        <section className="py-4 text-center">
          <div className="hero-orbit mx-auto" aria-hidden>
            <span className="orbit-ring orbit-a" /><span className="orbit-ring orbit-b" /><span className="orbit-ring orbit-c" />
            <ClientOnly><Suspense fallback={<div className="football-scene" />}><FootballScene /></Suspense></ClientOnly>
          </div>
          <h1 className="font-display text-3xl font-extrabold md:text-5xl"><span className="text-gold-gradient">STX ScoreMaster</span></h1>
          <div className="ornament mx-auto mt-2" aria-hidden><span className="crown-3d text-base">👑</span></div>
          <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground">Matchs réels · heure GMT (Ouagadougou)</p>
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
              <Button variant="ghost" size="sm" key={k} aria-pressed={filter === k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1.5 ${filter === k ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{l}</Button>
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
            <h3 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wider"><span className="h-px w-6 bg-gold" />{league}<span className="text-muted-foreground">({ms.length})</span></h3>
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
