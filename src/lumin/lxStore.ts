import { NO_FINDINGS, type ReadFindings } from './readFindings';
import type { AlbumRecord } from '../core/db';
import type { AutoSortResult } from './autoSort';
import { create } from 'zustand';
import { closeWithTransition, openWithTransition } from './viewTransition';

/**
 * lumin/lxStore.ts
 * Starea interfeței Lumin AI (navigarea), separată de motorul aplicației
 * (state/store.ts), care rămâne același: analiză, învățare, decizii.
 */
/** `brain` = Creații (filmele, colajele, amintirile); `ai` = AI-ul tău (ce a învățat, oamenii). */
export type LxTab = 'today' | 'days' | 'clean' | 'brain' | 'ai' | 'settings';
export type GalleryView = 'wall' | 'moments' | 'days' | 'months' | 'people' | 'map' | 'aside';

interface LxState {
  tab: LxTab;
  /** Fila de dinainte: „‹” din AI-ul tău și din Setări duce înapoi acolo de unde ai venit. */
  prevTab: LxTab;
  setTab: (tab: LxTab) => void;
  /** Turul aplicației deschis (prima intrare sau din Setări). */
  tourOpen: boolean;
  setTourOpen: (open: boolean) => void;
  /** Pozele din sortarea deschisă (pachetul de carduri); null = închisă. */
  sortIds: string[] | null;
  sortTitle: string | null;
  /** Ritualul zilei: sortare cu cronometru de 60 s și recapitularea „Ziua ta în 3 poze”. */
  sortRitual: boolean;
  /** 2–10 poze primite din altă aplicație, de comparat („Care e mai bună?”). */
  shared: string[] | null;
  setShared: (ids: string[] | null) => void;
  openSort: (ids: string[], title?: string, ritual?: boolean, timer?: boolean, month?: number | null) => void;
  /** Luna pe care o pune în ordine sortarea deschisă (pastMonth.ts); `null` = nu e o lună. */
  sortMonth: number | null;
  /** Ritualul fără cronometru (la „Te-am ghicit?”: un „57” fără etichetă nu spunea nimic). */
  sortTimer: boolean;
  /** Poza mare, doar de privit (glisezi liber), pornind de la `index`. */
  viewer: { ids: string[]; index: number } | null;
  openViewer: (ids: string[], index?: number) => void;
  closeViewer: () => void;
  closeSort: () => void;
  /** Povestea pe tot ecranul (lumin/StoryPlay.tsx): pozele curg singure. `first`: cu ce poză începe. */
  story: { ids: string[]; title: string; sub: string; first?: string } | null;
  openStory: (story: { ids: string[]; title: string; sub: string; first?: string }) => void;
  /** Ziua deschisă în „Zile” (început de zi, ms); null = lista. */
  openDay: number | null;
  setOpenDay: (day: number | null) => void;
  galleryView: GalleryView;
  /** Amprentele fețelor în lucru (lumin/faceIdentity.ts); null = nimic de făcut. */
  faceProgress: { done: number; total: number } | null;
  setFaceProgress: (p: { done: number; total: number } | null) => void;
  /** Crește când s-au schimbat fețele/numele, ca ecranele să recitească. */
  /** „Am ales 4 din 27”: ce a făcut sortarea automată (lumin/autoSort.ts). */
  autoResult: AutoSortResult | null;
  setAutoResult: (r: AutoSortResult | null) => void;
  /** Cititorul galeriei în fundal (lumin/galleryReader.ts); null = nu rulează. */
  reader: { done: number; total: number; paused?: 'battery' | 'import' | 'training' | 'charging'; fast?: boolean; ready?: number } | null;
  /** Copiile identice găsite până acum în citirea galeriei (cifra din primul minut). */
  wow: import('../core/quickDuplicateScan').QuickScanResult | null;
  setWow: (w: import('../core/quickDuplicateScan').QuickScanResult | null) => void;
  setReader: (r: { done: number; total: number; paused?: 'battery' | 'import' | 'training' | 'charging'; fast?: boolean; ready?: number } | null) => void;
  /** Ce s-a găsit sigur în citirea de acum (lumin/readFindings.ts). */
  found: ReadFindings;
  setFound: (f: ReadFindings) => void;
  /** „Am citit toată galeria”, arătat o dată pe Azi. */
  readerResult: { total: number; kept: number; waiting: number } | null;
  /** Citirea curentă e „prima privire” (cele mai noi ~150 de poze). */
  sampling: boolean;
  setSampling: (on: boolean) => void;
  /** Rezultatul primei priviri: pozele citite și câte au rămas din galerie. */
  sampleResult: { ids: string[]; left: number; read?: number; at?: number } | null;
  setSampleResult: (r: LxState['sampleResult']) => void;
  /** Ecranul „Lucrez la galeria ta” e deschis: citirea merge pe viteză maximă. */
  workMode: boolean;
  setWorkMode: (on: boolean) => void;
  setReaderResult: (r: { total: number; kept: number; waiting: number } | null) => void;
  faceVersion: number;
  bumpFaces: () => void;
  /** Crește când cineva cere căutarea (scurtătura „Caută” de pe iconiță): Galeria pune cursorul în ea. */
  searchFocus: number;
  focusSearch: () => void;
  setGalleryView: (view: GalleryView) => void;
  /** „Albumul lunii” deschis („2026-12”); null = închis. */
  monthAlbum: string | null;
  openMonthAlbum: (id: string | null) => void;
  /** „Povestea copilului” deschisă, pe id-ul omului (lumin/KidStory.tsx); null = închisă. */
  kidStory: string | null;
  openKidStory: (personId: string | null) => void;
  /** Albumul lunii trecute, gata, în primele 7 zile ale lunii (lumin/monthAlbumStore.ts). */
  readyAlbum: AlbumRecord | null;
  setReadyAlbum: (a: AlbumRecord | null) => void;
}

export const useLx = create<LxState>((set, get) => ({
  tab: 'today',
  prevTab: 'today',
  setTab: tab => set(s => ({ tab, openDay: null, prevTab: s.tab === tab ? s.prevTab : s.tab })),
  tourOpen: false,
  setTourOpen: open => set({ tourOpen: open }),
  sortIds: null,
  sortTitle: null,
  sortRitual: false,
  sortTimer: true,
  shared: null,
  setShared: shared => set({ shared }),
  sortMonth: null,
  openSort: (ids, title, ritual, timer = true, month = null) => set({ sortIds: ids, sortTitle: title ?? null, sortRitual: !!ritual, sortTimer: timer, sortMonth: month }),
  viewer: null,
  openViewer: (ids, index = 0) => {
    const at = Math.max(0, Math.min(ids.length - 1, index));
    openWithTransition(() => set({ viewer: ids.length ? { ids, index: at } : null }), ids[at]);
  },
  closeViewer: () => closeWithTransition(() => set({ viewer: null }), get().viewer ? get().viewer!.ids[get().viewer!.index] : undefined),
  story: null,
  openStory: story => openWithTransition(() => set({ story: story.ids.length ? story : null }), story.first ?? story.ids[0]),
  closeSort: () => set({ sortIds: null, sortTitle: null, sortRitual: false, sortMonth: null }),
  openDay: null,
  setOpenDay: day => set({ openDay: day }),
  galleryView: 'wall',
  faceProgress: null,
  setFaceProgress: p => set({ faceProgress: p }),
  autoResult: null,
  setAutoResult: r => set({ autoResult: r }),
  reader: null,
  wow: null,
  setWow: wow => set({ wow }),
  found: NO_FINDINGS,
  setFound: found => set({ found }),
  // „fast” se păstrează între actualizările de progres; se schimbă doar când e dat explicit.
  setReader: r => set(s => ({ reader: r && r.fast === undefined && s.reader?.fast && !r.paused ? { ...r, fast: true } : r })),
  readerResult: null,
  sampling: false,
  setSampling: on => set({ sampling: on }),
  sampleResult: null,
  setSampleResult: r => set({ sampleResult: r }),
  workMode: false,
  setWorkMode: on => set({ workMode: on }),
  setReaderResult: r => set({ readerResult: r }),
  faceVersion: 0,
  bumpFaces: () => set(s => ({ faceVersion: s.faceVersion + 1 })),
  searchFocus: 0,
  focusSearch: () => set(s => ({ tab: 'days', openDay: null, galleryView: 'wall', searchFocus: s.searchFocus + 1 })),
  setGalleryView: view => set({ galleryView: view }),
  monthAlbum: null,
  openMonthAlbum: id => set({ monthAlbum: id }),
  kidStory: null,
  openKidStory: id => set({ kidStory: id }),
  readyAlbum: null,
  setReadyAlbum: a => set({ readyAlbum: a })
}));
