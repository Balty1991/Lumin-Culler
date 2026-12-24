import { Directory, Filesystem } from '@capacitor/filesystem';
import { blobToBase64 } from './collage';

/**
 * lumin/cacheBlob.ts
 * Un fișier mare, scris bucată cu bucată pentru foaia de trimitere: un PDF la 300 dpi trecut
 * dintr-o dată ca base64 ținea în memorie de două ori și jumătate mărimea lui.
 */
const CHUNK = 3 * 512 * 1024; // multiplu de 3: fiecare bucată base64 se decodează singură

export async function cacheBlob(blob: Blob, name: string): Promise<string> {
  const first = await Filesystem.writeFile({ path: name, data: await blobToBase64(blob.slice(0, CHUNK)), directory: Directory.Cache, recursive: true });
  for (let at = CHUNK; at < blob.size; at += CHUNK) {
    await Filesystem.appendFile({ path: name, data: await blobToBase64(blob.slice(at, at + CHUNK)), directory: Directory.Cache });
  }
  return first.uri;
}
