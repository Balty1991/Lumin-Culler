import { useEffect, useState } from 'react';

/**
 * „Păstreaz-o” din foile de curățenie, ținut pe disc la fiecare atingere (Muse val 15, C-23).
 * Înainte trăia doar în memoria foii: dacă sistemul omora aplicația înainte de confirmare, toate
 * cruțările făcute poză cu poză se pierdeau, iar la redeschidere omul putea confirma lista fără ele.
 * Același tipar ca sesiunea de sortare (cp.sortSession.v1). Se șterge la confirmare sau la anulare.
 */
const KEY = 'cp.cleanKeep.v1';
const MAX = 5000;
const TTL_MS = 7 * 86_400_000;

function read(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { at: number; ids: string[] } | null;
    if (!raw || !Array.isArray(raw.ids) || Date.now() - raw.at > TTL_MS) return new Set();
    return new Set(raw.ids);
  } catch { return new Set(); }
}

function write(ids: Set<string>): void {
  try {
    if (!ids.size) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), ids: [...ids].slice(-MAX) }));
  } catch { /* fără stocare: rămâne doar în memorie, ca înainte */ }
}

/** Cruțările nesalvate dintre aceste poze. */
export function readKept(ids: readonly string[]): Set<string> { const all = read(); return new Set(ids.filter(id => all.has(id))); }
/** O atingere „păstreaz-o” / „las-o să plece”, scrisă imediat. */
export function markKept(id: string, on: boolean): void { const all = read(); if (on) all.add(id); else all.delete(id); write(all); }
/** Confirmare sau anulare: cruțările acestor poze nu mai trebuie ținute. */
export function forgetKept(ids: readonly string[]): void { const all = read(); for (const id of ids) all.delete(id); write(all); }

/** Setul „păstrez” al unei foi, restaurat din cruțările nesalvate ale aceleiași liste. */
export function usePersistentKeep(listIds: readonly string[]): {
  keep: Set<string>;
  toggle: (id: string) => void;
  /** Confirmare sau anulare: cruțările acestei liste nu mai trebuie ținute. */
  forget: () => void;
} {
  const [keep, setKeep] = useState<Set<string>>(() => { const all = read(); return new Set(listIds.filter(id => all.has(id))); });
  const sig = listIds.join(',');
  useEffect(() => {
    const all = read();
    setKeep(new Set(listIds.filter(id => all.has(id))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  const toggle = (id: string) => setKeep(prev => {
    const next = new Set(prev);
    const all = read();
    if (next.has(id)) { next.delete(id); all.delete(id); } else { next.add(id); all.add(id); }
    write(all);
    return next;
  });
  const forget = () => {
    const all = read();
    for (const id of listIds) all.delete(id);
    write(all);
  };
  return { keep, toggle, forget };
}
