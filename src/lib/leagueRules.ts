// League rule toggles persisted in localStorage, used by the Formation Ideale
// algorithm (FormationView -> calcolaFormazioneOttimale).

export interface LeagueRules {
  modificatoreDifesa: boolean;
  imbattibilitaPortiere: boolean;
  formazioniSpeciali: boolean;
  switch: boolean;
}

const KEY = 'fm_league_rules';

const DEFAULT_RULES: LeagueRules = {
  modificatoreDifesa: false,
  imbattibilitaPortiere: false,
  formazioniSpeciali: false,
  switch: false,
};

export function getLeagueRules(): LeagueRules {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_RULES };
    return { ...DEFAULT_RULES, ...(JSON.parse(raw) as Partial<LeagueRules>) };
  } catch {
    return { ...DEFAULT_RULES };
  }
}

export function saveLeagueRules(rules: LeagueRules): void {
  try { localStorage.setItem(KEY, JSON.stringify(rules)); } catch { /* ignore */ }
}
