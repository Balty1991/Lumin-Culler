/*
 * seed-gallery.js — generator de galerii sintetice pentru măsurătorile de
 * performanță (programul „Venituri din abonamente", valul 11).
 *
 * Se injectează în pagina aplicației (originea ei), DUPĂ ce aplicația a creat
 * schema bazei `lumin-culler-v2` (v15). Scrie înregistrări cu forma reală din
 * src/core/db.ts (PhotoRecord / AnalysisRecord / ThumbnailRecord /
 * KnownPerson / HistoryRecord), prin IndexedDB brut — fără Dexie, fără să
 * atingă codul aplicației.
 *
 * Rețeta e cea din măsurătoarea S9 (valul 2), adaptată la browser:
 *  - 55% poze cu fețe (1–4, medie ~1,75), 60% dintre fețe numite;
 *  - clipEmbedding 512 la toate pozele; imageEmbedding 1024 doar la cele
 *    fără fețe; embedding de față 128 (SFace);
 *  - lqip real (JPEG mic, generat pe canvas), miniaturi reale (JPEG 320px,
 *    24 de variante reciclate — costul de decodare pe dală e cel real);
 *  - EXIF pe ~70% dintre analize; aiFactors ×6; sceneTags pe ~60%.
 *
 * Folosire (din Playwright, după prima încărcare a aplicației):
 *   await page.addScriptTag({ path: 'seed-gallery.js' });
 *   await page.evaluate(n => window.__seedGallery(n), 10000);
 */
(function () {
  'use strict';

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('lumin-culler-v2');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function putBatch(db, storeName, records) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const rec of records) store.put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('tx abort ' + storeName));
    });
  }

  function makeTemplates(rand) {
    const vec = n => Array.from({ length: n }, () => rand() * 2 - 1);
    return { v512: vec(512), v1024: vec(1024), v128: vec(128) };
  }

  async function makeLqip() {
    const c = document.createElement('canvas');
    c.width = 16; c.height = 12;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 16, 12);
    grad.addColorStop(0, '#7a6a55'); grad.addColorStop(1, '#3c4a5a');
    g.fillStyle = grad; g.fillRect(0, 0, 16, 12);
    return c.toDataURL('image/jpeg', 0.6);
  }

  async function makeThumbBlobs() {
    const blobs = [];
    for (let k = 0; k < 24; k++) {
      const c = document.createElement('canvas');
      c.width = 320; c.height = 240;
      const g = c.getContext('2d');
      const grad = g.createLinearGradient(0, 0, 320, 240);
      grad.addColorStop(0, `hsl(${(k * 47) % 360} 35% 55%)`);
      grad.addColorStop(1, `hsl(${(k * 91 + 120) % 360} 40% 32%)`);
      g.fillStyle = grad; g.fillRect(0, 0, 320, 240);
      g.fillStyle = 'rgba(255,255,255,0.25)';
      g.beginPath(); g.arc(60 + (k % 5) * 45, 70 + (k % 3) * 40, 34, 0, 7); g.fill();
      blobs.push(await new Promise(res => c.toBlob(res, 'image/jpeg', 0.72)));
    }
    return blobs;
  }

  const SCENE_TAGS = ['plajă', 'munte', 'oraș', 'natură', 'mâncare', 'mașină', 'câine', 'pisică',
    'apus', 'zăpadă', 'birou', 'casă', 'grădină', 'stradă', 'interior', 'peisaj'];
  const FEATURES = ['sharpness', 'exposure', 'smile', 'eyesOpen', 'composition', 'light', 'subject', 'moment'];
  const SIZES = [[4032, 3024], [4000, 3000], [4080, 3060], [3000, 4000], [1920, 1080], [3060, 4080]];
  const DAY_MS = 86400000;

  window.__seedGallery = async function seedGallery(count, opts) {
    const rand = mulberry32(20261216);
    const tpl = makeTemplates(rand);
    const lqip = await makeLqip();
    const thumbs = await makeThumbBlobs();
    const db = await openDb();
    const now = Date.now();

    // --- persoanele (40), la care se leagă 60% dintre fețe ---
    const persons = [];
    for (let i = 0; i < 40; i++) {
      persons.push({
        id: 'syn-person-' + i,
        name: 'Persoana ' + (i + 1),
        embeddings: [tpl.v128.slice(), tpl.v128.slice()],
        updatedAt: now - 30 * DAY_MS,
        enrolledAt: now - 300 * DAY_MS
      });
    }
    await putBatch(db, 'persons', persons);

    const statusFor = r => (r < 0.45 ? 'pending' : r < 0.60 ? 'candidate' : r < 0.80 ? 'selected' : r < 0.95 ? 'rejected' : 'review');
    const BATCH = 500;
    let groupLeft = 0, groupId = '', groupBase = 0, groupSeq = 0;

    for (let start = 0; start < count; start += BATCH) {
      const photos = [], analyses = [], thumbRecs = [], history = [];
      const end = Math.min(count, start + BATCH);
      for (let i = start; i < end; i++) {
        const id = 'syn-' + String(i).padStart(6, '0');
        // Data capturii: zile răspândite pe ~3 ani, cu aglomerare pe zile.
        let capturedAt;
        if (groupLeft > 0) {
          capturedAt = groupBase + Math.floor(rand() * 4000);
          groupLeft--;
        } else {
          const day = Math.floor(Math.pow(rand(), 1.25) * 1095);
          capturedAt = now - day * DAY_MS - Math.floor(rand() * 54000000);
          if (rand() < 0.08) {
            groupId = 'syn-group-' + (groupSeq++);
            groupBase = capturedAt;
            groupLeft = 2 + Math.floor(rand() * 3); // serii de 3–5
          } else {
            groupId = '';
          }
        }
        const [w, h] = SIZES[Math.floor(rand() * SIZES.length)];
        const status = statusFor(rand());
        photos.push({
          id,
          fileName: 'IMG_' + String(100000 + i) + '.jpg',
          capturedAt,
          capturedAtExact: true,
          importedAt: now - Math.floor(rand() * 20) * DAY_MS,
          width: w, height: h,
          dHash: Array.from({ length: 16 }, () => '0123456789abcdef'[Math.floor(rand() * 16)]).join(''),
          groupId,
          status,
          sizeBytes: Math.floor(2400000 + rand() * 2600000),
          lqip,
          mediaUri: 'synthetic://' + id
        });
        thumbRecs.push({ photoId: id, blob: thumbs[i % thumbs.length] });

        // --- analiza ---
        const hasFaces = rand() < 0.55;
        const faceCount = hasFaces ? 1 + Math.floor(Math.pow(rand(), 2) * 4) : 0;
        const faces = [];
        let namedFaces = 0;
        for (let f = 0; f < faceCount; f++) {
          const named = rand() < 0.60;
          const person = named ? persons[Math.floor(rand() * persons.length)] : null;
          if (person) namedFaces++;
          faces.push({
            box: [rand() * 0.5, rand() * 0.4, 0.18 + rand() * 0.25, 0.18 + rand() * 0.25],
            faceScore: 0.7 + rand() * 0.3,
            smile: rand(),
            eyesOpen: { left: 0.4 + rand() * 0.6, right: 0.4 + rand() * 0.6 },
            isBlinking: rand() < 0.08,
            personId: person ? person.id : null,
            personName: person ? person.name : null,
            similarity: 0.5 + rand() * 0.45,
            embedding: tpl.v128.slice(),
            emotion: { happy: rand(), surprise: rand() * 0.4, neutral: rand(), negative: rand() * 0.3 }
          });
        }
        const tags = [];
        if (rand() < 0.60) {
          const nTags = 3 + Math.floor(rand() * 4);
          for (let tI = 0; tI < nTags; tI++) tags.push(SCENE_TAGS[Math.floor(rand() * SCENE_TAGS.length)]);
        }
        const analysis = {
          photoId: id,
          faces,
          faceCount,
          knownFaceCount: namedFaces,
          strangerCount: faceCount - namedFaces,
          bestSmile: faceCount ? Math.max(...faces.map(f => f.smile)) : 0,
          allEyesOpen: faces.every(f => !f.isBlinking),
          sharpness: 20 + rand() * 75,
          exposure: 25 + rand() * 65,
          sceneType: faceCount === 0 ? (rand() < 0.7 ? 'landscape' : 'detail') : faceCount === 1 ? 'portrait' : 'group',
          aiScore: 5 + rand() * 93,
          analyzedAt: now - Math.floor(rand() * 20) * DAY_MS,
          aiFactors: FEATURES.slice(0, 6).map(feature => ({ feature, contribution: rand() * 2 - 1 })),
          clipEmbedding: tpl.v512.slice(),
          sceneTags: [...new Set(tags)]
        };
        if (faceCount === 0) analysis.imageEmbedding = tpl.v1024.slice();
        if (rand() < 0.70) {
          analysis.iso = [100, 200, 400, 800, 1600][Math.floor(rand() * 5)];
          analysis.fNumber = [1.8, 2.8, 4, 5.6][Math.floor(rand() * 4)];
          analysis.exposureTime = 1 / [30, 60, 125, 250, 500][Math.floor(rand() * 5)];
          analysis.focalLength = [24, 35, 50, 85][Math.floor(rand() * 4)];
          analysis.cameraMake = 'Synthetic';
          analysis.cameraModel = 'Pixel 7';
        }
        analyses.push(analysis);
        if (i % 100 === 0) history.push({ photoId: id, previousStatus: 'pending', newStatus: status, ts: now - Math.floor(rand() * 10) * DAY_MS });
      }
      await putBatch(db, 'photos', photos);
      await putBatch(db, 'analyses', analyses);
      await putBatch(db, 'thumbnails', thumbRecs);
      if (history.length) await putBatch(db, 'history', history);
      window.__seedProgress = end;
    }
    db.close();
    return { seeded: count };
  };
})();
