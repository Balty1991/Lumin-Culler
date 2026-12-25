import { plural, t, type Locale } from '../i18n';

/** Ce spune aplicația după coș: doar ce s-a întâmplat. Înainte, la o poză: „Am protejat 0 poze… 0 documente…”. */
export function trashSummary(locale: Locale, n: { trashed: number; protected: number; aside: number }): string {
  return [
    n.trashed ? t(locale, plural(n.trashed, 'v40.test.trash.one', 'v40.test.trash'), { count: n.trashed }) : t(locale, 'v40.test.trash.none'),
    n.protected ? t(locale, plural(n.protected, 'v40.test.trash.family.one', 'v40.test.trash.family'), { count: n.protected }) : '',
    n.aside ? t(locale, plural(n.aside, 'v40.test.trash.aside.one', 'v40.test.trash.aside'), { count: n.aside }) : ''
  ].filter(Boolean).join(' ');
}
