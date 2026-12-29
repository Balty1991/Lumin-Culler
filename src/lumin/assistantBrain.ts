/**
 * lumin/assistantBrain.ts
 * „Întreabă-ți galeria”: înțelege ce cere omul și răspunde din ce știe deja
 * aplicația (căutarea pe cuvinte, oamenii, datele, seriile). Rulează pe telefon,
 * fără server: reguli simple pentru intenții, apoi căutarea obișnuită.
 */
import { bestForReel, reelPicks } from './reelPicks';
import { asksSomething, find, peopleFirst, placeOf, spoiled, type Found, type SearchContext } from './smartSearch';
import type { PhotoView } from '../state/store';
import { fold, searchPhotos } from './textSearch';
import { photoTime } from './days';
import { beautyScore } from './beauty';
import { selectBlurry } from '../state/batchOps';
import { hasLife } from '../core/life';

export type AssistantReply =
  | { kind: 'results'; query: string; photos: PhotoView[]; best: boolean; found?: Found; /** „Ce am făcut pe…”: în ordinea zilei, nu după frumusețe. */ story?: boolean }
  /** Nimic cu tot ce s-a cerut; `found` spune ce a înțeles și ce s-ar găsi altfel. */
  | { kind: 'none'; query: string; found?: Found }
  /** „Unde am fost vara trecută?”: localitățile scrise de cameră în poze. */
  | { kind: 'where'; query: string; places: { name: string; count: number }[]; photos: PhotoView[] }
  | { kind: 'stats'; total: number; kept: number; waiting: number; extras: number; people: number }
  | { kind: 'cleanup'; photos: PhotoView[]; sets: number; screenshots: number; bytes: number }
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
  /** „Fă ordine în galerie”: fila Ordine, cu lunile gata și cele care mai au poze de ales. */
  | { kind: 'order' }
  /** „Cum recuperez o poză ștearsă?”: duce la „Șterse recent”. */
  | { kind: 'recover' }
  /** „Șterge pozele neclare”: exact ele, nu dublurile. */
  | { kind: 'cleanBlurry'; photos: PhotoView[] }
  /** „Fă-mi un colaj cu Sofia”: pozele găsite, gata de colaj. */
  | { kind: 'collage'; query: string; photos: PhotoView[] }
  /** „Când a fost ultima / prima dată la mare?”: data, plus pozele în ordinea timpului. */
  | { kind: 'when'; query: string; at: number; first: boolean; photos: PhotoView[] }
  /** „Câte poze am cu Ana?” */
  | { kind: 'count'; query: string; photos: PhotoView[] }
  /** „Cine apare cel mai des?” */
  | { kind: 'people'; top: { name: string; count: number }[]; photos: PhotoView[] };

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

export function answer(input: string, photos: readonly PhotoView[], now = Date.now(), ctx: SearchContext = {}): AssistantReply {
  const q = fold(input).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

  if (has(q, /\b(anul meu|rezumatul anului|my year|year in review|wrapped)\b/) || /^(anul (asta|acesta)|this year)$/.test(q)) return { kind: 'year', year: new Date(now).getFullYear() };
  // Întrebările despre confidențialitate primesc un răspuns, nu „n-am găsit nimic” (testul cu
  // un om nou: prima lui întrebare a fost „ce faci cu pozele mele?”).
  if (has(q, /\b(ce faci cu (pozele|datele)|unde (pleaca|ajung|se duc|merg|trimiti)|trimiti (pozele|undeva|pe)|incarci|uploadezi|confidential\w*|server\w*|pe internet|online|datele mele|date personale|privacy|my data|what do you do with|where do (my )?(photos|pictures|data)|do you (upload|send|share|store|sell)|internet)\b/)) return { kind: 'privacy' };
  // Înaintea ștergerii: „poza ștearsă” conține „șterge”, iar răspunsul era „n-am găsit nimic”.
  if (has(q, /\b(recuper\w*|restaur\w*|undelete|recover\w*|restore\w*|sterse recent|recently deleted|inapoi (poza|pozele)|(pune|pun|aduc|adu|iau) (\w+ )?inapoi|get back)\b/) || (has(q, /\b(cum|how)\b/) && has(q, /\b(stearsa|sters|sterse|deleted)\b/))) return { kind: 'recover' };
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
    const subject = q.replace(/\b(cand|when|a|am|fost|fosta|ultima|prima|data|oara|last|first|time|was|were|did|i|we|the|ultimul|ultimele|facut|fac|fost)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (subject) {
      const inner = answer(subject, photos, now, ctx);
      if (inner.kind === 'results' && inner.photos.length) {
        // O captură cu harta orașului nu dovedește că ai fost acolo (văzut la test: „Sibiu”).
        const lived = inner.photos.filter(p => !p.aside);
        if (!lived.length) return { kind: 'none', query: input.trim(), found: inner.found };
        const byTime = lived.sort((a, b) => first ? photoTime(a) - photoTime(b) : photoTime(b) - photoTime(a));
        return { kind: 'when', query: subject, at: photoTime(byTime[0]), first, photos: byTime };
      }
      if (inner.kind === 'none') return inner;
    }
  }
  // „Unde am fost vara trecută?”: doar din locul scris de cameră în poze, fără ghicit.
  if (/^(pe )?(unde|where)\b/.test(q) && has(q, /\b(fost|mers|umblat|been|went|go|travel\w*)\b/)) {
    const f = find(q.replace(/\b(unde|where|fost|mers|umblat|been|went|go|travel\w*|have|did|we|i|am)\b/g, ' '), photos, { ...ctx, now });
    const counts = new Map<string, PhotoView[]>();
    for (const p of f.exact) { const name = placeOf(p)[0]; if (name) counts.set(name, [...(counts.get(name) ?? []), p]); }
    const top = [...counts].sort((a, b) => b[1].length - a[1].length).slice(0, 5);
    return { kind: 'where', query: input.trim(), places: top.map(([name, l]) => ({ name, count: l.length })), photos: top.map(([, l]) => l[0]) };
  }
  // „Câte poze am cu Ana?”: un număr, cu pozele. Fără subiect: statisticile de mai jos.
  if (has(q, /\b(cate|cati|how many)\b/)) {
    const subject = q.replace(/\b(cate|cati|how many|poze|pozele|fotografii|photos?|am|ai|have|i|do|with|cu|de)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (subject) {
      const inner = answer(subject, photos, now, ctx);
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
  if (has(q, /\b(whatsapp|whats app|primite|descarcat|download|telegram|messenger)\w*/) && has(q, /\b(curat|sterge|elibere|scap|ordine|clean|delete|remove|tidy)\w*/)) return { kind: 'cleanFolders' };
  if (has(q, /\b(curat|sterge|duplicat|dubluri|serii|spatiu|elibere|clean|delete|duplicate|bursts?|free up|space)\w*/)) {
    if (has(q, /\b(neclar|miscat|blurat|blurry|blurred)\w*/)) return { kind: 'cleanBlurry', photos: selectBlurry(photos.filter(p => !p.aside && p.status !== 'selected')).filter(p => !hasLife(p)) };
    const s = seriesExtras(photos);
    const old = now - 30 * 86_400_000;
    return { kind: 'cleanup', photos: s.extras, sets: s.sets, screenshots: photos.filter(p => p.aside === 'screenshot' && photoTime(p) < old).length, bytes: s.extras.reduce((n, p) => n + (p.sizeBytes ?? 0), 0) };
  }
  if (has(q, /\b(ordine|ordoneaz\w*|tidy|organi[sz]e|in order)\b/)) return { kind: 'order' };
  if (has(q, /\b(astept|asteapt|nesortat|de vazut|sorteaz|waiting|unsorted|to review|sort)\w*/)) return { kind: 'waiting', photos: photos.filter(isWaiting) };
  // „Fă un Reel cu Ada din vacanță”: caută pozele, apoi le face Reel (nu doar deschide Studio).
  if (has(q, /\b(reel|reels|tiktok|filmulet|film|video|clip|movie)\w*/)) {
    const subject = q.replace(/\b(fa|faci|fami|fa mi|creeaza|creaza|vreau|un|o|niste|mi|imi|make|me|a|reels?|tiktok|filmulet\w*|film\w*|video\w*|clip\w*|movie|din|cu|with|from|of)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (!subject) return { kind: 'reel', query: '', ids: reelPicks(photos, 12, now) };
    const inner = answer(subject, photos, now, ctx);
    if (inner.kind === 'results') return { kind: 'reel', query: subject, ids: bestForReel(inner.photos) };
    return { kind: 'reel', query: subject, ids: [] };
  }
  if (has(q, /\b(colaj|collage)\w*/)) {
    const subject = q.replace(/\b(fa|faci|fami|fa mi|creeaza|creaza|vreau|un|o|niste|mi|imi|make|me|a|colaj\w*|collage\w*|din|cu|with|from|of)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (!subject) return { kind: 'collage', query: '', photos: photos.filter(p => p.status === 'selected' && !p.aside).sort((a, b) => photoTime(b) - photoTime(a)).slice(0, 12) };
    const inner = answer(subject, photos, now, ctx);
    return { kind: 'collage', query: subject, photos: inner.kind === 'results' ? inner.photos.slice(0, 12) : [] };
  }
  if (has(q, /\bstudio\b/)) return { kind: 'studio' };
  // „Fă un album cu Luca”: pozele cu Luca, cu „Album în telefon” dedesubt; „album” nu e ceva de căutat în poze.
  if (has(q, /\balbum\w*/)) {
    const subject = q.replace(/\b(fa|faci|fami|fa mi|creeaza|creaza|vreau|un|o|mi|imi|make|me|a|an|create|album\w*|cu|with|from|of)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (!subject) return { kind: 'studio' };
    const inner = answer(subject, photos, now, ctx);
    return inner.kind === 'results' || inner.kind === 'none' ? { ...inner, query: input.trim() } : inner;
  }
  // „bonurile”, „facturi”, „acte mașina”: documentele puse deoparte, fără să ghicească forma cuvântului.
  if (has(q, /\b(bon|bonuri|bonurile|bonul|factur|chitant|acte|actele|document|receipt|invoice)\w*/)) {
    const docs = photos.filter(p => p.aside === 'document').sort((a, b) => photoTime(b) - photoTime(a));
    const extra = q.replace(/\b(arata\w*|mi|imi|toate|pozele|poze|cu|de|la|bon\w*|factur\w*|chitant\w*|acte\w*|document\w*|receipts?|invoices?)\b/g, ' ').replace(/\s+/g, ' ').trim();
    const narrowed = extra ? searchPhotos(docs, extra) : docs;
    if (narrowed.length) return { kind: 'results', query: input.trim(), photos: narrowed, best: false };
    if (docs.length && !extra) return { kind: 'results', query: input.trim(), photos: docs, best: false };
  }

  // Restul e o căutare: aceeași ca în Galerie (smartSearch.ts), cu etichete, greșeli și ordine.
  // „Care e cea mai frumoasă poză cu Mama?”: una, nu zece; „care” nu e un cuvânt de căutat.
  const f = find(input.replace(/^\s*(care|which|what)\s+(e|este|sunt|is|are)\s+/i, ''), photos, { ...ctx, now });
  if (!asksSomething(f.u) || !(f.exact.length)) return { kind: 'none', query: input.trim(), found: f };
  const story = /^(ce am facut|ce s a intamplat|ce facem|what did (we|i) do|what happened)\b/.test(q);
  const list = story ? [...f.exact].sort((a, b) => Number(spoiled(a)) - Number(spoiled(b)) || peopleFirst(a) - peopleFirst(b) || photoTime(a) - photoTime(b)) : f.exact;
  const onlyOne = f.u.best && /\b(cea mai (buna|frumoasa|reusita)|(best|prettiest|nicest) (photo|picture|shot))\b/.test(q);
  return { kind: 'results', query: input.trim(), photos: onlyOne ? list.slice(0, 1) : list, best: f.u.best, found: f, ...(story ? { story } : {}) };
}
