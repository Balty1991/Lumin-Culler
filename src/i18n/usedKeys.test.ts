// Santinela cheilor (val 13 C): după ștergerea cheilor moarte, orice cheie scrisă
// literal într-un apel tr('…') / t(locale, '…') din cod trebuie să existe în română.
// t() cade pe cheia brută la lipsă — fără test, greșeala s-ar vedea doar în APK.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ro } from './ro';

const SRC = resolve(__dirname, '..');
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== 'i18n') walk(p, out); }
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) && !name.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

describe('cheile folosite în cod există în dicționar', () => {
  it('fiecare tr(\'…\') / t(x, \'…\') literal are text în ro.ts', () => {
    const missing: string[] = [];
    for (const file of walk(SRC)) {
      const code = readFileSync(file, 'utf8');
      const re = /\b(?:tr|t)\(\s*(?:[A-Za-z_$][\w$.]*\s*,\s*)?['"]([a-zA-Z][\w]*(?:\.[\w]+)+)['"]/g;
      for (const m of code.matchAll(re)) {
        if (!(m[1] in ro)) missing.push(`${file.slice(SRC.length + 1)}: ${m[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('numele de stare compuse există pentru toate cele 5 stări (val 15, C-24)', () => {
    const statuses = ['pending', 'selected', 'candidate', 'rejected', 'review'];
    const missing = statuses.flatMap(st => [`store.statusLabel.${st}`, `lx.activity.status.${st}`]).filter(k => !(k in ro));
    expect(missing).toEqual([]);
  });
});
