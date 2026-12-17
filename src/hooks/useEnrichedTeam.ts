import { useMemo } from 'react';
import type { Player, PlayerStatsData, Calendario } from '../types';
import { getPlayerStats } from '../data/stats';
import {
  getTitolarita, hasTitolaritaData,
  TITOLARE_VALUE, PANCHINA_VALUE, NOT_LISTED_VALUE, INJURED_VALUE,
} from '../data/titolarita';
import type {
  LiveStatsRow,
  LiveFormationRow,
  LiveInjuryRow,
} from '../hooks/useLiveData';

// Lowercase, strip accents, dots, apostrophes and any non-alphanumeric char,
// then collapse whitespace. Used for both player names and team names.
function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Remove trailing one-letter initials: "miranda j" -> "miranda".
function stripInitial(s: string): string {
  const tokens = s.split(' ').filter(Boolean);
  while (tokens.length > 1 && tokens[tokens.length - 1].length === 1) tokens.pop();
  return tokens.join(' ');
}

// Surname = last token after dropping trailing initials: "de bruyne" -> "bruyne".
function surnameOf(s: string): string {
  const tokens = stripInitial(s).split(' ').filter(Boolean);
  return tokens[tokens.length - 1] ?? s;
}

function namesMatch(a: string, b: string): boolean {
  const na = normalize(a);
  const nb = normalize(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const naStripped = stripInitial(na);
  const nbStripped = stripInitial(nb);
  if (naStripped === nbStripped) return true;
  const sa = surnameOf(na);
  const sb = surnameOf(nb);
  if (sa.length > 2 && sb.length > 2) {
    if (sa === sb) return true;
    if (sa.startsWith(sb) || sb.startsWith(sa)) return true;
  }
  return false;
}

/**
 * Build a lookup map from live stats rows, keyed by normalized "NOME|SQUADRA".
 * Also supports fuzzy surname match fallback.
 */
function buildStatsMap(stats: LiveStatsRow[]): Map<string, LiveStatsRow> {
  const map = new Map<string, LiveStatsRow>();
  for (const s of stats) {
    const key = `${normalize(s.nome)}|${normalize(s.squadra)}`;
    map.set(key, s);
  }
  return map;
}

/**
 * Find a live stat row for a roster player by exact name match, then fuzzy surname.
 */
function findLiveStat(
  statsMap: Map<string, LiveStatsRow>,
  nome: string,
  squadra: string,
): LiveStatsRow | null {
  const key = `${normalize(nome)}|${normalize(squadra)}`;
  const exact = statsMap.get(key);
  if (exact) return exact;

  const normSquadra = normalize(squadra);
  for (const [k, row] of statsMap) {
    const [statName, statTeam] = k.split('|');
    if (statTeam !== normSquadra) continue;
    if (namesMatch(statName, nome)) return row;
  }
  return null;
}

/**
 * Find the injury note (return time) for a player from live injury data.
 */
function findInjuryNote(
  injuries: LiveInjuryRow[],
  matchdayNum: number,
  nome: string,
  squadra: string,
): string | null {
  for (const inj of injuries) {
    if (inj.matchday !== matchdayNum && inj.matchday !== 0) continue;
    if (normalize(inj.squadra) !== normalize(squadra)) continue;
    for (const p of inj.players) {
      if (namesMatch(p.nome, nome) && p.nota && p.nota.trim()) return p.nota.trim();
    }
  }
  return null;
}

/**
 * Find titolarita for a player from live formation/injury data.
 * Returns the numeric multiplier (1.0, 0.5, 0.3, or 0).
 */
function findLiveTitolarita(
  formations: LiveFormationRow[],
  injuries: LiveInjuryRow[],
  matchdayNum: number,
  nome: string,
  squadra: string,
): number | null {
  const normSquadra = normalize(squadra);
const mdFormations = formations.filter((f) => f.matchday === matchdayNum && normalize(f.squadra) === normSquadra);
const mdInjuries = injuries.filter((f) => (f.matchday === matchdayNum || f.matchday === 0) && normalize(f.squadra) === normSquadra);

  // Check injuries first
  for (const inj of mdInjuries) {
    for (const p of inj.players) {
      if (namesMatch(p.nome, nome)) return INJURED_VALUE;
    }
  }

  // Check formations
  for (const f of mdFormations) {
    if (f.titolari.some((n) => namesMatch(n, nome))) return TITOLARE_VALUE;
    if (f.panchina.some((n) => namesMatch(n, nome))) return PANCHINA_VALUE;
    return NOT_LISTED_VALUE;
  }

  return null;
}

/**
 * Merge a roster player with live stats data.
 * Downloaded goals, assists, FantaMedia and appearances always override estimates.
 */
function mergeStats(base: PlayerStatsData, live: LiveStatsRow | null): PlayerStatsData {
  if (!live) return base;
  return {
    gol: live.gol,
    assist: live.assist,
    xg: base.xg, // keep estimated xg — Supabase fm=0 would destroy it
    xa: base.xa, // keep estimated xa
    fm: live.fm,
    mv: live.mv,
    pv: live.pv,
  };
}

export interface EnrichedPlayer extends Player {
  liveStatsFound: boolean;
  liveTitolaritaFound: boolean;
}

// Return-time label for injured players: use the source note when available,
// otherwise "da valutare" (the site gives no date).
export function injuryReturnLabel(nota: string | null | undefined): string {
  const clean = (nota ?? '').replace(/\s+/g, ' ').trim();
  return clean ? `Rientro: ${clean}` : 'Rientro: da valutare';
}

/**
 * The core merge function: takes the roster and live data, returns enriched players
 * with stats and titolarita joined by player name.
 */
export function enrichRoster(
  players: Player[],
  matchdayNum: number,
  liveStats: LiveStatsRow[],
  liveFormations: LiveFormationRow[],
  liveInjuries: LiveInjuryRow[],
): EnrichedPlayer[] {
  const statsMap = buildStatsMap(liveStats);

  return players.map((p) => {
    // 1. Find live stats by name
    const liveStat = findLiveStat(statsMap, p.nome, p.squadra);
    const baseStats = getPlayerStats(p.nome, p.squadra, p.ruolo, p.qt);
    const mergedStats = mergeStats(baseStats, liveStat);

    // 2. Find live titolarita + injury note (return time)
    const liveTit = findLiveTitolarita(liveFormations, liveInjuries, matchdayNum, p.nome, p.squadra);
    const notaInfortunio = findInjuryNote(liveInjuries, matchdayNum, p.nome, p.squadra);
    const hasLiveData = liveFormations.some((f) => f.matchday === matchdayNum) ||
                        liveInjuries.some((f) => f.matchday === matchdayNum);
    const titolarita = hasLiveData
      ? (liveTit ?? (hasTitolaritaData(matchdayNum) ? getTitolarita(matchdayNum, p.nome, p.squadra) : TITOLARE_VALUE))
      : TITOLARE_VALUE;

    return {
      ...p,
      stats: mergedStats,
      percentualeTitolarita: titolarita,
      notaInfortunio,
      liveStatsFound: !!liveStat,
      liveTitolaritaFound: liveTit !== null,
    } as EnrichedPlayer;
  });
}

/**
 * The core merge hook: same as enrichRoster, memoized on live data changes.
 */
export function useEnrichedTeam(
  players: Player[],
  matchdayNum: number,
  liveStats: LiveStatsRow[],
  liveFormations: LiveFormationRow[],
  liveInjuries: LiveInjuryRow[],
): EnrichedPlayer[] {
  return useMemo(
    () => enrichRoster(players, matchdayNum, liveStats, liveFormations, liveInjuries),
    [players, matchdayNum, liveStats, liveFormations, liveInjuries],
  );
}
