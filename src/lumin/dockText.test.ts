import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

// „Curățenie” se vedea „Curățe…” cu scrisul mărit, din telefon sau din aplicație: cel mai lung nume din bară nu se taie.
it('numele filelor nu se taie cu text mare', () => {
  const css = readFileSync(resolve(__dirname, 'v38-azi.css'), 'utf8');
  const cut = css.indexOf(':root .rc .lx-dock > button > span {'), whole = css.search(/html:is\(\[data-text-scale\], \[data-sysfont-large\]\) \.rc \.lx-dock > button > span \{[^}]*max-width: none;[^}]*overflow: visible;/);
  expect(cut).toBeGreaterThan(-1);
  expect(whole).toBeGreaterThan(cut);
});
