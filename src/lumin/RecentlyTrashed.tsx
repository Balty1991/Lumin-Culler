import { useEffect, useState } from 'react';
import { db } from '../core/db';
import { trashedNativePhotos, untrashNativePhotos } from '../core/nativeMediaLibrary';
import { useStore } from '../state/store';
import { useTr } from './context';
import { readWholeGallery } from './galleryReader';
import { onLastTrash } from '../state/lastTrash';

/**
 * lumin/RecentlyTrashed.tsx
 * „Șterse recent”: pozele mutate în coșul Android, puse înapoi de aici. Galeria Xiaomi (și a altor
 * telefoane) are coșul ei și nu le arată, așa că omul credea că s-au șters definitiv (raportat).
 * Lista vine din coșul Android (cu miniatura dată de sistem) și din jurnalul Cherrypic (miniatura
 * păstrată la ștergere). Android le golește singur după ~30 de zile.
 */
interface Item { uri: string; at: number; src?: string }

const MONTH = 30 * 86_400_000;

async function loadItems(): Promise<Item[]> {
  const [native, mine] = await Promise.all([trashedNativePhotos(), db.trashed.toArray().catch(() => [])]);
  const out = new Map<string, Item>();
  const mineBy = new Map(mine.map(m => [m.uri, m]));
  // Doar ce a mutat Cherrypic în coș (jurnalul aplicației), nu tot coșul telefonului: altfel apăreau
  // și pozele șterse din alte aplicații (raportat: „ar trebui să arate doar ce aplicația a șters”).
  // Coșul Android, când se poate citi, dă miniatura și spune ce e încă acolo.
  const nativeBy = new Map(native.map(n => [n.uri, n]));
  const since = Date.now() - MONTH;
  for (const m of mine) {
    const n = nativeBy.get(m.uri);
    if (native.length && !n) continue; // pus înapoi sau golit de Android
    if (!native.length && m.at < since) continue;
    out.set(m.uri, { uri: m.uri, at: m.at, src: n?.thumb ? `data:image/jpeg;base64,${n.thumb}` : m.thumb ? URL.createObjectURL(m.thumb) : undefined });
  }
  if (native.length) {
    const gone = mine.filter(m => !nativeBy.has(m.uri)).map(m => m.uri);
    if (gone.length) void db.trashed.bulkDelete(gone).catch(() => undefined);
  }
  return [...out.values()].sort((a, b) => b.at - a.at);
}

export function RecentlyTrashed() {
  const tr = useTr();
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => onLastTrash(() => setTick(t => t + 1)), []);
  useEffect(() => {
    let alive = true;
    let urls: string[] = [];
    void loadItems().then(l => {
      urls = l.flatMap(i => (i.src?.startsWith('blob:') ? [i.src] : []));
      if (alive) setItems(l); else urls.forEach(u => URL.revokeObjectURL(u));
    });
    // Miniaturile din jurnal sunt blob-uri: eliberate la reîncărcare, nu ținute la nesfârșit.
    return () => { alive = false; urls.forEach(u => URL.revokeObjectURL(u)); };
  }, [tick]);
  if (!items.length) return null;

  const restore = async (uris: string[]) => {
    if (!uris.length) return;
    setBusy(true);
    try {
      const r = await untrashNativePhotos(uris);
      if (!r.cancelled) {
        await db.trashed.bulkDelete(uris).catch(() => undefined);
        useStore.getState().setNotice(tr('lx.undo.done', { count: uris.length }));
        setPicked(new Set());
        void readWholeGallery(true);
        setTick(t => t + 1);
      }
    } catch {
      useStore.getState().setNotice(tr('lx.undo.failed'));
    } finally { setBusy(false); }
  };
  const shown = open ? items : items.slice(0, 8);
  const toggle = (u: string) => setPicked(s => { const n = new Set(s); if (n.has(u)) n.delete(u); else n.add(u); return n; });

  return (
    <section className="lx-card lx-trashed">
      <span className="lx-eyebrow">{tr('lx.trashed.eyebrow')}</span>
      <b>{tr('lx.trashed.title', { count: items.length })}</b>
      <span>{tr('lx.trashed.sub')}</span>
      <div className="lx-trashed-grid">
        {shown.map(it => (
          <button key={it.uri} className={picked.has(it.uri) ? 'on' : ''} onClick={() => toggle(it.uri)} aria-pressed={picked.has(it.uri)} aria-label={tr('lx.trashed.pick')}>
            {it.src ? <img src={it.src} alt="" draggable={false} /> : <span className="lx-thumb-empty" />}
            {picked.has(it.uri) && <i aria-hidden="true">✓</i>}
          </button>
        ))}
      </div>
      {items.length > 8 && !open && <button className="lx-link" onClick={() => setOpen(true)}>{tr('lx.clean.more', { count: items.length - 8 })}</button>}
      <div className="lx-decide-actions">
        {picked.size > 0
          ? <button className="lx-btn primary" disabled={busy} onClick={() => void restore([...picked])}>{tr('lx.trashed.restorePicked', { count: picked.size })}</button>
          : <button className="lx-btn ghost" disabled={busy} onClick={() => void restore(items.map(i => i.uri))}>{tr('lx.trashed.restoreAll', { count: items.length })}</button>}
      </div>
    </section>
  );
}
