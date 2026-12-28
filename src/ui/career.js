import { today, clamp, F } from '../config/schema.js';
import { UI, listOf } from '../core/state.js';
import {
  CAREER_STATUSES,
  effectiveCareerStatus,
  isInactiveCareerRow,
  careerDeadlineMeta,
  careerTrackingMeta,
  computeCareerStats,
  filterAndSortCareerRows,
  formatShortDate,
  companyBadgeInfo,
} from '../core/career.js';
import { esc, isSafeHttpUrl } from '../utils/dom.js';

const ICON_TOTAL = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2" y="2.5" width="12" height="4" rx="1" stroke="currentColor" stroke-width="1.4"/><rect x="2" y="9.5" width="12" height="4" rx="1" stroke="currentColor" stroke-width="1.4"/><circle cx="4.5" cy="4.5" r="0.8" fill="currentColor"/><circle cx="4.5" cy="11.5" r="0.8" fill="currentColor"/></svg>`;

const ICON_CHECK = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="currentColor"/><path d="M5.2 8.2 7.1 10.1 10.9 6" stroke="#1E1017" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const ICON_CHAT = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 3.5a1.5 1.5 0 0 1 1.5-1.5h8a1.5 1.5 0 0 1 1.5 1.5v6A1.5 1.5 0 0 1 12 11H6.6L3.4 13.7A.5.5 0 0 1 2.5 13.3V3.5Z" fill="currentColor"/></svg>`;

const ICON_EDIT = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M11.6 2.2a1.4 1.4 0 0 1 2 2L6 11.8l-3 .8.8-3 7.8-7.4Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`;

const ICON_ARCHIVE = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2" y="2.5" width="12" height="3" rx="0.8" stroke="currentColor" stroke-width="1.3"/><path d="M3.2 5.5V12a1.2 1.2 0 0 0 1.2 1.2h7.2a1.2 1.2 0 0 0 1.2-1.2V5.5M6.3 8.5h3.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`;

const ICON_TRASH = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 4.2h11M6 4.2V2.8a.8.8 0 0 1 .8-.8h2.4a.8.8 0 0 1 .8.8v1.4M4.2 4.2l.7 9a1 1 0 0 0 1 .9h4.2a1 1 0 0 0 1-.9l.7-9" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`;

const ICON_LINK = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6.5 9.5 13 3M9.5 3H13v3.5M12 9.5V12a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 2 12V5a1.5 1.5 0 0 1 1.5-1.5H6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function renderBrandLogo(company) {
  const info = companyBadgeInfo(company);
  let inner = `<span class="car-logo-glyph">${esc(info.glyph)}</span>`;

  if (info.brandKey === 'gitlab') {
    inner = `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5 4.2 14.7 6.3 8.3l2.2 6.6h7l2.2-6.6 2.1 6.4L12 20.5Z" fill="#FC6D26"/><path d="M12 20.5 8.5 14.9h7L12 20.5Z" fill="#E24329"/><path d="M4.2 14.7 6.3 8.3 4.8 3.6c-.1-.3-.5-.3-.6 0L2.5 8.9l1.7 5.8ZM19.8 14.7l-2.1-6.4 1.5-4.7c.1-.3.5-.3.6 0l1.7 5.3-1.7 5.8Z" fill="#FCA326"/></svg>`;
    return `<div class="car-logo car-logo-plain" aria-hidden="true">${inner}</div>`;
  }
  if (info.brandKey === 'atlassian') {
    inner = `<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.7 11.4c-.4-.4-.9-.4-1.2.1L2.2 20h6.4c.4 0 .8-.2.9-.6 1.2-2.6.8-6.2-1.8-8Z" fill="#2684FF"/><path d="M12.4 3.4c-1.8 2.9-2 6.7-.5 10.2l2.9 6.4h6.9c.5 0 .9-.5.7-1L13.6 3.5c-.3-.5-.9-.6-1.2-.1Z" fill="#4C9AFF"/></svg>`;
  } else if (info.brandKey === 'razorpay') {
    inner = `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="m14.8 3-2.6 9.5L7.6 15.2l-1.3 5.1h4.1l1.2-4.6 4.7-2.7L19.5 3h-4.7Z" fill="#FFFFFF"/><path d="M6.4 15.9 5 21h3.2l1.2-4.7-3-.4Z" fill="#CBE4FF"/></svg>`;
  }

  return `<div class="car-logo" style="background:${esc(info.bg)};color:${esc(info.fg)};" aria-hidden="true">${inner}</div>`;
}

function getCareerUI() {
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

function renderJobTypeMeta(row) {
  if (row.workType) return row.workType;
  const parts = [];
  if (row.type) parts.push(row.type);
  if (row.workMode) parts.push(row.workMode);
  else if (row.location) {
    const locShort = String(row.location).split('/')[0].trim();
    if (locShort) parts.push(locShort);
  }
  return parts.join(' • ');
}

function renderSourceBadge(source) {
  if (source === 'email') {
    return `<span class="car-source-badge car-source-email" title="Auto-tracked from Gmail">Email</span>`;
  }
  if (source === 'extension') {
    return `<span class="car-source-badge car-source-ext" title="Clipped with Chrome Extension">Extension</span>`;
  }
  return '';
}

function renderRow(row, refDate, cui) {
  const effStatus = effectiveCareerStatus(row, refDate);
  const inactive = isInactiveCareerRow(row, refDate);
  const dlMeta = careerDeadlineMeta(row, refDate);
  const trMeta = careerTrackingMeta(row, refDate);
  const appliedFormatted = formatShortDate(row.appliedDate || row['applied on']);
  const deadlineFormatted = formatShortDate(row.deadline);
  const typeMeta = renderJobTypeMeta(row);
  const compLocation = [row.compensation, row.location]
    .filter((v, i, arr) => v && (i === 0 || v.toLowerCase() !== String(arr[0] || '').toLowerCase()))
    .join(', ');
  const notes = row.notes ?? row['notes and round updates'] ?? '';
  const contact = row.contact || row['contact or referral'] || '';
  const sourceBadge = renderSourceBadge(row.source);
  const isEditingNote = cui.editingNoteId === row.id;
  const isEditingStatus = cui.editingStatusId === row.id;
  const safeLink = isSafeHttpUrl(row.link) ? row.link.trim() : '';

  return `
    <tr class="car-row ${inactive ? 'car-row-inactive' : 'car-row-active'}" data-car-row="${esc(row.id)}">
      <td class="car-col-company" data-label="Company & Role">
        <div class="car-company-cell">
          ${renderBrandLogo(row.company)}
          <div class="car-company-info">
            <div class="car-company-name-row">
              <span class="car-company-name">${esc(row.company || 'Untitled Company')}</span>
              ${sourceBadge}
            </div>
            <div class="car-role-title">${esc(row.role || 'Role not specified')}</div>
            ${typeMeta ? `<div class="car-meta-line">${esc(typeMeta)}</div>` : ''}
            ${appliedFormatted ? `<div class="car-meta-line">Applied: ${esc(appliedFormatted)}</div>` : ''}
          </div>
        </div>
      </td>

      <td class="car-col-dates" data-label="Applied & Deadline">
        ${appliedFormatted ? `<div class="car-date-line">Applied ${esc(appliedFormatted)}</div>` : '<div class="car-date-line car-dim">Not set</div>'}
        ${deadlineFormatted ? `<div class="car-date-line">Deadline: ${esc(deadlineFormatted)}</div>` : '<div class="car-date-line car-dim">No deadline</div>'}
        <div class="car-dl-note tone-${esc(dlMeta.tone)}">${esc(dlMeta.label)}</div>
      </td>

      <td class="car-col-status" data-label="Status / Tracking">
        <div class="car-status-cell">
          ${
            isEditingStatus
              ? `<select class="car-inline-status" data-car-quick-status="${esc(row.id)}" aria-label="Change status for ${esc(row.company || 'entry')}">
                  ${CAREER_STATUSES.map(
                    (st) => `<option value="${esc(st)}" ${effStatus === st ? 'selected' : ''}>${esc(st)}</option>`
                  ).join('')}
                </select>`
              : `<button type="button" class="car-status-pill tone-${esc(trMeta.tone)}" data-car-open-status="${esc(row.id)}" title="Click to change status">${esc(trMeta.badge)}</button>`
          }
          ${trMeta.subtitle ? `<div class="car-status-sub tone-${esc(trMeta.tone)}">${esc(trMeta.subtitle)}</div>` : ''}
        </div>
      </td>

      <td class="car-col-comp" data-label="Compensation & Location">
        <div class="car-comp-text">${esc(compLocation || '—')}</div>
        ${contact ? `<div class="car-meta-line">Ref: ${esc(contact)}</div>` : ''}
      </td>

      <td class="car-col-notes" data-label="Next Steps / Notes">
        ${
          isEditingNote
            ? `<div class="car-inline-note-editor">
                <textarea class="car-inline-textarea" rows="3" data-car-note-input="${esc(row.id)}" placeholder="Next steps, follow-up date, round feedback…">${esc(notes)}</textarea>
                <div class="car-inline-note-actions">
                  <button type="button" class="btn-primary btn-sm" data-car-note-save="${esc(row.id)}">Save</button>
                  <button type="button" class="btn-ghost btn-sm" data-car-note-cancel="1">Cancel</button>
                </div>
              </div>`
            : `<div class="car-notes-display" data-car-edit-note="${esc(row.id)}" title="Click to edit notes">
                ${notes ? `<p class="car-notes-text">${esc(notes)}</p>` : `<p class="car-notes-text car-notes-placeholder">+ Add next steps or notes…</p>`}
              </div>`
        }
        <div class="car-row-actions">
          ${safeLink ? `<a href="${esc(safeLink)}" target="_blank" rel="noopener noreferrer" class="car-icon-btn" title="Open job link" aria-label="Open job link">${ICON_LINK}</a>` : ''}
          <button type="button" class="car-icon-btn" data-car-edit="${esc(row.id)}" title="Edit entry" aria-label="Edit ${esc(row.company || 'application')}">${ICON_EDIT}</button>
          <button type="button" class="car-icon-btn" data-car-archive="${esc(row.id)}" title="${row.archived ? 'Restore from archive' : 'Archive entry'}" aria-label="${row.archived ? 'Restore' : 'Archive'} ${esc(row.company || 'application')}">${ICON_ARCHIVE}</button>
          <button type="button" class="car-icon-btn car-icon-danger" data-car-delete="${esc(row.id)}" title="Delete entry" aria-label="Delete ${esc(row.company || 'application')}">${ICON_TRASH}</button>
        </div>
      </td>
    </tr>
  `;
}

export function renderCareerPage() {
  const refDate = today();
  const rows = listOf('applications');
  const legacyCareerRows = listOf('career');
  const existingKeys = new Set(
    rows.map((r) => `${(r.company || '').toLowerCase()}|${(r.role || '').toLowerCase()}|${r.appliedDate || ''}`)
  );
  const unmigratedLegacy = legacyCareerRows.filter((r) => {
    const key = `${(r.company || '').toLowerCase()}|${(r.role || '').toLowerCase()}|${r.appliedDate || r['applied on'] || ''}`;
    return !existingKeys.has(key);
  });
  const stats = computeCareerStats(rows, refDate);
  const cui = getCareerUI();
  const filtered = filterAndSortCareerRows(rows, cui, refDate);

  const insights = [];
  if (stats.dueSoon > 0) {
    insights.push(`${stats.dueSoon} deadline${stats.dueSoon === 1 ? '' : 's'} due within 3 days`);
  }
  if (stats.interviews > 0) {
    insights.push(`${stats.interviews} active interview${stats.interviews === 1 ? '' : 's'}`);
  }
  if (stats.offers > 0) {
    insights.push(`${stats.offers} offer${stats.offers === 1 ? '' : 's'} 🎉`);
  }

  return `
    <section class="car-page" aria-label="Career Application Tracker">
      <div class="car-header">
        <h1 class="car-title">Career</h1>

        <div class="car-summary-bar">
          <button type="button" class="car-stat-pill ${cui.filter === 'all' ? 'is-selected' : ''}" data-car-filter="all" title="Show all applications">
            <span class="car-stat-ico">${ICON_TOTAL}</span>
            <span>Total: <strong>${stats.total}</strong></span>
          </button>

          <button type="button" class="car-stat-pill car-stat-amber ${cui.filter === 'active' ? 'is-selected' : ''}" data-car-filter="active" title="Filter active applications">
            <span class="car-stat-ico tone-amber">${ICON_CHECK}</span>
            <span>Active: <strong>${stats.active}</strong></span>
          </button>

          <button type="button" class="car-stat-pill car-stat-teal ${cui.filter === 'interviews' ? 'is-selected' : ''}" data-car-filter="interviews" title="Filter interviews">
            <span class="car-stat-ico tone-teal">${ICON_CHAT}</span>
            <span>Interviews: <strong>${stats.interviews}</strong></span>
          </button>

          <button type="button" class="car-stat-pill car-stat-ash ${cui.filter === 'inactive' ? 'is-selected' : ''}" data-car-filter="inactive" title="Filter passed deadline & inactive applications">
            <span>Passed Deadline / Inactive: <strong>${stats.inactive}</strong></span>
          </button>

          <button type="button" class="btn-primary car-btn-add" id="car-add-open">
            <span aria-hidden="true">+</span> Add new
          </button>

          <button type="button" class="btn-ghost car-btn-csv" id="car-csv-open">
            Import CSV
          </button>
        </div>
      </div>

      ${
        rows.length > 0
          ? `<div class="car-toolbar">
              <div class="car-search-wrap">
                <input type="search" id="car-search" class="car-search-input" placeholder="Search company, role, location, or notes…" value="${esc(cui.search)}" aria-label="Search applications">
              </div>
              <div class="car-toolbar-right">
                <select id="car-sort" class="car-sort-select" aria-label="Sort applications">
                  <option value="smart" ${cui.sort === 'smart' ? 'selected' : ''}>Sort: Active first</option>
                  <option value="deadline" ${cui.sort === 'deadline' ? 'selected' : ''}>Sort: Deadline soonest</option>
                  <option value="newest" ${cui.sort === 'newest' ? 'selected' : ''}>Sort: Newest applied</option>
                  <option value="company" ${cui.sort === 'company' ? 'selected' : ''}>Sort: Company A–Z</option>
                </select>
                <label class="car-toggle-pill">
                  <input type="checkbox" id="car-hide-inactive" ${cui.hideInactive ? 'checked' : ''}>
                  <span>Hide inactive</span>
                </label>
                <button type="button" class="btn-ghost btn-sm" id="car-export-csv" title="Export applications to CSV">Export CSV</button>
                <div class="car-scroll-btns" aria-label="Quick scroll">
                  <button type="button" class="car-scroll-btn" id="car-scroll-bottom" title="Scroll to bottom">↓</button>
                  <button type="button" class="car-scroll-btn" id="car-scroll-top" title="Scroll to top">↑</button>
                </div>
              </div>
            </div>`
          : ''
      }

      ${
        unmigratedLegacy.length
          ? `<div class="car-insight-strip car-migrate-strip">
              <span>Found <strong>${unmigratedLegacy.length}</strong> older record(s) in legacy <code>career</code> collection not yet in <code>applications</code>.</span>
              <button type="button" class="btn-primary btn-sm" id="car-migrate-legacy">Copy to applications</button>
            </div>`
          : ''
      }

      ${
        insights.length
          ? `<div class="car-insight-strip">
              <span class="car-insight-dot" aria-hidden="true"></span>
              <span>Today (${esc(formatShortDate(refDate))}): ${esc(insights.join(' · '))}</span>
              ${stats.offers > 0 ? `<button type="button" class="car-link-pill ${cui.filter === 'offers' ? 'is-selected' : ''}" data-car-filter="offers">View offers (${stats.offers})</button>` : ''}
              ${stats.archived > 0 ? `<button type="button" class="car-link-pill ${cui.filter === 'archived' ? 'is-selected' : ''}" data-car-filter="archived">Archived (${stats.archived})</button>` : ''}
            </div>`
          : ''
      }

      <div class="car-table-shell">
        <div class="car-table-scroll" id="car-table-scroll">
          <table class="car-table">
            <thead>
              <tr>
                <th scope="col" class="car-col-company">Company &amp; Role</th>
                <th scope="col" class="car-col-dates">Applied Date &amp; Deadline</th>
                <th scope="col" class="car-col-status">Status / Tracking</th>
                <th scope="col" class="car-col-comp">Compensation &amp; Location</th>
                <th scope="col" class="car-col-notes">Next Steps / Notes</th>
              </tr>
            </thead>
            <tbody>
              ${
                filtered.length
                  ? filtered.map((row) => renderRow(row, refDate, cui)).join('')
                  : `<tr>
                      <td colspan="5" class="car-empty-cell">
                        ${
                          rows.length === 0
                            ? `<div class="car-empty">
                                <h3>Start tracking your applications</h3>
                                <p class="muted">Log internships, placements, and full-time roles. Deadlines auto-check against today (${esc(formatShortDate(refDate))}) and sync to your calendar and cloud account.</p>
                                <div class="btn-row" style="justify-content:center;">
                                  <button type="button" class="btn-primary" id="car-add-empty">+ Add new application</button>
                                  <button type="button" class="btn-ghost" id="car-load-samples">Load 5 example rows</button>
                                </div>
                              </div>`
                            : `<div class="car-empty">
                                <p class="muted" style="margin-bottom:10px;">No applications match your current filter or search.</p>
                                <button type="button" class="btn-ghost btn-sm" id="car-reset-filters">Reset filters</button>
                              </div>`
                        }
                      </td>
                    </tr>`
              }
            </tbody>
          </table>
        </div>
      </div>

      ${
        rows.length > 0
          ? `<p class="car-footer-hint">Showing <strong>${filtered.length}</strong> of <strong>${stats.total}</strong> applications · Click a status badge or notes cell for quick inline updates, or click any row to edit details. Past deadlines automatically fade to ash-grey.</p>`
          : ''
      }
    </section>
  `;
}

export function renderCareerModal(row = null) {
  const isEdit = Boolean(row && row.id);
  const r = row || {};
  const appliedVal = r.appliedDate || r['applied on'] || (isEdit ? '' : clamp(today()));
  const deadlineVal = r.deadline || '';
  const statusVal = isEdit ? r.status || 'Applied' : 'Applied';
  const workTypeVal = r.workType || [r.type, r.workMode].filter(Boolean).join(' • ') || 'Full-time • Remote';
  const statusSubtextVal = r.statusSubtext ?? r.stage ?? '';
  const notesVal = r.notes ?? r['notes and round updates'] ?? '';
  const contactVal = r.contact || r['contact or referral'] || '';
  const interviewDateVal = r.interviewDate || r['interview date'] || '';
  const sourceVal = r.source || 'manual';

  return `
    <div class="modal-backdrop" id="car-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="car-modal-title">
      <div class="modal-card car-modal-card">
        <div class="car-modal-header">
          <h2 id="car-modal-title">${isEdit ? 'Edit application' : 'Add new application'}</h2>
          <button type="button" class="car-icon-btn" id="car-modal-close" aria-label="Close dialog">×</button>
        </div>
        <form id="car-modal-form" data-car-id="${esc(r.id || '')}" class="form-grid">
          <label>
            <span class="field-label">Company *</span>
            <input class="w" name="company" required placeholder="e.g. GitLab, Stripe" value="${esc(r.company || '')}">
          </label>
          <label>
            <span class="field-label">Role *</span>
            <input class="w" name="role" required placeholder="e.g. Software Engineer Intern" value="${esc(r.role || '')}">
          </label>
          <label>
            <span class="field-label">Work type</span>
            <input class="w" name="workType" list="car-worktype-opts" placeholder="e.g. Full-time • Remote" value="${esc(workTypeVal)}">
            <datalist id="car-worktype-opts">
              <option value="Full-time • Remote"></option>
              <option value="Full-time • Hybrid"></option>
              <option value="Full-time • On-site"></option>
              <option value="Internship • Remote"></option>
              <option value="Internship • Hybrid"></option>
              <option value="Internship • On-site"></option>
              <option value="Campus • Full-time"></option>
              <option value="Freelance • Remote"></option>
            </datalist>
          </label>
          <label>
            <span class="field-label">Status</span>
            <select class="w" name="status">
              ${CAREER_STATUSES.map((st) => `<option value="${esc(st)}" ${statusVal === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
            </select>
          </label>
          <label>
            <span class="field-label">Status subtext / round</span>
            <input class="w" name="statusSubtext" placeholder="e.g. Under Review • In Process" value="${esc(statusSubtextVal)}">
          </label>
          <label>
            <span class="field-label">Applied date</span>
            <input class="w" type="date" name="appliedDate" value="${esc(appliedVal)}">
          </label>
          <label>
            <span class="field-label">Deadline</span>
            <input class="w" type="date" name="deadline" value="${esc(deadlineVal)}">
          </label>
          <label>
            <span class="field-label">Interview date (optional)</span>
            <input class="w" type="date" name="interviewDate" value="${esc(interviewDateVal)}">
          </label>
          <label>
            <span class="field-label">Location</span>
            <input class="w" name="location" placeholder="e.g. Bengaluru / Hybrid" value="${esc(r.location || '')}">
          </label>
          <label>
            <span class="field-label">Compensation</span>
            <input class="w" name="compensation" placeholder="e.g. ₹18 LPA or competitive" value="${esc(r.compensation || '')}">
          </label>
          <label>
            <span class="field-label">Contact / referral</span>
            <input class="w" name="contact" placeholder="Recruiter or referral name" value="${esc(contactVal)}">
          </label>
          <label>
            <span class="field-label">Source</span>
            <select class="w" name="source">
              <option value="manual" ${sourceVal === 'manual' ? 'selected' : ''}>Manual</option>
              <option value="email" ${sourceVal === 'email' ? 'selected' : ''}>Email</option>
              <option value="extension" ${sourceVal === 'extension' ? 'selected' : ''}>Extension</option>
            </select>
          </label>
          <label class="span-all">
            <span class="field-label">Job / application link</span>
            <input class="w" type="url" name="link" placeholder="https://..." value="${esc(r.link || '')}">
          </label>
          <label class="span-all">
            <span class="field-label">Next steps / notes</span>
            <textarea class="w" rows="3" name="notes" placeholder="Resume tweaks, follow-up date, round feedback…">${esc(notesVal)}</textarea>
          </label>

          <div class="span-all car-modal-footer">
            <div class="car-modal-footer-left">
              ${
                isEdit
                  ? `<button type="button" class="btn-ghost btn-sm" data-car-modal-archive="${esc(r.id)}">${r.archived ? 'Restore' : 'Archive'}</button>
                     <button type="button" class="btn-danger btn-sm" data-car-modal-delete="${esc(r.id)}">Delete</button>`
                  : ''
              }
            </div>
            <div class="car-modal-footer-right">
              <button type="button" class="btn-ghost" id="car-modal-cancel">Cancel</button>
              <button type="submit" class="btn-primary">${isEdit ? 'Save changes' : 'Add application'}</button>
            </div>
          </div>
        </form>
      </div>
    </div>
  `;
}

export function renderCareerCsvModal(preview = null) {
  const fields = preview?.rows?.[0]?.data
    ? Object.keys(preview.rows[0].data).filter((k) => k !== 'id').slice(0, 6)
    : [];

  return `
    <div class="modal-backdrop" id="car-csv-backdrop" role="dialog" aria-modal="true" aria-labelledby="car-csv-title">
      <div class="modal-card car-modal-card car-csv-modal">
        <div class="car-modal-header">
          <h2 id="car-csv-title">Import Career CSV</h2>
          <button type="button" class="car-icon-btn" id="car-csv-close" aria-label="Close dialog">×</button>
        </div>
        <p class="small muted">Upload a CSV with <code>applications</code> columns (company, role, workType, appliedDate, deadline, status, statusSubtext, location, compensation, notes, source). Older ${esc(F.career[0])} CSV column names are also accepted automatically.</p>
        <div class="btn-row" style="margin-bottom:12px;">
          <input type="file" id="car-csv-file" accept=".csv,text/csv" aria-label="Choose CSV file">
          <button type="button" class="btn-ghost btn-sm" id="car-csv-template">Download CSV template</button>
        </div>
        ${
          preview
            ? `<div class="chip-row">
                <span class="chip">${preview.rows.length} rows</span>
                <span class="chip ${preview.existingDuplicateCount ? 'chip-danger' : 'chip-sage'}">${preview.existingDuplicateCount} existing duplicates</span>
                <span class="chip ${preview.fileDuplicateCount ? 'chip-danger' : 'chip-sage'}">${preview.fileDuplicateCount} file duplicates</span>
                <span class="chip ${preview.warningCount ? 'chip-danger' : 'chip-sage'}">${preview.warningCount} warnings</span>
              </div>
              <div class="table-wrap" style="max-height:300px;overflow:auto;">
                <table>
                  <thead>
                    <tr>
                      <th>Import</th>
                      <th>Status</th>
                      ${fields.map((f) => `<th>${esc(f)}</th>`).join('')}
                    </tr>
                  </thead>
                  <tbody>
                    ${preview.rows
                      .map((r) => {
                        const cls = r.warnings.length ? 'err-row' : r.duplicateStatus ? 'dup-row' : '';
                        const st = r.warnings.length
                          ? r.warnings.join('; ')
                          : r.duplicateStatus === 'existing'
                          ? 'Duplicate (saved)'
                          : r.duplicateStatus === 'file'
                          ? 'Duplicate (file)'
                          : 'Ready';
                        return `<tr class="${cls}">
                          <td><input type="checkbox" data-car-csv-row="${r.index - 1}" ${r.selected ? 'checked' : ''} aria-label="Import row ${r.index}"></td>
                          <td>${esc(st)}</td>
                          ${fields.map((f) => `<td>${esc(r.data[f] || '')}</td>`).join('')}
                        </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
              <div class="btn-row" style="justify-content:flex-end;margin-top:14px;">
                <button type="button" class="btn-ghost" id="car-csv-cancel">Cancel</button>
                <button type="button" class="btn-primary" id="car-csv-commit">Import selected (${preview.rows.filter((r) => r.selected).length})</button>
              </div>`
            : `<div class="btn-row" style="justify-content:flex-end;">
                <button type="button" class="btn-ghost" id="car-csv-cancel">Close</button>
              </div>`
        }
      </div>
    </div>
  `;
}
