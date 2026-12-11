/**
 * lumin/cloud.ts
 * Lumi Cloud a fost scos (audit Ziggy, 11 dec. 2026, P1-1). Promisiunea aplicației e
 * „nicio poză nu pleacă de pe telefon”, iar politica de confidențialitate spune că nu există
 * niciun server al nostru. Clientul (6 cereri spre un server Cloudflare: a doua părere, descrieri,
 * concepte de căutare, guma AI, notă, editare AI) stătea în cod oprit doar printr-o adresă goală;
 * acum nu mai există deloc: niciun apel de rețea, nicio adresă, niciun identificator de instalare.
 *
 * Rămân doar numele pe care le folosesc ecranele, ca să compileze, toate cu răspunsul „oprit”.
 * Un serviciu online în viitor se face ca lansare separată: politică + Data safety + consimțământ,
 * ÎNAINTE de build, nu repornind codul de aici.
 */
export const SURE = 0.75;

export interface CloudVerdict { keep: boolean; confidence: number; reason: string; caption: string; tags: string[]; t: number }

export function cloudAvailable(): boolean { return false; }
export function cloudEnabled(): boolean { return false; }
export function setCloudEnabled(on: boolean): void { void on; }
export function readVerdicts(): Record<string, CloudVerdict> { return {}; }
export function cloudSearchText(id: string, verdicts: Record<string, CloudVerdict> = {}): string { return verdicts[id]?.caption ?? ''; }
export function cloudBudgetOut(): boolean { return false; }
export async function superviseUnsure(limit = 12, byUser = false): Promise<{ checked: number; decided: number }> {
  void limit; void byUser;
  return { checked: 0, decided: 0 };
}
export const FREE_DAILY = { write: 3, search: 5, magic: 2, grade: 12 } as const;
export type WriteKind = 'story' | 'caption' | 'describe';
export function cachedWrite(kind: WriteKind, ids: readonly string[]): Record<string, unknown> | null { void kind; void ids; return null; }
export async function cloudWrite(kind: WriteKind, ids: readonly string[], context: string, byUser = false): Promise<Record<string, unknown> | null> {
  void kind; void ids; void context; void byUser;
  return null;
}
export async function cloudConcepts(query: string, vocab: readonly string[]): Promise<string[]> { void query; void vocab; return []; }
export async function ensureCloud(askConfirm: (msg: string, o?: { confirmLabel?: string }) => Promise<boolean>, tr: (k: string) => string): Promise<boolean> {
  void askConfirm; void tr;
  return false;
}
export type InpaintMode = 'erase' | 'sky-blue' | 'sky-sunset';
export type InpaintResult = { ok: true; image: Blob } | { ok: false; reason: 'consent' | 'limit' | 'budget' | 'failed' };
export async function cloudInpaint(mode: InpaintMode, image: Blob, mask: Blob, width: number, height: number): Promise<InpaintResult> {
  void mode; void image; void mask; void width; void height;
  return { ok: false, reason: 'consent' };
}
export async function cloudGrade(jpegBase64: string): Promise<{ values: Record<string, number>; reason: string } | 'limit' | 'budget' | null> {
  void jpegBase64;
  return null;
}
export type AiEditResult = { ok: true; image: Blob } | { ok: false; reason: 'consent' | 'premium' | 'monthly' | 'budget' | 'unavailable' | 'failed' };
export async function cloudAiEdit(id: string, mode: 'enhance' | 'sky-blue' | 'sky-sunset' = 'enhance'): Promise<AiEditResult> {
  void id; void mode;
  return { ok: false, reason: 'unavailable' };
}
