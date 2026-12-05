import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { getMatches, type Match } from "@/lib/matches.functions";

import { Button } from "@/components/ui/button";
import { parseMinute, projectLive, type Prediction } from "@/lib/predict";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ArrowUpRight, BellRing, BookOpen, ShieldCheck, Trophy, Diamond, Crown, LockKeyhole, Radar, RefreshCw, WifiOff } from "lucide-react";
import { rankMatches, comebackWatch, masterclassSelections } from "@/lib/match-insights";
import { isFeedFresh, pollingDelay, scanMatches } from "@/lib/match-monitor";
import { simulate } from "@/lib/simulate";
import { useMatchMonitor } from "@/hooks/use-match-monitor";
const FootballScene = lazy(() => import("@/components/FootballScene"));

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "STX ScoreMaster — Pronostics & Scores Exacts du jour" },
      { name: "description", content: "Radar football avant-match et direct : sélections probabilistes, scores exacts, suivi automatique et logos officiels." },
      { property: "og:title", content: "STX ScoreMaster — Pronostics & Scores Exacts" },
      { property: "og:description", content: "Matchs du jour classés par probabilité, radar avant-match et projections en direct avec contrôle de fraîcheur." },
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
type Locked = Record<string, { p: Prediction; at: string; locked: boolean; observedPre?: boolean }>;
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
        if (m.state === "pre" && !cur?.locked) {
          if (!cur || JSON.stringify(cur.p) !== JSON.stringify(m.prediction)) { next[m.id] = { p: m.prediction, at: m.date, locked: false, observedPre: true }; changed = true; }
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
  return useMemo(() => raw.map((m) => {
    const saved = store[m.id];
    if (m.state === "pre" || m.observedPre !== undefined) return m; // shared database freeze wins
    return saved ? { ...m, prediction: saved.p, observedPre: !!saved.observedPre } : m;
  }), [raw, store]);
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

function LeagueBadge({ m }: { m: Match }) {
  const [error, setError] = useState(false);
  return <div className="flex min-w-0 items-center gap-2">
    <span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted/70">{m.leagueLogo && !error ? <img src={m.leagueLogo} alt={`Logo ${m.league}`} className="size-7 object-contain" loading="lazy" onError={() => setError(true)} /> : <Trophy className="size-4 text-diamond" />}</span>
    <span className="min-w-0 text-xs font-semibold text-diamond">{m.league}</span>
  </div>;
}

function ScoreMatrix({ lh, la, best, home, away }: { lh: number; la: number; best: [number, number]; home: string; away: string }) {
  const f = (k: number, l: number) => { let x = Math.exp(-l); for (let i = 1; i <= k; i++) x *= l / i; return x; };
  const cells = [0, 1, 2, 3, 4, 5].map(i => [0, 1, 2, 3, 4, 5].map(j => f(i, lh) * f(j, la)));
  const max = Math.max(...cells.flat());
  return <div><h3 className="font-display font-semibold text-gold">Matrice des scores</h3><p className="text-xs text-muted-foreground">{home} ↓ · {away} → · même calcul que le score estimé</p><div className="mt-2 grid grid-cols-[auto_repeat(6,minmax(0,1fr))] gap-1 text-center font-mono text-[10px]"><span />{[0,1,2,3,4,5].map(j => <span key={j} className="text-muted-foreground">{j}</span>)}{cells.map((row, i) => [<span key={`h${i}`} className="self-center text-muted-foreground">{i}</span>, ...row.map((p, j) => <span key={`${i}-${j}`} title={`${i}-${j}`} className={`rounded py-1.5 ${best[0] === i && best[1] === j ? "ring-2 ring-diamond" : ""}`} style={{ background: `color-mix(in oklab, var(--gold) ${Math.round((p / max) * 85)}%, transparent)` }}>{(p * 100).toFixed(1)}</span>)])}</div></div>;
}

function MatchCard({ m, rank }: { m: Match; rank: number }) {
  const p = m.prediction;
  const [open, setOpen] = useState(false);
  const live = m.state === "in";
  const watch = comebackWatch(m);
  const pickLabel = p.pick === "1" ? m.home.name : p.pick === "2" ? m.away.name : "Match nul";
  const lockedLabel = m.state === "pre" ? "Score exact estimé" : m.observedPre ? "Avant-match verrouillé" : "Estimation initiale figée";
  return <>
    <article className="match-sheet relative isolate flex flex-col overflow-hidden p-4" data-tier={p.tier} data-confidence={p.confidence}>
      <div aria-hidden className="match-backdrop">{[m.home, m.away].map((t, i) => <span key={i} style={{ backgroundColor: t.color ?? undefined }}>{t.logo && <img src={t.logo} alt="" loading="lazy" />}</span>)}</div>
      <header className="flex items-start justify-between gap-2"><LeagueBadge m={m} /><span className="flex shrink-0 items-center gap-2"><Confidence p={p.confidence} /><span className="font-mono text-xs text-muted-foreground">#{rank.toString().padStart(2, "0")}</span></span></header>
      <div className="mt-3 flex items-center justify-between border-b border-border pb-3 text-xs text-muted-foreground">
        <span>{fmtDay(m.date.slice(0, 10), { day: "numeric", month: "long" })} · {fmtTime(m.date)} GMT</span>
        <span className={live ? "flex items-center gap-1 font-bold text-live" : "text-gold"}>{live && <span className="live-dot size-2 rounded-full bg-live" />}{live ? `${m.clock} · Direct` : m.state === "post" ? "Terminé" : p.tier === "diamond" ? "💎 Sélection" : p.tier === "vip" ? "👑 VIP" : "À venir"}</span>
      </div>
      <div className="mt-5 grid grid-cols-[1fr_108px_1fr] items-start gap-2">
        {[m.home, m.away].map((team, i) => <div key={i} className={`flex min-w-0 flex-col items-center gap-2 text-center ${i === 1 ? "col-start-3 row-start-1" : ""}`}><div className="grid size-16 place-items-center rounded-full border border-diamond/30 bg-muted/40"><Logo src={team.logo} name={team.name} /></div><span className="min-h-10 text-sm font-semibold leading-5">{team.name}</span></div>)}
        <div className="col-start-2 row-start-1 text-center"><span className="text-[10px] text-muted-foreground">{live ? "Score actuel" : m.state === "post" ? "Score final" : "Coup d’envoi"}</span><div className="mt-2 font-display text-3xl font-bold">{m.state === "pre" ? fmtTime(m.date) : `${m.home.score ?? "–"} – ${m.away.score ?? "–"}`}</div><span className="text-[10px] text-muted-foreground">{m.state === "pre" ? "UTC+0" : "Résultat observé"}</span></div>
      </div>
      <div className="score-jewel relative mt-3 flex items-center justify-between">
        <div><div className="flex items-center gap-1 text-xs text-muted-foreground">{m.state !== "pre" && <LockKeyhole className="size-3" />}{lockedLabel}</div><div className="mt-1 flex items-baseline gap-2"><b className="font-display text-4xl text-gold">{p.exactScore[0]} – {p.exactScore[1]}</b><span className="font-mono text-xs text-gold">{pct(p.exactScoreProb)}</span></div></div>
        <div className="flex flex-col items-center gap-2"><Crown className="size-5 text-gold" /><Diamond className={`size-7 ${p.tier === "diamond" ? "text-diamond" : "text-gold/60"}`} /></div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-sm"><span className="min-w-0 text-muted-foreground">Choix 1X2<br /><b className="text-foreground">{pickLabel}</b></span><b className="font-mono text-xl text-gold">{pct(p.confidence)}</b></div>
      <div className="mt-3 flex h-1.5 overflow-hidden rounded-full bg-muted"><div className="bg-gold" style={{ width: pct(p.pHome) }} /><div className="bg-muted-foreground" style={{ width: pct(p.pDraw) }} /><div className="bg-diamond" style={{ width: pct(p.pAway) }} /></div>
      <div className="mt-1 flex justify-between font-mono text-[11px] text-muted-foreground"><span>1 {pct(p.pHome)}</span><span>X {pct(p.pDraw)}</span><span>2 {pct(p.pAway)}</span></div>
      <div className="mt-3 divide-y divide-border rounded-md border border-border font-mono text-[11px]">{([["1X2", `1 ${pct(p.pHome)} · N ${pct(p.pDraw)} · 2 ${pct(p.pAway)}`], ["Total 2,5", `Plus ${pct(p.over25)} · Moins ${pct(1 - p.over25)}`], ["Les deux marquent", `Oui ${pct(p.btts)} · Non ${pct(1 - p.btts)}`], ["Double chance", `1N ${pct(p.pHome + p.pDraw)} · 12 ${pct(p.pHome + p.pAway)} · N2 ${pct(p.pDraw + p.pAway)}`]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-2 px-2 py-1.5"><span className="text-muted-foreground">{k}</span><span className="text-right">{v}</span></div>)}</div>
      {m.state === "post" && m.home.score !== null && m.away.score !== null && <div className={`mt-2 rounded-md px-2 py-1 text-center text-xs font-bold ${Number(m.home.score) === p.exactScore[0] && Number(m.away.score) === p.exactScore[1] ? "bg-gold/20 text-gold" : "bg-muted text-muted-foreground"}`}>Score final réel : {m.home.score} – {m.away.score} {Number(m.home.score) === p.exactScore[0] && Number(m.away.score) === p.exactScore[1] ? "· 💎 Score exact trouvé" : ""}</div>}
      <div className="mt-4 space-y-2">{p.picks.slice(0, 2).map(k => <div key={k.label} className="flex justify-between gap-2 text-xs"><span>{k.label}</span><b className="shrink-0 font-mono text-diamond">{pct(k.p)}</b></div>)}</div>
      {live && <div className="mt-3 border-t border-live/30 pt-3"><div className="flex items-center justify-between text-xs"><span className="flex items-center gap-1 text-live"><span className="live-dot size-2 rounded-full bg-live" />Projection finale</span><b className="font-mono text-gold">{projectLive(p, Number(m.home.score ?? 0), Number(m.away.score ?? 0), parseMinute(m.clock, m.statusText)).finalScore.join(" – ")}</b></div><p className="mt-1 text-[11px] text-muted-foreground">Estimation distincte · détail dans Direct</p></div>}
      {watch && <div className="live-watch mt-3 border-l-2 border-gold bg-gold/10 p-2 text-xs"><b className="flex items-center gap-1 text-gold"><BellRing className="size-3" />Favori mené · retour possible</b><span className="text-muted-foreground">Victoire projetée {pct(watch.win)} · aucune garantie</span></div>}
      <Button variant="ghost" onClick={() => setOpen(true)} className="mt-4 w-full justify-between border-t border-border px-0 text-diamond">Fiche du match <ArrowUpRight className="size-4" /></Button>
    </article>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="match-detail max-h-[90dvh] w-[calc(100%-24px)] max-w-2xl overflow-y-auto rounded-lg p-5 sm:p-6">
        <DialogHeader className="pr-6"><LeagueBadge m={m} /><DialogTitle className="pt-3 font-display text-2xl leading-tight">{m.home.name} – {m.away.name}</DialogTitle><DialogDescription>{fmtDay(m.date.slice(0, 10), { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · {fmtTime(m.date)} GMT{m.venue && ` · ${m.venue}`}</DialogDescription></DialogHeader>
        <Tabs defaultValue={live ? "live" : "prediction"}>
          <TabsList className="grid w-full grid-cols-3"><TabsTrigger value="prediction">Pronostics</TabsTrigger><TabsTrigger value="market">Cotes</TabsTrigger><TabsTrigger value="live" disabled={!live}>Direct</TabsTrigger></TabsList>
          <TabsContent value="prediction" className="space-y-4 pt-3">
            {open && <SimulationBlock p={p} />}
            <div className="flex items-center justify-between border-b border-gold/30 pb-4"><div><div className="text-xs text-muted-foreground">{lockedLabel}</div><b className="font-display text-5xl text-gold">{p.exactScore[0]} – {p.exactScore[1]}</b></div><div className="text-right"><Diamond className="ml-auto size-7 text-diamond" /><b className="font-mono text-gold">{pct(p.exactScoreProb)}</b><p className="text-xs text-muted-foreground">Probabilité du score</p></div></div>
            <div className="grid grid-cols-3 gap-2"><Stat k="Domicile · 1" v={pct(p.pHome)} /><Stat k="Match nul · X" v={pct(p.pDraw)} /><Stat k="Extérieur · 2" v={pct(p.pAway)} /></div>
            <h3 className="font-display font-semibold text-gold">Tous les paris retenus</h3><div className="divide-y divide-border">{p.picks.map(k => <div key={k.label} className="flex justify-between gap-3 py-2 text-sm"><span>{k.label}</span><b className="font-mono text-diamond">{pct(k.p)}</b></div>)}</div>
            <h3 className="font-display font-semibold text-gold">Autres scores possibles</h3><div className="grid grid-cols-3 gap-2">{p.cover.map(c => <Stat key={c.score.join()} k={`${c.score[0]} – ${c.score[1]}`} v={pct(c.p)} />)}</div>
            <ScoreMatrix lh={p.lambdaHome} la={p.lambdaAway} best={p.exactScore} home={m.home.short || m.home.name} away={m.away.short || m.away.name} />
            <div className="grid grid-cols-2 gap-2"><Stat k="Buts attendus domicile" v={p.lambdaHome.toFixed(2)} /><Stat k="Buts attendus extérieur" v={p.lambdaAway.toFixed(2)} /><Stat k="Plus de 2,5 buts" v={pct(p.over25)} /><Stat k="Les deux marquent" v={pct(p.btts)} /></div>
            <div className="border-l-2 border-diamond pl-3 text-xs text-muted-foreground"><b className="text-foreground">Corners, cartons, fautes, touches et 6 mètres</b><p className="mt-1">Non affichés : la source gratuite ne fournit pas les tendances de ces statistiques pour les deux équipes. Aucun chiffre n’est inventé.</p></div>
            <p className="text-xs leading-relaxed text-muted-foreground">Modèle statistique de Poisson, alimenté par les cotes disponibles ou les bilans des équipes. Pronostic enregistré dans la base du site et figé au coup d’envoi pour tous les visiteurs. Pas de certitude, ni de simulation ou de vote d’IA indépendant exécuté. {m.state !== "pre" && !m.observedPre && "Ce match a été vu pour la première fois après le coup d’envoi : cette estimation n’est pas un pronostic d’avant-match archivé."}</p>
          </TabsContent>
          <TabsContent value="market" className="space-y-4 pt-3">
            <div><h3 className="font-display text-lg text-gold">Cotes du marché 1X2</h3><p className="mt-1 text-xs text-muted-foreground">Source : ESPN{m.oddsProvider ? ` · ${m.oddsProvider}` : ""}. Dernières cotes transmises, pas nécessairement des cotes en direct.</p></div>
            <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs text-muted-foreground"><tr><th className="py-2">Issue</th><th>Ouverture</th><th>Dernière</th><th>Écart</th></tr></thead><tbody className="divide-y divide-border">{[{ label: "1 · Domicile", first: m.odds?.homeOpen, last: m.odds?.home }, { label: "X · Nul", first: null, last: m.odds?.draw }, { label: "2 · Extérieur", first: m.odds?.awayOpen, last: m.odds?.away }].map(o => <tr key={o.label}><td className="py-3">{o.label}</td><td className="font-mono">{o.first?.toFixed(2) ?? "–"}</td><td className="font-mono text-gold">{o.last?.toFixed(2) ?? "–"}</td><td className="font-mono">{o.first && o.last ? <span className={o.last >= o.first ? "text-up" : "text-down"}>{o.last > o.first ? "+" : ""}{(o.last - o.first).toFixed(2)}</span> : "–"}</td></tr>)}</tbody></table></div>
            {m.movement && <div className="border-y border-border py-3 text-sm"><h4 className="mb-2 font-semibold">Variation de probabilité implicite</h4><div className="flex justify-between"><span>Domicile</span><Move v={m.movement.home} /></div><div className="flex justify-between"><span>Extérieur</span><Move v={m.movement.away} /></div><p className="mt-2 text-xs text-muted-foreground">Écart en points de pourcentage ; ne mesure pas les mises.</p></div>}
            <div className="border-l-2 border-diamond pl-3"><h4 className="font-semibold">Flux d’argent / liquidité</h4><p className="mt-1 text-sm text-muted-foreground">Indisponibles : la source ne fournit ni montants misés, ni volumes échangés. Une baisse de cote ne prouve pas un afflux d’argent ou une manipulation.</p></div>
            {!m.hasOdds && <p className="text-sm text-muted-foreground">Aucune cote exploitable disponible pour ce match. Estimation indicative.</p>}
            <p className="text-xs text-muted-foreground">Vérifiez la cote et la disponibilité sur 1xbet avant toute mise. Aucun accès à son catalogue n’est connecté.</p>
          </TabsContent>
          <TabsContent value="live">{live && <><LiveSection m={m} /><p className="mt-3 text-xs text-muted-foreground">Projection selon le score et le temps restant, distincte de l’estimation figée. Les cartons, tirs et changements tactiques ne sont pas intégrés. Les alertes signalent une possibilité, pas un retournement imminent garanti.</p></>}</TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  </>;
}

type Leg = { m: Match; label: string; p: number; odd: number; real: boolean };
const realOdd = (m: Match, label: string) => (label.includes("(1)") ? m.odds?.home : label.includes("(2)") ? m.odds?.away : label.includes("(X)") ? m.odds?.draw : null) ?? null;
// Each coupon keeps, per match, the riskiest pick still above its probability floor,
// so odds are worth playing; legs with a payout under 1.15 are skipped.
function buildCoupons(ms: Match[]) {
  const make = (name: string, min: number, target: number, max: number) => {
    const legs: Leg[] = ms.flatMap((m) => {
      const k = [...m.prediction.picks].filter((x) => x.p >= min).sort((x, y) => x.p - y.p)[0];
      if (!k) return [];
      const r = realOdd(m, k.label);
      const odd = r ?? 1 / k.p;
      return odd >= 1.15 ? [{ m, label: k.label, p: k.p, odd, real: !!r }] : [];
    }).sort((x, y) => y.p - x.p);
    const out: Leg[] = []; let odd = 1, prob = 1;
    for (const l of legs) { if (out.length >= max) break; out.push(l); odd *= l.odd; prob *= l.p; if (odd >= target) break; }
    return { name, legs: out, odd, prob };
  };
  return [make("🛡 Sélection prudente", 0.8, 2, 4), make("⚖️ Coupon équilibré", 0.7, 5, 6), make("💎 Grosse cote", 0.6, 20, 10)];
}

function Confidence({ p }: { p: number }) {
  const [label, cls] = p >= 0.7 ? ["Élevé", "btn-gold"] : p >= 0.55 ? ["Moyen", "bg-diamond/20 text-diamond"] : ["À surveiller", "bg-muted text-muted-foreground"];
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${cls}`}>{label}</span>;
}

function Stat({ k, v }: { k: string; v: string }) {
  return <div className="rounded-lg bg-muted/50 p-2"><div className="text-muted-foreground">{k}</div><div className="font-mono font-bold">{v}</div></div>;
}

function Index() {
  const [today, setToday] = useState(todayUTC);
  const [date, setDate] = useState(today);
  const [filter, setFilter] = useState<"all" | "live" | "vip" | "exact" | "coupon" | "history" | "guide" | "radar" | "centre">("all");
  const [radarMode, setRadarMode] = useState<"all" | "pre" | "in">("all");
  const { now, online } = useMatchMonitor();
  useEffect(() => { const t = setInterval(() => { const next = todayUTC(); setToday(previous => { if (previous !== next) setDate(selected => selected === previous ? next : selected); return next; }); }, 60000); return () => clearInterval(t); }, []);

  const q = useQuery({
    queryKey: ["matches", date],
    queryFn: () => getMatches({ data: { date } }),
    refetchInterval: (query) => date < today ? 120000 : pollingDelay(!!query.state.data?.matches.some((m) => m.state === "in"), query.state.fetchFailureCount),
    refetchOnReconnect: "always",
    refetchOnWindowFocus: "always",
    staleTime: 10000,
    placeholderData: (prev) => prev,
    structuralSharing: true,
    retry: 5,
    retryDelay: (n) => Math.min(1000 * 2 ** n, 15000),
  });

  const all = useLockedPredictions(q.data?.matches ?? EMPTY);
  const history = all.filter((m) => m.state === "post");
  const matches = all.filter((m) => m.state !== "post");
  const live = matches.filter((m) => m.state === "in");
  const matchesWithScores = history.filter(m => m.observedPre && m.home.score !== null && m.away.score !== null);
  const hits = matchesWithScores.filter((m) => m.home.score !== null && m.away.score !== null && Number(m.home.score) === m.prediction.exactScore[0] && Number(m.away.score) === m.prediction.exactScore[1]).length;
  const upcoming = matches.filter((m) => m.state === "pre");
  const masterclass = useMemo(() => masterclassSelections(all), [all]);
  const coupons = useMemo(() => buildCoupons(upcoming), [upcoming]);
  const shown = filter === "history" ? history : filter === "exact" ? masterclass.map(s => s.match) : filter === "coupon" || filter === "radar" || filter === "guide" || filter === "centre" ? [] : matches.filter((m) => filter === "all" || (filter === "live" ? m.state === "in" : m.prediction.tier !== "standard"));
  const [search, setSearch] = useState("");
  const [league, setLeague] = useState("");
  const leagues = useMemo(() => { const c = new Map<string, { n: number; logo: string | null | undefined }>(); for (const m of shown) c.set(m.league, { n: (c.get(m.league)?.n ?? 0) + 1, logo: m.leagueLogo }); return [...c.entries()].sort((a, b) => b[1].n - a[1].n); }, [shown]);
  const needle = search.trim().toLowerCase();
  const visible = shown.filter(m => (!league || m.league === league) && (!needle || `${m.home.name} ${m.away.name} ${m.league}`.toLowerCase().includes(needle)));
  const ranked = useMemo(() => filter === "exact" ? visible : rankMatches(visible), [visible, filter]);
  const alerts = live.flatMap(m => { const signal = comebackWatch(m); return signal ? [{ m, signal }] : []; });
  const fresh = isFeedFresh(q.data?.updatedAt, now, online, q.isError || !!q.data?.error);
  const signals = useMemo(() => scanMatches(all, fresh, radarMode), [all, fresh, radarMode]);
  const age = q.data?.updatedAt && now ? Math.max(0, Math.floor((now - Date.parse(q.data.updatedAt)) / 1000)) : null;
  const days = Array.from({ length: 10 }, (_, i) => addDays(today, i - 2));

  return (
    <div className="relative min-h-screen">

      <div className="relative mx-auto max-w-6xl px-4 pb-16">
        <div className="top-menu sticky top-0 z-20 -mx-4 px-4 py-3">
          <div className="mb-2 flex items-center justify-between"><div className="font-display text-xl font-extrabold tracking-[0.3em] text-gold-gradient">STX<span className="ml-2 text-[10px] tracking-widest text-muted-foreground">SCOREMASTER</span></div><a href={WHATSAPP} target="_blank" rel="noreferrer" className="btn-royal rounded-full px-3 py-1.5 text-xs font-bold">👑 VIP</a></div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {days.map((d) => (
              <Button variant="ghost" key={d} onClick={() => setDate(d)} aria-pressed={d === date} className={`h-auto flex-col gap-0 shrink-0 rounded-lg border px-3 py-2 text-center ${d === date ? "btn-gold border-transparent" : "card-lux"}`}>
                <div className="text-[10px] uppercase">{d === today ? "Aujourd'hui" : fmtDay(d, { weekday: "short" })}</div>
                <div className="font-mono text-sm font-bold">{fmtDay(d, { day: "2-digit", month: "short" })}</div>
              </Button>
            ))}
          </div>
          <div className="mt-2 flex gap-2 overflow-x-auto whitespace-nowrap text-xs">
            {([["centre", "◆ Centre"], ["all", `À venir & direct (${matches.length})`], ["vip", "👑 VIP & 💎"], ["exact", "💎 Masterclass"], ["live", `🔴 En direct (${live.length})`], ["radar", "◎ Radar"], ["coupon", "🎟 Coupon"], ["history", `📜 Historique (${history.length})`], ["guide", "Consignes"]] as const).map(([k, l]) => (
              <Button variant="ghost" size="sm" key={k} aria-pressed={filter === k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1.5 ${filter === k ? "btn-gold" : "bg-muted text-muted-foreground"}`}>{l}</Button>
            ))}
            {q.isFetching && <span className="ml-auto self-center text-muted-foreground">Sync…</span>}
          </div>
        </div>

        <section className="pb-5 pt-1 text-center">
          <div className="luxury-stage"><ClientOnly fallback={<div className="football-scene grid place-items-center font-display text-5xl text-gold">♛ STX</div>}><Suspense fallback={<div className="football-scene grid place-items-center font-display text-5xl text-gold">♛ STX</div>}><FootballScene /></Suspense></ClientOnly></div>
          <h1 className="font-display text-3xl font-extrabold md:text-5xl"><span className="text-gold-gradient">STX ScoreMaster</span></h1>
          <div className="royal-rule mx-auto mt-3 w-40" /><p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground">Matchs réels · heure GMT (Ouagadougou)</p>
        </section>

        <section className="vip-panel mt-2 grid gap-4 rounded-2xl p-5 sm:grid-cols-[1fr_auto] sm:items-center" aria-label="Accès VIP">
          <div><p className="flex items-center gap-2 font-display text-xl font-bold text-gold"><Crown className="size-5" />Rejoins STX EMPIRE – Accès VIP 33 jours</p>
            <ul className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2"><li>💎 Sélections Masterclass du jour</li><li>🎟 Coupons sûr, équilibré et grosse cote</li><li>◎ Radar avant-match et direct</li><li>👑 Suivi WhatsApp personnalisé</li></ul></div>
          <div className="text-center"><div className="font-display text-3xl font-extrabold text-gold-gradient">22 000 FCFA</div><div className="text-xs text-muted-foreground">33 jours · WhatsApp / Orange Money</div><a href={WHATSAPP} target="_blank" rel="noreferrer" className="btn-gold mt-2 inline-block rounded-full px-5 py-2 text-sm font-bold">+226 74 82 33 24</a></div>
        </section>
        <div className="flex flex-wrap items-center justify-between gap-3 border-y border-border py-3 text-xs" role="status">
          <div className="flex items-center gap-2"><span className={`size-2 rounded-full ${fresh ? "bg-up" : "bg-gold"}`} />
            <span className={fresh ? "text-up" : "text-gold"}>{!online ? "Hors connexion" : q.isLoading ? "Connexion à ESPN…" : fresh ? "Suivi automatique actif" : "Radar en attente de données fiables"}</span>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">{age !== null && <span>Dernière lecture : {age < 60 ? `${age} s` : `${Math.floor(age / 60)} min`}</span>}
            <Button size="icon" variant="ghost" aria-label="Actualiser les matchs" title="Actualiser les matchs" disabled={!online || q.isFetching} onClick={() => { void q.refetch(); }}><RefreshCw className={`size-4 ${q.isFetching ? "animate-spin motion-reduce:animate-none" : ""}`} /></Button>
          </div>
        </div>

        <h2 className="mt-6 font-display text-lg capitalize text-gold">{fmtDay(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</h2>
        {filter === "history" && history.length > 0 && <p className="mt-1 text-sm text-muted-foreground">Bilan archivé des scores exacts : <b className="text-up">{hits}</b> / {matchesWithScores.length} · pronostics enregistrés avant le coup d’envoi</p>}

        {filter !== "guide" && <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>{filter === "radar" || filter === "exact" ? "Classement par probabilité du pari retenu" : "Classement par probabilité 1X2 décroissante"}</span><span>{q.data?.updatedAt ? `Consultation à ${fmtTime(q.data.updatedAt)} GMT` : ""}</span></div>}
        {filter === "exact" && <section className="mt-5" aria-label="Masterclass"><div className="flex items-center gap-3 border-b border-gold/40 pb-3"><Crown className="size-7 text-gold" /><h2 className="font-display text-2xl font-bold text-gold">Masterclass</h2><Diamond className="ml-auto size-6 text-diamond" /></div><p className="mt-3 text-xs leading-5 text-muted-foreground">Avant-match · tous les paris estimés à 70 % ou plus, avec cotes ESPN disponibles. Probabilité du score exact affichée séparément ; aucun pari sans risque.</p>{!fresh && <p className="mt-4 rounded-md border border-gold/40 bg-gold/10 px-3 py-2 text-xs text-gold">Mise à jour en cours : dernières sélections conservées.</p>}{masterclass.length === 0 ? <p className="py-8 text-sm text-muted-foreground">Aucune sélection admissible pour le moment.</p> : <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{masterclass.map((s, i) => <div key={s.match.id} className="min-w-0"><div className="mb-3 divide-y divide-border border-l-2 border-gold pl-3">{s.picks.map(k => <div key={k.label} className="flex justify-between gap-3 py-2 text-xs"><span>{k.label}</span><b className="shrink-0 font-mono text-gold">{pct(k.p)}</b></div>)}</div><MatchCard m={s.match} rank={i + 1} /></div>)}</div>}</section>}
        {alerts.length > 0 && (filter === "all" || filter === "live") && fresh && <aside aria-live="polite" className="mt-4 space-y-2">{alerts.map(({m, signal}) => <div key={`${m.id}-${m.home.score}-${m.away.score}`} className="live-watch flex gap-3 rounded-lg border border-gold/50 bg-gold/10 p-3 text-sm"><BellRing className="size-5 shrink-0 text-gold" /><div><b className="text-gold">{signal.team} est mené · {signal.minute}′</b><p className="mt-1 text-xs text-muted-foreground">Retour possible selon le modèle : victoire {pct(signal.win)}, nul ou victoire {pct(signal.avoidLoss)}. Ce n’est pas un conseil de mise.</p></div></div>)}</aside>}
        {filter === "radar" && <section className="mt-5" aria-label="Radar des sélections">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4"><h2 className="flex items-center gap-2 font-display text-2xl text-gold"><Radar className="size-6 text-diamond" />Radar des sélections</h2><div className="flex gap-1" role="group" aria-label="Période du radar">{([["all", "Tous"], ["pre", "Avant-match"], ["in", "Direct"]] as const).map(([mode, label]) => <Button key={mode} variant={radarMode === mode ? "default" : "ghost"} size="sm" aria-pressed={radarMode === mode} onClick={() => setRadarMode(mode)}>{label}</Button>)}</div></div>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">Probabilités estimées ≥ 70 % · cotes disponibles sur ESPN · aucun gain garanti. Les prix des paris BTTS, double chance et buts ne sont pas fournis. En direct, le pronostic doit avoir été enregistré avant le coup d’envoi.</p>
          {!fresh ? <div className="flex items-center gap-3 border-y border-border py-8 text-sm text-gold"><WifiOff className="size-5 shrink-0" />Sélections suspendues : données absentes, anciennes, partielles ou connexion interrompue.</div> : signals.length ? <div className="mt-5 grid items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3">{signals.slice(0, 18).map((signal, i) => <div key={signal.match.id} className="min-w-0"><div className="mb-2 flex items-start justify-between gap-2 border-l-2 border-gold pl-3 text-sm"><div className="min-w-0"><span className="text-[10px] uppercase text-muted-foreground">{signal.mode === "in" ? "Projection en direct" : "Avant-match"}</span><p className="font-semibold text-diamond">{signal.label}</p></div><b className="shrink-0 font-mono text-lg text-gold">{pct(signal.probability)}</b></div><MatchCard m={signal.match} rank={i + 1} /></div>)}</div> : <p className="py-10 text-center text-sm text-muted-foreground">Aucune sélection admissible pour cette période. Aucune mise n’est nécessaire.</p>}
          <p className="mt-5 text-xs leading-5 text-muted-foreground">Suivi actif lorsque cette page est ouverte : lecture toutes les 10 secondes en présence de matchs en direct, sinon 30 secondes. Reprise au retour sur la page ou après reconnexion. La source peut être retardée ; ce radar mesure des probabilités, pas une rentabilité vérifiée.</p>
        </section>}
        {filter === "centre" && <CommandCenter all={all} />}
        {filter === "guide" && <section className="mx-auto mt-6 max-w-3xl space-y-6">
          <h2 className="flex items-center gap-2 font-display text-2xl text-gold"><BookOpen />Consignes & maîtrise du risque</h2>
          {[ ["01 · Lire les probabilités", "Le pourcentage 1X2 concerne la victoire ou le nul, pas le score exact. Un score à 15 % peut ne pas se produire dans environ 85 % des cas selon le modèle. Les catégories VIP et diamant ne sont pas des garanties."], ["02 · Comparer les cotes", "La fiche du match distingue l’ouverture et la dernière cote reçue. Une cote juste calculée n’est pas une cote proposée par un bookmaker. Vérifiez toujours les prix et le match sur 1xbet ; sa disponibilité n’est pas vérifiée ici."], ["03 · Distinguer avant-match et direct", "L’estimation figée reste séparée des projections en direct. Le pronostic est enregistré dans la base du site et figé au coup d’envoi, identique pour tous les visiteurs ; un match découvert après le coup d’envoi n’a pas de version avant-match archivée. Les alertes sont probabilistes, sans garantie de retour au score."], ["04 · Protéger votre argent", "Vous pouvez toujours ne pas parier. Fixez un budget que vous acceptez de perdre, n’empruntez jamais pour miser et ne tentez pas de récupérer une perte en augmentant vos mises. Les combinés cumulent le risque : une seule sélection perdante fait perdre le coupon."], ["05 · Connaître les limites", "Les données peuvent être retardées ou incomplètes. Les volumes d’argent, le catalogue 1xbet, les 100 millions de simulations et le consensus de neuf IA ne sont pas connectés. Les projections ne tiennent pas compte des cartons, des tirs ou des changements tactiques." ] ].map(([title, text]) => <div key={title} className="border-b border-border pb-5"><h3 className="font-display text-lg font-semibold">{title}</h3><p className="mt-2 text-sm leading-7 text-muted-foreground">{text}</p></div>)}
          <p className="flex items-start gap-2 text-sm text-diamond"><ShieldCheck className="size-5 shrink-0" />Réservé aux adultes de 18 ans et plus. Si le jeu devient difficile à contrôler, arrêtez et sollicitez une aide locale spécialisée.</p>
        </section>}

        {filter === "coupon" && (
          <section className="mx-auto mt-6 grid max-w-5xl gap-5 md:grid-cols-3">
            {coupons.map((c) => (
              <div key={c.name} className="card-lux card-vip rounded-2xl p-4">
                <h3 className="text-center font-display text-lg text-gold-gradient">{c.name}</h3>
                {c.legs.length ? <>
                  <ul className="mt-3 divide-y divide-border">{c.legs.map(({ m, label, p, odd, real }) => (
                    <li key={m.id + label} className="py-2 text-xs"><div className="flex justify-between gap-2"><b className="text-sm">{m.home.name} – {m.away.name}</b><span className="font-mono text-gold">@{odd.toFixed(2)}</span></div>
                    <div className="text-muted-foreground">{fmtTime(m.date)} GMT · {m.league}</div><div>{label} · {pct(p)} {real ? "· cote réelle" : "· cote juste estimée"}</div></li>))}</ul>
                  <div className="mt-3 flex justify-between rounded-lg bg-royal/20 px-3 py-2 text-sm"><span>Cote totale <b className="font-mono text-gold">@{c.odd.toFixed(2)}</b></span><span>Chance <b className="font-mono">{pct(c.prob)}</b></span></div>
                </> : <p className="mt-3 text-center text-xs text-muted-foreground">Pas assez de sélections répondant aux critères aujourd’hui.</p>}
              </div>
            ))}
            <p className="text-center text-xs text-muted-foreground md:col-span-3">Cote réelle = cote du marché (1X2). Les autres paris affichent une cote juste (1 ÷ probabilité) : vérifiez la cote chez votre bookmaker.</p>
          </section>
        )}
        {q.isLoading && <p className="mt-10 text-center text-muted-foreground">Chargement des matchs…</p>}
        {q.isError && <p role="alert" className="mt-10 text-center text-down">Chargement interrompu, nouvel essai automatique en cours.</p>}
        {q.data?.error && <p className="mt-10 text-center text-down">{q.data.error}</p>}
        {!q.isLoading && filter !== "coupon" && filter !== "guide" && filter !== "radar" && !shown.length && !q.data?.error && <p className="mt-10 text-center text-muted-foreground">Aucun match pour ce filtre.</p>}

        {filter !== "guide" && filter !== "exact" && filter !== "coupon" && filter !== "radar" && <div className="mt-4 space-y-2"><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Équipe ou compétition…" aria-label="Rechercher une équipe ou une compétition" className="w-full rounded-md border border-gold/40 bg-card/60 px-3 py-2 text-sm outline-hidden focus:border-gold" /><div className="flex gap-2 overflow-x-auto pb-1"><button type="button" onClick={() => setLeague("")} className={`shrink-0 rounded-full border px-3 py-1 text-xs ${!league ? "btn-gold" : "border-gold/30 text-muted-foreground"}`}>Toutes · {shown.length}</button>{leagues.map(([name, v]) => <button type="button" key={name} onClick={() => setLeague(league === name ? "" : name)} className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${league === name ? "btn-gold" : "border-gold/30 text-muted-foreground"}`}>{v.logo && <img src={v.logo} alt="" className="size-4 object-contain" />}{name} · {v.n}</button>)}</div></div>}
        {filter !== "guide" && filter !== "exact" && <section className="mt-5 grid items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Matchs classés par probabilité">{ranked.map((m, i) => <MatchCard key={m.id} m={m} rank={i + 1} />)}</section>}

        <footer className="mt-16 border-t pt-6 text-center text-xs text-muted-foreground">
          <p>Les pronostics sont des estimations statistiques, pas des garanties. Pariez de façon responsable (18+).</p>
          <p className="mt-2">VIP & support : <a href={WHATSAPP} className="text-gold">+226 74 82 33 24</a> · <span className="font-display tracking-widest text-gold">Engineered by STX</span></p>
        </footer>
      </div>
    </div>
  );
}

function SimulationBlock({ p }: { p: Prediction }) {
  const sim = useMemo(() => simulate(p.lambdaHome, p.lambdaAway, p.exactScore), [p]);
  return <div className="score-jewel"><div className="flex items-center justify-between text-xs"><b className="text-gold">Simulation exécutée</b><span className="font-mono text-muted-foreground">{sim.runs.toLocaleString("fr-FR")} scénarios</span></div>
    <div className="mt-2 grid grid-cols-5 gap-1 text-center font-mono text-xs">{sim.top.map(t => <div key={t.score.join("-")} className="rounded bg-muted/50 py-1"><b className="text-gold">{t.score.join("-")}</b><div className="text-muted-foreground">{pct(t.p)}</div></div>)}</div>
    <p className="mt-2 text-[11px] text-muted-foreground">1 {pct(sim.pHome)} · N {pct(sim.pDraw)} · 2 {pct(sim.pAway)} · {sim.modalAgrees ? "✔ confirme le score estimé" : "⚠ diverge du score estimé : prudence"}. Calcul réel dans ton navigateur, reproductible, sans garantie.</p></div>;
}

function CommandCenter({ all }: { all: Match[] }) {
  const done = all.filter(m => m.state === "post" && m.observedPre && m.home.score !== null && m.away.score !== null);
  const res = (m: Match) => { const h = Number(m.home.score), a = Number(m.away.score); return h > a ? "1" : h === a ? "X" : "2"; };
  const exact = done.filter(m => Number(m.home.score) === m.prediction.exactScore[0] && Number(m.away.score) === m.prediction.exactScore[1]).length;
  const oneX2 = done.filter(m => res(m) === m.prediction.pick).length;
  const byLeague = [...done.reduce((acc, m) => { const v = acc.get(m.league) ?? { n: 0, ok: 0 }; v.n++; if (res(m) === m.prediction.pick) v.ok++; return acc.set(m.league, v); }, new Map<string, { n: number; ok: number }>())].sort((a, b) => b[1].n - a[1].n).slice(0, 8);
  const noOdds = all.filter(m => m.state !== "post" && !m.hasOdds).length;
  const uncertain = all.filter(m => m.state === "pre" && m.hasOdds && m.prediction.confidence < 0.42).slice(0, 6);
  const moves = all.filter(m => m.state === "pre" && m.movement && Math.max(Math.abs(m.movement.home), Math.abs(m.movement.away)) >= 0.05).slice(0, 6);
  const stat = (l: string, v: string | number) => <div className="card-lux rounded-lg p-3 text-center"><div className="font-display text-2xl font-bold text-gold">{v}</div><div className="text-[11px] text-muted-foreground">{l}</div></div>;
  return <section className="mt-5 space-y-5" aria-label="Centre de commandement">
    <h2 className="font-display text-2xl font-bold text-gold">Centre de commandement</h2>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{stat("À venir", all.filter(m => m.state === "pre").length)}{stat("En direct", all.filter(m => m.state === "in").length)}{stat("Terminés", all.filter(m => m.state === "post").length)}{stat("Sans cotes (données faibles)", noOdds)}</div>
    <div className="grid grid-cols-2 gap-2">{stat("Bonne issue 1X2 (archivés)", done.length ? `${oneX2}/${done.length}` : "–")}{stat("Scores exacts trouvés", done.length ? `${exact}/${done.length}` : "–")}</div>
    {byLeague.length > 0 && <div className="card-lux rounded-lg p-3"><h3 className="mb-2 text-sm font-bold text-gold">Performance par compétition (ce jour)</h3>{byLeague.map(([l, v]) => <div key={l} className="flex justify-between py-1 text-xs"><span className="min-w-0 truncate">{l}</span><b className="font-mono">{v.ok}/{v.n}</b></div>)}</div>}
    <div className="card-lux rounded-lg p-3"><h3 className="mb-2 text-sm font-bold text-gold">Mouvements de cotes importants (≥ 5 points)</h3>{moves.length ? moves.map(m => <div key={m.id} className="flex justify-between py-1 text-xs"><span className="min-w-0 truncate">{m.home.name} – {m.away.name}</span><b className="font-mono">{m.movement && (Math.abs(m.movement.home) >= Math.abs(m.movement.away) ? `${m.home.short} ${m.movement.home > 0 ? "+" : ""}${(m.movement.home * 100).toFixed(1)}` : `${m.away.short} ${m.movement.away > 0 ? "+" : ""}${(m.movement.away * 100).toFixed(1)}`)}</b></div>) : <p className="text-xs text-muted-foreground">Aucun mouvement marqué pour l’instant.</p>}</div>
    <div className="card-lux rounded-lg p-3"><h3 className="mb-2 text-sm font-bold text-gold">Matchs à éviter (forte incertitude)</h3>{uncertain.length ? uncertain.map(m => <div key={m.id} className="flex justify-between py-1 text-xs"><span className="min-w-0 truncate">{m.home.name} – {m.away.name}</span><b className="font-mono">{pct(m.prediction.confidence)}</b></div>) : <p className="text-xs text-muted-foreground">Aucun.</p>}</div>
    <p className="text-[11px] text-muted-foreground">Chiffres calculés à partir des pronostics archivés avant le coup d’envoi et des données ESPN du jour choisi.</p>
  </section>;
}
