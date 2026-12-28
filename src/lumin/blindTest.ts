import { leansKeep } from '../core/pilot';
import type { PhotoView } from '../state/store';
import { claimPaywall } from './paywallMoment';

/**
 * lumin/blindTest.ts
 * „Proba oarbă”: 20 de poze pe care omul le alege fără să vadă ce crede AI-ul; abia la final se compară.
 * Părerea AI-ului se îngheață la pornire. Pură, ca regulile să se poată testa.
 */
export const BLIND_SIZE = 20;
/** Sub atâtea poze, rezultatul ar fi noroc. */
export const BLIND_MIN = 10;
/** Atâtea din fiecare părere, dacă există: altfel „păstrează tot” ar trece proba. */
const MIN_SIDE = 6;

export interface BlindItem { id: string; aiKeep: boolean; /** Hotărâse singur, nu doar înclina. */ firm: boolean }
export interface BlindResult { at: number; total: number; hits: number; firm: number; firmHits: number }

type P = Pick<PhotoView, 'id' | 'status' | 'aiDecided' | 'aiScore' | 'aside' | 'groupId' | 'facesPending' | 'rating' | 'tasteP'>;

export function blindPool(photos: readonly P[]): BlindItem[] {
  return photos.filter(p => !p.aside && !p.facesPending && p.aiDecided !== false && !((p.rating ?? 0) > 0)
    // Fără semn cine a ales = o alegere veche a omului (core/aiDecision.ts), nu părerea AI-ului.
    && (p.status === 'review' || ((p.status === 'selected' || p.status === 'rejected') && p.aiDecided === true))
    // Dintr-o serie, doar cadrul păstrat: „scoasă fiindcă am una la fel” nu se poate judeca văzând o singură poză.
    && (!p.groupId || p.status === 'selected'))
    .map(p => ({ id: p.id, aiKeep: p.status === 'selected' || (p.status === 'review' && leansKeep(p)), firm: p.status !== 'review' }));
}

const shuffled = <T,>(list: readonly T[], random: () => number): T[] => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/** La întâmplare din galerie, cu destule din fiecare părere. Gol = prea puține poze. */
export function blindSample(photos: readonly P[], random: () => number = Math.random): BlindItem[] {
  const pool = shuffled(blindPool(photos), random);
  if (pool.length < BLIND_MIN) return [];
  const n = Math.min(BLIND_SIZE, pool.length);
  const need = [...pool.filter(x => x.aiKeep).slice(0, MIN_SIDE), ...pool.filter(x => !x.aiKeep).slice(0, MIN_SIDE)];
  const taken = new Set(need.map(x => x.id));
  // Amestecate la loc: altfel primele șase ar fi mereu „de păstrat” și omul ar prinde tiparul.
  return shuffled([...need, ...pool.filter(x => !taken.has(x.id))].slice(0, n), random);
}

export function blindResult(items: readonly BlindItem[], answers: readonly boolean[], at: number): BlindResult {
  const same = items.map((x, i) => x.aiKeep === answers[i]).slice(0, answers.length);
  const firm = items.slice(0, answers.length).map(x => x.firm);
  return { at, total: answers.length, hits: same.filter(Boolean).length, firm: firm.filter(Boolean).length, firmHits: same.filter((s, i) => s && firm[i]).length };
}

const KEY = 'cp.blind.v1';
export function readBlind(): BlindResult[] {
  try { const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(raw) ? raw.filter(r => r && typeof r.at === 'number' && r.total > 0) : []; } catch { return []; }
}
/** Aceeași probă, refăcută cu „Înapoi”, își înlocuiește rezultatul. */
export function saveBlind(r: BlindResult): void {
  try { localStorage.setItem(KEY, JSON.stringify([...readBlind().filter(x => x.at !== r.at), r].slice(-24))); } catch { /* fără stocare */ }
}
export const lastBlind = (): BlindResult | undefined => { const all = readBlind(); return all[all.length - 1]; };
/** Atât de des la fel (17 din 20) încât Pilotul Pro chiar are pe ce se sprijini. */
export const blindGood = (r: BlindResult): boolean => r.total >= BLIND_SIZE && r.hits / r.total >= .85;
const OFFER_KEY = 'cp.blind.offer';
/** Rândul despre Pro de la final: o singură dată, doar după o probă bună și doar când are voie o ofertă (paywallMoment.ts). */
export function claimBlindOffer(r: BlindResult): boolean {
  try {
    if (!blindGood(r) || localStorage.getItem(OFFER_KEY) || !claimPaywall()) return false;
    localStorage.setItem(OFFER_KEY, '1');
    return true;
  } catch { return false; }
}
/** Odată cu „Uită ce a învățat”: „Data trecută: 17 din 20” ar vorbi despre alt AI. */
export function forgetBlind(): void { try { localStorage.removeItem(KEY); } catch { /* fără stocare */ } }

const ROW_KEY = 'cp.blind.row';
/** „✕” pe rândul de pe Azi: nu mai revine; proba rămâne în „AI-ul tău”. */
export const blindRowHidden = (): boolean => { try { return localStorage.getItem(ROW_KEY) === '1'; } catch { return true; } };
export function hideBlindRow(): void { try { localStorage.setItem(ROW_KEY, '1'); } catch { /* fără stocare */ } }
