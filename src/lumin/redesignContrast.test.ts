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
  // Toate blocurile cu selectorul dat, îmbinate în ordinea din fișier —
  // etapa 0b adaugă blocuri .rc noi (variabilele vechi, neutralizate),
  // iar în CSS câștigă ultima declarație, ca aici.
  const blocks = [...css.matchAll(new RegExp(selector.source, 'gm'))];
  if (!blocks.length) throw new Error(`blocul ${selector} lipsește din redesign-c.css`);
  const out: Record<string, string> = {};
  for (const m of blocks) {
    for (const v of m[1].matchAll(/(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[v[1]] = v[2];
    // Direcția „Album”: variabilele vechi trimit la cele noi (--bg: var(--rc-bg)) —
    // se păstrează trimiterea și se rezolvă după ce toate blocurile sunt citite.
    for (const v of m[1].matchAll(/(--[a-z0-9-]+):\s*var\((--[a-z0-9-]+)\)\s*;/g)) out[v[1]] = `var(${v[2]})`;
  }
  return out;
}

function resolveVars(vars: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of Object.keys(vars)) {
    let v = vars[k];
    for (let i = 0; i < 5 && v.startsWith('var('); i++) v = vars[v.slice(4, -1)] ?? v;
    out[k] = v;
  }
  return out;
}

const dark = resolveVars(blockVars(/^\.rc \{([^}]*)\}/m));
// Blocul luminos redefinește doar o parte din variabile; restul (cireașa și
// textul ei) se moștenesc din blocul de bază — la fel ca în CSS-ul real.
const light = resolveVars({ ...blockVars(/^\.rc \{([^}]*)\}/m), ...blockVars(/:root\[data-theme="light"\] \.rc \{([^}]*)\}/) });

// Val 13 E: „Aurora” e o paletă întreagă — se judecă la fel, peste blocurile de bază.
const auroraDark = resolveVars({ ...blockVars(/^\.rc \{([^}]*)\}/m), ...blockVars(/^:root\[data-palette="aurora"\] \.rc \{([^}]*)\}/m) });
const auroraLight = resolveVars({
  ...blockVars(/^\.rc \{([^}]*)\}/m), ...blockVars(/:root\[data-theme="light"\] \.rc \{([^}]*)\}/),
  ...blockVars(/^:root\[data-palette="aurora"\] \.rc \{([^}]*)\}/m), ...blockVars(/^:root\[data-theme="light"\]\[data-palette="aurora"\] \.rc \{([^}]*)\}/m),
});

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
  // Etapa 0b: variabilele sistemului vechi, neutralizate pe .rc — textul
  // randat prin ele (carduri, butoane secundare, insigne PRO) stă pe
  // --surface/--bg, deci perechile astea sunt contrastul lor real.
  ['text (sistem vechi) pe card', '--text', '--surface'],
  ['text (sistem vechi) pe fundal', '--text', '--bg'],
  ['text secundar (sistem vechi) pe card', '--text-dim', '--surface'],
  ['text secundar (sistem vechi) pe fundal', '--text-dim', '--bg'],
];

describe('redesign C+D — contrast ≥ 4,5:1', () => {
  for (const [name, vars] of [['tema închisă', dark], ['tema luminoasă', light], ['Aurora închisă', auroraDark], ['Aurora luminoasă', auroraLight]] as const) {
    for (const [label, fg, bg] of PAIRS) {
      it(`${name}: ${label} (${fg} pe ${bg})`, () => {
        expect(vars[fg], `${fg} lipsește din blocul temei`).toBeTruthy();
        expect(vars[bg], `${bg} lipsește din blocul temei`).toBeTruthy();
        expect(ratio(vars[fg], vars[bg])).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it('cireașa nu e niciodată text pe suprafață deschisă (doar umplere)', () => {
    // Pe luminos, cireașa pe #f2f2f4 ar fi sub 4,5:1 — de aceea e doar
    // umplere (placa mare, progres), cu textul închis verificat în perechi.
    expect(ratio(light['--rc-accent'], light['--rc-surface'])).toBeLessThan(4.5);
  });

  // Regulile din fișier, fără comentarii: verificările structurale de mai
  // jos judecă regulile reale, nu vorbele din jur.
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...noComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map(m => ({ selector: m[1].trim().replace(/\s+/g, ' '), body: m[2] }));

  it('niciun degrade în afara regulilor permise, numite explicit', () => {
    // Permise: .rc-shade (negrul peste poze, pentru lizibilitate) și
    // inelele de progres (forma lor e un degrade conic, cu cireașa).
    // .rc .rc-tile-shade: negru peste pozele dalelor din Creații (etapa 1) — aceeași familie ca .rc-shade.
    const allowed = ['.rc-shade', '.rc :is(.lx-story-ring, .lx-twin-ring)', '.rc .rc-tile-shade', '.rc .rc-pro-shade',
      // perforațiile benzii de film din previzualizarea „Mini-film” (Creații): formă, nu decor de culoare
      '.rc .rc-pv-strip::before, .rc .rc-pv-strip::after',
      // umbra de jos a sortării, mai densă: textul AI-ului peste poză (aceeași familie ca .rc-shade)
      '.rc .lx-sort .rc-shade',
      // inelul de la finalul chestionarului de gust (val 9, Y6-1): aceeași familie ca inelele de mai sus
      '.rc.tq .tq-ring'];
    const offenders = rules
      .filter(r => r.body.includes('gradient(') && !allowed.includes(r.selector))
      .map(r => r.selector);
    expect(offenders).toEqual([]);
    // Și cel permis peste poze chiar există.
    expect(rules.some(r => r.selector === '.rc-shade' && r.body.includes('linear-gradient'))).toBe(true);
  });

  it('cireașa (--rc-accent) e umplere doar pe placa mare și pe progres', () => {
    // Regulile care au voie să folosească cireașa, numite explicit:
    // placa mare din Curățenie, barele de progres vechi și noi, inelele.
    const allowed = [
      '.rc-tile.accent',
      '.rc-progress.acc > i',
      ':root .rc .lx-progress i',
      '.rc .lx-studio-bar i',
      '.rc :is(.lx-story-ring, .lx-twin-ring)',
      // chestionarul de gust (val 9, Y6-1): inelul, conturul pozei alese, punctele de scor/nimerit
      // și pastila „Gata” (text --rc-accent-ink, perechea verificată mai sus)
      '.rc.tq .tq-ring',
      '.rc.tq .tq-photo.chosen',
      '.rc.tq .tq-score-dot',
      '.rc.tq .tq-badge.hit::before',
      '.rc.tq .tq-chip.accent',
      // val 13 A: tenta contextului personal din panoul Pro (umplere 10%)
      '.rc .premium-personal',
      // planul ales din oferta Pro: contur + tentă 14%, textul rămâne --rc-ink (video, 24 dec.)
      '.rc .premium-layer .premium-plan.is-picked',
      // „Poți elibera acum” (22 dec.): cifra în cireașă pe suprafața cardului, nu toată placa roșie
      // (raportat: „pare o eroare”). Cireașa pe --rc-surface: 5,1:1.
      '.rc .rc-tile.rc-tile-free .rc-num',
    ];
    const offenders = rules
      // Doar proprietățile reale: aliasurile de variabile (--accent: var(--rc-accent),
      // ca paletele să schimbe și sistemul vechi) nu pictează nimic singure.
      .filter(r => r.body.split(';').some(d => !d.trim().startsWith('--') && d.includes('var(--rc-accent)')) && !allowed.includes(r.selector))
      .map(r => r.selector);
    expect(offenders).toEqual([]);
  });

  it('suprafețele târzii (valul 13) au regulile lor în stratul nou', () => {
    const deSelector = (frag: string) => rules.find(r => r.selector.split(', ').includes(frag));
    expect(deSelector('.fr.rc .fr-title')?.body).toContain('font-family: var(--rc-font-display)');
    expect(deSelector('.fr.rc .fr-title em')?.body).toContain('color: var(--rc-ink)');
    expect(deSelector('.rc .confirm-layer .reject')?.body).toContain('background: var(--rc-pill-bg)');
    expect(deSelector('.rc .premium-layer .detail-inner')?.body).toContain('border-radius: 22px');
    expect(deSelector('.rc .confirm-layer .detail-inner')?.body).toContain('border-radius: 22px');
    expect(deSelector('.rc .ghost')?.body).toContain('border-radius: 999px');
    expect(deSelector('.rc .premium-price')?.body).toContain('color: var(--rc-ink)');
    // Nicio regulă globală pe .reject: butonul de respingere din sortare nu se mișcă.
    expect(rules.some(r => r.selector.split(', ').some(x => /(^|\s)\.reject$/.test(x) && !x.includes('confirm-layer')))).toBe(false);
  });

  it('importul redesign-c.css e ultimul din lanțul global (după palettes.css)', () => {
    const palettes = mainTsx.indexOf("import './palettes.css'");
    const redesign = mainTsx.indexOf("import './lumin/redesign-c.css'");
    expect(palettes).toBeGreaterThan(-1);
    expect(redesign).toBeGreaterThan(palettes);
  });
});
