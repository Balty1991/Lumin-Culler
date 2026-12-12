import { necesitaDe } from '../i18n';

/**
 * Timpul relativ pentru jurnalul AI (și, mâine, pentru orice alt rând care
 * azi arată o dată absolută): „acum 2 ore" se citește dintr-o privire,
 * „12 dec., 14:03" cere o oprire.
 *
 * Funcție pură: primește momentul și „acum"-ul ca parametri, nu citește
 * ceasul sistemului — de aceea e testabilă fără ceas fals. Șabloanele stau
 * aici, în cod, ca la `formatScanLine` din scanSummary: sunt două limbi și
 * o mână de forme, nu un dicționar întreg.
 *
 * Pragurile (după timpul scurs, nu după zilele din calendar):
 * - sub un minut: „chiar acum" / „just now" (și pentru momente din viitor —
 *   ceasul telefonului poate fi dat cu câteva secunde înainte);
 * - minute: „acum un minut" la 1, apoi „acum N minute";
 * - ore: „acum o oră" la 1, apoi „acum N ore";
 * - o zi (24–47 de ore): „ieri" / „yesterday";
 * - 2–6 zile: „acum N zile" / „N days ago";
 * - de la 7 zile în sus: data absolută, în exact formatul pe care jurnalul
 *   îl folosea pentru toate rândurile („12 dec., 14:03" / „12 Dec, 14:03").
 *
 * Pluralul românesc urmează regula reală, prin `necesitaDe` (aceeași din
 * i18n, clasele CLDR „few"/„other"): fără „de" la 2–19 („acum 2 ore",
 * „acum 19 minute"), cu „de" de la 20 în sus („acum 20 de minute",
 * „acum 23 de ore"). Engleza folosește formele complete („5 minutes ago",
 * nu „5 min ago") — jurnalul e o pagină de citit, nu o insignă.
 */
export function formatRelativeTime(at: number, now: number, lang: 'ro' | 'en' = 'ro'): string {
  if (!Number.isFinite(at) || !Number.isFinite(now)) return '';
  const diffMs = now - at;
  if (diffMs < 60_000) return lang === 'ro' ? 'chiar acum' : 'just now';

  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) {
    if (lang === 'en') return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
    if (minutes === 1) return 'acum un minut';
    return `acum ${minutes}${necesitaDe(minutes) ? ' de' : ''} minute`;
  }

  const hours = Math.floor(diffMs / 3_600_000);
  if (hours < 24) {
    if (lang === 'en') return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
    if (hours === 1) return 'acum o oră';
    return `acum ${hours}${necesitaDe(hours) ? ' de' : ''} ore`;
  }

  const days = Math.floor(diffMs / 86_400_000);
  if (days === 1) return lang === 'ro' ? 'ieri' : 'yesterday';
  if (days < 7) {
    if (lang === 'en') return `${days} days ago`;
    return `acum ${days}${necesitaDe(days) ? ' de' : ''} zile`;
  }

  // De la o săptămână în sus, data absolută — același format ca în
  // AiJournal până la cablarea acestei funcții.
  return new Date(at).toLocaleString(lang === 'ro' ? 'ro-RO' : 'en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  });
}
