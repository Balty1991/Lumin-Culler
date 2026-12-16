#!/usr/bin/env node
/*
 * analyze-profile.mjs — atribuie timpul propriu dintr-un profil CPU (CDP
 * Profiler) pe fișierele sursă originale, prin hărțile de sursă ale build-ului.
 *
 * Folosire:
 *   node analyze-profile.mjs <profil.json> <director-dist>
 * Pachetul `source-map` se ia din node_modules al copiei de build
 * (~/workspace/val11-build/app) — scriptul nu modifică nimic.
 */
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { SourceMapConsumer } = require(
  '/home/hatch/workspace/val11-build/app/node_modules/source-map/source-map.js'
);

const [, , profilePath, distDir] = process.argv;
const profile = JSON.parse(readFileSync(profilePath, 'utf8'));
const nodes = new Map(profile.nodes.map(n => [n.id, n]));
const consumers = new Map();

async function consumerFor(url) {
  const file = path.basename(new URL(url).pathname);
  if (consumers.has(file)) return consumers.get(file);
  const mapPath = path.join(distDir, 'assets', file + '.map');
  let consumer = null;
  if (existsSync(mapPath)) {
    consumer = await new SourceMapConsumer(JSON.parse(readFileSync(mapPath, 'utf8')));
  }
  consumers.set(file, consumer);
  return consumer;
}

// timpul propriu pe nod, din eșantioane (µs)
const selfUs = new Map();
const samples = profile.samples || [];
const deltas = profile.timeDeltas || [];
for (let i = 0; i < samples.length; i++) {
  const id = samples[i];
  selfUs.set(id, (selfUs.get(id) || 0) + (deltas[i] || 0));
}

const byFile = new Map();
const byFn = new Map();
for (const [id, us] of selfUs) {
  const node = nodes.get(id);
  if (!node) continue;
  const cf = node.callFrame;
  let file = cf.url ? path.basename(new URL(cf.url).pathname) : '(nativ)';
  let line = cf.lineNumber + 1;
  const consumer = (cf.url && cf.lineNumber >= 0) ? await consumerFor(cf.url) : null;
  if (consumer) {
    const orig = consumer.originalPositionFor({ line: cf.lineNumber + 1, column: cf.columnNumber });
    if (orig.source) {
      file = orig.source.replace(/^.*\/src\//, 'src/');
      line = orig.line;
    }
  }
  const ms = us / 1000;
  byFile.set(file, (byFile.get(file) || 0) + ms);
  const fnKey = `${cf.functionName || '(anonim)'} @ ${file}:${line}`;
  byFn.set(fnKey, (byFn.get(fnKey) || 0) + ms);
}

const totalMs = [...selfUs.values()].reduce((a, b) => a + b, 0) / 1000;
console.log(`Timp total eșantionat: ${totalMs.toFixed(0)} ms\n`);
console.log('— Pe fișiere sursă (timp propriu) —');
for (const [f, ms] of [...byFile.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25)) {
  console.log(`${ms.toFixed(0).padStart(7)} ms  ${f}`);
}
console.log('\n— Pe funcții (timp propriu) —');
for (const [f, ms] of [...byFn.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30)) {
  console.log(`${ms.toFixed(0).padStart(7)} ms  ${f}`);
}
for (const c of consumers.values()) if (c) c.destroy();
