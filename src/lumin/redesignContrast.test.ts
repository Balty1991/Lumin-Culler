// Contrastul culorilor noi din redesign-c.css (Etapa 0, P1): perechile pe
// care stă textul trebuie să treacă de 4,5:1 pe AMBELE teme. Valorile se
// citesc din fișierul CSS însuși — dacă cineva schimbă o nuanță acolo,
// testul judecă nuanța nouă, nu o copie din test.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../..');
const css = readFileSync(resolve(root, 'src/lumin/redesign-c.css'), 'utf8');
const mainTsx = readFileSync(resolve(root, 'src/main.tsx'), 'utf8');

function blockVars(selector: RegExp): Record<string, string> {
  const m = css.match(selector);
  if (!m) throw new Error(`blocul ${selector} lipsește din redesign-c.css`);
  const out: Record<string, string> = {};
  for (const v of m[1].matchAll(/(--rc-[a-z-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[v[1]] = v[2];
  return out;
}

const dark = blockVars(/^\.rc \{([^}]*)\}/m);
// Blocul luminos redefinește doar o parte din variabile; restul (cireașa și
// textul ei) se moștenesc din blocul de bază — la fel ca în CSS-ul real.
const light = { ...dark, ...blockVars(/:root\[data-theme="light"\] \.rc \{([^}]*)\}/) };

function luminance(hex: string): number {
  const ch = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function ratio(fg: string, bg: string): number {
  const [a, b] = [luminance(fg), luminance(bg)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const PAIRS: Array<[string, string, string]> = [
  // [etichetă, variabila de text, variabila de fundal]
  ['text pe fundal', '--rc-ink', '--rc-bg'],
  ['text pe suprafață', '--rc-ink', '--rc-surface'],
  ['text pe placă evidențiată', '--rc-ink', '--rc-raised'],
  ['text secundar pe fundal', '--rc-dim', '--rc-bg'],
  ['text secundar pe suprafață', '--rc-dim', '--rc-surface'],
  ['text pe pastilă', '--rc-pill-ink', '--rc-pill-bg'],
  ['text închis pe cireașă', '--rc-accent-ink', '--rc-accent'],
  ['text secundar pe cireașă', '--rc-accent-dim', '--rc-accent'],
  ['sclipirea globului pe glob', '--rc-orb-ink', '--rc-orb-bg'],
];

describe('redesign C+D — contrast ≥ 4,5:1', () => {
  for (const [name, vars] of [['tema închisă', dark], ['tema luminoasă', light]] as const) {
    for (const [label, fg, bg] of PAIRS) {
      it(`${name}: ${label} (${fg} pe ${bg})`, () => {
        expect(vars[fg], `${fg} lipsește din blocul temei`).toBeTruthy();
        expect(vars[bg], `${bg} lipsește din blocul temei`).toBeTruthy();
        expect(ratio(vars[fg], vars[bg])).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it('cireașa ca umplere numerică pe suprafața închisă trece și ca text mare', () => {
    // Pe tema închisă, cifrele plăcilor pot fi cireașă pe #121212 (≥ 4,5).
    // Pe luminos NU: acolo cireașa e doar umplere, cu text închis pe ea.
    expect(ratio(dark['--rc-accent'], dark['--rc-surface'])).toBeGreaterThanOrEqual(4.5);
    expect(ratio(light['--rc-accent'], light['--rc-surface'])).toBeLessThan(4.5);
  });

  it('un singur gradient în tot fișierul: cel negru de peste poze (.rc-shade)', () => {
    expect(css.match(/linear-gradient/g)).toHaveLength(1);
    expect(css).toMatch(/\.rc-shade \{[^}]*linear-gradient/);
  });

  it('importul redesign-c.css e ultimul din lanțul global (după palettes.css)', () => {
    const palettes = mainTsx.indexOf("import './palettes.css'");
    const redesign = mainTsx.indexOf("import './lumin/redesign-c.css'");
    expect(palettes).toBeGreaterThan(-1);
    expect(redesign).toBeGreaterThan(palettes);
  });
});
