import { F, parseFieldSpec, clamp, today, itemTitle } from '../config/schema.js';
import { S, UI, listOf, photoSrc } from '../core/state.js';
import { careerSummary } from '../core/stats.js';
import { esc, isSafeHttpUrl } from '../utils/dom.js';

function renderFieldInput(f, row) {
  const rawVal = row[f.name] ?? '';
  const labelText = f.name[0].toUpperCase() + f.name.slice(1);
  let control = '';

  if (f.kind === 'select') {
    control = `<select class="w" name="${esc(f.name)}">${f.options
      .map(
        (opt) =>
          `<option value="${esc(opt)}" ${rawVal === opt ? 'selected' : ''}>${esc(opt)}</option>`
      )
      .join('')}</select>`;
  } else if (f.kind === 'textarea') {
    control = `<textarea class="w" name="${esc(f.name)}">${esc(rawVal)}</textarea>`;
  } else if (f.kind === 'file') {
    const existingSrc = row.photoId ? photoSrc(row.photoId) : '';
    control = `
      ${
        existingSrc
          ? `<div class="photo-tile" style="max-width:200px;margin-bottom:8px;">
              <img src="${esc(existingSrc)}" alt="Current photo">
              <button type="button" class="photo-remove" data-clear-item-photo="${esc(row.photoId)}" aria-label="Remove photo">×</button>
            </div>`
          : ''
      }
      <input class="w" type="file" accept="image/*" name="${esc(f.name)}">
      <div class="small muted">Photos are automatically compressed under 200 KB and synced to your account.</div>
    `;
  } else {
    const inputType = f.kind === 'number' ? 'number' : f.kind === 'date' ? 'date' : f.kind === 'time' ? 'time' : 'text';
    const defaultVal = f.kind === 'date' && !rawVal ? clamp(today()) : rawVal;
    const isScore = f.name.includes('out of 10');
    const isPercent = f.name === 'progress' || f.name.includes('percent');
    const bounds =
      f.kind === 'number' && isScore
        ? ' min="0" max="10" step="any"'
        : f.kind === 'number' && isPercent
        ? ' min="0" max="100" step="any"'
        : f.kind === 'number'
        ? ' step="any"'
        : '';
    control = `<input class="w" name="${esc(f.name)}" type="${inputType}"${bounds} value="${esc(defaultVal)}">`;
  }

  const spanClass = f.kind === 'textarea' || f.kind === 'file' ? ' class="span-all"' : '';
  return `<label${spanClass}><span class="field-label">${esc(labelText)}</span>${control}</label>`;
}

function renderFieldValue(key, val) {
  const isUrlField = key.toLowerCase().includes('link');
  if (isUrlField && isSafeHttpUrl(val)) {
    return `<div class="item-field"><b>${esc(key)}:</b> <a href="${esc(val.trim())}" target="_blank" rel="noopener noreferrer">${esc(val)}</a></div>`;
  }
  return `<div class="item-field"><b>${esc(key)}:</b> ${esc(val)}</div>`;
}

function renderCareerSummaryBar() {
  const { total, byStatus } = careerSummary(S);
  if (!total) {
    return `<div class="card card-accent"><p class="muted" style="margin:0;">No applications logged yet. Add internships, campus drives, jobs, or hackathons below — deadlines appear on your calendar automatically.</p></div>`;
  }
  const chips = Object.entries(byStatus)
    .map(([status, count]) => `<span class="chip ${status === 'Offer' ? 'chip-sage' : status === 'Rejected' ? 'chip-danger' : ''}">${esc(status)}: ${count}</span>`)
    .join('');
  return `<div class="card card-accent"><strong>${total} tracked</strong><div class="chip-row">${chips}</div></div>`;
}

export function renderFormPage(col) {
  const [title, spec] = F[col];
  const fields = parseFieldSpec(spec);
  const items = listOf(col);
  const editingRow =
    UI.editingCol === col && UI.editingId
      ? items.find((r) => r.id === UI.editingId) || {}
      : {};
  const isEditing = Boolean(UI.editingCol === col && UI.editingId && editingRow.id);
  const isGallery = col === 'memories' || col === 'vision';
  const todayStr = today();

  const cardsHtml = items.length
    ? items
        .map((r) => {
          const locked = col === 'letters' && r['open on'] && r['open on'] > todayStr;
          const imgSrc = r.photoId ? photoSrc(r.photoId) : '';
          const heading = esc(itemTitle(r));
          const displayEntries = Object.entries(r).filter(
            ([k, v]) =>
              v !== '' &&
              v !== null &&
              v !== undefined &&
              k !== 'id' &&
              k !== 'photo' &&
              k !== 'photoId' &&
              k !== 'updatedAt' &&
              k !== 'title'
          );

          const bodyHtml = locked
            ? `<div class="sealed-box">Sealed until <strong>${esc(r['open on'])}</strong></div>`
            : displayEntries.map(([k, v]) => renderFieldValue(k, v)).join('');

          const actionsHtml = `<div class="btn-row">
              ${locked ? '' : `<button type="button" class="btn-sm" data-edit-id="${esc(r.id)}">Edit</button>`}
              <button type="button" class="btn-sm btn-danger" data-del-id="${esc(r.id)}" data-del-photo="${esc(r.photoId || '')}">Delete</button>
            </div>`;

          if (isGallery) {
            return `<article class="card card-interactive pin">
              ${imgSrc ? `<div class="pin-media"><img src="${esc(imgSrc)}" alt="${heading}" loading="lazy"></div>` : ''}
              <div class="pin-body">
                <h3>${heading}</h3>
                ${bodyHtml}
                ${actionsHtml}
              </div>
            </article>`;
          }

          return `<article class="card card-interactive">
            <h3>${heading}</h3>
            ${imgSrc ? `<img src="${esc(imgSrc)}" alt="${heading}" loading="lazy" style="margin-bottom:10px;">` : ''}
            ${bodyHtml}
            ${actionsHtml}
          </article>`;
        })
        .join('')
    : `<p class="muted">Nothing recorded yet.</p>`;

  const csvLink =
    ['money', 'learning', 'wellness', 'activities', 'events', 'career', 'goals'].includes(col)
      ? ` <a href="#backup" class="btn btn-ghost btn-sm">Import CSV</a>`
      : '';

  return `
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:10px;">
      <h1>${esc(title)}</h1>
      <div>${csvLink}</div>
    </div>
    ${col === 'career' ? renderCareerSummaryBar() : ''}
    <details class="card" ${isEditing ? 'open' : ''}>
      <summary>${isEditing ? 'Edit entry' : 'Add new'}</summary>
      <form data-col="${esc(col)}" class="form-grid">
        ${fields.map((f) => renderFieldInput(f, editingRow)).join('')}
        <div class="span-all btn-row">
          <button type="submit" class="btn-primary">${isEditing ? 'Update' : 'Save'}</button>
          ${isEditing ? `<button type="button" class="btn-ghost" id="cancel-edit">Cancel</button>` : ''}
        </div>
      </form>
    </details>
    <div class="${isGallery ? 'masonry' : 'g'}">${cardsHtml}</div>
  `;
}
