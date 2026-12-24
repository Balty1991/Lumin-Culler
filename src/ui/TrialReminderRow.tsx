import { useEffect, useState } from 'react';
import { useStore } from '../state/store';
import { intlTag, t } from '../i18n';
import { checkNotificationAccess, requestNotificationAccess, type NotificationAccess } from '../core/nativeNotifications';
import { scheduleTrialReminder, trialEndSub, trialReminderAt } from '../lumin/trialReminder';

/**
 * ui/TrialReminderRow.tsx
 * Mementoul dinaintea primei plăți. Se promite doar dacă telefonul chiar îl poate arăta: fără voie de
 * notificări, un buton care o cere; refuzată, spus pe față că nu va veni.
 */
export function TrialReminderRow() {
  const locale = useStore(s => s.locale);
  const tr = (key: string, params?: Record<string, string | number>) => t(locale, key, params);
  const at = trialReminderAt();
  const [access, setAccess] = useState<NotificationAccess | null>(null);
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    let alive = true;
    void checkNotificationAccess().then(a => { if (alive) setAccess(a); });
    return () => { alive = false; };
  }, []);
  if (at === null || access === null) return null;
  const date = new Intl.DateTimeFormat(intlTag(locale), { day: 'numeric', month: 'long' }).format(at);
  if (access === 'granted') return <p className="v38p-note" role="status">{tr('v38.pro.remind.on', { date })}</p>;
  if (refused || access !== 'denied') return <p className="v38p-note" role="status">{tr('v38.pro.remind.off')}</p>;
  const ask = async () => {
    const got = await requestNotificationAccess();
    setAccess(got);
    if (got === 'granted') scheduleTrialReminder({ title: tr('lx.trialEnd.title', { count: 2 }), body: trialEndSub(tr, locale) });
    else setRefused(true);
  };
  return <button className="v38p-second" onClick={() => void ask()}>{tr('v38.pro.remind.ask')}</button>;
}
