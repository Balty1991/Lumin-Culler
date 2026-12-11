import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * O amprentă SHA-256 greșită într-un plugin face aplicația să șteargă modelul bun și să refuze
 * orice descărcare. Amprentele se verifică pe fișierele reale de Hugging Face în CI
 * (.github/workflows/model-hashes.yml → scripts/verify-model-hashes.mjs); aici doar că lista de
 * acolo cuprinde toate amprentele din Kotlin, ca să nu scape niciuna neverificată.
 */
const DIR = 'android/app/src/main/java/com/luminculler/app/plugins';
const hashes = (text: string) => new Set([...text.matchAll(/['"]([0-9a-f]{64})['"]/g)].map(m => m[1]));

describe('amprentele modelelor descărcate', () => {
  it('fiecare amprentă din plugin-uri e verificată de scripts/verify-model-hashes.mjs', () => {
    const inKotlin = new Set<string>();
    for (const f of readdirSync(DIR).filter(n => n.endsWith('.kt'))) for (const h of hashes(readFileSync(`${DIR}/${f}`, 'utf8'))) inKotlin.add(h);
    const checked = hashes(readFileSync('scripts/verify-model-hashes.mjs', 'utf8'));
    expect([...inKotlin].filter(h => !checked.has(h))).toEqual([]);
    expect(inKotlin.size).toBeGreaterThanOrEqual(11);
  });
});
