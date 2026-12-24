import { collection, doc, getDocs, serverTimestamp } from 'firebase/firestore';
import { getFirebaseServices } from '../config/firebase.js';
import { COLLECTIONS, defaultHabits } from '../config/schema.js';
import { S } from './state.js';
import { commitBatchedOps, makeDocRef } from './db.js';
import { isSafeImageDataUrl, isValidDateStr, makeId } from '../utils/dom.js';
import { compressPhoto } from '../utils/photo.js';

/**
 * Exports a backward-compatible v1 JSON backup that preserves the legacy shape
 * ({ diary, habits, done, items, theme, schemaVersion }) with embedded photos.
 */
export function buildBackupJson(state = S) {
  const diary = {};
  for (const [date, entry] of Object.entries(state.diary || {})) {
    const photos = (entry.photoIds || [])
      .map((id) => state.photos?.[id]?.dataUrl)
      .filter((u) => isSafeImageDataUrl(u));
    diary[date] = {
      text: entry.text || '',
      mood: entry.mood || '',
      energy: entry.energy || '',
      tags: entry.tags || '',
      fav: Boolean(entry.fav),
      p: entry.p || {},
      tasks: entry.tasks || [],
      photos,
    };
  }

  const items = {};
  for (const col of COLLECTIONS) {
    items[col] = (state.items?.[col] || []).map((row) => {
      const copy = { ...row };
      delete copy.updatedAt;
      if (row.photoId && state.photos?.[row.photoId]?.dataUrl) {
        copy.photo = state.photos[row.photoId].dataUrl;
      }
      return copy;
    });
  }

  return JSON.stringify(
    {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      diary,
      habits: state.habits || [],
      done: state.done || {},
      items,
      theme: state.theme || '',
    },
    null,
    2
  );
}

/**
 * Validates and normalizes either a legacy v0 backup (no schemaVersion)
 * or a v1 backup JSON object without losing any user records.
 */
export function normalizeBackupData(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Backup file is not a valid JSON object.');
  }
  if (!raw.diary || typeof raw.diary !== 'object') {
    throw new Error('Backup is missing diary data.');
  }
  if (!Array.isArray(raw.habits)) {
    throw new Error('Backup is missing habits list.');
  }
  if (!raw.items || typeof raw.items !== 'object') {
    throw new Error('Backup is missing items data.');
  }

  const habits = raw.habits
    .filter((h) => h && typeof h === 'object' && String(h.n || '').trim())
    .slice(0, 200)
    .map((h, idx) => ({
      id: String(h.id || `h${idx}`),
      n: String(h.n).slice(0, 120),
      ...(h.off ? { off: true } : {}),
    }));

  const done = raw.done && typeof raw.done === 'object' ? raw.done : {};
  const diaryEntries = {};
  const allDates = new Set([...Object.keys(raw.diary), ...Object.keys(done)]);

  for (const date of allDates) {
    if (!isValidDateStr(date)) continue;
    const e = raw.diary[date] && typeof raw.diary[date] === 'object' ? raw.diary[date] : {};
    const doneMap = done[date] && typeof done[date] === 'object' ? done[date] : {};
    const cleanDone = {};
    for (const [hid, checked] of Object.entries(doneMap)) {
      if (checked) cleanDone[String(hid)] = true;
    }

    const rawPhotos = Array.isArray(e.photos) ? e.photos : [];
    const tasks = Array.isArray(e.tasks)
      ? e.tasks
          .filter((t) => t && typeof t === 'object')
          .slice(0, 200)
          .map((t, idx) => ({
            id: String(t.id || makeId(`t${idx}`)),
            t: String(t.t ?? '').slice(0, 500),
            done: Boolean(t.done),
          }))
      : [];

    diaryEntries[date] = {
      text: String(e.text ?? '').slice(0, 50000),
      mood: String(e.mood ?? '').slice(0, 40),
      energy: String(e.energy ?? '').slice(0, 40),
      tags: String(e.tags ?? '').slice(0, 500),
      fav: Boolean(e.fav),
      p: e.p && typeof e.p === 'object' ? e.p : {},
      tasks,
      done: cleanDone,
      rawPhotos,
    };
  }

  const items = {};
  for (const col of COLLECTIONS) {
    const arr = Array.isArray(raw.items[col]) ? raw.items[col] : [];
    items[col] = arr
      .filter((r) => r && typeof r === 'object')
      .map((r) => {
        const copy = { ...r };
        delete copy.updatedAt;
        copy.id = String(copy.id || makeId(col.slice(0, 3)));
        return copy;
      });
  }

  const theme = raw.theme === 'dark' || raw.theme === 'light' ? raw.theme : '';
  return {
    schemaVersion: 1,
    theme,
    habits: habits.length ? habits : defaultHabits(),
    diaryEntries,
    items,
  };
}

/**
 * Imports a normalized backup into Firestore.
 * mode: 'merge' | 'replace' (replace deletes removed cloud docs so old data never resurrects).
 */
export async function importBackupToFirestore(uid, rawJsonObj, mode = 'merge') {
  const normalized = normalizeBackupData(rawJsonObj);
  const { db } = getFirebaseServices();
  const ops = [];
  let photoCount = 0;

  if (mode === 'replace') {
    for (const colName of ['diary', 'photos', ...COLLECTIONS]) {
      const snap = await getDocs(collection(db, 'users', uid, colName));
      snap.forEach((docSnap) => ops.push({ type: 'delete', ref: docSnap.ref }));
    }
  }

  // Settings doc
  ops.push({
    type: 'set',
    ref: doc(db, 'users', uid),
    data: {
      schemaVersion: 1,
      theme: normalized.theme,
      habits: normalized.habits,
      updatedAt: serverTimestamp(),
    },
  });

  // Diary + embedded photos compressed strictly < 200 KB
  for (const [date, entry] of Object.entries(normalized.diaryEntries)) {
    const photoIds = [];
    for (const rawPhoto of entry.rawPhotos.slice(0, 30)) {
      if (typeof rawPhoto !== 'string' || !rawPhoto.startsWith('data:image/')) continue;
      try {
        const compressed = await compressPhoto(rawPhoto);
        const photoId = makeId('ph');
        ops.push({
          type: 'set',
          ref: makeDocRef(uid, 'photos', photoId),
          data: {
            dataUrl: compressed.dataUrl,
            mimeType: compressed.mimeType,
            sizeBytes: compressed.sizeBytes,
            ownerType: 'diary',
            ownerId: date,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
        photoIds.push(photoId);
        photoCount++;
      } catch {
        // skip unreadable legacy photo without aborting full backup import
      }
    }

    ops.push({
      type: 'set',
      ref: makeDocRef(uid, 'diary', date),
      data: {
        text: entry.text,
        mood: entry.mood,
        energy: entry.energy,
        tags: entry.tags,
        fav: entry.fav,
        p: entry.p,
        tasks: entry.tasks,
        done: entry.done,
        photoIds,
        updatedAt: serverTimestamp(),
      },
    });
  }

  // Structured items + embedded photos
  let itemCount = 0;
  for (const col of COLLECTIONS) {
    for (const row of normalized.items[col]) {
      const clean = { ...row };
      const rawPhoto = clean.photo;
      delete clean.photo;
      if (typeof rawPhoto === 'string' && rawPhoto.startsWith('data:image/')) {
        try {
          const compressed = await compressPhoto(rawPhoto);
          const photoId = makeId('ph');
          ops.push({
            type: 'set',
            ref: makeDocRef(uid, 'photos', photoId),
            data: {
              dataUrl: compressed.dataUrl,
              mimeType: compressed.mimeType,
              sizeBytes: compressed.sizeBytes,
              ownerType: col === 'memories' || col === 'vision' ? col : 'other',
              ownerId: clean.id,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
          });
          clean.photoId = photoId;
          photoCount++;
        } catch {
          // skip unreadable photo
        }
      }
      clean.updatedAt = serverTimestamp();
      ops.push({
        type: 'set',
        ref: makeDocRef(uid, col, clean.id),
        data: clean,
      });
      itemCount++;
    }
  }

  await commitBatchedOps(ops);
  return {
    diaryDays: Object.keys(normalized.diaryEntries).length,
    items: itemCount,
    photos: photoCount,
    habits: normalized.habits.length,
  };
}
