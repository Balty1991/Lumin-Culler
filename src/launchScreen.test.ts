import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (f: string) => readFileSync(resolve(__dirname, '..', f), 'utf8');
const res = 'android/app/src/main/res/';

describe('pornirea pe Android: cireașa, pe fundalul aplicației', () => {
  it('culorile sunt chiar cele ale aplicației, pe ambele teme', () => {
    const css = read('src/lumin/redesign-c.css'), xml = read(`${res}values/cp_colors.xml`);
    const [dark, light] = [...css.matchAll(/--rc-bg: (#[0-9a-f]{6})/g)].map(m => m[1]);
    expect(xml).toContain(`cp_paper_dark">${dark}<`);
    expect(xml).toContain(`cp_paper_light">${light}<`);
  });
  it('cireașa se vede și când aplicația nu e deschisă din ecranul principal', () => {
    const v33 = read(`${res}values-v33/styles.xml`);
    expect(v33).toContain('icon_preferred');
    // Un stil dintr-un dosar mai nou îl înlocuiește cu totul pe cel de bază: nu are voie să piardă nimic.
    const items = (x: string) => [...(/name="AppTheme.NoActionBarLaunch" [^]*?<\/style>/.exec(x)?.[0] ?? '').matchAll(/item name="([^"]+)"/g)].map(m => m[1]);
    expect(items(v33)).toEqual(expect.arrayContaining(items(read(`${res}values/styles.xml`))));
    expect(items(v33).length).toBeGreaterThan(2);
  });
  it('fereastra de sub pagină nu e albă, nici pe Android 10+', () => {
    for (const d of ['values', 'values-v29']) expect(read(`${res}${d}/styles.xml`)).toContain('android:windowBackground">@color/cp_paper_dark');
    expect(existsSync(resolve(__dirname, '..', `${res}mipmap-xxxhdpi/ic_launcher_foreground.png`))).toBe(true);
  });
});
