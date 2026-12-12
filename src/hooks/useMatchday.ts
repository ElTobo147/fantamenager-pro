import { useState, useMemo, useCallback, useEffect } from 'react';
import { CALENDAR, buildCalendarioForMatchday, getCurrentMatchdayNum } from '../data/calendar';
import type { Calendario } from '../types';

const STORAGE_KEY = 'fm_selected_matchday';

function loadStoredMatchday(): number | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const num = Number(raw);
    return CALENDAR.some((m) => m.num === num) ? num : null;
  } catch {
    return null;
  }
}

export function useMatchday() {
  const [matchdayNum, setMatchdayNum] = useState(() => {
    const stored = loadStoredMatchday();
    // A stored selection is honored only if it is not in the past.
    return stored != null ? Math.max(stored, getCurrentMatchdayNum()) : getCurrentMatchdayNum();
  });

  // Advance automatically when the current matchday ends: on mount, every
  // 10 minutes, and when the device wakes up (tab/phone becomes visible).
  useEffect(() => {
    const advance = () => {
      const current = getCurrentMatchdayNum();
      setMatchdayNum((prev) => {
        // Never move backwards: the user may have selected an older matchday
        // on purpose, but an ended matchday must not stay active.
        const next = Math.max(prev, current);
        if (next !== prev) {
          try { localStorage.setItem(STORAGE_KEY, String(next)); } catch { /* ignore */ }
        }
        return next;
      });
    };

    advance();
    const interval = setInterval(advance, 10 * 60 * 1000);
    const onVisible = () => { if (document.visibilityState === 'visible') advance(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const calendario: Calendario = useMemo(
    () => {
      const md = CALENDAR.find((m) => m.num === matchdayNum);
      return md ? buildCalendarioForMatchday(md) : {};
    },
    [matchdayNum],
  );

  const matchday = useMemo(
    () => CALENDAR.find((m) => m.num === matchdayNum),
    [matchdayNum],
  );

  const changeMatchday = useCallback((num: number) => {
    setMatchdayNum(num);
    try { localStorage.setItem(STORAGE_KEY, String(num)); } catch { /* ignore */ }
  }, []);

  return { matchdayNum, matchday, calendario, changeMatchday };
}
