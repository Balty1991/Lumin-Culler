/**
 * lumin/coverable.ts
 * Poate fi poza aceasta o copertă (imaginea mare de pe „Azi”, coperta unei povești)?
 * Nu dacă pare captură de ecran, document sau meme, chiar nemarcată ca atare la import
 * (raportat cu înregistrare: o captură din aplicația veche, cu o față pe ea, era coperta
 * cardului „58 de poze de văzut”, iar textul ei se suprapunea peste al aplicației).
 */
import { steady, type BeautyInput } from './beauty';
import { hasAnimal } from '../core/life';

const SCREEN_NAME = /^(screenshot|screen_shot|screnshot|captura|capture_|scrn|screenrecord|screen_record)/i;
const SCREEN_TAGS = /^(screenshot|document|meme|receipt|text)$/i;
const TEXT_HEAVY = 0.08;

export interface CoverInput extends Partial<BeautyInput> { aside?: unknown; fileName?: string; sceneTags?: string[]; textCoverage?: number }

/** Un ecran fotografiat, un aparat, o hârtie: nu e o poză de familie, chiar dacă lângă ea e scris și „om”. */
const SCREENY = /^(screenshot|document|meme|receipt|text|font|screen|monitor|computer|computer monitor|laptop|television|tv|display device|electronics|electronic device|gadget|technology|software|website|web page|multimedia|games|video game|gambling|slot machine|casino|number|diagram|map|poster|advertising|brand|logo|paper|book|newspaper|presentation|whiteboard)$/i;
const PLACE = /^(beach|sea|ocean|coast|lake|river|waterfall|mountain|hill|valley|snow|forest|landscape|sunset|sunrise|field|meadow|garden|park|city|cityscape|town|village|street|skyline|castle|church|bridge|island|desert|camping|picnic|christmas tree|fireworks|flower)$/i;

export interface ShowInput extends CoverInput {
  status?: string; facesPending?: boolean; faceCount?: number; personNames?: readonly string[]; cameraMake?: string; exposure?: number;
}
/** Clasată, și nu un ecran, un document sau un joc. */
export const offScreen = (p: ShowInput): boolean => !p.facesPending && !p.poster && ownPhoto(p) && !p.sceneTags?.some(t => SCREENY.test(t));
/**
 * Poate sta pe tot ecranul cât se citește galeria? Doar ce e dovedit deja: oameni, sau un animal ori un loc
 * fotografiat cu un aparat. O captură cu păcănele și un calculator de la serviciu au stat acolo pentru că încă nu erau clasate
 * (raportat cu filmare): ce nu se știe ce e, nu se arată.
 */
export function showable(p: ShowInput): boolean {
  if (p.status === 'rejected' || !offScreen(p) || !coverable(p)) return false;
  if (p.exposure !== undefined && p.exposure < 15) return false;
  if ((p.personNames?.length ?? 0) > 0 || (p.faceCount ?? 0) > 0) return true;
  // Câinele și pisica omului, fotografiate de el: cine n-are copii nu-și vedea nicio poză dragă în primul minut.
  return !!p.cameraMake && (hasAnimal(p) || !!p.sceneTags?.some(t => PLACE.test(t)));
}

/**
 * E o poză făcută de om, nu o captură, un document sau un card? Fără nicio judecată de calitate: o poză
 * mișcată cu copilul e tot a lui, deci fețele din ea se recunosc și se caută.
 */
export function ownPhoto(p: CoverInput): boolean {
  if (p.aside) return false;
  const base = (p.fileName ?? '').split(/[\\/]/).pop() ?? '';
  if (SCREEN_NAME.test(base)) return false;
  // Cardurile făcute de Cherrypic și salvate în galerie (anul în poze, colaje): textul și fețele
  // lor stăteau sub titlul poveștii (raportat: „2026 în poze” peste „Elena 59%”).
  if (/^cherrypic[-_]/i.test(base)) return false;
  if (p.sceneTags?.some(t => SCREEN_TAGS.test(t))) return false;
  if ((p.textCoverage ?? 0) >= TEXT_HEAVY) return false;
  return true;
}

// O dată pe poză, ca nota ei (beauty.ts, `flaw`): Azi întreabă de toată galeria la fiecare sortare închisă.
const covers = new WeakMap<CoverInput, boolean>();
/** `ownPhoto`, și destul de curată cât să stea mare. */
export function coverable(p: CoverInput): boolean {
  let ok = covers.get(p);
  // Mișcată, chiar păstrată de om: mare, pe tot ecranul, se vede doar cusurul (raportat).
  if (ok === undefined) covers.set(p, ok = ownPhoto(p) && !p.poster && steady({ aiScore: 0, ...p }));
  return ok;
}
