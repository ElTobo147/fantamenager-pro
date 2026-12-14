import type { Player, Calendario, TeamTier, CoachInfo } from '../types';
import { getTitolarita, INJURED_VALUE } from '../data/titolarita';
import { getTurnoverRisk, isEuroTeam, getTeamCompetition } from '../data/europeanFixtures';
import { getTeamPrediction } from '../data/predictions';
import { getMatchdayDate } from '../data/calendar';

// Tiers based on the real matchday-10 standings (whoscored.com):
// Lazio 28pt, Inter 25pt, Roma 24pt, Como 23pt | Milan 21pt, Frosinone 20pt,
// Juventus 17pt | Napoli/Bologna 14pt, Torino/Genoa/Cagliari 13pt |
// Atalanta 11pt, Lecce 9pt, Sassuolo 8pt | Monza 7pt, Fiorentina/Parma/Udinese 5pt, Venezia 3pt.
export const TEAM_TIERS: Record<string, TeamTier> = {
  Lazio: 'S', Inter: 'S', Roma: 'S', Como: 'S',
  Milan: 'A', Frosinone: 'A', Juventus: 'A',
  Napoli: 'B', Bologna: 'B', Torino: 'B', Genoa: 'B', Cagliari: 'B',
  Atalanta: 'C', Lecce: 'C', Sassuolo: 'C', Monza: 'C',
  Fiorentina: 'D', Parma: 'D', Udinese: 'D', Venezia: 'D',
};

export const COACHES: Record<string, CoachInfo> = {
  // Offensivi
  Atalanta: { squadra: 'Atalanta', allenatore: 'Maurizio Sarri', stile: 'offensivo' },
  Como: { squadra: 'Como', allenatore: 'Cesc Fàbregas', stile: 'offensivo' },
  Juventus: { squadra: 'Juventus', allenatore: 'Luciano Spalletti', stile: 'offensivo' },
  Lecce: { squadra: 'Lecce', allenatore: 'Eusebio Di Francesco', stile: 'offensivo' },
  Milan: { squadra: 'Milan', allenatore: 'Rúben Amorim', stile: 'offensivo' },
  Roma: { squadra: 'Roma', allenatore: 'Gian Piero Gasperini', stile: 'offensivo' },
  Sassuolo: { squadra: 'Sassuolo', allenatore: 'Alberto Aquilani', stile: 'offensivo' },
  // Equilibrati
  Bologna: { squadra: 'Bologna', allenatore: 'Domenico Tedesco', stile: 'bilanciato' },
  Cagliari: { squadra: 'Cagliari', allenatore: 'Fabio Pisacane', stile: 'bilanciato' },
  Fiorentina: { squadra: 'Fiorentina', allenatore: 'Fabio Grosso', stile: 'bilanciato' },
  Genoa: { squadra: 'Genoa', allenatore: 'Daniele De Rossi', stile: 'bilanciato' },
  Inter: { squadra: 'Inter', allenatore: 'Cristian Chivu', stile: 'bilanciato' },
  Parma: { squadra: 'Parma', allenatore: 'Carlos Cuesta', stile: 'bilanciato' },
  Torino: { squadra: 'Torino', allenatore: 'Ignazio Abate', stile: 'bilanciato' },
  Venezia: { squadra: 'Venezia', allenatore: 'Giovanni Stroppa', stile: 'bilanciato' },
  // Difensivi
  Frosinone: { squadra: 'Frosinone', allenatore: 'Massimiliano Alvini', stile: 'difensivo' },
  Lazio: { squadra: 'Lazio', allenatore: 'Gennaro Gattuso', stile: 'difensivo' },
  Monza: { squadra: 'Monza', allenatore: 'Ivan Jurić', stile: 'difensivo' },
  Napoli: { squadra: 'Napoli', allenatore: 'Massimiliano Allegri', stile: 'difensivo' },
  Udinese: { squadra: 'Udinese', allenatore: 'Kosta Runjaić', stile: 'difensivo' },
};

const TIER_STRENGTH: Record<TeamTier, number> = {
  S: 1.0,
  A: 0.8,
  B: 0.6,
  C: 0.4,
  D: 0.2,
};

function tierOf(team: string): TeamTier {
  return TEAM_TIERS[team] ?? 'C';
}

function opponentModifier(playerTeam: string, opponent: string, isHome: boolean): number {
  const oppTier = tierOf(opponent);
  const oppStrength = TIER_STRENGTH[oppTier];
  // Facing a top team reduces expected points; facing weak teams increases
  let mod = (0.5 - oppStrength) * 2; // ranges from -1.5 (vs S) to +1.6 (vs D)
  // Home advantage reduces penalty / increases bonus
  if (isHome) mod += 0.3;
  else mod -= 0.2;
  return mod;
}

// Live coaches fetched from Supabase (populated by the "Aggiorna dati" sync from
// Sky Sport). Merged over the static list: live wins.
const LIVE_COACHES: Record<string, CoachInfo> = {};

export function registerLiveCoaches(rows: { squadra: string; allenatore: string; statuso?: string }[]): void {
  for (const r of rows) {
    LIVE_COACHES[r.squadra] = {
      squadra: r.squadra,
      allenatore: r.allenatore,
      stile: COACHES[r.squadra]?.stile ?? 'bilanciato',
      statuso: r.statuso,
    };
  }
}

export function getCoach(squadra: string): CoachInfo | undefined {
  return LIVE_COACHES[squadra] ?? COACHES[squadra];
}

function coachModifier(playerTeam: string, ruolo: Player['ruolo']): number {
  const coach = getCoach(playerTeam);
  if (!coach) return 0;
  if (coach.stile === 'offensivo') {
    if (ruolo === 'A') return 0.8;
    if (ruolo === 'C') return 0.4;
    if (ruolo === 'D') return -0.2;
    if (ruolo === 'P') return -0.3;
  }
  if (coach.stile === 'difensivo') {
    if (ruolo === 'D') return 0.6;
    if (ruolo === 'P') return 0.5;
    if (ruolo === 'A') return -0.5;
    if (ruolo === 'C') return -0.1;
  }
  if (coach.stile === 'bilanciato') {
    if (ruolo === 'D') return 0.3;
    if (ruolo === 'P') return 0.2;
    if (ruolo === 'C') return 0.15;
    if (ruolo === 'A') return -0.1;
  }
  return 0;
}

// --- Previsione Fantavoto (FV Previsto) ---
// Scala realistica del voto fantasy: base = FantaMedia reale del giocatore,
// corretta per avversario, casa/trasferta, allenatore, turnover e pronostici.
// Risultato sempre tra 4.5 e 10.5 per un giocatore schierabile; 0 se infortunato,
// squalificato o in riposo.
const FV_FALLBACK = 6.0;
const FV_BENCH_ANCHOR = 5.5;
const FV_MIN = 4.5;
const FV_MAX = 10.5;

// Adjustments on the real Fantavoto scale (points of voto, not xFP points)
function opponentFvModifier(opponent: string, isHome: boolean): number {
  const strength: Record<TeamTier, number> = { S: -0.45, A: -0.2, B: 0, C: 0.15, D: 0.3 };
  let mod = strength[tierOf(opponent)];
  mod += isHome ? 0.15 : -0.1;
  return mod;
}

import type { MatchPrediction } from '../data/predictions';

// FV delta from the match prediction (esito 1X2 + gol attesi), shared by
// calcolaXfp and the UI indicator so the card shows exactly what was applied.
function predictionDelta(ruolo: Player['ruolo'], isHome: boolean, prediction: MatchPrediction): number {
  let delta = 0;

  // Gol attesi contro: malus difensivo se la squadra subisce spesso
  const concedeProb = isHome ? prediction.homeConcedeProb : prediction.awayConcedeProb;
  if (concedeProb > 0.35) {
    const concedeExcess = (concedeProb - 0.35) / 0.65;
    if (ruolo === 'P') delta -= concedeExcess * 0.4;
    else if (ruolo === 'D') delta -= concedeExcess * 0.3;
  }

  // Bonus offensivo se l'avversario subisce 2+ gol
  const opponentConcede = isHome ? prediction.awayConcedeProb : prediction.homeConcedeProb;
  if (ruolo === 'A' && opponentConcede > 0.35) {
    delta += ((opponentConcede - 0.35) / 0.65) * 0.4;
  } else if (ruolo === 'C' && opponentConcede > 0.40) {
    delta += ((opponentConcede - 0.40) / 0.60) * 0.2;
  }

  // Esito previsto: squadra favorita -> piu bonus per A/C, piu imbattibilita per P/D
  const winProb = isHome ? prediction.homeWinProb : prediction.awayWinProb;
  const loseProb = isHome ? prediction.awayWinProb : prediction.homeWinProb;
  if (winProb > 0.45) {
    const fav = winProb - 0.45;
    if (ruolo === 'A') delta += fav * 0.8;
    else if (ruolo === 'C') delta += fav * 0.5;
    else if (ruolo === 'D' || ruolo === 'P') delta += fav * 0.4;
  } else if (loseProb > 0.35) {
    // Squadra sfavorita: meno bonus per gli attaccanti, piu rischio per la difesa
    const dog = loseProb - 0.35;
    if (ruolo === 'A') delta -= dog * 0.6;
    else if (ruolo === 'P') delta -= dog * 0.5;
    else if (ruolo === 'D') delta -= dog * 0.4;
  }

  return delta;
}

export interface PronosticoInfo {
  outcome: 'Vittoria' | 'Pareggio' | 'Sconfitta' | 'Match difficile';
  delta: number;
}

// Indicator for the player card: which prediction outcome applies and how
// many FV points it added/removed.
export function pronosticoInfo(
  giocatore: Player,
  calendario: Calendario,
  matchdayNum: number,
): PronosticoInfo | null {
  const partita = calendario[giocatore.squadra];
  if (!partita) return null;
  const prediction = getTeamPrediction(giocatore.squadra, calendario, tierOf);
  if (!prediction) return null;

  const winProb = partita.casa ? prediction.homeWinProb : prediction.awayWinProb;
  const loseProb = partita.casa ? prediction.awayWinProb : prediction.homeWinProb;
  const delta = predictionDelta(giocatore.ruolo, partita.casa, prediction);

  let outcome: PronosticoInfo['outcome'] =
    winProb >= loseProb ? 'Vittoria' : winProb >= 0.3 ? 'Pareggio' : 'Sconfitta';

  // Coerenza: impatto negativo (rosso) solo con Sconfitta o Match difficile.
  // Un ruolo puo avere delta negativo nonostante la squadra favorita (es. portiere
  // contro un avversario da 2+ gol attesi): in quel caso l'etichetta giusta e
  // "Match difficile", non "Vittoria".
  if (delta < 0 && outcome !== 'Sconfitta') outcome = 'Match difficile';

  return { outcome, delta };
}

export interface XfpOptions {
  imbattibilitaPortiere?: boolean;
}

export function calcolaXfp(
  giocatore: Player,
  calendario: Calendario,
  matchdayNum: number,
  opts?: XfpOptions,
): number {
  const partita = calendario[giocatore.squadra];

  // If no match (riposo), player can't score
  if (!partita) return 0;

  // Use the titolarita from the enriched player if it was set by the merge
  // (useEnrichedTeam). Fall back to the static/hardcoded titolarita otherwise.
  const titolarita = giocatore.percentualeTitolarita != null
    ? giocatore.percentualeTitolarita
    : getTitolarita(matchdayNum, giocatore.nome, giocatore.squadra);
  // Injured or suspended (titolarita 0%): no expected voto
  if (titolarita === INJURED_VALUE || titolarita <= 0) return 0;

  const isHome = partita.casa;
  const opponent = partita.avversario;
  const stats = giocatore.stats;

  // Base: real FantaMedia (or real media voto), falling back to a
  // quotazione-based estimate for players without stats yet.
  let fv: number;
  if (stats?.fm != null && stats.fm > 0) {
    fv = stats.fm;
  } else if (stats?.mv != null && stats.mv > 0) {
    fv = stats.mv;
  } else {
    fv = FV_FALLBACK + Math.max(-0.5, Math.min(1.0, (giocatore.qt - 20) * 0.02));
  }

  // Opponent difficulty + home advantage
  fv += opponentFvModifier(opponent, isHome);

  // Coach style (damped: half of the xFP-scale modifiers)
  fv += coachModifier(giocatore.squadra, giocatore.ruolo) * 0.5;

  // --- Rischio Turnover (Coppe Europee): riposa o viene fresco, voto atteso giu ---
  const matchDate = getMatchdayDate(matchdayNum);
  if (isEuroTeam(giocatore.squadra)) {
    const turnover = getTurnoverRisk(giocatore.squadra, matchDate);
    if (turnover.risk > 0) {
      fv -= turnover.risk * 0.8;
    }
  }

  // --- Impatto Pronostici (Forebet/NerdyTips): esito 1X2 + gol attesi ---
  const prediction = getTeamPrediction(giocatore.squadra, calendario, tierOf);
  if (prediction) {
    fv += predictionDelta(giocatore.ruolo, isHome, prediction);
  }

  // Regola Imbattibilità Portiere: fino a +1 in base alla probabilità di non subire gol
  if (opts?.imbattibilitaPortiere && giocatore.ruolo === 'P') {
    const concedeProb = prediction
      ? (isHome ? prediction.homeConcedeProb : prediction.awayConcedeProb)
      : 0.5;
    fv += 1 - concedeProb;
  }

  // Probabilita di bonus/malus personale (pagella): contributo ridotto
  fv += giocatore.bonus * 0.5;

  // Titolarita: chi non e titolare si avvicina al voto da panchina (5.5)
  if (titolarita < 1) {
    fv = FV_BENCH_ANCHOR + (fv - FV_BENCH_ANCHOR) * titolarita;
  }

  // Keep the prediction on the realistic Fantacalcio scale
  return Math.min(FV_MAX, Math.max(FV_MIN, fv));
}

export function formatXfp(
  giocatore: Player,
  calendario: Calendario,
  matchdayNum: number,
  opts?: XfpOptions,
): string {
  // Round to the nearest half voto (5.5, 6.0, 6.5...) like real Fantacalcio
  // grades. The exact decimal stays internal for Formazione Ideale ranking.
  const fv = calcolaXfp(giocatore, calendario, matchdayNum, opts);
  return (Math.round(fv * 2) / 2).toFixed(1);
}

// Alias for readability where the value is used as the expected media voto.
export const getTitolaritaValue = calcolaXfp;

export function sortByXfp(players: Player[], calendario: Calendario, matchdayNum: number): Player[] {
  return [...players].sort(
    (a, b) => calcolaXfp(b, calendario, matchdayNum) - calcolaXfp(a, calendario, matchdayNum),
  );
}

export function matchLabel(squadra: string, calendario: Calendario): string {
  const partita = calendario[squadra];
  if (!partita) return 'Riposo';
  return partita.casa ? `vs ${partita.avversario} (Casa)` : `@ ${partita.avversario} (Trasf.)`;
}

export function opponentTierLabel(squadra: string, calendario: Calendario): string {
  const partita = calendario[squadra];
  if (!partita) return '';
  const tier = tierOf(partita.avversario);
  const labels: Record<TeamTier, string> = { S: 'Top', A: 'Forte', B: 'Medio', C: 'Debole', D: 'Mini' };
  return labels[tier];
}

export function randomBonus(): number {
  return parseFloat((Math.random() * 2 - 0.5).toFixed(1));
}

// --- Funzioni esportate per UI: Rischio Turnover e Pronostici ---

export function getTeamTurnoverRisk(squadra: string, matchdayNum: number): {
  risk: number;
  competition: string | null;
  opponent: string | null;
  daysBetween: number | null;
} {
  if (!isEuroTeam(squadra)) {
    return { risk: 0, competition: null, opponent: null, daysBetween: null };
  }
  const matchDate = getMatchdayDate(matchdayNum);
  const turnover = getTurnoverRisk(squadra, matchDate);
  const comp = getTeamCompetition(squadra);
  return {
    risk: turnover.risk,
    competition: comp,
    opponent: turnover.fixture?.opponent ?? null,
    daysBetween: turnover.daysBetween,
  };
}

export function getTeamMatchPrediction(squadra: string, calendario: Calendario) {
  return getTeamPrediction(squadra, calendario, tierOf);
}

export { isEuroTeam, getTeamCompetition };
