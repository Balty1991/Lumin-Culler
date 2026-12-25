import '@fontsource-variable/fraunces/wght-italic.css';
import './v38-creatii.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { maybeAskForReview } from '../state/reviewPrompt';
import { useStore } from '../state/store';
import { readBirthdays } from './birthdays';
import { CARD_STYLES, occasionsFor, cardBlob, cardPicks, cardSize, cardTexts, dueCards, loadCardFonts, renderCard, type CardFormat, type CardStyle, type DueCard } from './cards';
import { loadImage, shareCollage } from './collage';
import { PhotoPicker } from './CollageCreator';
import { useTr } from './context';
import { Shot } from './creationShots';
import { photoTime } from './days';
import { Icon } from './icons';
import { saveEditedBlob } from './saveEdited';
import { appCaption } from './shareCards';
import { learnFromShare } from './signals';
import { useHoldAnalysis } from './useHoldAnalysis';
import { useLxPhotos } from './useLxPhotos';

/** Felicitarea care își are rostul azi; în afara sărbătorilor, cea de zi de naștere. */
export function todaysCard(locale: string, now = Date.now()): DueCard {
  return dueCards(now, locale, readBirthdays())[0] ?? { occasion: 'birthday', days: 0, year: new Date(now).getFullYear() };
}

/**
 * lumin/CardCreator.tsx
 * Felicitarea: o poză aleasă de AI, un mesaj scurt pe care îl scrii cum vrei și trei stiluri.
 * Se deschide gata făcută; tot ce e aici schimbă ceva deja frumos, nu cere ceva ca să înceapă.
 */
export function CardCreator({ card, onClose }: { card?: DueCard; onClose: () => void }) {
  useHoldAnalysis();
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const premiumLocked = useStore(s => s.premiumLocked);
  const all = useLxPhotos();
  const [due] = useState(() => dueCards(Date.now(), locale, readBirthdays()));
  const [what, setWhat] = useState<DueCard>(() => card ?? todaysCard(locale));
  const [style, setStyle] = useState<CardStyle>('album');
  const [format, setFormat] = useState<CardFormat>('portrait');
  const [text, setText] = useState(() => cardTexts(tr, what));
  const [edited, setEdited] = useState(false);
  const byId = useMemo(() => new Map(all.map(p => [p.id, p])), [all]);
  // Propunerile rămân pe loc cât e ecranul deschis: altfel banda se rearanja sub deget în timpul citirii.
  const [picks, setPicks] = useState(() => cardPicks(all, what));
  const [photoId, setPhotoId] = useState<string | undefined>(() => picks[0]);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const minis = useRef<Partial<Record<CardStyle, HTMLCanvasElement | null>>>({});

  useEffect(() => {
    if (!photoId) return;
    let alive = true;
    setFailed(false);
    void loadImage(photoId).then(i => { if (alive) { if (i) setImg(i); else setFailed(true); } });
    return () => { alive = false; };
  }, [photoId]);

  useEffect(() => {
    if (!img) return;
    let alive = true;
    void loadCardFonts(text.title + text.message).then(() => {
      if (!alive) return;
      const spec = { style, occasion: what.occasion, ...text };
      const { w, h } = cardSize(format);
      const c = canvas.current;
      if (c) { c.width = w / 2; c.height = h / 2; const x = c.getContext('2d'); if (x) renderCard(x, c.width, c.height, img, spec); }
      for (const s of CARD_STYLES) {
        const m = minis.current[s], x = m?.getContext('2d');
        if (m && x) renderCard(x, m.width, m.height, img, { ...spec, style: s });
      }
    });
    return () => { alive = false; };
  }, [img, style, format, text, what.occasion]);

  const choose = (next: DueCard) => {
    setWhat(next);
    // Ce a scris omul rămâne al lui; doar textul propus se schimbă cu ocazia.
    if (!edited) setText(cardTexts(tr, next));
    const list = cardPicks(all, next);
    setPicks(list);
    if (next.name !== what.name && list[0]) setPhotoId(list[0]);
  };
  const write = (patch: Partial<typeof text>) => { setEdited(true); setText(t => ({ ...t, ...patch })); };

  const run = async (then: (blob: Blob) => Promise<void>) => {
    if (!img) return;
    setBusy(true);
    try {
      const blob = await cardBlob(img, { style, occasion: what.occasion, ...text }, format);
      if (blob) await then(blob); else useStore.getState().setNotice(tr('v38.cre.card.failed'));
    } catch { useStore.getState().setNotice(tr('v38.cre.card.failed')); } finally { setBusy(false); }
  };
  const send = () => run(async blob => {
    await shareCollage(blob, `cherrypic-felicitare-${Date.now()}.jpg`, appCaption(text.title, tr('lx.share.cta')));
    const p = photoId ? byId.get(photoId) : undefined;
    if (p) void learnFromShare([p]);
    maybeAskForReview(1);
  });
  const save = () => run(async blob => {
    const ok = await saveEditedBlob(blob, 'felicitare');
    useStore.getState().setNotice(tr(ok ? 'v38.cre.card.saved' : 'v38.cre.card.failed'));
  });

  // Ocaziile de azi întâi (cu numele sărbătoritului), apoi celelalte, oricând.
  const others = occasionsFor(locale).filter(o => !due.some(d => d.occasion === o && !d.name)).map((occasion): DueCard => ({ occasion, days: 0, year: new Date().getFullYear() + (occasion === 'newyear' && new Date().getMonth() > 0 ? 1 : 0) }));
  const chips = [...due, ...others];
  const same = (a: DueCard, b: DueCard) => a.occasion === b.occasion && a.name === b.name;
  const pool = useMemo(() => all.filter(p => !p.aside && p.status !== 'rejected').sort((a, b) => photoTime(b) - photoTime(a)), [all]);
  const strip = [...new Set([...(photoId ? [photoId] : []), ...picks.slice(0, 12)])].sort((a, b) => picks.indexOf(a) - picks.indexOf(b));

  return createPortal(
    <div className="lx rc v38-card" role="dialog" aria-modal="true" aria-label={tr('v38.cre.t.card')}>
      <header className="v38-card-top">
        <button className="v38-round" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
        <b>{tr('v38.cre.t.card')}</b>
        <button className="v38-link" disabled={busy || !img} onClick={() => void save()}>{tr('lx.collage.save')}</button>
      </header>
      <div className="v38-card-scroll">
        <div className="v38-card-stage">
          {failed ? <p className="lx-hint center">{tr('v38.cre.card.noPhoto')}</p>
            : <canvas ref={canvas} className={img ? `f-${format}` : `f-${format} wait`} width={540} height={675} role="img" aria-label={`${text.title} ${text.message}`} />}
        </div>
        <div className="v38-card-styles" role="radiogroup" aria-label={tr('v38.cre.card.style')}>
          {CARD_STYLES.map(s => (
            <button key={s} role="radio" aria-checked={style === s} onClick={() => setStyle(s)}>
              <canvas ref={el => { minis.current[s] = el; }} width={176} height={220} aria-hidden="true" />
              <small>{tr(`v38.cre.card.style.${s}`)}</small>
            </button>
          ))}
        </div>
        <div className="v38-row v38-card-photos" role="group" aria-label={tr('v38.cre.card.photo')}>
          <button className="more" onClick={() => setPicking(true)}><Icon name="search" size={20} /><small>{tr('v38.cre.card.otherPhoto')}</small></button>
          {strip.map(id => { const p = byId.get(id); return p ? <button key={id} className={id === photoId ? 'on' : ''} aria-pressed={id === photoId} aria-label={tr('v38.cre.card.usePhoto')} onClick={() => setPhotoId(id)}><Shot photo={p} /></button> : null; })}
        </div>
        <div className="v38-row v38-chips" role="radiogroup" aria-label={tr('v38.cre.card.occasion')}>
          {chips.map(c => <button key={c.occasion + (c.name ?? '')} role="radio" aria-checked={same(c, what)} onClick={() => choose(c)}>{c.name ? tr('v38.cre.card.o.birthdayName', { name: c.name }) : tr(`v38.cre.card.o.${c.occasion}`)}</button>)}
        </div>
        <label className="v38-field"><span>{tr('v38.cre.card.titleLabel')}</span><input value={text.title} maxLength={40} onChange={e => write({ title: e.target.value })} /></label>
        <label className="v38-field"><span>{tr('v38.cre.card.msgLabel')}</span><textarea rows={2} value={text.message} maxLength={110} onChange={e => write({ message: e.target.value })} /></label>
        <div className="v38-chips v38-card-format" role="radiogroup" aria-label={tr('lx.cc.format')}>
          {(['portrait', 'story'] as const).map(f => <button key={f} role="radio" aria-checked={format === f} onClick={() => setFormat(f)}>{tr(`v38.cre.card.f.${f}`)}</button>)}
        </div>
        {premiumLocked && <button className="v38-link quiet" onClick={() => useStore.getState().gatePremium('film')}>{tr('v38.cre.card.brandNote')}</button>}
      </div>
      <div className="v38-card-foot"><button className="v38-cta" disabled={busy || !img} onClick={() => void send()}>{tr('v38.cre.card.send')}</button></div>
      {picking && <PhotoPicker pool={pool} chosen={photoId ? [photoId] : []} max={1} single onDone={([id]) => { if (id) setPhotoId(id); setPicking(false); }} />}
    </div>,
    document.body
  );
}
