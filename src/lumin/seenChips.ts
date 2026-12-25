import { spokenTags } from '../core/evidence';
import { pickFolderSceneTag, translateSceneTag } from '../core/sceneTagLabels';

/** Cine e în poză se poate spune, deși n-ar fi un nume bun de dosar. */
const WHO = /^(baby|child|toddler|family)$/i;
const VAGUE = /^(event|flesh|room|lighting|darkness|art|space)$/i;

/**
 * Ce s-a văzut în poză, ca etichete scurte pe ecranul de citire: doar lucruri pe care le recunoști în ea. Raportat:
 * „zâmbet · zâmbet · interacțiune”. „Interacțiune”, „distracție” sau „piele” nu spun nimic, iar zâmbetul are eticheta
 * lui, măsurată pe față. `said` = ce e deja scris lângă.
 */
export function seenChips(p: Parameters<typeof spokenTags>[0], locale: string, said: readonly string[], max = 2): string[] {
  const seen = new Set(said.map(s => s.toLowerCase()));
  const out: string[] = [];
  for (const t of spokenTags(p)) {
    if (VAGUE.test(t) || (!WHO.test(t) && !pickFolderSceneTag([t]))) continue;
    const label = translateSceneTag(t, locale);
    if (seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    out.push(label);
    if (out.length === max) break;
  }
  return out;
}
