import { createServerFn } from "@tanstack/react-start";
import { competitionName, isExcludedCompetition } from "./competitions";
import { z } from "zod";
import { americanToProb, predict, type Prediction } from "./predict";
import { mergeSnapshots, type SnapshotRow } from "./snapshots";
import type { Json } from "@/integrations/supabase/types";

export type Team = { name: string; short: string; logo: string | null; color: string | null; record: string | null; score: string | null };
export type Match = {
  id: string;
  date: string; // ISO UTC
  league: string;
  leagueId?: string | null;
  leagueLogo?: string | null;
  oddsProvider?: string | null;
  observedPre?: boolean;
  state: "pre" | "in" | "post";
  clock: string;
  statusText: string;
  home: Team;
  away: Team;
  venue: string | null;
  hasOdds: boolean;
  odds: { home: number | null; draw: number | null; away: number | null; homeOpen: number | null; awayOpen: number | null } | null; // decimal
  movement: { home: number; away: number } | null; // implied prob change open->close
  prediction: Prediction;
};

function ymd(d: Date) {
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapEvent(e: any): Match | null {
  const c = e.competitions?.[0];
  if (!c || !Array.isArray(c.competitors) || c.competitors.length < 2) return null;
  if (isExcludedCompetition(e.uid ?? c.uid, e.season?.slug, e.league?.slug)) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const h = c.competitors.find((x: any) => x.homeAway === "home") ?? c.competitors[0];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const a = c.competitors.find((x: any) => x.homeAway === "away") ?? c.competitors[1];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const team = (t: any): Team => ({
    name: t.team?.displayName ?? "?",
    short: t.team?.abbreviation ?? "",
    logo: t.team?.logo ?? null,
    color: /^[0-9a-f]{6}$/i.test(t.team?.color ?? "") ? `#${t.team.color}` : null,
    record: t.records?.[0]?.summary ?? null,
    score: t.score ?? null,
  });
  const o = c.odds?.[0];
  const ml = o?.moneyline;
  const hp = americanToProb(ml?.home?.close?.odds);
  const ap = americanToProb(ml?.away?.close?.odds);
  const dp = americanToProb(ml?.draw?.close?.odds);
  const hpo = americanToProb(ml?.home?.open?.odds);
  const apo = americanToProb(ml?.away?.open?.odds);
  const movement = hp && ap && hpo && apo ? { home: hp - hpo, away: ap - apo } : null;
  const dec = (x: unknown) => { const p = americanToProb(x as string); return p ? Math.round((1 / p) * 100) / 100 : null; };
  const odds = hp && ap ? { home: dec(ml?.home?.close?.odds), draw: dec(ml?.draw?.close?.odds), away: dec(ml?.away?.close?.odds), homeOpen: dec(ml?.home?.open?.odds), awayOpen: dec(ml?.away?.open?.odds) } : null;
  const home = team(h), away = team(a);
  return {
    id: String(e.id),
    date: e.date,
    league: competitionName(e.uid ?? c.uid),
    leagueId: String(e.uid ?? c.uid ?? "").match(/~l:(\d+)/)?.[1] ?? null,
    state: e.status?.type?.state ?? "pre",
    clock: e.status?.displayClock ?? "",
    statusText: e.status?.type?.shortDetail ?? "",
    home, away,
    venue: c.venue?.fullName ?? c.venue?.displayName ?? e.venue?.displayName ?? null,
    hasOdds: !!(hp && ap),
    oddsProvider: o?.provider?.name ?? null,
    odds,
    movement,
    prediction: predict({ homeProb: hp, awayProb: ap, drawProb: dp, total: o?.overUnder ?? null, homeRecord: home.record, awayRecord: away.record }),
  };
}

export const getMatches = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(d))
  .handler(async ({ data }) => {
    const day = new Date(data.date + "T00:00:00Z");
    const prev = new Date(day.getTime() - 86400000);
    const urls = [prev, day].map((d) => `https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=${ymd(d)}&limit=1000`);
    const results = await Promise.allSettled(urls.map((u) => fetch(u, { headers: { "Accept": "application/json", "User-Agent": "STXScoreMaster/1.0" }, signal: AbortSignal.timeout(12000) }).then((r) => (r.ok ? r.json() : Promise.reject(r.status)))));
    const seen = new Set<string>();
    const matches: Match[] = [];
    let failures = 0;
    for (const r of results) {
      if (r.status !== "fulfilled") { console.warn("ESPN scoreboard unavailable", r.reason instanceof Error ? r.reason.message : r.reason); failures++; continue; }
      for (const e of r.value.events ?? []) {
        const m = mapEvent(e);
        if (!m || seen.has(m.id)) continue;
        const today = new Date().toISOString().slice(0, 10);
        // Keep matches still in progress after midnight on today's view so they never vanish.
        if (m.date.slice(0, 10) !== data.date && !(m.state === "in" && data.date === today)) continue;
        seen.add(m.id);
        matches.push(m);
      }
    }
    matches.sort((x, y) => x.date.localeCompare(y.date));
    // The catalogue provides official logos keyed by league ID, not season slug.
    try {
      const response = await fetch("https://site.api.espn.com/apis/site/v2/leagues/dropdown?lang=en&region=us&sport=soccer", { headers: { "Accept": "application/json", "User-Agent": "STXScoreMaster/1.0" }, signal: AbortSignal.timeout(5000) });
      if (response.ok) {
        const catalogue = await response.json() as { leagues?: { id: string; logos?: { href: string; rel?: string[] }[] }[] };
        const logos = new Map((catalogue.leagues ?? []).map(l => [l.id, l.logos?.find(x => x.rel?.includes("dark"))?.href ?? l.logos?.[0]?.href]));
        for (const m of matches) {
          const url = m.leagueId ? logos.get(m.leagueId) : null;
          m.leagueLogo = url?.startsWith("https://a.espncdn.com/") ? url : null;
        }
      }
    } catch { /* Logos must never prevent match data from rendering. */ }
    // Shared freeze stored in the database: identical for every visitor.
    let stored = matches;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const ids = matches.map(m => m.id);
      if (ids.length) {
        const { data: rows, error } = await supabaseAdmin.from("prediction_snapshots").select("*").in("match_id", ids);
        if (error) throw error;
        const merged = mergeSnapshots(matches, (rows ?? []) as unknown as SnapshotRow[]);
        stored = merged.matches;
        if (merged.writes.length) {
          const { error: writeError } = await supabaseAdmin.from("prediction_snapshots").upsert(merged.writes.map(w => ({ ...w, prediction: w.prediction as unknown as Json, updated_at: new Date().toISOString() })));
          if (writeError) console.warn("Snapshot write failed", writeError.message);
        }
      }
    } catch (e) { console.warn("Snapshot storage unavailable", e instanceof Error ? e.message : e); }
    return { matches: stored, error: failures === results.length ? "Source indisponible, nouvel essai automatique…" : failures ? "Couverture partielle : une source est momentanément indisponible." : null, updatedAt: new Date().toISOString() };
  });
