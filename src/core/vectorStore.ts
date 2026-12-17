/**
 * core/vectorStore.ts
 *
 * Amprentele pozelor (vectorul CLIP de 512, vectorul de imagine de 1024, vectorul de animal și
 * amprentele fețelor) NU mai stau în rândurile tabelei `analyses`, ci în tabela `clipEmbeddings`,
 * câte un rând pe poză. Planul S9-1 (Muse, valul 7, reverificat în valul 16).
 *
 * De ce: la pornire aplicația citește toate analizele ca să construiască galeria, iar la 30.000 de
 * poze citirea lor cu tot cu vectori era un bloc de ~10,8 s (măsurat de Muse) — 87–92% din el era
 * deserializarea vectorilor, pe care pornirea nu-i folosește deloc.
 *
 * CUM, fără să rescriem cele ~30 de fișiere care citesc vectorii: un strat în Dexie (middleware
 * DBCore) pe tabela `analyses`, singurul punct prin care trece orice citire și orice scriere.
 *
 * - SCRIERE (put/add): vectorii se scot din rând și se scriu în `clipEmbeddings`, în ACEEAȘI
 *   tranzacție (stratul adaugă singur tabela la orice tranzacție care atinge `analyses`). Un rând nu
 *   poate rămâne „scris fără vectori” sau invers.
 * - CITIRE (get/bulkGet/toArray): vectorii se pun la loc în obiect, ca înainte — codul care îi
 *   citește nu se schimbă.
 * - CITIRE UȘOARĂ (readLean din photoVectors.ts): pornirea citește analizele fără vectori. Rândurile
 *   citite așa poartă semnul UNHYDRATED; dacă vreunul ajunge înapoi la scriere, vectorii lui
 *   existenți se păstrează (nu se șterg pentru că lipsesc din obiect).
 * - CURSOARELE (`db.analyses.each` / `.filter`) NU primesc vectorii — de aceea sunt interzise pe
 *   tabela asta (santinela din regressionGuards.test.ts); se folosesc eachAnalysis/filterAnalyses.
 * - Ștergerea unui rând (sau golirea tabelei) șterge și vectorii lui.
 *
 * Rândurile vechi, cu vectorii încă înăuntru, se citesc corect (vectorii din rând au prioritate);
 * vectorMigration.ts le mută în fundal, câte 200.
 *
 * Fișierul NU importă baza (db.ts îl importă pe el).
 */
import type { DBCore, DBCoreTable, DBCoreTransaction, DBCoreMutateRequest, DBCoreMutateResponse, Middleware } from 'dexie';

export const VECTOR_TABLE = 'clipEmbeddings';
const ANALYSES = 'analyses';
/** `modelId` al rândurilor cu vector CLIP de producție (index: se pot număra/lista fără să fie citite). */
export const VECTOR_MODEL_CLIP = 'cp.photo.clip';
/** `modelId` al rândurilor fără vector CLIP (doar fețe / imagine / animal). */
export const VECTOR_MODEL_NONE = 'cp.photo.none';
/** Rândurile scrise de strat. Cele fără (ale panoului de laborator CLIP) se ignoră la citire. */
export const VECTOR_RECORD_VERSION = 2;

/** Semnul unui rând citit fără vectori. Simbol enumerabil: trece prin `{...a}`, nu ajunge în IndexedDB. */
export const UNHYDRATED: unique symbol = Symbol('cp.unhydrated') as never;

export interface PhotoVectorRecord {
  photoId: string;
  modelId: string;
  values?: Float32Array;
  imageValues?: Float32Array;
  petValues?: Float32Array;
  /** În aceeași ordine ca AnalysisRecord.faces; null = fața fără amprentă. */
  faceValues?: (Float32Array | null)[];
  ts: number;
  v?: number;
}

interface Parts { clip?: Float32Array; image?: Float32Array; pet?: Float32Array; faces?: (Float32Array | null)[] }
interface Present { clip: boolean; image: boolean; pet: boolean; faces: boolean }

const leanTransactions = new WeakSet<object>();
/** Tranzacția dată citește analizele fără vectori (vezi photoVectors.readLean). */
export function markLeanTransaction(trans: object): void { leanTransactions.add(trans); }

function f32(x: unknown): Float32Array | undefined {
  if (x instanceof Float32Array) return x.length ? x : undefined;
  if (Array.isArray(x) && x.length) return Float32Array.from(x as number[]);
  return undefined;
}

type Row = Record<string | symbol, unknown> & { faces?: unknown };

/** Desparte un rând în partea scalară (ce se scrie în `analyses`) și vectori. Nu modifică intrarea. */
export function splitAnalysisRow(input: Row): { row: Row; parts: Parts; present: Present; lean: boolean } {
  const row: Row = { ...input };
  const lean = input[UNHYDRATED] === true;
  delete row[UNHYDRATED];
  const present: Present = { clip: 'clipEmbedding' in input, image: 'imageEmbedding' in input, pet: 'petEmbedding' in input, faces: false };
  const parts: Parts = {};
  if (present.clip) { parts.clip = f32(input.clipEmbedding); delete row.clipEmbedding; }
  if (present.image) { parts.image = f32(input.imageEmbedding); delete row.imageEmbedding; }
  if (present.pet) { parts.pet = f32(input.petEmbedding); delete row.petEmbedding; }
  const faces = input.faces;
  if (Array.isArray(faces) && faces.some(f => !!f && typeof f === 'object' && 'embedding' in f)) {
    present.faces = true;
    parts.faces = faces.map(f => (f && typeof f === 'object' ? f32((f as { embedding?: unknown }).embedding) ?? null : null));
    row.faces = faces.map(f => {
      if (!f || typeof f !== 'object' || !('embedding' in f)) return f;
      const { embedding: _drop, ...rest } = f as { embedding?: unknown };
      return rest;
    });
  }
  return { row, parts, present, lean };
}

function recordOf(photoId: string, p: Parts): PhotoVectorRecord | null {
  const faces = p.faces?.some(Boolean) ? p.faces : undefined;
  if (!p.clip && !p.image && !p.pet && !faces) return null;
  const rec: PhotoVectorRecord = { photoId, modelId: p.clip ? VECTOR_MODEL_CLIP : VECTOR_MODEL_NONE, ts: Date.now(), v: VECTOR_RECORD_VERSION };
  if (p.clip) rec.values = p.clip;
  if (p.image) rec.imageValues = p.image;
  if (p.pet) rec.petValues = p.pet;
  if (faces) rec.faceValues = faces;
  return rec;
}

function own(rec: unknown): PhotoVectorRecord | undefined {
  return rec && (rec as PhotoVectorRecord).v === VECTOR_RECORD_VERSION ? rec as PhotoVectorRecord : undefined;
}

/** Pune vectorii la loc într-un rând citit (pe loc: rândurile vin proaspete din IndexedDB). */
export function attachVectors(row: Row, rec: PhotoVectorRecord | undefined): void {
  if (!rec) return;
  if (rec.values && row.clipEmbedding === undefined) row.clipEmbedding = Array.from(rec.values);
  if (rec.imageValues && row.imageEmbedding === undefined) row.imageEmbedding = Array.from(rec.imageValues);
  if (rec.petValues && row.petEmbedding === undefined) row.petEmbedding = Array.from(rec.petValues);
  const fv = rec.faceValues;
  if (fv && Array.isArray(row.faces)) {
    row.faces = (row.faces as unknown[]).map((f, i) => {
      const v = fv[i];
      if (!v || !f || typeof f !== 'object' || (f as { embedding?: unknown }).embedding !== undefined) return f;
      return { ...f, embedding: Array.from(v) };
    });
  }
}

function analysesTable(down: DBCore, t: DBCoreTable): DBCoreTable {
  const vt = down.table(VECTOR_TABLE);
  const keyOf = (row: unknown): string => t.schema.primaryKey.extractKey!(row) as string;
  // NU async/await aici: promisiunile native rup zona de tranzacție a lui Dexie (PSD), iar
  // straturile de deasupra (cârligele, la `modify`) nu mai găsesc tranzacția. Doar `.then` pe
  // promisiunile primite de jos, care sunt ale lui Dexie.

  function hydrate<T>(trans: DBCoreTransaction, rows: unknown[], result: T): T | Promise<T> {
    const objs = rows.filter((r): r is Row => !!r && typeof r === 'object');
    if (!objs.length) return result;
    if (leanTransactions.has(trans)) { for (const r of objs) r[UNHYDRATED] = true; return result; }
    return vt.getMany({ trans, keys: objs.map(keyOf) }).then(recs => {
      objs.forEach((r, i) => attachVectors(r, own(recs[i])));
      return result;
    });
  }

  function planWrites(splits: ReturnType<typeof splitAnalysisRow>[], keys: string[], existing: Map<number, PhotoVectorRecord | undefined>) {
    const puts: PhotoVectorRecord[] = [];
    const dels: string[] = [];
    splits.forEach((s, i) => {
      let parts = s.parts;
      if (s.lean) {
        // Rând citit fără vectori: ce lipsește din obiect înseamnă „necitit”, nu „șters”.
        const old = existing.get(i);
        if (!old && !s.present.clip && !s.present.image && !s.present.pet && !s.present.faces) return;
        const nFaces = Array.isArray(s.row.faces) ? (s.row.faces as unknown[]).length : 0;
        parts = {
          clip: s.present.clip ? s.parts.clip : old?.values,
          image: s.present.image ? s.parts.image : old?.imageValues,
          pet: s.present.pet ? s.parts.pet : old?.petValues,
          faces: s.present.faces ? s.parts.faces : (old?.faceValues?.length === nFaces ? old.faceValues : undefined)
        };
      }
      const rec = recordOf(keys[i], parts);
      if (rec) puts.push(rec); else dels.push(keys[i]);
    });
    return { puts, dels };
  }

  function writeThen(req: DBCoreMutateRequest & { values: readonly unknown[] }): Promise<DBCoreMutateResponse> {
    const trans = req.trans;
    const splits = req.values.map(v => splitAnalysisRow(v as Row));
    const keys = splits.map(s => keyOf(s.row));
    const leanIdx = splits.map((s, i) => (s.lean ? i : -1)).filter(i => i >= 0);
    const finish = (existing: Map<number, PhotoVectorRecord | undefined>): Promise<DBCoreMutateResponse> => {
      const { puts, dels } = planWrites(splits, keys, existing);
      const values = splits.map(s => s.row);
      const main = () => t.mutate({ ...req, values } as DBCoreMutateRequest);
      const afterPuts = () => (dels.length ? vt.mutate({ trans, type: 'delete', keys: dels }).then(main) : main());
      return puts.length ? vt.mutate({ trans, type: 'put', values: puts }).then(afterPuts) : afterPuts();
    };
    if (!leanIdx.length) return finish(new Map());
    return vt.getMany({ trans, keys: leanIdx.map(i => keys[i]) }).then(got => {
      const existing = new Map<number, PhotoVectorRecord | undefined>();
      leanIdx.forEach((i, j) => existing.set(i, own(got[j])));
      return finish(existing);
    });
  }

  return {
    ...t,
    get(req) {
      return t.get(req).then(r => hydrate(req.trans, [r], r));
    },
    getMany(req) {
      return t.getMany(req).then(rows => hydrate(req.trans, rows, rows));
    },
    query(req) {
      return t.query(req).then(res => (req.values ? hydrate(req.trans, res.result, res) : res));
    },
    mutate(req: DBCoreMutateRequest): Promise<DBCoreMutateResponse> {
      switch (req.type) {
        case 'delete':
          if (!req.keys.length) return t.mutate(req);
          return vt.mutate({ trans: req.trans, type: 'delete', keys: req.keys }).then(() => t.mutate(req));
        case 'deleteRange':
          return vt.mutate({ trans: req.trans, type: 'deleteRange', range: req.range }).then(() => t.mutate(req));
        default:
          if (!req.values.length) return t.mutate(req);
          return writeThen(req);
      }
    }
  };
}

export const photoVectorMiddleware: Middleware<DBCore> = {
  stack: 'dbcore',
  name: 'PhotoVectors',
  // Cel mai aproape de IndexedDB: straturile de deasupra (cârlige, observabilitate) văd rândurile
  // întregi, exact ca înainte.
  level: -1,
  create(down) {
    const hasVectors = down.schema.tables.some(tb => tb.name === VECTOR_TABLE);
    if (!hasVectors) return {};
    return {
      transaction(stores, mode, options) {
        const s = stores.includes(ANALYSES) && !stores.includes(VECTOR_TABLE) ? [...stores, VECTOR_TABLE] : stores;
        return down.transaction(s, mode, options);
      },
      table(name) {
        const t = down.table(name);
        return name === ANALYSES ? analysesTable(down, t) : t;
      }
    };
  }
};
