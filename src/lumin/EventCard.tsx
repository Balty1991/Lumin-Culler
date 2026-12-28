import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, type PhotoView } from '../state/store';
import { getLoadedPlaceIndex, loadPlaceIndex } from '../core/placeNames';
import { useTr } from './context';
import { useLx } from './lxStore';
import { Thumb } from './Thumb';
import { answerEvent, EVENT_MIN, eventOfToday, markEventShown, saveEvent, tripTitle, type EventOffer } from './eventOffer';

/**
 * lumin/EventCard.tsx
 * Albumul propus pe Azi: coperta, numele și câte poze bune are. Omul îl păstrează, îi pune alt nume sau spune nu.
 */
/**
 * Propunerea de azi, căutată când telefonul e liber: trece prin toată galeria (~50 ms pe calculator la 30.000 de
 * poze), deci nu la desenare și nu la fiecare alegere, doar când se schimbă câte poze sunt sau albumele.
 */
export function useEventOffer(photos: readonly PhotoView[], on: boolean): { offer: EventOffer | null; clear: () => void } {
  const locale = useStore(s => s.locale);
  const collections = useStore(s => s.collections);
  const [found, setFound] = useState<EventOffer | null>(null);
  const latest = useRef(photos);
  latest.current = photos;
  useEffect(() => {
    if (!on) { setFound(null); return; }
    const w = window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    const run = () => setFound(eventOfToday({ photos: latest.current, collections, locale }));
    if (w.requestIdleCallback && w.cancelIdleCallback) { const id = w.requestIdleCallback(run, { timeout: 2000 }); return () => w.cancelIdleCallback!(id); }
    const id = window.setTimeout(run, 60);
    return () => window.clearTimeout(id);
  }, [on, photos.length, collections, locale]);
  // Ce a fost scos sau ascuns între timp iese și din propunere.
  const offer = useMemo(() => {
    if (!found) return null;
    const ids = new Set(found.photos.map(p => p.id));
    const live = photos.filter(p => ids.has(p.id) && p.status !== 'rejected').sort((a, b) => a.capturedAt! - b.capturedAt!);
    if (live.length < EVENT_MIN) return null;
    return { ...found, photos: live, cover: live.find(p => p.id === found.cover.id) ?? live[0] };
  }, [found, photos]);
  return { offer, clear: () => setFound(null) };
}

export function EventCard({ offer, onDone }: { offer: EventOffer; onDone: () => void }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const [places, setPlaces] = useState(getLoadedPlaceIndex);
  const [busy, setBusy] = useState(false);
  useEffect(() => { markEventShown(offer.id); }, [offer.id]);
  // Lista de locuri e în aplicație și se deschide doar pentru o ieșire departe de casă; nimic nu pleacă de pe telefon.
  const far = !!offer.home;
  useEffect(() => {
    if (!far || places) return;
    let alive = true;
    void loadPlaceIndex().then(i => { if (alive && i) setPlaces(i); });
    return () => { alive = false; };
  }, [far, places]);
  const title = far && places ? tripTitle(offer, locale, places) : offer.title;

  const keep = async (name: string, typed: boolean) => {
    setBusy(true);
    try { if (await saveEvent(offer, name, offer.photos, typed)) onDone(); } finally { setBusy(false); }
  };
  const rename = async () => {
    const name = await useStore.getState().askPrompt(tr('v41.event.prompt'), title, { confirmLabel: tr('v41.event.keep') });
    if (name?.trim()) await keep(name, name.trim() !== title);
  };
  const refuse = () => { answerEvent(offer); useStore.getState().setNotice(tr('v41.event.refused')); onDone(); };

  return (
    <section className="v41-event">
      <button className="v38-row-main" onClick={() => useLx.getState().openViewer(offer.photos.map(p => p.id), 0)} aria-label={tr('v41.event.see', { name: title })}>
        <span className="v38-row-pic" aria-hidden="true"><Thumb id={offer.cover.id} lqip={offer.cover.lqip} edits={offer.cover.edits} /></span>
        <span className="v38-row-text"><b>{title}</b><span>{tr('v41.event.ask', { count: offer.photos.length })}</span></span>
        <span className="v38-row-chev" aria-hidden="true">›</span>
      </button>
      <div className="v41-event-go">
        <button className="lx-btn primary" disabled={busy} onClick={() => void keep(title, false)}>{tr('v41.event.yes')}</button>
        <button className="lx-btn ghost" disabled={busy} onClick={() => void rename()}>{tr('v41.event.other')}</button>
        <button className="lx-btn ghost" disabled={busy} onClick={refuse}>{tr('v41.event.no')}</button>
      </div>
    </section>
  );
}
