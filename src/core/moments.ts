/**
 * core/moments.ts
 * „Momente”: pozele făcute la câteva minute una de alta. Raportat: din 9 poze
 * cu fetița pe trotinetă, AI-ul a păstrat 8 — fiecare era clară, deci fiecare
 * trecea pragul, iar seriile prind doar cadre aproape identice (aici fetița se
 * apropia, deci cadrele difereau destul cât să nu fie „serie”).
 *
 * Omul vrea 3–5 poze dintr-o zi, nu 8 aproape la fel. Deci: din fiecare
 * moment rămân cele mai bune 1–3 (după strictețe); restul pozelor pe care le
 * ținuse AI-ul devin „nu azi”, iar cele la care nu era sigur nu mai cer o
 * decizie. Ce a decis omul nu se atinge niciodată.
 *
 * Fără DB și fără React: primește pozele, întoarce schimbările.
 */
import type { CullingStrictness } from './scoreThresholds';

export interface MomentPhoto {
  id: string;
  capturedAt?: number;
  status: string;
  aiScore: number;
  aside?: string;
  /** true = decizia e a omului (vezi core/aiDecision.ts:lockedFromAutoDecision). */
  locked: boolean;
  /** false = ora vine din fișier (descărcare, copiere), nu de la aparat: nu formează momente. */
  capturedAtExact?: boolean;
  /** Are în ea pe cineva la care ții (core/personTaste.ts) sau, în modul părinte, o față. */
  priority?: boolean;
  /** Claritatea, 0..100 — pentru modul vânzător, unde contează mai mult decât restul. */
  sharpness?: number;
  /** Fețe în poză și dacă toți au ochii deschiși — într-o serie de grup câștigă cadrul cu toți treji. */
  faceCount?: number;
  allEyesOpen?: boolean;
  /** Are un animal în cadru (numit sau recunoscut): nu se aruncă după oră, ca oamenii. */
  pet?: boolean;
  /** Oameni în cadru fără față găsită (din spate, departe, cu glugă — CLIP sau etichete): ca oamenii. */
  people?: boolean;
}

/** 0 = cineva are ochii închiși; 1 = fără fețe sau toți cu ochii deschiși. */
const eyesOk = (p: MomentPhoto) => Number(!((p.faceCount ?? 0) > 0 && p.allEyesOpen === false));

export interface MomentOptions {
  /** Câte poze în plus păstrează un moment cu priorități (gust pe persoană, mod părinte). */
  priorityBonus?: number;
  /** Plafon pe moment, indiferent de strictețe (vânzător/creator: 1). */
  maxPerMoment?: number;
  /** Ordinea în moment: după scor (implicit) sau după claritate (vânzător). */
  rankBy?: 'score' | 'sharpness';
  /** Cât păstrează omul de obicei (keepHabit). Unde există, ține locul bonusului de prioritate. */
  habit?: KeepHabit;
}

/** Două poze la mai puțin de atât una de alta sunt același moment. */
export const MOMENT_GAP_MS = 3 * 60_000;
/** Un moment de 1–2 poze nu e plafonat: pot fi două lucruri diferite. */
const MIN_MOMENT = 3;

export function keepPerMoment(size: number, strictness: CullingStrictness): number {
  if (strictness === 'strict') return 1;
  if (strictness === 'lax') return Math.min(3, Math.max(1, Math.ceil(size / 3)));
  return Math.min(2, Math.max(1, Math.ceil(size / 4)));
}

export function splitMoments<P extends MomentPhoto>(photos: readonly P[]): P[][] {
  // Doar pozele cu ora reală a fotografierii (EXIF): una descărcată sau primită pe WhatsApp are
  // ora copierii pe telefon, iar 47 de poze diferite (plajă, zăpadă, aniversare) deveneau un
  // singur „moment” din care rămâneau 7 (raportat: 40 de poze bune cu copilul respinse).
  const timed = photos.filter(p => p.capturedAt !== undefined && !p.aside && p.capturedAtExact !== false).sort((a, b) => a.capturedAt! - b.capturedAt!);
  const moments: P[][] = [];
  for (const p of timed) {
    const current = moments[moments.length - 1];
    if (current && p.capturedAt! - current[current.length - 1].capturedAt! <= MOMENT_GAP_MS) current.push(p);
    else moments.push([p]);
  }
  return moments;
}

// ── Câte păstrează omul ──────────────────────────────────────────────────────

/** Atâtea momente alese până la capăt de om, de același fel, ca să spună ceva. */
export const HABIT_MIN = 5;
/** Obiceiul mută plafonul cel mult cu atât față de regula generală. */
const HABIT_LESS = 1, HABIT_MORE = 3;
type MomentKind = 'life' | 'other';
/** Ce parte dintr-un moment păstrează omul, pe fel de moment (cu oameni sau animale / fără). */
export type KeepHabit = Partial<Record<MomentKind, number>>;

const kindOf = (m: readonly MomentPhoto[]): MomentKind => (m.some(p => (p.faceCount ?? 0) > 0 || p.pet || p.people) ? 'life' : 'other');
const habitQuota = (share: number, size: number, base: number) => Math.max(1, base - HABIT_LESS, Math.min(base + HABIT_MORE, Math.round(share * size)));

/**
 * „Din zece poze păstrez mereu două”: învățat doar din momentele pe care omul le-a ales singur, poză cu
 * poză. Se folosește numai dacă, pe chiar momentele lui (fiecare ghicit din celelalte), nimerește numărul
 * mai bine decât regula generală; altfel rămâne regula.
 */
export function keepHabit(photos: readonly MomentPhoto[], strictness: CullingStrictness): KeepHabit {
  const seen: Record<MomentKind, { size: number; kept: number }[]> = { life: [], other: [] };
  for (const m of splitMoments(photos)) {
    if (m.length < MIN_MOMENT || !m.every(p => p.locked && (p.status === 'selected' || p.status === 'rejected'))) continue;
    seen[kindOf(m)].push({ size: m.length, kept: m.filter(p => p.status === 'selected').length });
  }
  const out: KeepHabit = {};
  for (const kind of ['life', 'other'] as const) {
    const list = seen[kind];
    if (list.length < HABIT_MIN) continue;
    const kept = list.reduce((s, m) => s + m.kept, 0), size = list.reduce((s, m) => s + m.size, 0);
    let mine = 0, rule = 0;
    for (const m of list) {
      const base = keepPerMoment(m.size, strictness);
      rule += Math.abs(base - m.kept);
      mine += Math.abs(habitQuota((kept - m.kept) / (size - m.size), m.size, base) - m.kept);
    }
    if (mine < rule) out[kind] = kept / size;
  }
  return out;
}

/** Pozele cărora trebuie să li se schimbe statusul (doar decizii ale AI-ului). */
export function momentChanges(photos: readonly MomentPhoto[], strictness: CullingStrictness, options: MomentOptions = {}): Map<string, 'rejected'> {
  const out = new Map<string, 'rejected'>();
  for (const moment of splitMoments(photos)) {
    if (moment.length < MIN_MOMENT) continue;
    const hasPriority = moment.some(p => p.priority);
    const base = keepPerMoment(moment.length, strictness);
    const share = options.habit?.[kindOf(moment)];
    let quota = share === undefined ? base : habitQuota(share, moment.length, base);
    if (options.maxPerMoment !== undefined) quota = Math.min(quota, options.maxPerMoment);
    // Obiceiul lui cu cei dragi e deja măsurat: bonusul ar fi pus de două ori.
    if (hasPriority && share === undefined) quota += options.priorityBonus ?? 0;
    // Ce a păstrat omul cu mâna lui ocupă din locuri primele.
    const userKept = moment.filter(p => p.locked && p.status === 'selected').length;
    let free = Math.max(0, quota - userKept);
    const ranked = moment.filter(p => !p.locked && (p.status === 'selected' || p.status === 'review' || p.status === 'pending'))
      .sort((a, b) =>
        Number(!!b.priority) - Number(!!a.priority) ||
        eyesOk(b) - eyesOk(a) ||
        (options.rankBy === 'sharpness' ? (b.sharpness ?? 0) - (a.sharpness ?? 0) : 0) ||
        b.aiScore - a.aiScore);
    for (const p of ranked) {
      if (p.status === 'selected' && free > 0) { free--; continue; }
      // Pozele cu oameni sau cu animale nu se aruncă după oră: le hotărăște omul (aproape
      // identicele le prinde regula seriilor, cu plasa de siguranță din core/trustGuard.ts).
      // Copia ta AI nu aruncă singură poze bune cu copilul tău. Nici cele cu ochii închiși:
      // „același moment” nu înseamnă aceiași oameni (găsit la QA: un cadru cu alt copil, cu ochii
      // închiși, ieșea la „Nu păstrez” fiindcă altcineva, cu 2 minute înainte, avea ochii deschiși).
      // La fel pentru oamenii fără față găsită (copilul din spate, în zăpadă): găsit la verificare,
      // ieșeau „Nu păstrez” doar pentru că momentul își umpluse locurile.
      if ((p.faceCount ?? 0) > 0 || p.pet || p.people) continue;
      // Locurile momentului sunt ocupate: restul nu mai merită păstrat sau întrebat.
      if (free === 0) out.set(p.id, 'rejected');
    }
  }
  return out;
}
