import type { Player, Formazione, Calendario, Module } from '../types';
import { calcolaXfp, getTitolaritaValue, type XfpOptions } from './players';
import { getTitolarita } from '../data/titolarita';

const STANDARD_MODULES: Module[] = [
  { id: '3-4-3', label: '3-4-3', D: 3, C: 4, A: 3 },
  { id: '3-5-2', label: '3-5-2', D: 3, C: 5, A: 2 },
  { id: '4-3-3', label: '4-3-3', D: 4, C: 3, A: 3 },
  { id: '4-4-2', label: '4-4-2', D: 4, C: 4, A: 2 },
  { id: '4-5-1', label: '4-5-1', D: 4, C: 5, A: 1 },
  { id: '5-3-2', label: '5-3-2', D: 5, C: 3, A: 2 },
  { id: '5-4-1', label: '5-4-1', D: 5, C: 4, A: 1 },
];

const EXTRA_MODULES: Module[] = [
  { id: '3-2-5', label: '3-2-5', D: 3, C: 2, A: 5 },
  { id: '3-3-4', label: '3-3-4', D: 3, C: 3, A: 4 },
  { id: '4-2-4', label: '4-2-4', D: 4, C: 2, A: 4 },
  { id: '2-3-5', label: '2-3-5', D: 2, C: 3, A: 5 },
  { id: '4-1-5', label: '4-1-5', D: 4, C: 1, A: 5 },
  { id: '5-2-3', label: '5-2-3', D: 5, C: 2, A: 3 },
];

export const ALL_MODULES = [...STANDARD_MODULES, ...EXTRA_MODULES];

export function calcolaFormazioneOttimale(
  players: Player[],
  calendario: Calendario,
  matchdayNum: number,
  rules?: { modificatoreDifesa: boolean; imbattibilitaPortiere?: boolean; formazioniSpeciali?: boolean },
): Formazione | null {
  const xfpOpts: XfpOptions = { imbattibilitaPortiere: rules?.imbattibilitaPortiere ?? false };
  const fv = (p: Player) => calcolaXfp(p, calendario, matchdayNum, xfpOpts);
  const portieri = players
    .filter((p) => p.ruolo === 'P')
    .sort((a, b) => fv(b) - fv(a));
  const difensori = players
    .filter((p) => p.ruolo === 'D')
    .sort((a, b) => fv(b) - fv(a));
  const centrocampisti = players
    .filter((p) => p.ruolo === 'C')
    .sort((a, b) => fv(b) - fv(a));
  const attaccanti = players
    .filter((p) => p.ruolo === 'A')
    .sort((a, b) => fv(b) - fv(a));

  if (portieri.length < 1) return null;

  // Moduli disponibili: standard sempre; speciali solo con la regola attiva.
  // Con Modificatore Difesa attivo servono almeno 4 difensori.
  const availableModules = rules?.formazioniSpeciali ? ALL_MODULES : STANDARD_MODULES;
  const minDefensori = rules?.modificatoreDifesa ? 4 : 2;

  let best: Formazione | null = null;
  let bestScore = -Infinity;

  for (const mod of availableModules) {
    if (
      difensori.length < mod.D ||
      centrocampisti.length < mod.C ||
      attaccanti.length < mod.A
    ) {
      continue;
    }
    if (mod.D < minDefensori) continue;

    const titP = portieri.slice(0, 1);
    const titD = difensori.slice(0, mod.D);
    const titC = centrocampisti.slice(0, mod.C);
    const titA = attaccanti.slice(0, mod.A);

    const titolari = [...titP, ...titD, ...titC, ...titA];
    const titolariIds = new Set(titolari.map((p) => p.id));
    const panchina = players
      .filter((p) => !titolariIds.has(p.id))
      .sort((a, b) => fv(b) - fv(a));

    const totaleXfp = titolari.reduce(
      (sum, p) => sum + fv(p),
      0,
    );

    // Modificatore Difesa: if the defense (4-5 defenders) has a high expected
    // media voto, bonus the module. Effective bonus = avg FV above 6 per defender.
    let defenseBonus = 0;
    if (rules?.modificatoreDifesa && mod.D >= 4) {
      const avgD = titD.reduce((s, p) => s + getTitolaritaValue(p, calendario, matchdayNum, xfpOpts), 0) / titD.length;
      if (avgD > 6) defenseBonus = (avgD - 6) * titD.length * 0.5;
    }

    if (totaleXfp + defenseBonus > bestScore) {
      bestScore = totaleXfp + defenseBonus;
      const allTitolari = [...titP, ...titD, ...titC, ...titA];
      const sortedByXfp = [...allTitolari].sort(
        (a, b) => fv(b) - fv(a),
      );
      best = {
        modulo: mod.id,
        titolari: { P: titP, D: titD, C: titC, A: titA },
        panchina,
        totaleXfp,
        capitano: sortedByXfp[0] ?? null,
        viceCapitano: sortedByXfp[1] ?? null,
      };
    }
  }

  return best;
}

export interface SwitchPlusSuggestion {
  uscente: Player;
  entrante: Player;
  moduloAttuale: string;
  moduloRisultante: string;
  motivazione: string;
}

// Switch Plus: collega il titolare con la maggiore probabilita di non partire
// dal 1' al miglior panchinaro quasi sicuro titolare, a condizione che lo
// scambio generi un modulo valido (non consuma sostituzioni).
export function calcolaSwitchPlus(
  formazione: Formazione,
  players: Player[],
  calendario: Calendario,
  matchdayNum: number,
  opts?: XfpOptions & { formazioniSpeciali?: boolean },
): SwitchPlusSuggestion | null {
  const titOf = (p: Player): number =>
    p.percentualeTitolarita != null
      ? p.percentualeTitolarita
      : getTitolarita(matchdayNum, p.nome, p.squadra);
  const fv = (p: Player) =>
    calcolaXfp(p, calendario, matchdayNum, { imbattibilitaPortiere: opts?.imbattibilitaPortiere ?? false });

  const titolari = [
    ...formazione.titolari.P,
    ...formazione.titolari.D,
    ...formazione.titolari.C,
    ...formazione.titolari.A,
  ];

  // 1. Titolare a rischio: massima probabilita di non partire dall'inizio,
  // con alto potenziale (FV) come tie-breaker.
  const aRischio = titolari
    .map((p) => ({ p, risk: 1 - titOf(p) }))
    .filter(({ risk }) => risk > 0)
    .sort((a, b) => b.risk - a.risk || fv(b.p) - fv(a.p));
  if (aRischio.length === 0) return null;
  const uscente = aRischio[0].p;
  const uscenteRisk = aRischio[0].risk;

  // 2-3. Panchinaro quasi certo titolare (>=80%) che mantiene il modulo valido.
  const [d0, c0, a0] = formazione.modulo.split('-').map(Number);
  const counts = { P: 1, D: d0, C: c0, A: a0 };
  counts[uscente.ruolo] -= 1;
  const allowed = opts?.formazioniSpeciali ? ALL_MODULES : STANDARD_MODULES;

  const findModule = (c: { P: number; D: number; C: number; A: number }): Module | null => {
    if (c.P !== 1 || c.D < 0 || c.C < 0 || c.A < 0) return null;
    return allowed.find((m) => m.D === c.D && m.C === c.C && m.A === c.A) ?? null;
  };

  const entrante = formazione.panchina
    .filter((p) => titOf(p) >= 0.8)
    .sort((a, b) => fv(b) - fv(a))
    .find((p) => {
      const c = { ...counts };
      c[p.ruolo] += 1;
      return findModule(c) !== null;
    });
  if (!entrante) return null;

  const cRes = { ...counts };
  cRes[entrante.ruolo] += 1;
  const modRes = findModule(cRes);
  if (!modRes) return null;

  // 4. Motivazione in una riga
  const riskLabel = uscenteRisk >= 0.7
    ? 'titolarita a rischio'
    : uscenteRisk >= 0.5
      ? 'in ballottaggio'
      : 'possibile rotazione';
  const cambio = modRes.id === formazione.modulo ? null : ` passando al ${modRes.id}`;

  return {
    uscente,
    entrante,
    moduloAttuale: formazione.modulo,
    moduloRisultante: modRes.id,
    motivazione: `Copertura su ${uscente.nome} (${riskLabel}): se non parte dal 1', entra ${entrante.nome} titolare fisso${cambio ?? ''}.`,
  };
}

export function formazioneToWhatsApp(
  formazione: Formazione,
  calendario: Calendario,
  matchdayNum: number,
  opts?: XfpOptions,
): string {
  const lines: string[] = [];
  lines.push(`⚽ *FantaManager Pro — Modulo ${formazione.modulo} · Giornata ${matchdayNum}*`);
  lines.push(`Punteggio totale previsto: *${formazione.totaleXfp.toFixed(1)}*`);
  if (formazione.capitano) {
    const capXfp = calcolaXfp(formazione.capitano, calendario, matchdayNum, opts);
    const capBonus = (capXfp - Math.floor(capXfp)).toFixed(1);
    lines.push(`👑 *Capitano: ${formazione.capitano.nome}* (${formazione.capitano.squadra}) — FV Previsto ${capXfp.toFixed(1)} (bonus pagella +${capBonus})`);
  }
  if (formazione.viceCapitano) {
    const viceXfp = calcolaXfp(formazione.viceCapitano, calendario, matchdayNum, opts);
    lines.push(`⭐ *Vice: ${formazione.viceCapitano.nome}* (${formazione.viceCapitano.squadra}) — FV Previsto ${viceXfp.toFixed(1)}`);
  }
  lines.push('');

  const roleLabel: Record<string, string> = { P: 'Portiere', D: 'Difesa', C: 'Centrocampo', A: 'Attacco' };
  (['P', 'D', 'C', 'A'] as const).forEach((r) => {
    lines.push(`*${roleLabel[r]}:*`);
    formazione.titolari[r].forEach((p) => {
      const xfp = calcolaXfp(p, calendario, matchdayNum, opts).toFixed(1);
      const isCap = formazione.capitano?.id === p.id;
      const isVice = formazione.viceCapitano?.id === p.id;
      const marker = isCap ? ' 👑' : isVice ? ' ⭐' : '';
      lines.push(`  ${p.nome} (${p.squadra}) — FV ${xfp}${marker}`);
    });
    lines.push('');
  });

  lines.push('*Panchina:*');
  formazione.panchina.forEach((p) => {
    const xfp = calcolaXfp(p, calendario, matchdayNum, opts).toFixed(1);
    lines.push(`  ${p.nome} (${p.squadra}) — FV ${xfp}`);
  });

  return lines.join('\n');
}
