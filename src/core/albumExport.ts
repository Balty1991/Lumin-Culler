/**
 * „Exportă ca album” copiază. Nu mută și nu redenumește fișierul din galerie.
 *
 * Destinația, pe telefon: Pictures/Cherrypic/<album>, prin MediaStore. Sursa
 * rămâne content://-ul de unde s-a citit.
 */
import { registerPlugin, Capacitor } from '@capacitor/core';
import { albumFolderName } from './albums';

interface AlbumCopyPlugin {
  copyIntoLuminAlbum(options: { album: string; uris: string[]; names: string[] }): Promise<AlbumCopy>;
}

/** `failed`: locul în listă al pozelor necopiate. `blocked`: telefonul (Android 8–9) nu ne lasă să scriem în Pictures. */
export interface AlbumCopy { copied: number; skipped: number; failed?: number[]; blocked?: boolean }

const FolderExport = registerPlugin<AlbumCopyPlugin>('FolderExport');

export function canCopyAlbumOnDevice(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('FolderExport');
}

/** Android 8–9: albumele din Pictures cer o permisiune pe care aplicația nu o are. Întrebat înainte, cu lista goală. */
export async function phoneAlbumsBlocked(): Promise<boolean> {
  if (!canCopyAlbumOnDevice()) return false;
  try { return (await FolderExport.copyIntoLuminAlbum({ album: '', uris: [], names: [] })).blocked === true; } catch { return false; }
}

export async function copyAlbumToPictures(
  album: string,
  items: { uri: string; name: string }[]
): Promise<AlbumCopy> {
  const withUri = items.filter(item => item.uri);
  if (!withUri.length) return { copied: 0, skipped: items.length };
  if (!canCopyAlbumOnDevice()) {
    throw new Error('Exportul în Pictures/Cherrypic rulează pe telefon.');
  }
  const result = await FolderExport.copyIntoLuminAlbum({
    album: albumFolderName(album),
    uris: withUri.map(item => item.uri),
    names: withUri.map(item => item.name)
  });
  return {
    ...(result.failed ? { failed: result.failed.map(i => items.indexOf(withUri[i])) } : {}),
    copied: result.copied,
    skipped: result.skipped + (items.length - withUri.length)
  };
}
