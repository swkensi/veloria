import './styles.css';
import { onAuthStateChanged } from 'firebase/auth';
import { getFirebaseServices, isFirebaseConfigured } from './config/firebase.js';
import { D, F, COLLECTIONS, today, nice } from './config/schema.js';
import { S, UI, ensureDay, listOf } from './core/state.js';
import {
  startListeners,
  stopListeners,
  saveSettings,
  saveDiary,
  scheduleDiarySave,
  flushPendingDiarySaves,
  savePhoto,
  deletePhoto,
  saveItem,
  deleteItem,
  batchSaveItems,
  saveApplication,
  deleteApplication,
  batchSaveApplications,
} from './core/db.js';
import {
  signUp,
  signIn,
  sendReset,
  resendVerification,
  refreshVerificationStatus,
  logoutAndClearCache,
  deleteAccountAndAllData,
  friendlyAuthError,
} from './core/auth.js';
import {
  dailyReport,
  weeklyReport,
  monthlyReport,
  yearlyReport,
} from './core/stats.js';
import {
  buildCsvPreview,
  exportModuleCsv,
  APPLICATION_CSV_FIELDS,
  buildApplicationsCsvPreview,
  exportApplicationsCsv,
} from './core/csv.js';
import { buildBackupJson, importBackupToFirestore } from './core/backup.js';
import { compressPhoto } from './utils/photo.js';
import { downloadBlob } from './utils/download.js';
import { $, esc, makeId } from './utils/dom.js';
import { alertBar, statusPill } from './ui/notify.js';
import {
  renderHome,
  renderDiary,
  renderCalendar,
  renderHabits,
  renderReview,
  renderSearch,
  renderBackup,
  renderAccount,
} from './ui/views.js';
import { renderFormPage } from './ui/forms.js';
import {
  renderCareerPage,
  renderCareerModal,
  renderCareerCsvModal,
} from './ui/career.js';
import { buildSampleCareerRows, normalizeApplicationDoc } from './core/career.js';
import {
  renderSetupMissing,
  renderAuthScreen,
  renderVerifyEmailScreen,
  renderDeleteModal,
} from './ui/auth-ui.js';

let currentUser = null;
let authMode = 'login';
let authEmailPrefill = '';
let pendingClearItemPhoto = false;
let careerCsvPreview = null;

function ensureCareerUI() {
  if (!UI.career) {
    UI.career = {
      filter: 'all',
      search: '',
      sort: 'smart',
      hideInactive: false,
      editingNoteId: null,
      editingStatusId: null,
    };
  }
  return UI.career;
}

function closeModal() {
  const modalRoot = $('#modal-root');
  if (modalRoot) modalRoot.innerHTML = '';
  careerCsvPreview = null;
}

function applyTheme() {
  document.documentElement.dataset.theme = S.theme || '';
}

function route() {
  const hash = location.hash.slice(1) || 'home';
  const [page, ...rest] = hash.split('-');
  return [page, rest.join('-')];
}

function isEditingInput() {
  const el = document.activeElement;
  return Boolean(el && /INPUT|TEXTAREA|SELECT/.test(el.tagName));
}

function renderNav(activePage) {
  const nav = $('#nav');
  if (!nav) return;
  const links = ['home', 'diary', 'calendar', 'habits', ...COLLECTIONS, 'review', 'search', 'backup', 'account'];
  nav.innerHTML = links
    .map((k) => {
      const label = F[k]?.[0] || k[0].toUpperCase() + k.slice(1);
      return `<a href="#${esc(k)}" class="${k === activePage ? 'on' : ''}">${esc(label)}</a>`;
    })
    .join('');
}

function renderApp() {
  const appEl = $('#app');
  const topbar = $('#topbar');
  if (!appEl || !topbar) return;

  applyTheme();

  if (!isFirebaseConfigured()) {
    topbar.hidden = true;
    appEl.innerHTML = renderSetupMissing();
    return;
  }

  if (!currentUser) {
    topbar.hidden = true;
    statusPill('');
    appEl.innerHTML = renderAuthScreen(authMode, authEmailPrefill);
    return;
  }

  if (!currentUser.emailVerified) {
    topbar.hidden = true;
    statusPill('');
    appEl.innerHTML = renderVerifyEmailScreen(currentUser.email);
    return;
  }

  topbar.hidden = false;
  const [page, param] = route();
  renderNav(page);
  appEl.classList.toggle('app-main-wide', page === 'career');

  if (page === 'career') {
    appEl.innerHTML = renderCareerPage();
    return;
  }

  if (F[page]) {
    appEl.innerHTML = renderFormPage(page);
    return;
  }

  switch (page) {
    case 'diary':
      appEl.innerHTML = renderDiary(param);
      break;
    case 'calendar':
      appEl.innerHTML = renderCalendar();
      break;
    case 'habits':
      appEl.innerHTML = renderHabits();
      break;
    case 'review':
      appEl.innerHTML = renderReview();
      break;
    case 'search':
      appEl.innerHTML = renderSearch();
      break;
    case 'backup':
      appEl.innerHTML = renderBackup();
      break;
    case 'account':
      appEl.innerHTML = renderAccount(currentUser);
      break;
    default:
      appEl.innerHTML = renderHome();
  }
}

function safeReportText(title, metrics) {
  return `${title}\n${'='.repeat(title.length)}\n\n` +
    Object.entries(metrics).map(([k, v]) => `${k}: ${v}`).join('\n');
}

// Keep diary edits safe on page hide/navigation
addEventListener('visibilitychange', () => {
  if (document.hidden && currentUser?.emailVerified) {
    flushPendingDiarySaves();
  }
});

addEventListener('hashchange', () => {
  UI.editingCol = null;
  UI.editingId = null;
  pendingClearItemPhoto = false;
  if (UI.career) {
    UI.career.editingNoteId = null;
    UI.career.editingStatusId = null;
  }
  closeModal();
  renderApp();
  scrollTo(0, 0);
});

const currentDiaryDate = () => $('[data-day]')?.dataset.day || '';

// Live diary text & prompt updates + Career search
addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'car-search') {
    const cui = ensureCareerUI();
    cui.search = t.value;
    const pos = t.selectionStart ?? t.value.length;
    renderApp();
    const nextInput = $('#car-search');
    if (nextInput) {
      nextInput.focus();
      try {
        nextInput.setSelectionRange(pos, pos);
      } catch {
        // ignore selection errors on search inputs
      }
    }
    return;
  }
  const d = currentDiaryDate();
  if (!d) return;
  if (t.dataset.diaryField) {
    ensureDay(d)[t.dataset.diaryField] = t.type === 'checkbox' ? t.checked : t.value;
    scheduleDiarySave(d);
  } else if (t.dataset.prompt) {
    ensureDay(d).p[t.dataset.prompt] = t.value;
    scheduleDiarySave(d);
  }
});

// Checkbox / select / file change handlers
addEventListener('change', async (e) => {
  const t = e.target;
  const ds = t.dataset;

  try {
    if (ds.habit) {
      const date = ds.date;
      if (!S.done[date]) S.done[date] = {};
      S.done[date][ds.habit] = t.checked;
      await saveDiary(date);
      renderApp();
      return;
    }

    if (ds.taskToggle) {
      const d = currentDiaryDate();
      const task = ensureDay(d).tasks.find((x) => x.id === ds.taskToggle);
      if (task) {
        task.done = t.checked;
        await saveDiary(d);
        renderApp();
      }
      return;
    }

    if (ds.habitRename) {
      const habit = S.habits.find((h) => h.id === ds.habitRename);
      if (habit && t.value.trim()) {
        habit.n = t.value.trim().slice(0, 120);
        await saveSettings();
        renderApp();
      }
      return;
    }

    if (t.id === 'month-picker') {
      UI.month = t.value;
      renderApp();
      return;
    }

    if (t.id === 'year-picker') {
      const targetYear = t.value;
      UI.month = D.find((d) => d.startsWith(targetYear))?.slice(0, 7) || UI.month;
      renderApp();
      return;
    }

    if (t.id === 'week-ref-picker') {
      if (t.value) {
        UI.weekRef = t.value;
        renderApp();
      }
      return;
    }

    if (t.id === 'diary-go') {
      if (D.includes(t.value)) location.hash = 'diary-' + t.value;
      return;
    }

    if (t.id === 'diary-photo-input' && t.files?.[0]) {
      const d = currentDiaryDate();
      statusPill('Compressing photo…', 'ok');
      const compressed = await compressPhoto(t.files[0]);
      const photoId = await savePhoto({
        ...compressed,
        ownerType: 'diary',
        ownerId: d,
      });
      ensureDay(d).photoIds.push(photoId);
      await saveDiary(d);
      alertBar(`Photo saved (${Math.round(compressed.sizeBytes / 1024)} KB).`, 'ok');
      renderApp();
      return;
    }

    if (t.id === 'imp-json' && t.files?.[0]) {
      const mode = $('#imp-mode')?.value || 'merge';
      if (mode === 'replace') {
        const ok = confirm('Replace mode deletes existing cloud records not in this backup. Continue?');
        if (!ok) {
          t.value = '';
          return;
        }
      }
      const text = await t.files[0].text();
      const parsed = JSON.parse(text);
      statusPill('Importing backup…', 'ok');
      const result = await importBackupToFirestore(currentUser.uid, parsed, mode);
      t.value = '';
      alertBar(
        `Backup imported: ${result.diaryDays} day(s), ${result.items} item(s), ${result.photos} photo(s), ${result.habits} habit(s).`,
        'ok'
      );
      renderApp();
      return;
    }

    if (t.id === 'csv-file' && t.files?.[0]) {
      const targetCol = $('#csv-target')?.value || 'money';
      const text = await t.files[0].text();
      const preview = buildCsvPreview(targetCol, text, listOf(targetCol));
      UI.csvPreview = { ...preview, fileName: t.files[0].name };
      t.value = '';
      renderApp();
      return;
    }

    if (ds.csvRow !== undefined && UI.csvPreview) {
      const idx = Number(ds.csvRow);
      if (UI.csvPreview.rows[idx]) {
        UI.csvPreview.rows[idx].selected = t.checked;
        const btn = $('#csv-commit');
        if (btn) {
          const count = UI.csvPreview.rows.filter((r) => r.selected).length;
          btn.textContent = `Import selected (${count})`;
        }
      }
      return;
    }

    // Career tracker inline controls & CSV modal
    if (t.id === 'car-sort') {
      ensureCareerUI().sort = t.value;
      renderApp();
      return;
    }

    if (t.id === 'car-hide-inactive') {
      ensureCareerUI().hideInactive = t.checked;
      renderApp();
      return;
    }

    if (ds.carQuickStatus) {
      const row = listOf('applications').find((r) => r.id === ds.carQuickStatus);
      if (row) {
        const nextStatus = t.value;
        const updated = {
          ...row,
          status: nextStatus,
          archived: nextStatus === 'Archived',
        };
        await saveApplication(updated);
        ensureCareerUI().editingStatusId = null;
        alertBar(`Status updated to ${nextStatus}.`, 'ok', 2000);
        renderApp();
      }
      return;
    }

    if (t.id === 'car-csv-file' && t.files?.[0]) {
      const text = await t.files[0].text();
      careerCsvPreview = {
        ...buildApplicationsCsvPreview(text, listOf('applications')),
        fileName: t.files[0].name,
      };
      const modalRoot = $('#modal-root');
      if (modalRoot) modalRoot.innerHTML = renderCareerCsvModal(careerCsvPreview);
      return;
    }

    if (ds.carCsvRow !== undefined && careerCsvPreview) {
      const idx = Number(ds.carCsvRow);
      if (careerCsvPreview.rows[idx]) {
        careerCsvPreview.rows[idx].selected = t.checked;
        const btn = $('#car-csv-commit');
        if (btn) {
          const count = careerCsvPreview.rows.filter((r) => r.selected).length;
          btn.textContent = `Import selected (${count})`;
        }
      }
      return;
    }
  } catch (err) {
    console.error(err);
    alertBar(err?.message || 'That file could not be read.');
  }
});

// Keyboard shortcuts
addEventListener('keydown', async (e) => {
  const t = e.target;
  if (e.key === 'Escape') {
    if ($('#car-modal-backdrop') || $('#car-csv-backdrop')) {
      closeModal();
      return;
    }
    if (UI.career && (UI.career.editingNoteId || UI.career.editingStatusId)) {
      UI.career.editingNoteId = null;
      UI.career.editingStatusId = null;
      renderApp();
      return;
    }
  }

  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && t.dataset?.carNoteInput) {
    e.preventDefault();
    const id = t.dataset.carNoteInput;
    const row = listOf('applications').find((r) => r.id === id);
    if (row) {
      await saveApplication({ ...row, notes: t.value.trim() });
      ensureCareerUI().editingNoteId = null;
      alertBar('Notes saved.', 'ok', 1800);
      renderApp();
    }
    return;
  }

  if (e.key !== 'Enter') return;
  const val = (t.value || '').trim();
  try {
    if (t.id === 'new-task' && val) {
      e.preventDefault();
      const d = currentDiaryDate();
      ensureDay(d).tasks.push({ id: makeId('t'), t: val.slice(0, 500), done: false });
      t.value = '';
      await saveDiary(d);
      renderApp();
    } else if (t.id === 'new-habit' && val) {
      e.preventDefault();
      S.habits.push({ id: makeId('h'), n: val.slice(0, 120) });
      t.value = '';
      await saveSettings();
      renderApp();
    } else if (t.id === 'search-input') {
      e.preventDefault();
      UI.query = t.value;
      renderApp();
    }
  } catch (err) {
    console.error(err);
    alertBar(err?.message || 'Could not save.');
  }
});

// Form submissions (auth, delete account, CRUD modules)
addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;

  // Auth form
  if (form.id === 'auth-form') {
    const mode = form.dataset.mode;
    const email = form.email.value.trim();
    const password = form.password?.value || '';
    authEmailPrefill = email;
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    try {
      if (mode === 'reset') {
        await sendReset(email);
        alertBar('Password reset email sent. Check your inbox.', 'ok');
        authMode = 'login';
        renderApp();
      } else if (mode === 'signup') {
        await signUp(email, password);
        alertBar('Account created! Please verify your email from your inbox.', 'ok');
      } else {
        await signIn(email, password);
      }
    } catch (err) {
      alertBar(friendlyAuthError(err));
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
    return;
  }

  // Delete account modal form
  if (form.id === 'delete-account-form') {
    const password = form.password.value;
    const confirmWord = form.confirm.value.trim();
    if (confirmWord !== 'DELETE') {
      alertBar('Please type DELETE in capitals to confirm.');
      return;
    }
    try {
      statusPill('Deleting account and data…', 'warn');
      const cacheRes = await deleteAccountAndAllData(password);
      const modalRoot = $('#modal-root');
      if (modalRoot) modalRoot.innerHTML = '';
      if (!cacheRes.cleared && cacheRes.reason) {
        alertBar(cacheRes.reason, 'info', 0);
      } else {
        alertBar('Your account and data have been permanently deleted.', 'ok');
      }
      setTimeout(() => location.reload(), 1200);
    } catch (err) {
      alertBar(friendlyAuthError(err));
    }
    return;
  }

  // Career modal add/edit form (writes to Firestore `applications` collection)
  if (form.id === 'car-modal-form') {
    const id = form.dataset.carId || '';
    const existing = id ? listOf('applications').find((r) => r.id === id) || {} : {};
    const record = { ...existing, id: existing.id || makeId('app') };
    delete record.updatedAt;
    delete record.photo;

    for (const el of form.elements) {
      if (!el.name) continue;
      record[el.name] = el.value.trim();
    }
    record.archived = record.status === 'Archived';

    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    try {
      await saveApplication(record);
      closeModal();
      alertBar(id ? 'Application updated.' : 'Application added.', 'ok', 2200);
      renderApp();
    } catch (err) {
      console.error(err);
      alertBar(err?.message || 'Could not save application.');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
    return;
  }

  // CRUD module form
  const col = form.dataset.col;
  if (!col || !F[col]) return;

  try {
    const existing =
      UI.editingCol === col && UI.editingId
        ? listOf(col).find((r) => r.id === UI.editingId) || {}
        : {};
    const record = { ...existing, id: existing.id || makeId(col.slice(0, 3)) };
    delete record.updatedAt;
    delete record.photo;

    if (pendingClearItemPhoto && record.photoId) {
      await deletePhoto(record.photoId).catch(() => {});
      delete record.photoId;
    }

    for (const el of form.elements) {
      if (!el.name) continue;
      if (el.type === 'file') {
        if (el.files?.[0]) {
          statusPill('Compressing photo…', 'ok');
          const compressed = await compressPhoto(el.files[0]);
          const oldPhotoId = record.photoId;
          const newPhotoId = await savePhoto({
            ...compressed,
            ownerType: col === 'memories' || col === 'vision' ? col : 'other',
            ownerId: record.id,
          });
          record.photoId = newPhotoId;
          if (oldPhotoId && oldPhotoId !== newPhotoId) {
            await deletePhoto(oldPhotoId).catch(() => {});
          }
        }
      } else {
        record[el.name] = el.value;
      }
    }

    await saveItem(col, record);
    UI.editingCol = null;
    UI.editingId = null;
    pendingClearItemPhoto = false;
    alertBar('Saved.', 'ok', 2200);
    renderApp();
  } catch (err) {
    console.error(err);
    alertBar(err?.message || 'Could not save entry.');
  }
});

// Click actions
addEventListener('click', async (e) => {
  // Close Career modals when clicking backdrop
  if (e.target.id === 'car-modal-backdrop' || e.target.id === 'car-csv-backdrop') {
    closeModal();
    return;
  }

  // Inline note click on Career row
  const noteArea = e.target.closest('[data-car-edit-note]');
  if (noteArea && !e.target.closest('button, a')) {
    e.stopPropagation();
    const id = noteArea.dataset.carEditNote;
    const cui = ensureCareerUI();
    cui.editingNoteId = id;
    cui.editingStatusId = null;
    renderApp();
    const ta = $(`[data-car-note-input="${id}"]`);
    if (ta) {
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    }
    return;
  }

  const btn = e.target.closest('button');
  if (!btn) {
    // Clicking anywhere else on a Career row opens the Edit modal
    const carRow = e.target.closest('tr[data-car-row]');
    if (carRow && !e.target.closest('a, input, select, textarea, .car-inline-note-editor, .car-row-actions')) {
      const row = listOf('applications').find((r) => r.id === carRow.dataset.carRow);
      if (row) {
        const modalRoot = $('#modal-root');
        if (modalRoot) modalRoot.innerHTML = renderCareerModal(row);
      }
    }
    return;
  }
  const ds = btn.dataset;

  try {
    // Career tracker actions
    if (ds.carFilter) {
      const cui = ensureCareerUI();
      cui.filter = cui.filter === ds.carFilter && ds.carFilter !== 'all' ? 'all' : ds.carFilter;
      renderApp();
      return;
    }

    if (btn.id === 'car-add-open' || btn.id === 'car-add-empty') {
      const modalRoot = $('#modal-root');
      if (modalRoot) modalRoot.innerHTML = renderCareerModal(null);
      const first = $('#car-modal-form input[name="company"]');
      if (first) first.focus();
      return;
    }

    if (btn.id === 'car-modal-close' || btn.id === 'car-modal-cancel' || btn.id === 'car-csv-close' || btn.id === 'car-csv-cancel') {
      closeModal();
      return;
    }

    if (ds.carEdit) {
      const row = listOf('applications').find((r) => r.id === ds.carEdit);
      if (row) {
        const modalRoot = $('#modal-root');
        if (modalRoot) modalRoot.innerHTML = renderCareerModal(row);
      }
      return;
    }

    if (ds.carOpenStatus) {
      const cui = ensureCareerUI();
      cui.editingStatusId = ds.carOpenStatus;
      cui.editingNoteId = null;
      renderApp();
      const sel = $(`[data-car-quick-status="${ds.carOpenStatus}"]`);
      if (sel) sel.focus();
      return;
    }

    if (ds.carNoteCancel) {
      ensureCareerUI().editingNoteId = null;
      renderApp();
      return;
    }

    if (ds.carNoteSave) {
      const id = ds.carNoteSave;
      const ta = $(`[data-car-note-input="${id}"]`);
      const row = listOf('applications').find((r) => r.id === id);
      if (row && ta) {
        await saveApplication({ ...row, notes: ta.value.trim() });
        ensureCareerUI().editingNoteId = null;
        alertBar('Notes saved.', 'ok', 1800);
        renderApp();
      }
      return;
    }

    if (ds.carArchive || ds.carModalArchive) {
      const id = ds.carArchive || ds.carModalArchive;
      const row = listOf('applications').find((r) => r.id === id);
      if (row) {
        const nextArchived = !row.archived;
        await saveApplication({
          ...row,
          archived: nextArchived,
          status: nextArchived ? 'Archived' : row.status === 'Archived' ? 'Applied' : row.status,
        });
        if (ds.carModalArchive) closeModal();
        alertBar(nextArchived ? 'Application archived.' : 'Application restored.', 'ok', 2000);
        renderApp();
      }
      return;
    }

    if ((ds.carDelete || ds.carModalDelete) && !ds.sure) {
      ds.sure = '1';
      btn.textContent = ds.carModalDelete ? 'Tap again' : '✓';
      btn.title = 'Click again to delete permanently';
      return;
    }

    if (ds.carDelete || ds.carModalDelete) {
      const id = ds.carDelete || ds.carModalDelete;
      await deleteApplication(id);
      if (ds.carModalDelete) closeModal();
      alertBar('Application deleted.', 'ok', 2000);
      renderApp();
      return;
    }

    if (btn.id === 'car-csv-open') {
      careerCsvPreview = null;
      const modalRoot = $('#modal-root');
      if (modalRoot) modalRoot.innerHTML = renderCareerCsvModal(null);
      return;
    }

    if (btn.id === 'car-csv-template') {
      const headers = APPLICATION_CSV_FIELDS.join(',');
      const sample = 'GitLab,Solutions Architect (SMB),Full-time • Remote,2026-12-26,2027-01-15,Applied,Under Review • In Process,Remote / India,"Remote / India, competitive",Resume tailored.,manual,,,';
      downloadBlob('veloria-applications-template.csv', `${headers}\n${sample}\n`, 'text/csv');
      return;
    }

    if (btn.id === 'car-csv-commit' && careerCsvPreview) {
      const chosen = careerCsvPreview.rows.filter((r) => r.selected).map((r) => r.data);
      if (!chosen.length) {
        alertBar('No rows selected to import.', 'info');
        return;
      }
      btn.disabled = true;
      const count = await batchSaveApplications(chosen);
      closeModal();
      alertBar(`Imported ${count} application(s) into Firestore.`, 'ok');
      renderApp();
      return;
    }

    if (btn.id === 'car-export-csv') {
      downloadBlob('veloria-applications.csv', exportApplicationsCsv(listOf('applications')), 'text/csv');
      return;
    }

    if (btn.id === 'car-migrate-legacy') {
      btn.disabled = true;
      const existing = listOf('applications');
      const existingKeys = new Set(
        existing.map((r) => `${(r.company || '').toLowerCase()}|${(r.role || '').toLowerCase()}|${r.appliedDate || ''}`)
      );
      const toCopy = listOf('career')
        .map((r) => normalizeApplicationDoc(r, r.id))
        .filter((r) => {
          const key = `${(r.company || '').toLowerCase()}|${(r.role || '').toLowerCase()}|${r.appliedDate || ''}`;
          return !existingKeys.has(key);
        });
      if (!toCopy.length) {
        alertBar('All legacy records are already in applications.', 'info');
        return;
      }
      const count = await batchSaveApplications(toCopy);
      alertBar(`Copied ${count} legacy record(s) into applications.`, 'ok');
      renderApp();
      return;
    }

    if (btn.id === 'car-scroll-bottom') {
      const scroller = $('#car-table-scroll');
      if (scroller && scroller.scrollHeight > scroller.clientHeight + 4) {
        scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
      } else {
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
      }
      return;
    }

    if (btn.id === 'car-scroll-top') {
      const scroller = $('#car-table-scroll');
      if (scroller && scroller.scrollTop > 4) {
        scroller.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }

    if (btn.id === 'car-load-samples') {
      btn.disabled = true;
      await batchSaveApplications(buildSampleCareerRows());
      alertBar('Loaded 5 sample applications into Firestore. You can edit or delete any row anytime.', 'ok', 3500);
      renderApp();
      return;
    }

    if (btn.id === 'car-reset-filters') {
      const cui = ensureCareerUI();
      cui.filter = 'all';
      cui.search = '';
      cui.hideInactive = false;
      renderApp();
      return;
    }
    // Auth mode switches
    if (ds.authMode) {
      const emailInput = $('#auth-form input[name="email"]');
      if (emailInput) authEmailPrefill = emailInput.value;
      authMode = ds.authMode;
      renderApp();
      return;
    }

    if (btn.id === 'verify-check') {
      const verified = await refreshVerificationStatus();
      if (verified) {
        alertBar('Email verified! Welcome to Veloria.', 'ok');
        startListeners(currentUser.uid, () => {
          if (!isEditingInput()) renderApp();
        });
        renderApp();
      } else {
        alertBar('Your email is not verified yet. Open the link from your inbox and try again.', 'info');
      }
      return;
    }

    if (btn.id === 'verify-resend') {
      await resendVerification();
      alertBar('Verification email sent again.', 'ok');
      return;
    }

    if (btn.id === 'verify-logout' || btn.id === 'acc-logout') {
      btn.disabled = true;
      const cacheRes = await logoutAndClearCache();
      if (!cacheRes.cleared && cacheRes.reason) {
        alertBar(cacheRes.reason, 'info', 0);
        setTimeout(() => location.reload(), 2000);
      } else {
        location.hash = 'home';
        location.reload();
      }
      return;
    }

    if (btn.id === 'acc-reset') {
      await sendReset(currentUser.email);
      alertBar('Password reset link sent to your email.', 'ok');
      return;
    }

    if (btn.id === 'acc-delete-open') {
      const modalRoot = $('#modal-root');
      if (modalRoot) modalRoot.innerHTML = renderDeleteModal();
      return;
    }

    if (btn.id === 'delete-modal-cancel') {
      const modalRoot = $('#modal-root');
      if (modalRoot) modalRoot.innerHTML = '';
      return;
    }

    // Reports & downloads
    if (ds.reportTab) {
      UI.reportTab = ds.reportTab;
      renderApp();
      return;
    }

    if (btn.id === 'dl-daily-report') {
      const d = ds.date;
      downloadBlob(`daily-report-${d}.txt`, safeReportText(`Daily Report — ${nice(d)}`, dailyReport(d)), 'text/plain');
      return;
    }

    if (btn.id === 'dl-weekly-report') {
      const w = weeklyReport(UI.weekRef);
      downloadBlob(
        `weekly-report-${w.start}-to-${w.end}.txt`,
        safeReportText(`Weekly Report — ${w.start} to ${w.end}`, w.metrics),
        'text/plain'
      );
      return;
    }

    if (btn.id === 'dl-monthly-report') {
      const m = monthlyReport(UI.month);
      downloadBlob(
        `monthly-report-${m.month}.txt`,
        safeReportText(`Monthly Report — ${m.month}`, m.metrics),
        'text/plain'
      );
      return;
    }

    if (btn.id === 'dl-yearly-report') {
      const y = yearlyReport(UI.month.slice(0, 4));
      downloadBlob(
        `yearly-report-${y.year}.txt`,
        safeReportText(`Yearly Report — ${y.year}`, y.metrics),
        'text/plain'
      );
      return;
    }

    if (btn.id === 'exp-json') {
      downloadBlob(`life-os-backup-${today()}.json`, buildBackupJson(S), 'application/json');
      return;
    }

    if (btn.id === 'exp-money-csv') {
      downloadBlob('money.csv', exportModuleCsv('money', listOf('money')), 'text/csv');
      return;
    }

    if (btn.id === 'exp-module-csv') {
      const col = $('#exp-csv-col')?.value || 'money';
      downloadBlob(`${col}.csv`, exportModuleCsv(col, listOf(col)), 'text/csv');
      return;
    }

    if (btn.id === 'toggle-theme') {
      S.theme = S.theme === 'dark' ? 'light' : 'dark';
      applyTheme();
      await saveSettings();
      return;
    }

    // Search
    if (btn.id === 'search-go') {
      UI.query = $('#search-input')?.value || '';
      renderApp();
      return;
    }

    if (btn.id === 'search-clear') {
      UI.query = '';
      renderApp();
      return;
    }

    // CSV Preview actions
    if (btn.id === 'csv-cancel') {
      UI.csvPreview = null;
      renderApp();
      return;
    }

    if (btn.id === 'csv-select-nondup' && UI.csvPreview) {
      for (const r of UI.csvPreview.rows) {
        r.selected = !r.duplicateStatus && r.warnings.length === 0;
      }
      renderApp();
      return;
    }

    if (btn.id === 'csv-commit' && UI.csvPreview) {
      const chosen = UI.csvPreview.rows.filter((r) => r.selected).map((r) => r.data);
      if (!chosen.length) {
        alertBar('No rows selected to import.', 'info');
        return;
      }
      btn.disabled = true;
      const count = await batchSaveItems(UI.csvPreview.module, chosen);
      UI.csvPreview = null;
      alertBar(`Imported ${count} row(s).`, 'ok');
      renderApp();
      return;
    }

    // Edit / cancel item
    if (ds.editId) {
      const [col] = route();
      UI.editingCol = col;
      UI.editingId = ds.editId;
      pendingClearItemPhoto = false;
      renderApp();
      scrollTo(0, 0);
      return;
    }

    if (btn.id === 'cancel-edit') {
      UI.editingCol = null;
      UI.editingId = null;
      pendingClearItemPhoto = false;
      renderApp();
      return;
    }

    if (ds.clearItemPhoto !== undefined) {
      pendingClearItemPhoto = true;
      btn.closest('.photo-tile')?.remove();
      alertBar('Photo will be removed when you save this entry.', 'info', 3000);
      return;
    }

    // Two-tap confirm for destructive row actions
    if ((ds.delId || ds.habitDrop || ds.rmTask || ds.rmDiaryPhoto) && !ds.sure) {
      ds.sure = '1';
      btn.textContent = btn.classList.contains('photo-remove') ? '✓' : 'Tap again';
      return;
    }

    if (ds.delId) {
      const [col] = route();
      await deleteItem(col, ds.delId, ds.delPhoto || '');
      renderApp();
      return;
    }

    if (ds.rmTask) {
      const d = currentDiaryDate();
      ensureDay(d).tasks = ensureDay(d).tasks.filter((x) => x.id !== ds.rmTask);
      await saveDiary(d);
      renderApp();
      return;
    }

    if (ds.rmDiaryPhoto) {
      const d = currentDiaryDate();
      ensureDay(d).photoIds = ensureDay(d).photoIds.filter((x) => x !== ds.rmDiaryPhoto);
      await saveDiary(d);
      await deletePhoto(ds.rmDiaryPhoto).catch(() => {});
      renderApp();
      return;
    }

    if (ds.habitPause) {
      const h = S.habits.find((x) => x.id === ds.habitPause);
      if (h) {
        h.off = !h.off;
        await saveSettings();
        renderApp();
      }
      return;
    }

    if (ds.habitDrop) {
      S.habits = S.habits.filter((x) => x.id !== ds.habitDrop);
      await saveSettings();
      renderApp();
      return;
    }
  } catch (err) {
    console.error(err);
    alertBar(err?.message || 'Action failed. Please try again.');
  }
});

// Boot
function boot() {
  if (!isFirebaseConfigured()) {
    renderApp();
    return;
  }

  try {
    const { auth } = getFirebaseServices();
    onAuthStateChanged(auth, (user) => {
      currentUser = user;
      if (user && user.emailVerified) {
        startListeners(user.uid, () => {
          // Don't interrupt active typing inside inputs/textareas/selects
          if (!isEditingInput()) renderApp();
        });
      } else {
        stopListeners();
      }
      renderApp();
    });
  } catch (err) {
    console.error(err);
    alertBar(err?.message || 'Could not initialize Firebase.');
    renderApp();
  }
}

boot();
