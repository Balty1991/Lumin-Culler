// Verifică amprentele SHA-256 fixate în plugin-urile Android (ModelDownload.fetch(..., sha256)).
// O amprentă greșită ar face aplicația să șteargă modelul bun de pe telefon și să refuze orice
// descărcare: AI-ul s-ar opri pentru toată lumea. Rulează în CI (model-hashes.yml), care are
// acces la Hugging Face. Lista trebuie ținută în pas cu Kotlin: testul scripts/modelHashes.test.ts
// verifică că fiecare amprentă din plugin-uri apare aici.
import { createHash } from 'node:crypto';

const HF = 'https://huggingface.co';
const FL = `${HF}/onnx-community/Florence-2-base-ft/resolve/main`;
const TEXT = `${HF}/sentence-transformers/clip-ViT-B-32-multilingual-v1/resolve/main`;
export const MODELS = [
  { url: `${HF}/Xenova/clip-vit-base-patch32/resolve/main/onnx/vision_model_quantized.onnx`, sha: '583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299' },
  { url: `${TEXT}/onnx/model_qint8_arm64.onnx`, sha: '3bed77e83926519660b5c0833cb3321cfde952331edec4f7d501c7d384b8a8a7' },
  { url: `${TEXT}/vocab.txt`, sha: 'fe0fda7c425b48c516fc8f160d594c8022a0808447475c1a7c6d6479763f310c' },
  { url: `${HF}/onnxmodelzoo/emotion-ferplus-8/resolve/main/emotion-ferplus-8.onnx`, sha: 'a2a2ba6a335a3b29c21acb6272f962bd3d47f84952aaffa03b60986e04efa61c' },
  { url: `${FL}/onnx/vision_encoder_int8.onnx`, sha: 'd7876c1ab0f7ec11998942ca189e99a775c5a4a912b813c7745d0f6fa9343487' },
  { url: `${FL}/onnx/embed_tokens_int8.onnx`, sha: '6b2258db1c8ee9b160576ccde3cd3814d83a2edaed0dd1c6ca9ff3c38fa62214' },
  { url: `${FL}/onnx/encoder_model_int8.onnx`, sha: 'f4ad7a68f1fb875d3bcf735ea14a7021b7ba7e83baf7cf10289881b4ed6d9b85' },
  { url: `${FL}/onnx/decoder_model_int8.onnx`, sha: 'c529b26bafce2ee76f886f3a0e374bb646b07a6d8b7640fd8a50d7a48843dd67' },
  { url: `${FL}/tokenizer.json`, sha: 'd69dcdb2323e124ac4f800cb9863ddccea0d7bb11e16125e8df3bd60f2f8aeac' },
  { url: `${HF}/onnx-community/depth-anything-v2-small/resolve/main/onnx/model_quantized.onnx`, sha: 'fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d' },
  { url: `${HF}/edgetools/rife/resolve/main/rife49.onnx`, sha: '76e4cef9ab42fa7dd4e8f6e4aba47462051e3faa969e4bca6479784fbab0ac6f' },
];

async function sha256Of(url) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error(`${url}: HTTP ${res.status}`);
  const h = createHash('sha256');
  for await (const chunk of res.body) h.update(chunk);
  return h.digest('hex');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let bad = 0;
  for (const m of MODELS) {
    const got = await sha256Of(m.url);
    const ok = got === m.sha;
    if (!ok) bad++;
    console.log(`${ok ? 'OK  ' : 'GREȘIT'} ${m.url}${ok ? '' : `\n       așteptat ${m.sha}\n       primit   ${got}`}`);
  }
  if (bad) { console.error(`::error::${bad} amprente nu se potrivesc: aplicația ar refuza modelele`); process.exit(1); }
}
