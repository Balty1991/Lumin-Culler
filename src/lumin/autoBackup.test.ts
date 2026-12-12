// Teste pentru lumin/autoBackup.ts — fișierul n-avea niciun test, deși el
// decide dacă învățarea omului supraviețuiește schimbării telefonului
// (valul de testare „prudentul", 11 dec.). Capacitor e mockat: niciun
// dispozitiv real, doar contractul funcțiilor.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fsState = vi.hoisted(() => ({
  content: null as string | null,
  writeFile: vi.fn(async () => undefined),
  deleteFile: vi.fn(async () => undefined)
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true }
}));

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Data: 'DATA' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: {
    writeFile: fsState.writeFile,
    deleteFile: fsState.deleteFile,
    readFile: vi.fn(async () => {
      if (fsState.content === null) throw new Error('no file');
      return { data: fsState.content };
    })
  }
}));

vi.mock('../core/backupService', () => ({
  buildBackup: vi.fn(async () => ({ version: 2, exportedAt: 0, persons: [], contextModels: [], photoDecisions: [{}, {}] }))
}));

import { autoBackupIfDue, lastAutoBackupAt, markRestoreAsked, readAutoBackupFile, restorableBackup, setAutoBackup } from './autoBackup';

const ON_KEY = 'lumin-auto-backup';
const LAST_KEY = 'lumin-auto-backup-at';

beforeEach(() => {
  localStorage.clear();
  fsState.content = null;
  fsState.writeFile.mockClear();
  fsState.deleteFile.mockClear();
});

describe('readAutoBackupFile (drumul din Setări, fără garduri)', () => {
  it('întoarce copia chiar și după ce întrebarea unică a fost consumată', async () => {
    fsState.content = '{"version":2}';
    markRestoreAsked();
    const f = await readAutoBackupFile();
    expect(f).not.toBeNull();
    expect(await f!.text()).toBe('{"version":2}');
  });

  it('întoarce null când fișierul nu există', async () => {
    expect(await readAutoBackupFile()).toBeNull();
  });
});

describe('restorableBackup (întrebarea o singură dată, pe telefon nou)', () => {
  it('oferă copia pe un telefon nou (niciun semn local)', async () => {
    fsState.content = '{"version":2}';
    expect(await restorableBackup()).not.toBeNull();
  });

  it('nu mai oferă după ce omul a fost întrebat', async () => {
    fsState.content = '{"version":2}';
    markRestoreAsked();
    expect(await restorableBackup()).toBeNull();
  });

  it('nu oferă copia scrisă chiar de telefonul ăsta', async () => {
    fsState.content = '{"version":2}';
    localStorage.setItem(LAST_KEY, String(Date.now()));
    expect(await restorableBackup()).toBeNull();
  });
});

describe('autoBackupIfDue (copia săptămânală)', () => {
  it('scrie copia când e pornită și n-a fost făcută niciodată', async () => {
    localStorage.setItem(ON_KEY, '1');
    await autoBackupIfDue();
    expect(fsState.writeFile).toHaveBeenCalledTimes(1);
    expect(lastAutoBackupAt()).not.toBeNull();
  });

  it('nu rescrie înainte de o săptămână', async () => {
    localStorage.setItem(ON_KEY, '1');
    localStorage.setItem(LAST_KEY, String(Date.now()));
    await autoBackupIfDue();
    expect(fsState.writeFile).not.toHaveBeenCalled();
  });

  it('nu scrie nimic când e oprită', async () => {
    await autoBackupIfDue();
    expect(fsState.writeFile).not.toHaveBeenCalled();
  });

  it('setAutoBackup(false) șterge fișierul copiei', async () => {
    await setAutoBackup(false);
    expect(fsState.deleteFile).toHaveBeenCalledTimes(1);
  });
});
