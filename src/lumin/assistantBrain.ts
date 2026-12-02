/**
 * lumin/assistantBrain.ts
 * „Întreabă-ți galeria”: înțelege ce cere omul și răspunde din ce știe deja
 * aplicația (căutarea pe cuvinte, oamenii, datele, seriile). Rulează pe telefon,
 * fără server: reguli simple pentru intenții, apoi căutarea obișnuită.
 */
import { bestForReel, reelPicks } from './reelPicks';
import { applyFilters, fixNames, parseQuery, type ParsedQuery } from './assistantQuery';
import type { PhotoView } from '../state/store';
import { fold, searchPhotos } from './textSearch';
import { photoTime } from './days';
import { beautyScore } from './beauty';

export type AssistantReply =
  | { kind: 'results'; query: string; photos: PhotoView[]; best: boolean; filters?: ParsedQuery; /** Găsite doar cu o parte din cuvinte. */ approx?: boolean }
  | { kind: 'none'; query: string; /** Ce s-a putut găsi doar cu o parte din cuvinte: arătat abia după căutarea CLIP. */ partial?: PhotoView[]; filters?: ParsedQuery }
  | { kind: 'stats'; total: number; kept: number; waiting: number; extras: number; people: number }
  | { kind: 'cleanup'; photos: PhotoView[]; sets: number; screenshots: number }
  | { kind: 'waiting'; photos: PhotoView[] }
  | { kind: 'train' }
  | { kind: 'studio' }
  | { kind: 'add' }
  /** „Ce faci cu pozele mele?”, „le trimiți pe internet?”: unde stau pozele și ce se descarcă. */
  | { kind: 'privacy' }
  | { kind: 'year'; year: number }
  | { kind: 'reel'; query: string; ids: string[] }
  /** „Șterge pozele de pe WhatsApp”: duce la curățenia pe dosare (FolderClean). */
  | { kind: 'cleanFolders' }
  /** „Fă-mi un colaj cu Sofia”: pozele găsite, gata de colaj. */
  | { kind: 'collage'; query: string; photos: PhotoView[] }
  /** „Când a fost ultima / prima dată la mare?”: data, plus pozele în ordinea timpului. */
  | { kind: 'when'; query: string; at: number; first: boolean; photos: PhotoView[] }
  /** „Câte poze am cu Ana?” */
  | { kind: 'count'; query: string; photos: PhotoView[] }
  /** „Cine apare cel mai des?” */
  | { kind: 'people'; top: { name: string; count: number }[]; photos: PhotoView[] };

/** Cuvinte de umplutură din întrebări: nu se caută. */
const FILLER = new Set(('arata arati mi imi vreau sa vad vezi gaseste cauta da poze pozele poza fotografii fotografiile cu de la din pe in si unde e este sunt toate ale lui ei cele mai ' +
  'show me find search photos photo pictures picture of with the from in on my all and where is are please te rog').split(' '));

const has = (q: string, re: RegExp) => re.test(q);

function seriesExtras(photos: readonly PhotoView[]): { sets: number; extras: PhotoView[] } {
  const groups = new Map<string, PhotoView[]>();
  for (const p of photos) {
    if (!p.groupId || p.aside) continue;
    const g = groups.get(p.groupId);
    if (g) g.push(p); else groups.set(p.groupId, [p]);
  }
  let sets = 0;
  const extras: PhotoView[] = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const best = g.find(p => p.status === 'selected') ?? [...g].sort((a, b) => b.aiScore - a.aiScore)[0];
    const rest = g.filter(p => p !== best && p.status !== 'selected' && p.mediaUri);
    if (rest.length) { sets++; extras.push(...rest); }
  }
  return { sets, extras };
}

const isWaiting = (p: PhotoView) => !p.aside && (p.status === 'review' || p.status === 'pending' || p.status === 'candidate');

export function answer(input: string, photos: readonly PhotoView[], now = Date.now()): AssistantReply {
  const q = fold(input).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

  if (has(q, /\b(anul meu|rezumatul anului|my year|year in review|wrapped)\b/) || /^(anul (asta|acesta)|this year)$/.test(q)) return { kind: 'year', year: new Date(now).getFullYear() };
  // Întrebările despre confidențialitate primesc un răspuns, nu „n-am găsit nimic” (testul cu
  // un om nou: prima lui întrebare a fost „ce faci cu pozele mele?”).
  if (has(q, /\b(ce faci cu (pozele|datele)|unde (pleaca|ajung|se duc|merg|trimiti)|trimiti (pozele|undeva|pe)|incarci|uploadezi|confidential\w*|server\w*|pe internet|online|datele mele|date personale|privacy|my data|what do you do with|where do (my )?(photos|pictures|data)|do you (upload|send|share|store|sell)|internet)\b/)) return { kind: 'privacy' };
  if (has(q, /\b(adauga|importa|incarca|add|import|upload)\b/)) return { kind: 'add' };
  if (has(q, /\b(antrene|invata|train|teach|gustul)\w*/)) return { kind: 'train' };
  // Întrebări, nu doar căutări (raportat: „Întreabă mai deștept”).
  // „Cine apare cel mai des?”, „cu cine am cele mai multe poze?”
  if (has(q, /\b(cine|who)\b/) && has(q, /\b(des|mult|multe|often|most)\b/)) {
    const counts = new Map<string, number>();
    for (const p of photos) for (const n of new Set(p.personNames ?? [])) counts.set(n, (counts.get(n) ?? 0) + 1);
    const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, count]) => ({ name, count }));
    const lead = top[0]?.name;
    return { kind: 'people', top, photos: lead ? photos.filter(p => p.personNames?.includes(lead) && !p.aside).sort((a, b) => beautyScore(b) - beautyScore(a)) : [] };
  }
  // „Când a fost ultima dată la mare?”, „prima dată cu Ana”, „when was the last beach”
  const whenQ = /^(cand|when)\b/.test(q) || has(q, /\b(ultima|prima) (data|oara)\b|\b(last|first) time\b/);
  if (whenQ) {
    const first = has(q, /\b(prima|first)\b/);
    const subject = q.replace(/\b(cand|when|a|am|fost|fosta|ultima|prima|data|oara|last|first|time|was|were|did|i|we|the|ultimul|ultimele|facut|fac)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (subject) {
      const inner = answer(subject, photos, now);
      if (inner.kind === 'results' && inner.photos.length) {
        const byTime = [...inner.photos].sort((a, b) => first ? photoTime(a) - photoTime(b) : photoTime(b) - photoTime(a));
        return { kind: 'when', query: subject, at: photoTime(byTime[0]), first, photos: byTime };
      }
      if (inner.kind === 'none') return inner;
    }
  }
  // „Câte poze am cu Ana?”: un număr, cu pozele. Fără subiect: statisticile de mai jos.
  if (has(q, /\b(cate|cati|how many)\b/)) {
    const subject = q.replace(/\b(cate|cati|how many|poze|pozele|fotografii|photos?|am|ai|have|i|do|with|cu|de)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (subject) {
      const inner = answer(subject, photos, now);
      if (inner.kind === 'results') return { kind: 'count', query: subject, photos: inner.photos };
      if (inner.kind === 'none') return { kind: 'count', query: subject, photos: [] };
    }
  }
  if (has(q, /\b(cate|cati|statistic|how many|stats|numar)\w*/)) {
    const names = new Set<string>();
    for (const p of photos) for (const n of p.personNames ?? []) names.add(n);
    return { kind: 'stats', total: photos.length, kept: photos.filter(p => p.status === 'selected').length, waiting: photos.filter(isWaiting).length, extras: seriesExtras(photos).extras.length, people: names.size };
  }
  // WhatsApp și alte dosare primite au curățenia lor (doar capturi, pozele cu oameni rămân).
  if (has(q, /\b(whatsapp|whats app|primite|descarcat|download|telegram|messenger)\w*/) && has(q, /\b(curat|sterge|elibere|scap|clean|delete|remove)\w*/)) return { kind: 'cleanFolders' };
  if (has(q, /\b(curat|sterge|duplicat|dubluri|serii|spatiu|elibere|clean|delete|duplicate|bursts?|free up|space)\w*/)) {
    const s = seriesExtras(photos);
    const old = now - 30 * 86_400_000;
    return { kind: 'cleanup', photos: s.extras, sets: s.sets, screenshots: photos.filter(p => p.aside === 'screenshot' && photoTime(p) < old).length };
  }
  if (has(q, /\b(astept|asteapt|nesortat|de vazut|sorteaz|waiting|unsorted|to review|sort)\w*/)) return { kind: 'waiting', photos: photos.filter(isWaiting) };
  // „Fă un Reel cu Ami din vacanță”: caută pozele, apoi le face Reel (nu doar deschide Studio).
  if (has(q, /\b(reel|reels|tiktok|filmulet|film|video|clip|movie)\w*/)) {
    const subject = q.replace(/\b(fa|faci|fami|fa mi|creeaza|creaza|vreau|un|o|niste|mi|imi|make|me|a|reels?|tiktok|filmulet\w*|film\w*|video\w*|clip\w*|movie|din|cu|with|from|of)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (!subject) return { kind: 'reel', query: '', ids: reelPicks(photos, 12, now) };
    const inner = answer(subject, photos, now);
    if (inner.kind === 'results') return { kind: 'reel', query: subject, ids: bestForReel(inner.photos) };
    return { kind: 'reel', query: subject, ids: [] };
  }
  if (has(q, /\b(colaj|collage)\w*/)) {
    const subject = q.replace(/\b(fa|faci|fami|fa mi|creeaza|creaza|vreau|un|o|niste|mi|imi|make|me|a|colaj\w*|collage\w*|din|cu|with|from|of)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (!subject) return { kind: 'collage', query: '', photos: photos.filter(p => p.status === 'selected' && !p.aside).sort((a, b) => photoTime(b) - photoTime(a)).slice(0, 12) };
    const inner = answer(subject, photos, now);
    return { kind: 'collage', query: subject, photos: inner.kind === 'results' ? inner.photos.slice(0, 12) : [] };
  }
  if (has(q, /\bstudio\b/)) return { kind: 'studio' };
  // „bonurile”, „facturi”, „acte mașina”: documentele puse deoparte, fără să ghicească forma cuvântului.
  if (has(q, /\b(bon|bonuri|bonurile|bonul|factur|chitant|acte|actele|document|receipt|invoice)\w*/)) {
    const docs = photos.filter(p => p.aside === 'document').sort((a, b) => photoTime(b) - photoTime(a));
    const extra = q.replace(/\b(arata\w*|mi|imi|toate|pozele|poze|cu|de|la|bon\w*|factur\w*|chitant\w*|acte\w*|document\w*|receipts?|invoices?)\b/g, ' ').replace(/\s+/g, ' ').trim();
    const narrowed = extra ? searchPhotos(docs, extra) : docs;
    if (narrowed.length) return { kind: 'results', query: input.trim(), photos: narrowed, best: false };
    if (docs.length && !extra) return { kind: 'results', query: input.trim(), photos: docs, best: false };
  }

  const best = has(q, /\b(cele mai|cea mai|best|top|frumoas|reusit|beautiful)\w*/);
  // Când, care, câte, cine (vezi assistantQuery.ts): „pozele păstrate de ieri cu Amy”.
  const pq = parseQuery(input, now);
  const names = [...new Set(photos.flatMap(p => p.personNames ?? []))];
  const rest = fixNames(pq.rest, names);
  const terms = rest.split(' ').filter(w => w.length > 1 && !FILLER.has(w) && !/^(bune|buna|frumoase|frumoasa|reusite|best|top|beautiful)$/.test(w));
  const filtered = !!(pq.from !== undefined || pq.status || pq.quality);
  const pool = applyFilters(photos.filter(p => !p.aside || /bon|document|captur|screenshot|receipt/.test(q)), pq);
  let found = terms.length ? searchPhotos(pool, terms.join(' ')) : [];
  if (!terms.length && (best || filtered || pq.limit)) found = best && !filtered ? pool.filter(p => p.status === 'selected') : [...pool];
  if (!found.length) {
    // Nimic cu toate cuvintele: întâi căutarea CLIP (în Assistant.tsx), abia apoi ce se
    // găsește cu o parte din cuvinte — altfel „geacă roșie” devenea „geacă” și aducea orice geacă.
    let partial: PhotoView[] = [];
    if (terms.length > 1) {
      for (const t of [...terms].sort((a, b) => b.length - a.length)) { partial = searchPhotos(pool, t); if (partial.length) break; }
    }
    return { kind: 'none', query: input.trim(), partial, filters: pq };
  }
  if (best) found = [...found].sort((a, b) => beautyScore(b) - beautyScore(a));
  else if (pq.newest || (!terms.length && filtered)) found = [...found].sort((a, b) => photoTime(b) - photoTime(a));
  if (pq.limit) found = found.slice(0, pq.limit);
  return { kind: 'results', query: terms.join(' ') || input.trim(), photos: found, best, filters: pq };
}
