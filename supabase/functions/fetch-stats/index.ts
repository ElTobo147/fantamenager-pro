import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const supabase = createClient(supabaseUrl, supabaseKey);

// fantacalcio.it player links look like
// /serie-a/squadre/<team-slug>/<player-slug>/<id>
const PLAYER_LINK_RE = /href="(https:\/\/www\.fantacalcio\.it)?\/serie-a\/squadre\/([a-z0-9-]+)\/([a-z0-9-]+)\/(\d+)"[^>]*>([\s\S]*?)<\/a>/gi;

const TEAM_SLUG_TO_NAME: Record<string, string> = {
  "atalanta": "Atalanta", "bologna": "Bologna", "cagliari": "Cagliari",
  "como": "Como", "fiorentina": "Fiorentina", "frosinone": "Frosinone",
  "genoa": "Genoa", "inter": "Inter", "juventus": "Juventus", "lazio": "Lazio",
  "lecce": "Lecce", "milan": "Milan", "monza": "Monza", "napoli": "Napoli",
  "parma": "Parma", "roma": "Roma", "sassuolo": "Sassuolo", "torino": "Torino",
  "udinese": "Udinese", "venezia": "Venezia",
};

interface PlayerLink { team: string; name: string; id: string; pos: number; }

function extractPlayerLinks(html: string): PlayerLink[] {
  const out: PlayerLink[] = [];
  PLAYER_LINK_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = PLAYER_LINK_RE.exec(html)) !== null) {
    const teamSlug = m[2];
    const team = TEAM_SLUG_TO_NAME[teamSlug];
    if (!team) continue;
    const name = m[5].replace(/<[^>]*>/g, "").trim();
    if (!name) continue;
    out.push({ team, name, id: m[4], pos: m.index });
  }
  return out;
}

function parseProbabiliFormazioni(html: string): { matchday: number | null; teams: Record<string, { titolari: string[]; panchina: string[] }> } {
  let matchday: number | null = null;
  const mdMatch = html.match(/Giornata\s+(\d+)/i);
  if (mdMatch) matchday = parseInt(mdMatch[1]);

  const teams: Record<string, { titolari: string[]; panchina: string[] }> = {};
  const links = extractPlayerLinks(html);
  if (links.length === 0) return { matchday, teams };

  const seen = new Map<string, string[]>();
  const key = (t: string, n: string) => `${t}|${n.toLowerCase()}`;
  const dupes = new Set<string>();
  for (const l of links) {
    const k = key(l.team, l.name);
    if (dupes.has(k)) continue;
    dupes.add(k);
    const arr = seen.get(l.team) ?? [];
    arr.push(l.name);
    seen.set(l.team, arr);
  }
  for (const [team, names] of seen) {
    if (names.length < 11) continue;
    teams[team] = {
      titolari: names.slice(0, 11),
      panchina: names.slice(11),
    };
  }
  return { matchday, teams };
}

function parseInjuries(html: string): Record<string, { nome: string; nota: string }[]> {
  const result: Record<string, { nome: string; nota: string }[]> = {};
  const sectionRe = /<(?:div|section|article)[^>]*id="team-\d+"[^>]*>/gi;
  const starts: number[] = [];
  let sm: RegExpExecArray | null;
  while ((sm = sectionRe.exec(html)) !== null) starts.push(sm.index);
  for (let i = 0; i < starts.length; i++) {
    const seg = html.slice(starts[i], i + 1 < starts.length ? starts[i + 1] : starts[i] + 20000);
    const nameMatch = seg.match(/<span class="team-name">([^<]+)<\/span>/);
    if (!nameMatch) continue;
    const squadra = nameMatch[1].trim();
    if (!TEAM_SLUG_TO_NAME[squadra.toLowerCase().replace(/\s+/g, "-")]) continue;
    const players: { nome: string; nota: string }[] = [];
    const itemRe = /<strong class="item-name">([^<]+)<\/strong>(?:[\s\S]*?<div class="item-description"><p>([\s\S]*?)<\/p><\/div>)?/g;
    let im: RegExpExecArray | null;
    while ((im = itemRe.exec(seg)) !== null) {
      const nome = im[1].trim();
      if (!nome) continue;
      const nota = (im[2] ?? "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
      players.push({ nome, nota });
    }
    if (players.length > 0) result[squadra] = players;
  }
  return result;
}

function parseStats(html: string): { nome: string; squadra: string; pv: number; mv: number; fm: number; gol: number; golSubiti: number; assist: number }[] {
  const out: { nome: string; squadra: string; pv: number; mv: number; fm: number; gol: number; golSubiti: number; assist: number }[] = [];
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  const cellRe = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
  let row: RegExpExecArray | null;
  while ((row = rowRe.exec(html)) !== null) {
    const rowHtml = row[1];
    if (!rowHtml.includes("/serie-a/squadre/")) continue;
    const cells: string[] = [];
    let cm: RegExpExecArray | null;
    cellRe.lastIndex = 0;
    while ((cm = cellRe.exec(rowHtml)) !== null) {
      cells.push(cm[1].replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim());
    }
    const linkMatch = rowHtml.match(/\/serie-a\/squadre\/([a-z0-9-]+)\/([a-z0-9-]+)\/\d+/i);
    if (!linkMatch) continue;
    const squadra = TEAM_SLUG_TO_NAME[linkMatch[1].toLowerCase()];
    if (!squadra) continue;
    const nameMatch = rowHtml.match(/\/serie-a\/squadre\/[a-z0-9-]+\/[a-z0-9-]+\/\d+"[^>]*>([\s\S]*?)<\/a>/i);
    const nome = nameMatch ? nameMatch[1].replace(/<[^>]*>/g, "").trim() : "";
    if (!nome) continue;
    // Columns on fantacalcio.it/statistiche-serie-a:
    // PV | MV | FM | Gol | GS | Rig("x / y", filtered out by the numeric regex) | RP | Ass | Amm | Esp
    const nums = cells.filter((c) => /^-?\d+([.,]\d+)?$/.test(c));
    const toNum = (s: string) => parseFloat(s.replace(",", ".")) || 0;
    const pv = toNum(nums[0] ?? "0");
    const mv = toNum(nums[1] ?? "0");
    const fm = toNum(nums[2] ?? "0");
    const gol = Math.round(toNum(nums[3] ?? "0"));
    const golSubiti = Math.round(toNum(nums[4] ?? "0"));
    const assist = Math.round(toNum(nums[6] ?? "0"));
    out.push({ nome, squadra, pv, mv, fm, gol, golSubiti, assist });
  }
  return out;
}

function parseCoaches(html: string): { squadra: string; allenatore: string; statuso: string }[] {
  const out: { squadra: string; allenatore: string; statuso: string }[] = [];
  const capRe = /<p class="c-gallery-item__caption"><b>([^<]+)<\/b>/g;
  let m: RegExpExecArray | null;
  while ((m = capRe.exec(html)) !== null) {
    const caption = m[1];
    const sep = caption.indexOf(" - ");
    if (sep === -1) continue;
    const teamName = caption.slice(0, sep).trim();
    const squadra = TEAM_SLUG_TO_NAME[teamName.toLowerCase()];
    if (!squadra) continue;
    const rest = caption.slice(sep + 3).trim();
    const statusMatch = rest.match(/\(([^)]+)\)\s*$/);
    const statuso = statusMatch ? statusMatch[1].trim().toLowerCase() : "confermato";
    const allenatore = (statusMatch ? rest.slice(0, statusMatch.index) : rest).trim();
    if (!allenatore) continue;
    out.push({ squadra, allenatore, statuso });
  }
  return out;
}

function parseEsonerati(html: string): { squadra: string; allenatore: string; statuso: string }[] {
  const out: { squadra: string; allenatore: string; statuso: string }[] = [];
  const capRe = /<p class="c-gallery-item__caption"><b>([^<]+)<\/b>/g;
  const seenTeams = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = capRe.exec(html)) !== null) {
    const caption = m[1].trim().toUpperCase();
    if (caption.includes('ANNO SCORSO') || caption.includes('CAMBI DI ALLENATORE')) continue;
    const matchOfficial = caption.match(/^([A-Z]+),?\s+.*UFFICIALE\s+([A-Z'\s]+?)\s+PER\s+IL\s+POST\s+([A-Z'\s]+)/);
    if (matchOfficial) {
      const squadra = TEAM_SLUG_TO_NAME[matchOfficial[1].toLowerCase()];
      if (squadra && !seenTeams.has(squadra)) {
        seenTeams.add(squadra);
        out.push({ squadra, allenatore: matchOfficial[2].trim(), statuso: 'nuovo' });
        continue;
      }
    }
    const matchNuovo = caption.match(/([A-Z'\s]+?)\s+NUOVO\s+ALLENATORE\s+DEL?L?['\s]*([A-Z]+)/);
    if (matchNuovo) {
      const squadra = TEAM_SLUG_TO_NAME[matchNuovo[2].toLowerCase()];
      if (squadra && !seenTeams.has(squadra)) {
        seenTeams.add(squadra);
        out.push({ squadra, allenatore: matchNuovo[1].trim(), statuso: 'nuovo' });
        continue;
      }
    }
  }
  return out;
}

// ESPN public JSON API for Serie A standings (WhoScored blocks server-side scraping)
const ESPN_STANDINGS_URL = "https://site.api.espn.com/apis/v2/sports/soccer/ita.1/standings";

const ESPN_TEAM_TO_NAME: Record<string, string> = {
  "inter": "Inter", "inter milan": "Inter", "internazionale": "Inter",
  "ac milan": "Milan", "milan": "Milan",
  "juventus": "Juventus",
  "as roma": "Roma", "roma": "Roma",
  "napoli": "Napoli", "ssc napoli": "Napoli",
  "lazio": "Lazio", "ss lazio": "Lazio",
  "atalanta": "Atalanta", "fiorentina": "Fiorentina", "bologna": "Bologna",
  "torino": "Torino", "udinese": "Udinese", "genoa": "Genoa",
  "cagliari": "Cagliari", "como": "Como", "lecce": "Lecce",
  "parma": "Parma", "parma calcio 1913": "Parma", "venezia": "Venezia",
  "monza": "Monza", "sassuolo": "Sassuolo", "empoli": "Empoli",
  "frosinone": "Frosinone",
};

interface EspnStandingRow {
  posizione: number; squadra: string; gare: number; vittorie: number; pareggi: number;
  sconfitte: number; gol_fatti: number; gol_subiti: number; punti: number;
  ultime5: string[];
}

function mapEspnForm(form: unknown): string[] {
  if (typeof form !== "string" || form.length === 0) return [];
  // ESPN form uses W/D/L (oldest -> newest); convert to V/N/S and keep last 5
  const mapped = form.toUpperCase().replace(/[^WDL]/g, "")
    .split("").map((c) => (c === "W" ? "V" : c === "D" ? "N" : "S"));
  return mapped.slice(-5);
}

async function fetchEspnStandings(): Promise<EspnStandingRow[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const resp = await fetch(ESPN_STANDINGS_URL, {
      signal: controller.signal,
      headers: {
        "Accept": "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept-Language": "it-IT,it;q=0.9,en;q=0.8",
      },
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status} for ESPN standings`);
    const json = await resp.json();
    // Real structure: children[0].standings.entries (children[0] = the season group).
    // Some variants nest one level deeper in children[0].children[*].standings.entries.
    const first = json?.children?.[0] ?? {};
    const directEntries: unknown[] = first?.standings?.entries ?? [];
    const nested: { standings?: { entries?: unknown[] } }[] = first?.children ?? [];
    const entries: unknown[] = directEntries.length > 0
      ? directEntries
      : nested.flatMap((g) => g?.standings?.entries ?? []);
    const out: EspnStandingRow[] = [];
    for (const raw of entries) {
      const entry = raw as {
        team?: { displayName?: string; form?: unknown };
        stats?: { name?: string; value?: number; displayValue?: string }[];
      };
      const squadra = ESPN_TEAM_TO_NAME[(entry.team?.displayName ?? "").toLowerCase().trim()];
      if (!squadra) continue;
      const stats = new Map<string, number>();
      for (const s of entry.stats ?? []) {
        if (!s.name) continue;
        const val = s.value ?? parseFloat(s.displayValue ?? "");
        if (!Number.isNaN(val)) stats.set(s.name, val);
      }
      const punti = stats.get("points");
      const gare = stats.get("gamesPlayed");
      if (punti === undefined || gare === undefined) continue;
      // ESPN standings JSON has no recent-form field: ultime5 stays empty (UI shows N/D)
      out.push({
        squadra,
        posizione: Math.round(stats.get("rank") ?? 0),
        gare: Math.round(gare),
        vittorie: Math.round(stats.get("wins") ?? 0),
        pareggi: Math.round(stats.get("ties") ?? 0),
        sconfitte: Math.round(stats.get("losses") ?? 0),
        gol_fatti: Math.round(stats.get("pointsFor") ?? 0),
        gol_subiti: Math.round(stats.get("pointsAgainst") ?? 0),
        punti: Math.round(punti),
        ultime5: mapEspnForm((entry.team as { form?: unknown } | undefined)?.form),
      });
    }
    // Dedupe (overall + splits) keeping the first occurrence per squadra
    const seen = new Set<string>();
    return out.filter((r) => (seen.has(r.squadra) ? false : (seen.add(r.squadra), true)));
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchEspnScoreboardForm(): Promise<Map<string, string[]>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    // ESPN no longer accepts YYYYMMDD-YYYYMMDD ranges (HTTP 400): request by
    // month (YYYYMM) instead — current month plus the previous one covers the
    // 45-day lookback window.
    const now = new Date();
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const months = [
      `${prev.getFullYear()}${String(prev.getMonth() + 1).padStart(2, "0")}`,
      `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`,
    ];
    const seenEvents = new Set<string>();
    type EspnCompetitor = { homeAway?: string; team?: { displayName?: string }; winner?: boolean; isWinner?: boolean; form?: string };
    type EspnEvent = { id?: string; date?: string; status?: { type?: { completed?: boolean } }; competitions?: { competitors?: EspnCompetitor[] }[] };
    const allEvents: EspnEvent[] = [];
    for (const month of months) {
      const scoreboardUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/ita.1/scoreboard?dates=${month}&limit=200`;
      const resp = await fetch(scoreboardUrl, {
        signal: controller.signal,
        headers: {
          "Accept": "application/json",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept-Language": "it-IT,it;q=0.9,en;q=0.8",
        },
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status} for ESPN scoreboard (${month})`);
      const json = await resp.json();
      for (const ev of (json?.events ?? []) as EspnEvent[]) {
        if (ev.id && seenEvents.has(ev.id)) continue;
        if (ev.id) seenEvents.add(ev.id);
        allEvents.push(ev);
      }
    }
    // Completed matches only, sorted oldest -> newest
    const completedEvents = allEvents.filter((ev) => ev.status?.type?.completed === true);
    const completed = completedEvents
      .map((ev) => {
        const competitors = ev.competitions?.[0]?.competitors ?? [];
        return {
          date: ev.date ?? "",
          home: competitors.find((c) => c.homeAway === "home"),
          away: competitors.find((c) => c.homeAway === "away"),
        };
      })
      .filter((m) => m.home?.team?.displayName && m.away?.team?.displayName)
      .sort((a, b) => a.date.localeCompare(b.date));
    const form = new Map<string, string[]>();
    const push = (squadra: string | undefined, result: "V" | "N" | "S") => {
      if (!squadra) return;
      const name = ESPN_TEAM_TO_NAME[squadra.toLowerCase().trim()];
      if (!name) return;
      const arr = form.get(name) ?? [];
      arr.push(result);
      form.set(name, arr);
    };
    for (const m of completed) {
      // ESPN uses `winner` on competitors (older payloads: `isWinner`); neither set = draw
      const homeWinner = m.home?.winner === true || m.home?.isWinner === true;
      const awayWinner = m.away?.winner === true || m.away?.isWinner === true;
      const homeRes: "V" | "N" | "S" = homeWinner ? "V" : awayWinner ? "S" : "N";
      const awayRes: "V" | "N" | "S" = awayWinner ? "V" : homeWinner ? "S" : "N";
      push(m.home?.team?.displayName, homeRes);
      push(m.away?.team?.displayName, awayRes);
    }
    // Fallback: scoreboard competitors also carry the last-5 form string (e.g. "WDWWD")
    const toItalian = (s: string): ("V" | "N" | "S")[] =>
      s.toUpperCase().replace(/[^WDL]/g, "").split("").map((c) => (c === "W" ? "V" : c === "D" ? "N" : "S"));
    for (const ev of completedEvents) {
      const competitors = ev.competitions?.[0]?.competitors ?? [];
      for (const c of competitors) {
        if (!c.form) continue;
        const name = ESPN_TEAM_TO_NAME[(c.team?.displayName ?? "").toLowerCase().trim()];
        if (!name || (form.get(name)?.length ?? 0) >= 5) continue;
        form.set(name, toItalian(c.form).slice(-5));
      }
    }
    // Keep only the last 5 per squadra
    for (const [name, results] of form) {
      form.set(name, results.slice(-5));
    }
    return form;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchWithTimeout(url: string, timeoutMs = 20000): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "it-IT,it;q=0.9,en;q=0.8",
      },
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${url}`);
    return await resp.text();
  } finally {
    clearTimeout(timeout);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const url = new URL(req.url);
    const force = url.searchParams.get("force") === "true";
    const sources = url.searchParams.get("sources")?.split(",") || ["all"];
    const matchdayParam = url.searchParams.get("matchday");
    const matchday = matchdayParam ? parseInt(matchdayParam) : null;

    const results: Record<string, { status: string; count?: number; error?: string }> = {};
    const data: {
      formations?: { matchday: number; squadra: string; titolari: string[]; panchina: string[] }[];
      injuries?: { matchday: number; squadra: string; players: { nome: string; nota?: string }[] }[];
      stats?: { nome: string; squadra: string; gol: number; assist: number; fm: number; mv: number; pv: number }[];
      coaches?: { squadra: string; allenatore: string; statuso: string }[];
      standings?: { posizione: number; squadra: string; gare: number; vittorie: number; pareggi: number; sconfitte: number; gol_fatti: number; gol_subiti: number; punti: number; ultime5: string[] }[];
    } = {};

    // Check last sync time from the database (unless forced)
    if (!force) {
      const { data: lastSync } = await supabase
        .from("data_sync_log")
        .select("fetched_at")
        .order("fetched_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (lastSync) {
        const age = Date.now() - new Date(lastSync.fetched_at).getTime();
        if (age < 6 * 60 * 60 * 1000) {
          return new Response(
            JSON.stringify({ message: "Data synced recently. Use ?force=true to override.", lastSync: lastSync.fetched_at }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } },
          );
        }
      }
    }

    const shouldFetch = (s: string) => sources.includes("all") || sources.includes(s);
    let currentMatchday = matchday;

    // Load data source URLs from the database
    const { data: sourceRows } = await supabase
      .from("data_sources")
      .select("source_key, label, url, parser_type, enabled")
      .order("created_at", { ascending: true });
    const sourceMap = new Map<string, { url: string; parser_type: string }>();
    for (const r of sourceRows ?? []) {
      if (!r.enabled) continue;
      sourceMap.set(r.source_key, { url: r.url, parser_type: r.parser_type });
    }
    const getSourceUrl = (key: string): string | null => {
      const entry = sourceMap.get(key);
      return entry ? entry.url : null;
    };

    // 1. Probabili formazioni
    if (shouldFetch("formazioni")) {
      try {
        const srcUrl = getSourceUrl("formazioni");
        if (!srcUrl) throw new Error("Nessun URL configurato per 'formazioni'");
        const html = await fetchWithTimeout(srcUrl);
        const { matchday: md, teams } = parseProbabiliFormazioni(html);
        const mdToUse = matchday ?? md ?? 0;
        if (mdToUse != null) currentMatchday = mdToUse;
        const formations: typeof data.formations = [];
        let count = 0;
        for (const [squadra, fdata] of Object.entries(teams)) {
          formations.push({ matchday: mdToUse, squadra, titolari: fdata.titolari, panchina: fdata.panchina });
          count++;
        }
        data.formations = formations;
        results.formazioni = { status: "ok", count };
        await supabase.from("data_sync_log").insert({ source: "fantacalcio_formazioni", status: `ok:${count}` });
      } catch (e) {
        results.formazioni = { status: "error", error: (e as Error).message };
        await supabase.from("data_sync_log").insert({ source: "fantacalcio_formazioni", status: `error:${(e as Error).message}` });
      }
    }

    // 2. Infortunati
    if (shouldFetch("infortunati")) {
      try {
        const srcUrl = getSourceUrl("infortunati");
        if (!srcUrl) throw new Error("Nessun URL configurato per 'infortunati'");
        const html = await fetchWithTimeout(srcUrl);
        const parsed = parseInjuries(html);
        const injuries: typeof data.injuries = [];
        let count = 0;
        for (const [squadra, players] of Object.entries(parsed)) {
          injuries.push({ matchday: currentMatchday ?? 0, squadra, players });
          count++;
        }
        data.injuries = injuries;
        results.infortunati = { status: "ok", count };
        await supabase.from("data_sync_log").insert({ source: "fantacalcio_infortunati", status: `ok:${count}` });
      } catch (e) {
        results.infortunati = { status: "error", error: (e as Error).message };
        await supabase.from("data_sync_log").insert({ source: "fantacalcio_infortunati", status: `error:${(e as Error).message}` });
      }
    }

    // 3. Statistiche
    if (shouldFetch("stats")) {
      try {
        const srcUrl = getSourceUrl("stats");
        if (!srcUrl) throw new Error("Nessun URL configurato per 'stats'");
        const html = await fetchWithTimeout(srcUrl);
        const parsed = parseStats(html);
        const stats = parsed.map((p) => ({ nome: p.nome, squadra: p.squadra, gol: p.gol, assist: p.assist, fm: p.fm, mv: p.mv, pv: p.pv }));
        data.stats = stats;
        results.stats = { status: "ok", count: stats.length };
        await supabase.from("data_sync_log").insert({ source: "fantacalcio_stats", status: `ok:${stats.length}` });
      } catch (e) {
        results.stats = { status: "error", error: (e as Error).message };
        await supabase.from("data_sync_log").insert({ source: "fantacalcio_stats", status: `error:${(e as Error).message}` });
      }
    }

    // 4. Allenatori
    if (shouldFetch("allenatori")) {
      try {
        const srcUrl = getSourceUrl("allenatori");
        if (!srcUrl) throw new Error("Nessun URL configurato per 'allenatori'");
        const html = await fetchWithTimeout(srcUrl, 25000);
        const parsed = parseCoaches(html);
        data.coaches = parsed;
        results.allenatori = { status: "ok", count: parsed.length };
        await supabase.from("data_sync_log").insert({ source: "sky_allenatori", status: `ok:${parsed.length}` });
      } catch (e) {
        results.allenatori = { status: "error", error: (e as Error).message };
        await supabase.from("data_sync_log").insert({ source: "sky_allenatori", status: `error:${(e as Error).message}` });
      }
    }

    // 5. Allenatori esonerati
    if (shouldFetch("esonerati")) {
      try {
        const srcUrl = getSourceUrl("esonerati");
        if (!srcUrl) throw new Error("Nessun URL configurato per 'esonerati'");
        const html = await fetchWithTimeout(srcUrl, 25000);
        const parsed = parseEsonerati(html);
        // Merge: override coaches with "nuovo" status
        if (data.coaches) {
          for (const c of parsed) {
            if (c.statuso === "nuovo") {
              const idx = data.coaches.findIndex((x) => x.squadra === c.squadra);
              if (idx >= 0) data.coaches[idx] = c;
              else data.coaches.push(c);
            }
          }
        }
        results.esonerati = { status: "ok", count: parsed.length };
        await supabase.from("data_sync_log").insert({ source: "sky_esonerati", status: `ok:${parsed.length}` });
      } catch (e) {
        results.esonerati = { status: "error", error: (e as Error).message };
        await supabase.from("data_sync_log").insert({ source: "sky_esonerati", status: `error:${(e as Error).message}` });
      }
    }

    // 6. Classifica (ESPN public JSON API — WhoScored blocks server-side requests)
    if (shouldFetch("classifica")) {
      try {
        const parsed = await fetchEspnStandings();
        if (parsed.length === 0) throw new Error("Nessuna squadra riconosciuta dalla classifica ESPN");
        // Enrich with real last-5 results from the ESPN scoreboard (last 45 days)
        try {
          const formMap = await fetchEspnScoreboardForm();
          if (formMap.size === 0) throw new Error("scoreboard: nessuna forma ricavata");
          for (const row of parsed) {
            const f = formMap.get(row.squadra);
            if (f && f.length > 0) row.ultime5 = f;
          }
        } catch (formErr) {
          results.classifica = { status: "ok", count: parsed.length, error: `ultime5: ${(formErr as Error).message}` };
        }
        // Preserve the enriched rows (with ultime5) as the upsert payload: never
        // replace them with raw standings. When the scoreboard failed and some
        // rows still have no form, keep the values already stored in the DB so
        // the upsert does not wipe the ultime5 column with empty arrays.
        const rowsWithoutForm = parsed.filter((r) => r.ultime5.length === 0);
        if (rowsWithoutForm.length > 0) {
          const { data: storedRows } = await supabase.from("standings").select("squadra, ultime5");
          const storedForm = new Map<string, unknown[]>((storedRows ?? []).map((s) => [s.squadra, s.ultime5 as unknown[]]));
          for (const row of rowsWithoutForm) {
            const prev = storedForm.get(row.squadra);
            if (Array.isArray(prev) && prev.length > 0) row.ultime5 = prev as string[];
          }
        }
        data.standings = parsed;
        if (!results.classifica?.error) results.classifica = { status: "ok", count: parsed.length };
        await supabase.from("data_sync_log").insert({ source: "espn_classifica", status: `ok:${parsed.length}` });
      } catch (e) {
        results.classifica = { status: "error", error: (e as Error).message };
        await supabase.from("data_sync_log").insert({ source: "espn_classifica", status: `error:${(e as Error).message}` });
      }
    }

    // Persist parsed data to Supabase tables so the client can read them.
    // Batch upserts to avoid edge function timeouts with hundreds of rows.
    // Wrapped in try/catch so a DB error doesn't mask the fetched data.
    const persistErrors: string[] = [];
    try {
      if (data.formations && data.formations.length > 0) {
        // Delete stale rows from previous matchdays so only one row per squadra survives.
        const formationMatchdays = [...new Set(data.formations.map((f) => f.matchday))];
        const delForm = await supabase
          .from("team_formations")
          .delete()
          .not("matchday", "in", `(${formationMatchdays.join(",")})`);
        if (delForm.error) persistErrors.push(`formations cleanup: ${delForm.error.message}`);
        const res = await supabase.from("team_formations").upsert(data.formations, { onConflict: "matchday,squadra" });
        if (res.error) persistErrors.push(`formations: ${res.error.message}`);
      }
      if (data.injuries && data.injuries.length > 0) {
        const injuryMatchdays = [...new Set(data.injuries.map((i) => i.matchday))];
        const delInj = await supabase
          .from("team_injuries")
          .delete()
          .not("matchday", "in", `(${injuryMatchdays.join(",")})`);
        if (delInj.error) persistErrors.push(`injuries cleanup: ${delInj.error.message}`);
        const res = await supabase.from("team_injuries").upsert(data.injuries, { onConflict: "matchday,squadra" });
        if (res.error) persistErrors.push(`injuries: ${res.error.message}`);
      }
      if (data.stats && data.stats.length > 0) {
        const res = await supabase.from("player_stats").upsert(data.stats, { onConflict: "nome,squadra" });
        if (res.error) persistErrors.push(`stats: ${res.error.message}`);
      }
      if (data.coaches && data.coaches.length > 0) {
        const res = await supabase.from("coaches").upsert(data.coaches, { onConflict: "squadra" });
        if (res.error) persistErrors.push(`coaches: ${res.error.message}`);
      }
      if (data.standings && data.standings.length > 0) {
        const res = await supabase.from("standings").upsert(data.standings, { onConflict: "squadra" });
        if (res.error) persistErrors.push(`standings: ${res.error.message}`);
      }
    } catch (persistErr) {
      persistErrors.push(`unexpected: ${(persistErr as Error).message}`);
    }
    if (persistErrors.length > 0) {
      results.persist = { status: "error", error: persistErrors.join("; ") };
    }

    return new Response(
      JSON.stringify({ message: "Sync completed", results, data }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: (err as Error).message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
