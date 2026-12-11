/**
 * core/defectTolerance.ts
 * Motorul învață din salvările tale: dacă tot muți înapoi la „Păstrez” poze pe care le-a văzut
 * mișcate, devine mai îngăduitor la mișcat (cel mult 25%). Pozele „mișcate” pe care le ștergi tu
 * confirmă judecata și țin pragul pe loc. Doar în firul principal (workerele judecă după pragul
 * de bază, ceea ce e mai prudent pentru alegerea din serie).
 */
import { setBlurTolerance } from './qualityJudge';

const KEY = 'cherrypic.defectTolerance.v1'; // gitleaks:allow — nume de cheie localStorage, nu un secret
/** Câte salvări trebuie înainte să se miște ceva: o întâmplare nu e un gust. */
const MIN_RESCUES = 4;
export const MAX_TOLERANCE = 0.25;

interface Counts { rescued: number; confirmed: number }

function read(): Counts {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '') as Counts; if (typeof v.rescued === 'number' && typeof v.confirmed === 'number') return v; } catch { /* nimic salvat */ }
  return { rescued: 0, confirmed: 0 };
}

/** Toleranța pentru câte salvări / confirmări: 0 până la MIN_RESCUES, apoi după proporția salvărilor. */
export function toleranceFor(c: Counts): number {
  if (c.rescued < MIN_RESCUES) return 0;
  const share = c.rescued / (c.rescued + c.confirmed);
  return Math.round(Math.min(MAX_TOLERANCE, share * 0.5) * 100) / 100;
}

/** O poză văzută „mișcată” de motor: ai salvat-o (true) sau ai șters-o (false). */
export function recordBlurOutcome(rescued: boolean, n = 1): void {
  if (n <= 0) return;
  const c = read();
  if (rescued) c.rescued += n; else c.confirmed += n;
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* fără stocare */ }
  setBlurTolerance(toleranceFor(c));
}

/** La pornire: judecata pornește cu ce a învățat data trecută. */
export function applyDefectTolerance(): void {
  setBlurTolerance(toleranceFor(read()));
}
