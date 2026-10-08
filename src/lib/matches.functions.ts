import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { americanToProb, predict, type Prediction } from "./predict";

export type Team = { name: string; short: string; logo: string | null; record: string | null; score: string | null };
export type Match = {
  id: string;
  date: string; // ISO UTC
  league: string;
  state: "pre" | "in" | "post";
  clock: string;
  statusText: string;
  home: Team;
  away: Team;
  venue: string | null;
  hasOdds: boolean;
  movement: { home: number; away: number } | null; // implied prob change open->close
  prediction: Prediction;
};

function ymd(d: Date) {
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

const FR: [RegExp, string][] = [
  [/english-premier-league/, "Angleterre · Premier League"], [/english-league-championship/, "Angleterre · Championship"],
  [/english-league-one/, "Angleterre · League One"], [/english-league-two/, "Angleterre · League Two"],
  [/spanish-laliga-2|segunda/, "Espagne · LaLiga 2"], [/spanish-laliga|laliga/, "Espagne · LaLiga"],
  [/italian-serie-a/, "Italie · Serie A"], [/italian-serie-b/, "Italie · Serie B"],
  [/german-bundesliga-2|2-bundesliga/, "Allemagne · 2. Bundesliga"], [/german-bundesliga/, "Allemagne · Bundesliga"],
  [/french-ligue-1/, "France · Ligue 1"], [/french-ligue-2/, "France · Ligue 2"],
  [/dutch-eredivisie/, "Pays-Bas · Eredivisie"], [/portuguese/, "Portugal · Liga Portugal"], [/turkish/, "Turquie · Süper Lig"],
  [/belgian/, "Belgique · Pro League"], [/scottish/, "Écosse · Premiership"], [/saudi/, "Arabie saoudite · Saudi Pro League"],
  [/uefa-champions-league/, "UEFA · Ligue des champions"], [/uefa-europa-conference/, "UEFA · Ligue Conférence"], [/uefa-europa-league/, "UEFA · Ligue Europa"],
  [/uefa-nations/, "UEFA · Ligue des nations"], [/world-cup-qualifying-uefa|wc-qualifying-uefa/, "Éliminatoires Coupe du monde · Europe"],
  [/world-cup-qualifying-caf|wc-qualifying-caf/, "Éliminatoires Coupe du monde · Afrique"], [/world-cup-qualifying/, "Éliminatoires Coupe du monde"],
  [/africa-cup|african-nations/, "CAF · Coupe d'Afrique des nations"], [/caf-champions/, "CAF · Ligue des champions"],
  [/friendly|friendlies/, "Matchs amicaux internationaux"], [/mls|major-league-soccer/, "États-Unis · MLS"],
  [/brazil|brasileir/, "Brésil · Série A"], [/argentin/, "Argentine · Liga Profesional"], [/mexican|liga-mx/, "Mexique · Liga MX"],
  [/copa-libertadores/, "CONMEBOL · Copa Libertadores"], [/copa-sudamericana/, "CONMEBOL · Copa Sudamericana"],
];
function prettySlug(slug?: string) {
  if (!slug) return "Football";
  for (const [r, n] of FR) if (r.test(slug)) return n;
  return slug.replace(/^\d{4}(-\d{2,4})?-/, "").split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapEvent(e: any): Match | null {
  const c = e.competitions?.[0];
  if (!c) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const h = c.competitors.find((x: any) => x.homeAway === "home") ?? c.competitors[0];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const a = c.competitors.find((x: any) => x.homeAway === "away") ?? c.competitors[1];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const team = (t: any): Team => ({
    name: t.team?.displayName ?? "?",
    short: t.team?.abbreviation ?? "",
    logo: t.team?.logo ?? null,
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
  const home = team(h), away = team(a);
  return {
    id: String(e.id),
    date: e.date,
    league: prettySlug(e.season?.slug),
    state: e.status?.type?.state ?? "pre",
    clock: e.status?.displayClock ?? "",
    statusText: e.status?.type?.shortDetail ?? "",
    home, away,
    venue: c.venue?.fullName ?? null,
    hasOdds: !!(hp && ap),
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
    const results = await Promise.allSettled(urls.map((u) => fetch(u).then((r) => (r.ok ? r.json() : Promise.reject(r.status)))));
    const seen = new Set<string>();
    const matches: Match[] = [];
    let failures = 0;
    for (const r of results) {
      if (r.status !== "fulfilled") { failures++; continue; }
      for (const e of r.value.events ?? []) {
        const m = mapEvent(e);
        if (!m || seen.has(m.id)) continue;
        if (m.date.slice(0, 10) !== data.date) continue; // UTC day (Ouagadougou time)
        seen.add(m.id);
        matches.push(m);
      }
    }
    matches.sort((x, y) => x.date.localeCompare(y.date));
    return { matches, error: failures === results.length ? "Source indisponible, nouvel essai automatique…" : null, updatedAt: new Date().toISOString() };
  });
