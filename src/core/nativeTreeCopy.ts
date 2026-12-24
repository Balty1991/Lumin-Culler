/**
 * core/nativeTreeCopy.ts
 * Puntea spre copierea în folderul ales (FolderExportPlugin.kt → TreeCopy.kt). Prin ea trec doar adrese
 * și cifre, niciodată pozele: nativul le scrie direct din galerie în folder.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { db } from './db';
import type { CopyLedger, CopyNative, CopyResult } from './bestCopy';

interface TreeCopyPlugin extends CopyNative {
  pickDirectory(): Promise<{ cancelled: boolean; treeUri?: string }>;
  cancelCopy(): Promise<void>;
  addListener(event: 'treeCopy', cb: (r: CopyResult) => void): Promise<PluginListenerHandle>;
}

export const TreeCopy = registerPlugin<TreeCopyPlugin>('FolderExport');

export function treeCopyAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('FolderExport');
}

export const copyLedger: CopyLedger = {
  read: dest => db.safCopies.where('dest').equals(dest).toArray(),
  put: async rows => { await db.safCopies.bulkPut(rows); },
  remove: async keys => { await db.safCopies.bulkDelete(keys); }
};
