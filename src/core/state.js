import { COLLECTIONS, defaultHabits, clamp, today } from '../config/schema.js';
import { isSafeImageDataUrl } from '../utils/dom.js';

export function createEmptyItems() {
  const items = {};
  for (const col of COLLECTIONS) items[col] = [];
  items.applications = [];
  return items;
}

export function createEmptyState() {
  return {
    schemaVersion: 1,
    diary: {},
    habits: defaultHabits(),
    done: {},
    items: createEmptyItems(),
    photos: {}, // photoId -> { id, dataUrl, mimeType, sizeBytes, ownerType, ownerId }
    theme: '',
  };
}

export const S = createEmptyState();

export const UI = {
  month: clamp(today()).slice(0, 7),
  weekRef: clamp(today()),
  reportTab: 'weekly',
  editingCol: null,
  editingId: null,
  query: '',
  csvPreview: null, // { module, fileName, rows, skipDuplicates, errors }
};

export function resetState() {
  const fresh = createEmptyState();
  S.schemaVersion = fresh.schemaVersion;
  S.diary = fresh.diary;
  S.habits = fresh.habits;
  S.done = fresh.done;
  S.items = fresh.items;
  S.photos = fresh.photos;
  S.theme = '';
  UI.editingCol = null;
  UI.editingId = null;
  UI.query = '';
  UI.csvPreview = null;
}

export function ensureDay(date) {
  if (!S.diary[date]) {
    S.diary[date] = {
      text: '',
      mood: '',
      energy: '',
      tags: '',
      fav: false,
      p: {},
      tasks: [],
      photoIds: [],
    };
  }
  const e = S.diary[date];
  if (!e.p || typeof e.p !== 'object') e.p = {};
  if (!Array.isArray(e.tasks)) e.tasks = [];
  if (!Array.isArray(e.photoIds)) e.photoIds = [];
  return e;
}

export function listOf(col) {
  if (!Array.isArray(S.items[col])) S.items[col] = [];
  return S.items[col];
}

export function activeHabits() {
  return (S.habits || []).filter((h) => !h.off);
}

export function countHabits(date) {
  const doneMap = S.done[date] || {};
  return activeHabits().filter((h) => doneMap[h.id]).length;
}

export function photoSrc(photoId) {
  if (!photoId) return '';
  const p = S.photos[photoId];
  if (p && isSafeImageDataUrl(p.dataUrl)) return p.dataUrl;
  return '';
}

export function normalizeTask(task, idx = 0) {
  if (!task || typeof task !== 'object') return null;
  return {
    id: task.id || `t_${idx}_${String(task.t || '').slice(0, 8)}`,
    t: String(task.t ?? ''),
    done: Boolean(task.done),
  };
}
