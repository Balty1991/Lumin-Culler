import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, type AnalysisRecord, type PhotoRecord } from '../core/db';
import { buildBackup, restoreBackup } from '../core/backupService';
import { decidePhotoStatus } from '../core/photoVerdict';
import { redecideLibrary } from '../core/redecide';
import { FIXED_THRESHOLDS } from '../core/scoreThresholds';
import { seriesLeader, type PhotoView } from '../state/store';

const analysis = (over: Partial<AnalysisRecord> = {}): AnalysisRecord => ({
  photoId: 'p', faces: [], faceCount: 2, knownFaceCount: 0, strangerCount: 2, bestSmile: 0.9, allEyesOpen: true,
  sharpness: 90, exposure: 50, sceneType: 'group', aiScore: 85, analyzedAt: 1, sceneTags: ['person'], ...over
});
const record = (id: string, over: Partial<PhotoRecord> = {}): PhotoRecord => ({ id, fileName: `${id}.jpg`, capturedAt: 5, importedAt: 1, status: 'selected', width: 10, height: 10, dHash: '', ...over }) as PhotoRecord;
const view = (id: string, over: Partial<PhotoView>): PhotoView => ({ id, status: 'review', aiScore: 90, sharpness: 90, exposure: 50, faceCount: 2, bestSmile: 0.9, allEyesOpen: true, ...over }) as unknown as PhotoView;

beforeEach(async () => { await Promise.all([db.photos.clear(), db.analyses.clear()]); });

describe('copia de siguranță ține minte cine a hotărât', () => {
  it('decizia omului și „Mai târziu” supraviețuiesc restaurării', async () => {
    await db.photos.bulkPut([record('om', { aiDecided: false }), record('mai', { status: 'candidate', aiDecided: false })]);
    const copy = JSON.stringify(await buildBackup());
    await db.photos.bulkPut([record('om', { status: 'review', aiDecided: true }), record('mai', { status: 'review', aiDecided: true })]);
    await restoreBackup(JSON.parse(copy));
    expect(await db.photos.get('om')).toMatchObject({ status: 'selected', aiDecided: false });
    expect(await db.photos.get('mai')).toMatchObject({ status: 'candidate', aiDecided: false });
  });
});

describe('re-hotărârea', () => {
  it('nu respinge o poză la care nu s-au căutat încă fețe', () => {
    const dark = analysis({ faceCount: 0, sceneTags: [], sharpness: 30, exposure: 10, aiScore: 5, facesPending: true });
    const item = { record: record('p', { status: 'review' }), analysis: dark, locked: false };
    expect(redecideLibrary([item], FIXED_THRESHOLDS).size).toBe(0);
  });
});

describe('ochii închiși', () => {
  it('nu se aprobă singuri, decât la somn, râs sau când aproape toți se uită', () => {
    const at = (over: Partial<AnalysisRecord>) => decidePhotoStatus(85, analysis(over), FIXED_THRESHOLDS);
    expect(at({})).toBe('selected');
    expect(at({ allEyesOpen: false, groupEyesOpenRatio: 0.5 })).toBe('review');
    expect(at({ faceCount: 4, allEyesOpen: false, groupEyesOpenRatio: 0.75 })).toBe('selected');
    expect(at({ faceCount: 1, allEyesOpen: false, bestSmile: 0.1 })).toBe('review');
    expect(at({ faceCount: 1, allEyesOpen: false, bestSmile: 0.1, sceneTags: ['baby'] })).toBe('selected');
  });
});

describe('steaua seriei', () => {
  it('stă pe cadrul păstrat, nu pe nota cea mai mare', () => {
    const kept = view('bun', { status: 'selected', aiScore: 88 });
    const blink = view('clipit', { status: 'rejected', aiScore: 100, allEyesOpen: false });
    expect(seriesLeader([blink, kept])?.id).toBe('bun');
    expect(seriesLeader([blink, view('bun', { aiScore: 88 })])?.id).toBe('bun');
    expect(seriesLeader([])).toBeNull();
  });
});
