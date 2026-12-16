/**
 * lumin/FirstMinuteCard.tsx
 * Cifra din primul minut (raportul Muse val 2, S4-1/S4-7): cât citirea galeriei
 * rulează, copiile identice găsite până acum și spațiul ocupat degeaba. Doar
 * cifre reale: fără copii găsite, cardul nu apare. „Până acum” spune cinstit că
 * citirea nu s-a terminat; nimic nu se șterge de aici.
 */
import { useLx } from './lxStore';
import { useStore } from '../state/store';
import { useTr } from './context';
import { formatBytes } from '../core/freedSpace';

export function FirstMinuteCard() {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const reader = useLx(s => s.reader);
  const wow = useLx(s => s.wow);
  const setTab = useLx(s => s.setTab);
  if (!reader || !wow || wow.duplicates < 1) return null;
  return (
    <section className="lx-card lx-wow" role="status">
      <span className="lx-eyebrow">{tr('lx.wow.eyebrow')}</span>
      <b>{tr('lx.wow.soFar', { count: wow.duplicates, size: formatBytes(wow.wastedBytes, locale) })}</b>
      <button type="button" className="lx-btn ghost small" onClick={() => setTab('clean')}>{tr('lx.wow.show')}</button>
    </section>
  );
}
