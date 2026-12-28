import {
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
  writeBatch,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import { getFirebaseServices } from '../config/firebase.js';
import { COLLECTIONS, defaultHabits } from '../config/schema.js';
import { S, ensureDay, normalizeTask } from './state.js';
import { normalizeApplicationDoc, toApplicationDoc } from './career.js';
import { isSafeImageDataUrl, isValidDateStr, makeId } from '../utils/dom.js';
import { alertBar, statusPill } from '../ui/notify.js';

let activeUid = null;
let unsubscribers = [];
const diarySaveTimers = new Map();

function userDocRef(uid) {
  const { db } = getFirebaseServices();
  return doc(db, 'users', uid);
}

function subColRef(uid, colName) {
  const { db } = getFirebaseServices();
  return collection(db, 'users', uid, colName);
}

function requireUid() {
  if (!activeUid) throw new Error('Not signed in.');
  return activeUid;
}

export function stopListeners() {
  for (const timer of diarySaveTimers.values()) clearTimeout(timer);
  diarySaveTimers.clear();
  for (const unsub of unsubscribers) {
    try {
      unsub();
    } catch {
      // ignore teardown errors
    }
  }
  unsubscribers = [];
  activeUid = null;
}

export function startListeners(uid, onDataChange) {
  stopListeners();
  activeUid = uid;
  let hasSyncedServer = false;

  const markStatus = (snapshot) => {
    if (snapshot.metadata.hasPendingWrites) {
      statusPill('Saving offline / syncing…', 'ok');
    } else if (snapshot.metadata.fromCache) {
      statusPill('Offline — saved on this device', 'ok');
    } else {
      hasSyncedServer = true;
      statusPill('Synced online', 'ok');
    }
  };

  const handleErr = (label) => (err) => {
    console.error(`Firestore listener error (${label}):`, err);
    if (err?.code === 'permission-denied') {
      alertBar('Access denied. Please make sure your email is verified and sign in again.');
    } else if (!hasSyncedServer) {
      statusPill('Offline — using cached data', 'warn');
    } else {
      statusPill('Sync paused — retrying automatically', 'warn');
    }
  };

  // 1. Settings doc (habits, theme)
  unsubscribers.push(
    onSnapshot(
      userDocRef(uid),
      (snap) => {
        markStatus(snap);
        if (snap.exists()) {
          const data = snap.data();
          if (Array.isArray(data.habits)) S.habits = data.habits;
          if (typeof data.theme === 'string') S.theme = data.theme;
          S.schemaVersion = data.schemaVersion || 1;
        } else {
          S.habits = defaultHabits();
          // Seed initial settings doc lazily
          saveSettings().catch(() => {});
        }
        onDataChange('settings');
      },
      handleErr('settings')
    )
  );

  // 2. Diary + habit completions (merged per date YYYY-MM-DD)
  unsubscribers.push(
    onSnapshot(
      subColRef(uid, 'diary'),
      (snap) => {
        markStatus(snap);
        const nextDiary = {};
        const nextDone = {};
        snap.forEach((docSnap) => {
          const dateId = docSnap.id;
          if (!isValidDateStr(dateId)) return;
          const d = docSnap.data() || {};
          nextDiary[dateId] = {
            text: typeof d.text === 'string' ? d.text : '',
            mood: typeof d.mood === 'string' ? d.mood : '',
            energy: typeof d.energy === 'string' ? d.energy : '',
            tags: typeof d.tags === 'string' ? d.tags : '',
            fav: Boolean(d.fav),
            p: d.p && typeof d.p === 'object' ? { ...d.p } : {},
            tasks: Array.isArray(d.tasks)
              ? d.tasks.map((t, i) => normalizeTask(t, i)).filter(Boolean)
              : [],
            photoIds: Array.isArray(d.photoIds) ? d.photoIds.filter((x) => typeof x === 'string') : [],
          };
          if (d.done && typeof d.done === 'object') {
            nextDone[dateId] = { ...d.done };
          }
        });
        S.diary = nextDiary;
        S.done = nextDone;
        onDataChange('diary');
      },
      handleErr('diary')
    )
  );

  // 3. Photos (one per doc, < 200 KB)
  unsubscribers.push(
    onSnapshot(
      subColRef(uid, 'photos'),
      (snap) => {
        markStatus(snap);
        const nextPhotos = {};
        snap.forEach((docSnap) => {
          const d = docSnap.data() || {};
          if (isSafeImageDataUrl(d.dataUrl)) {
            nextPhotos[docSnap.id] = {
              id: docSnap.id,
              dataUrl: d.dataUrl,
              mimeType: d.mimeType || 'image/jpeg',
              sizeBytes: d.sizeBytes || d.dataUrl.length,
              ownerType: d.ownerType || 'other',
              ownerId: d.ownerId || '',
            };
          }
        });
        S.photos = nextPhotos;
        onDataChange('photos');
      },
      handleErr('photos')
    )
  );

  // 4. All structured collections
  for (const col of COLLECTIONS) {
    unsubscribers.push(
      onSnapshot(
        subColRef(uid, col),
        (snap) => {
          markStatus(snap);
          const rows = [];
          snap.forEach((docSnap) => {
            const d = docSnap.data() || {};
            rows.push({ ...d, id: docSnap.id });
          });
          // Stable newest-first display ordering
          rows.sort((a, b) => {
            const da = a.date || a['applied on'] || a['completed on'] || a['open on'] || a['month (date)'] || '';
            const dbv = b.date || b['applied on'] || b['completed on'] || b['open on'] || b['month (date)'] || '';
            if (da !== dbv) return dbv.localeCompare(da);
            return String(b.id).localeCompare(String(a.id));
          });
          S.items[col] = rows;
          onDataChange(col);
        },
        handleErr(col)
      )
    );
  }

  // 5. Real-time Career Tracker `applications` collection (users/{uid}/applications)
  let initialAppsLoaded = false;
  let knownAppIds = new Set();
  unsubscribers.push(
    onSnapshot(
      subColRef(uid, 'applications'),
      (snap) => {
        markStatus(snap);
        const rows = [];
        const addedExternal = [];
        snap.forEach((docSnap) => {
          const norm = normalizeApplicationDoc(docSnap.data() || {}, docSnap.id);
          rows.push(norm);
          if (initialAppsLoaded && !knownAppIds.has(norm.id) && (norm.source === 'email' || norm.source === 'extension')) {
            addedExternal.push(norm);
          }
        });
        rows.sort((a, b) => {
          const da = a.appliedDate || '';
          const dbv = b.appliedDate || '';
          if (da !== dbv) return dbv.localeCompare(da);
          return String(b.id).localeCompare(String(a.id));
        });
        knownAppIds = new Set(rows.map((r) => r.id));
        initialAppsLoaded = true;
        S.items.applications = rows;
        if (addedExternal.length) {
          const first = addedExternal[0];
          alertBar(
            `New application synced: ${first.company || 'Job'}${addedExternal.length > 1 ? ` (+${addedExternal.length - 1} more)` : ''} (${first.source})`,
            'ok',
            4500
          );
        }
        onDataChange('applications');
      },
      handleErr('applications')
    )
  );
}

export async function saveSettings() {
  const uid = requireUid();
  await setDoc(userDocRef(uid), {
    schemaVersion: 1,
    theme: S.theme === 'dark' || S.theme === 'light' ? S.theme : '',
    habits: (S.habits || []).slice(0, 200).map((h) => ({
      id: String(h.id || makeId('h')),
      n: String(h.n || '').slice(0, 120),
      ...(h.off ? { off: true } : {}),
    })),
    updatedAt: serverTimestamp(),
  });
}

export function buildDiaryPayload(date) {
  const e = ensureDay(date);
  const doneMap = S.done[date] || {};
  const cleanDone = {};
  for (const [k, v] of Object.entries(doneMap)) {
    if (v) cleanDone[k] = true;
  }
  return {
    text: String(e.text || '').slice(0, 50000),
    mood: String(e.mood || '').slice(0, 40),
    energy: String(e.energy || '').slice(0, 40),
    tags: String(e.tags || '').slice(0, 500),
    fav: Boolean(e.fav),
    p: e.p && typeof e.p === 'object' ? e.p : {},
    tasks: (e.tasks || []).slice(0, 200).map((t) => ({
      id: String(t.id || makeId('t')),
      t: String(t.t || '').slice(0, 500),
      done: Boolean(t.done),
    })),
    done: cleanDone,
    photoIds: (e.photoIds || []).filter((x) => typeof x === 'string').slice(0, 30),
    updatedAt: serverTimestamp(),
  };
}

export async function saveDiary(date) {
  const uid = requireUid();
  if (!isValidDateStr(date)) throw new Error('Invalid date format.');
  const { db } = getFirebaseServices();
  await setDoc(doc(db, 'users', uid, 'diary', date), buildDiaryPayload(date));
}

export function scheduleDiarySave(date, delayMs = 450) {
  const prev = diarySaveTimers.get(date);
  if (prev) clearTimeout(prev);
  statusPill('Saving…', 'ok');
  const timer = setTimeout(() => {
    diarySaveTimers.delete(date);
    saveDiary(date).catch((err) => {
      console.error('Failed to save diary:', err);
      alertBar('Could not save diary entry. Your edit stays in memory until reconnected.');
    });
  }, delayMs);
  diarySaveTimers.set(date, timer);
}

export async function flushPendingDiarySaves() {
  const dates = [...diarySaveTimers.keys()];
  for (const date of dates) {
    clearTimeout(diarySaveTimers.get(date));
    diarySaveTimers.delete(date);
    await saveDiary(date).catch(() => {});
  }
}

export async function savePhoto(photoObj) {
  const uid = requireUid();
  if (!isSafeImageDataUrl(photoObj.dataUrl)) {
    throw new Error('Photo must be a valid JPEG, PNG, or WebP under 200 KB.');
  }
  const photoId = photoObj.id || makeId('ph');
  const { db } = getFirebaseServices();
  const payload = {
    dataUrl: photoObj.dataUrl,
    mimeType: photoObj.mimeType || 'image/jpeg',
    sizeBytes: Math.round(photoObj.dataUrl.length),
    ownerType: ['diary', 'memories', 'vision', 'other'].includes(photoObj.ownerType)
      ? photoObj.ownerType
      : 'other',
    ownerId: String(photoObj.ownerId || '').slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'users', uid, 'photos', photoId), payload);
  S.photos[photoId] = { id: photoId, ...payload };
  return photoId;
}

export async function deletePhoto(photoId) {
  const uid = requireUid();
  if (!photoId) return;
  const { db } = getFirebaseServices();
  await deleteDoc(doc(db, 'users', uid, 'photos', photoId));
  delete S.photos[photoId];
}

export async function saveItem(col, item) {
  const uid = requireUid();
  if (!COLLECTIONS.includes(col)) throw new Error('Unknown collection.');
  const { db } = getFirebaseServices();
  const id = item.id || makeId(col.slice(0, 3));
  const clean = { ...item, id };
  delete clean.photo; // never store raw base64 inside item docs
  clean.updatedAt = serverTimestamp();
  await setDoc(doc(db, 'users', uid, col, id), clean);
  return id;
}

export async function saveApplication(app) {
  const uid = requireUid();
  const { db } = getFirebaseServices();
  const { id, data } = toApplicationDoc(app);
  await setDoc(doc(db, 'users', uid, 'applications', id), {
    ...data,
    updatedAt: serverTimestamp(),
  });
  return id;
}

export async function deleteApplication(id) {
  const uid = requireUid();
  const { db } = getFirebaseServices();
  await deleteDoc(doc(db, 'users', uid, 'applications', id));
}

export async function batchSaveApplications(apps = []) {
  const uid = requireUid();
  const { db } = getFirebaseServices();
  const ops = apps.map((app) => {
    const { id, data } = toApplicationDoc(app);
    return {
      type: 'set',
      ref: doc(db, 'users', uid, 'applications', id),
      data: {
        ...data,
        updatedAt: serverTimestamp(),
      },
    };
  });
  await commitBatchedOps(ops);
  return ops.length;
}

export async function deleteItem(col, id, photoId = '') {
  const uid = requireUid();
  if (!COLLECTIONS.includes(col)) throw new Error('Unknown collection.');
  const { db } = getFirebaseServices();
  await deleteDoc(doc(db, 'users', uid, col, id));
  if (photoId) {
    await deletePhoto(photoId).catch(() => {});
  }
}

export async function commitBatchedOps(ops) {
  // ops: array of { type: 'set'|'delete', ref, data? }
  const { db } = getFirebaseServices();
  const CHUNK = 400; // stay safely below Firestore's 500-op batch limit
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + CHUNK)) {
      if (op.type === 'delete') batch.delete(op.ref);
      else batch.set(op.ref, op.data);
    }
    await batch.commit();
  }
}

export async function batchSaveItems(col, items) {
  const uid = requireUid();
  if (!COLLECTIONS.includes(col)) throw new Error('Unknown collection.');
  const { db } = getFirebaseServices();
  const ops = items.map((item) => {
    const id = item.id || makeId(col.slice(0, 3));
    const clean = { ...item, id, updatedAt: serverTimestamp() };
    delete clean.photo;
    return {
      type: 'set',
      ref: doc(db, 'users', uid, col, id),
      data: clean,
    };
  });
  await commitBatchedOps(ops);
  return ops.length;
}

export async function deleteCollectionDocs(uid, colName) {
  const { db } = getFirebaseServices();
  const snap = await getDocs(collection(db, 'users', uid, colName));
  if (snap.empty) return 0;
  const ops = snap.docs.map((d) => ({ type: 'delete', ref: d.ref }));
  await commitBatchedOps(ops);
  return ops.length;
}

export async function deleteAllUserData(uid) {
  const allCols = ['diary', 'photos', 'applications', ...COLLECTIONS];
  for (const colName of allCols) {
    await deleteCollectionDocs(uid, colName);
  }
  await deleteDoc(userDocRef(uid));
}

export function makeDocRef(uid, colName, docId) {
  const { db } = getFirebaseServices();
  return doc(db, 'users', uid, colName, docId);
}
