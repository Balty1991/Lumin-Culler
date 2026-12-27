/**
 * core/received.ts
 * O felicitare sau un meme primit nu e amintirea omului: la „Capturi și documente”, nu pe primele dale din decembrie
 * (raportat: „Crăciun Fericit!” și pisica cu „Frigiderul”).
 *
 * Trebuie trei lucruri deodată, fiindcă o poză de la serbare sau din magazin are și ea litere mari:
 * nicio urmă de aparat foto, nimeni cunoscut, și text MARE așezat peste imagine, nu undeva în ea. Dosarul și numele
 * fișierului nu hotărăsc: pozele familiei vin și ele pe WhatsApp, fără date de aparat.
 * Măsurat (25 dec., OCR pe 48 de poze de probă și 602 poze reale, socotite toate fără date de aparat): prinde felicitarea și
 * meme-ul, iar din cele 602 doar două, amândouă imagini cu text lipit peste ele; nicio poză făcută de cineva.
 */
export interface TextBlock { text: string; box: { left: number; top: number; width: number; height: number } }
interface Line { x: number; y: number; w: number; h: number; text: string }

/** Rândurile, ca părți din cadru. ML Kit dă blocuri de mai multe rânduri: înălțimea se împarte la ele. */
function linesOf(blocks: readonly TextBlock[], width: number, height: number): Line[] {
  const out: Line[] = [];
  for (const b of blocks) {
    const rows = b.text.split('\n').filter(r => r.replace(/[^\p{L}\p{N}]/gu, '').length >= 3);
    const h = b.box.height / height / Math.max(1, rows.length);
    rows.forEach((text, i) => out.push({ x: b.box.left / width, y: b.box.top / height + i * h, w: b.box.width / width, h, text }));
  }
  return out;
}

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Urări, cum apar pe felicitări, fără semne (OCR-ul le pierde des). */
const WISHES = /craciun fericit|sarbatori (fericite|pline|cu)|sarbatori cu|la multi ani|an nou fericit|paste fericit|hristos a inviat|o zi (buna|minunata|frumoasa)|buna dimineata|noapte buna|merry christmas|happy (new year|birthday|holidays|easter|mother)|season'?s greetings|good (morning|night)|frohe weihnachten|joyeux noel|feliz navidad|buon natale/;

/** Rând mare, întins pe mijlocul imaginii, cum se scrie peste ea. */
const BIG_H = 0.05, BIG_W = 0.4, CENTRED = 0.15;
/** Cât din imagine acoperă rândurile mari: o tăbliță sau numele unui magazin rămân sub atât. */
const BIG_AREA = 0.1;
const WISH_AREA = 0.08;

export interface ReceivedInput {
  faceCount: number; knownFaceCount?: number;
  cameraMake?: string; cameraModel?: string; exposureTime?: unknown; iso?: number; fNumber?: number;
}

/** Fără date de aparat și fără cineva cunoscut: doar atunci merită citit textul de pe ea. */
export function mayBeReceived(a: ReceivedInput): boolean {
  return a.cameraMake === undefined && a.cameraModel === undefined && a.exposureTime === undefined && a.iso === undefined && a.fNumber === undefined
    && !(a.knownFaceCount ?? 0) && a.faceCount <= 1;
}

/** De la cât de alungită e o imagine poate fi un afiș, o poveste sau un ecran salvat (9:16 și mai lung). */
const TALL = 1.7;
const noCamera = (a: Omit<ReceivedInput, 'faceCount'>) => a.cameraMake === undefined && a.cameraModel === undefined && a.exposureTime === undefined && a.iso === undefined && a.fNumber === undefined;

/**
 * Poate fi un afiș, o reclamă sau un ecran salvat ca imagine, nu o poză? Lungă ca un ecran și fără nicio urmă de aparat.
 * Fețele nu o scapă: imaginile de prezentare au și ele oameni (raportat cu filmare: prima „poză bună”, felicitarea de
 * Anul Nou și coperta lunii erau imagini de reclamă). Cine e poză se află citind textul (`posterText`).
 */
export function maybePoster(a: Omit<ReceivedInput, 'faceCount'>, width: number, height: number): boolean {
  return noCamera(a) && height >= width * TALL && width > 0;
}

/** Mai multe rânduri de text, câteva late: așa arată un afiș sau un ecran, nu o poză cu o tăbliță în ea. */
export function posterText(blocks: readonly TextBlock[], width: number, height: number): boolean {
  if (!(width > 0) || !(height > 0)) return false;
  const lines = linesOf(blocks, width, height);
  return lines.length >= 5 && lines.filter(l => l.w >= 0.3).length >= 3;
}

export function receivedGraphicText(a: ReceivedInput, blocks: readonly TextBlock[], width: number, height: number): boolean {
  if (!mayBeReceived(a) || !(width > 0) || !(height > 0)) return false;
  const lines = linesOf(blocks, width, height);
  const big = lines.filter(l => l.h >= BIG_H && l.w >= BIG_W && Math.abs(l.x + l.w / 2 - 0.5) <= CENTRED);
  const area = (list: readonly Line[]) => list.reduce((s, l) => s + l.w * l.h, 0);
  const over = big.length >= 2 && area(big) >= BIG_AREA;
  // O față în ea (o pisică luată drept om, un actor): doar scrisul de meme, sus și jos, lipit de margini.
  if (a.faceCount === 1) return over && big.some(l => l.y < 0.15) && big.some(l => l.y + l.h > 0.85);
  // O urare cere și ea scris mare: bannerul din spatele copiilor de la serbare e mic în cadru.
  return over || (big.length >= 1 && lines.length >= 2 && area(lines) >= WISH_AREA && WISHES.test(plain(lines.map(l => l.text).join(' '))));
}
