import {
  D,
  MONTHS,
  START,
  END,
  Q,
  F,
  MOODS,
  ENERGIES,
  CSV_MODULES,
  today,
  clamp,
  nice,
  itemTitle,
} from '../config/schema.js';
import { S, UI, activeHabits, countHabits, ensureDay, listOf, photoSrc } from '../core/state.js';
import {
  eventsOn,
  streak,
  statsForMonth,
  dailyReport,
  weeklyReport,
  monthlyReport,
  yearlyReport,
  careerSummary,
} from '../core/stats.js';
import { esc } from '../utils/dom.js';

const card = (title, body, extraClass = '') =>
  `<section class="card card-interactive ${extraClass}"><h2>${title}</h2>${body}</section>`;

const tableHtml = (obj) =>
  `<div class="table-wrap"><table>${Object.entries(obj)
    .map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`)
    .join('')}</table></div>`;

const monthPicker = () =>
  `<select id="month-picker" aria-label="Select month">${MONTHS.map(
    (m) =>
      `<option value="${esc(m)}" ${m === UI.month ? 'selected' : ''}>${esc(
        nice(m + '-01', { month: 'long', year: 'numeric' })
      )}</option>`
  ).join('')}</select>`;

const habitChecks = (date) => {
  const act = activeHabits();
  if (!act.length) return `<p class="muted">No active habits. Add one on the Habits page.</p>`;
  const disabled = date > today() ? 'disabled' : '';
  return act
    .map(
      (h) =>
        `<label class="inline-label" style="display:flex;">
          <input type="checkbox" data-habit="${esc(h.id)}" data-date="${esc(date)}" ${
            S.done[date]?.[h.id] ? 'checked' : ''
          } ${disabled}>
          <span>${esc(h.n)}</span>
        </label>`
    )
    .join('');
};

export function renderHome() {
  const rawToday = today();
  const t = clamp(rawToday);
  const e = S.diary[t] || { tasks: [] };
  const upcoming = D.filter((d) => d >= t)
    .slice(0, 60)
    .flatMap((d) =>
      eventsOn(d).map(
        (ev) =>
          `<p style="margin:4px 0;"><strong>${esc(
            nice(d, { day: 'numeric', month: 'short' })
          )}:</strong> ${esc(ev.title)}</p>`
      )
    )
    .slice(0, 6);

  const quotes = [
    'Start small. Start today.',
    'You can always return.',
    'Proof grows quietly.',
    'Gentle with yourself, serious about your word.',
  ];
  const msg = quotes[Math.max(0, D.indexOf(t)) % quotes.length];
  const daysLeft = Math.max(0, Math.round((Date.parse(END) - Date.parse(rawToday)) / 864e5));
  const goals = listOf('goals');
  const career = careerSummary(S);
  const last7 = D.filter((d) => d <= rawToday).slice(-7);
  const weekTicks = last7.reduce((sum, d) => sum + countHabits(d), 0);
  const monthStats = statsForMonth(t.slice(0, 7));

  return `
    <div class="hero">
      <h1 class="hero-title">${esc(nice(rawToday))}</h1>
      <div class="hero-divider" aria-hidden="true"><span class="hero-diamond"></span></div>
      <p class="hero-sub"><em>${esc(msg)}</em> ${daysLeft} days to 31 December 2027. Become the woman who builds her own beautiful life.</p>
      <div class="hero-actions">
        <a class="btn btn-primary" href="#diary-${esc(t)}">Write today’s entry</a>
        <a class="btn btn-ghost" href="#career">Career tracker</a>
        <a class="btn btn-ghost" href="#review">Reports</a>
      </div>
    </div>
    <div class="g">
      ${card(
        'Priorities',
        e.tasks?.length
          ? e.tasks
              .map(
                (task) =>
                  `<p style="margin:4px 0;">${task.done ? '✓' : '○'} ${esc(task.t)}</p>`
              )
              .join('')
          : '<p class="muted">Add them in today’s entry.</p>',
        'card-accent'
      )}
      ${card(
        'Today',
        `<div class="stat-value">${countHabits(t)} / ${activeHabits().length}</div>
         <p class="muted">habits completed</p>
         <p>Mood: <strong>${esc(e.mood || 'Not recorded')}</strong></p>`
      )}
      ${card(
        'This week',
        `<div class="stat-value">${weekTicks}</div>
         <p class="muted">habit ticks in ${last7.length || 0} day(s)</p>`
      )}
      ${card(
        'Upcoming',
        upcoming.length ? upcoming.join('') : '<p class="muted">No events yet.</p>'
      )}
      ${card(
        'Goals',
        `<div class="stat-value">${goals.filter((g) => g.status === 'Done').length} / ${goals.length}</div>
         <p class="muted">goals completed</p>
         <p><a href="#goals">Open goals</a></p>`
      )}
      ${card(
        'Career pipeline',
        career.total
          ? `<div class="stat-value">${career.total}</div>
             <p class="muted">${Object.entries(career.byStatus)
               .map(([k, v]) => `${esc(k)}: ${v}`)
               .join(' · ')}</p>`
          : '<p class="muted">No applications logged yet.</p>'
      )}
      ${card(
        'This month',
        Object.entries(monthStats)
          .slice(0, 7)
          .map(([k, v]) => `<div class="item-field"><b>${esc(k)}:</b> ${esc(v)}</div>`)
          .join('')
      )}
    </div>
  `;
}

export function renderDiary(dateParam) {
  const d = D.includes(dateParam) ? dateParam : clamp(today());
  const e = ensureDay(d);
  const idx = D.indexOf(d);
  const evs = eventsOn(d);
  const rep = dailyReport(d);

  return `
    <div class="date-bar">
      ${idx > 0 ? `<a class="btn btn-ghost btn-sm" href="#diary-${esc(D[idx - 1])}">← Previous</a>` : ''}
      <input type="date" id="diary-go" min="${START}" max="${END}" value="${esc(d)}" aria-label="Choose diary date">
      ${idx < D.length - 1 ? `<a class="btn btn-ghost btn-sm" href="#diary-${esc(D[idx + 1])}">Next →</a>` : ''}
    </div>
    <h1>${esc(nice(d))}</h1>
    ${
      evs.length
        ? `<div class="chip-row">${evs
            .map((x) => `<span class="chip">${esc(x.category)}: ${esc(x.title)}</span>`)
            .join('')}</div>`
        : ''
    }
    <div data-day="${esc(d)}" class="card">
      <label>
        <span class="field-label">Journal entry</span>
        <textarea rows="9" data-diary-field="text" placeholder="Write whatever is on your mind…">${esc(e.text)}</textarea>
      </label>
      <div class="btn-row">
        <select data-diary-field="mood" aria-label="Mood">
          <option value="">Mood</option>
          ${MOODS.map((m) => `<option value="${esc(m)}" ${e.mood === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}
        </select>
        <select data-diary-field="energy" aria-label="Energy">
          <option value="">Energy</option>
          ${ENERGIES.map((en) => `<option value="${esc(en)}" ${e.energy === en ? 'selected' : ''}>${esc(en)}</option>`).join('')}
        </select>
        <input data-diary-field="tags" placeholder="Tags (comma separated)" value="${esc(e.tags)}" aria-label="Tags">
        <label class="inline-label">
          <input type="checkbox" data-diary-field="fav" ${e.fav ? 'checked' : ''}>
          <span>Favourite</span>
        </label>
      </div>
    </div>

    ${Object.entries(Q)
      .map(
        ([heading, qs]) => `
        <details class="card">
          <summary>${esc(heading)}</summary>
          ${qs
            .split('|')
            .map(
              (qText) => `
              <label>
                <span class="field-label">${esc(qText)}</span>
                <textarea data-prompt="${esc(qText)}">${esc(e.p[qText] || '')}</textarea>
              </label>`
            )
            .join('')}
        </details>`
      )
      .join('')}

    <div class="g">
      ${card(
        'Tasks',
        `${e.tasks
          .map(
            (task) => `
            <div class="task-row">
              <label class="inline-label" style="margin:0;flex:1;">
                <input type="checkbox" data-task-toggle="${esc(task.id)}" ${task.done ? 'checked' : ''}>
                <span class="${task.done ? 'task-done' : ''}">${esc(task.t)}</span>
              </label>
              <button type="button" class="btn-sm btn-danger" data-rm-task="${esc(task.id)}" aria-label="Remove task">×</button>
            </div>`
          )
          .join('')}
          <input class="w" id="new-task" placeholder="Add a task, then press Enter" style="margin-top:10px;">`
      )}
      ${card('Habits', habitChecks(d))}
      ${card(
        'Photos',
        `<div class="photo-grid">
          ${(e.photoIds || [])
            .map((pid) => {
              const src = photoSrc(pid);
              return src
                ? `<div class="photo-tile">
                    <img src="${esc(src)}" alt="Diary photo" loading="lazy">
                    <button type="button" class="photo-remove" data-rm-diary-photo="${esc(pid)}" aria-label="Remove photo">×</button>
                  </div>`
                : '';
            })
            .join('')}
        </div>
        <input type="file" accept="image/*" id="diary-photo-input">
        <p class="small muted" style="margin-top:6px;">Compressed automatically under 200 KB and synced across devices.</p>`
      )}
    </div>

    ${card(
      'Daily report',
      tableHtml(rep) +
        `<div class="btn-row">
          <button type="button" class="btn-primary" id="dl-daily-report" data-date="${esc(d)}">Download report</button>
          <a class="btn btn-ghost" href="#activities">Add an activity</a>
        </div>`
    )}
  `;
}

export function renderCalendar() {
  const ds = D.filter((d) => d.startsWith(UI.month));
  const pad = (new Date(ds[0] + 'T12:00Z').getUTCDay() + 6) % 7;
  const rawToday = today();
  const acts = listOf('activities');

  return `
    <h1>Calendar</h1>
    <div class="btn-row" style="margin-bottom:12px;">
      ${monthPicker()}
      <a class="btn btn-ghost btn-sm" href="#events">Add or edit events</a>
      <a class="btn btn-ghost btn-sm" href="#career">Career deadlines</a>
    </div>
    <div class="card">
      <div class="cal">
        ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
          .map((dayName) => `<div class="cal-head">${dayName}</div>`)
          .join('')}
        ${'<span></span>'.repeat(pad)}
        ${ds
          .map((d) => {
            const hasText = Boolean(S.diary[d]?.text?.trim());
            const hasAct = acts.some((a) => a.date === d);
            const hasHab = countHabits(d) > 0;
            const evs = eventsOn(d);
            return `<a href="#diary-${esc(d)}" class="${d === rawToday ? 'now' : ''}">
              <span class="cal-num">${Number(d.slice(8))}</span>
              <span>${hasText ? '✎ ' : ''}${hasAct ? '◷ ' : ''}${hasHab ? '✓' : ''}</span>
              ${evs.map((ev) => `<span class="cal-ev">● ${esc(ev.title)}</span>`).join('')}
            </a>`;
          })
          .join('')}
      </div>
      <p class="small muted" style="margin:6px 0 0;">✎ journal · ◷ activity · ✓ habit · ● event or career deadline</p>
    </div>
    ${card(
      'The whole year',
      `<div class="heat">${D.map((d) => {
        const active = countHabits(d) > 0 || Boolean(S.diary[d]?.text?.trim());
        return `<a href="#diary-${esc(d)}" aria-label="${esc(d)}"><i title="${esc(d)}" class="${active ? 'y' : ''}"></i></a>`;
      }).join('')}</div>`
    )}
  `;
}

export function renderHabits() {
  const t = clamp(today());
  const monthDays = D.filter((d) => d.startsWith(UI.month));

  return `
    <h1>Habits</h1>
    <div class="btn-row" style="margin-bottom:12px;">${monthPicker()}</div>
    ${card('Today', habitChecks(t), 'card-accent')}
    <div class="g">
      ${S.habits
        .map((h) => {
          const [cur, best, total] = streak(h.id);
          return card(
            `${esc(h.n)}${h.off ? ' <span class="muted">(paused)</span>' : ''}`,
            `<p class="muted">Streak <strong>${cur}</strong> · Best <strong>${best}</strong> · Total <strong>${total}</strong> days</p>
             <div class="heat">${monthDays
               .map(
                 (d) =>
                   `<i title="${esc(d)}" class="${S.done[d]?.[h.id] ? 'y' : ''}"></i>`
               )
               .join('')}</div>
             <label>
               <span class="sr-only">Rename habit</span>
               <input class="w" data-habit-rename="${esc(h.id)}" value="${esc(h.n)}" aria-label="Habit name">
             </label>
             <div class="btn-row">
               <button type="button" class="btn-sm" data-habit-pause="${esc(h.id)}">${h.off ? 'Resume' : 'Pause'}</button>
               <button type="button" class="btn-sm btn-danger" data-habit-drop="${esc(h.id)}">Remove</button>
             </div>`
          );
        })
        .join('')}
    </div>
    <div class="card">
      <label>
        <span class="field-label">Add a new habit</span>
        <input class="w" id="new-habit" placeholder="Type habit name, then press Enter">
      </label>
    </div>
  `;
}

export function renderReview() {
  const rawToday = today();
  const pastMonths = MONTHS.filter((m) => m <= rawToday.slice(0, 7));
  const years = [...new Set(D.map((d) => d.slice(0, 4)))];
  const selectedYear = years.includes(UI.month.slice(0, 4)) ? UI.month.slice(0, 4) : years[0];

  const weekly = weeklyReport(UI.weekRef);
  const monthly = monthlyReport(UI.month);
  const yearly = yearlyReport(selectedYear);

  const favDiary = D.filter((d) => S.diary[d]?.fav && S.diary[d]?.text);
  const memories = listOf('memories');
  const doneGoals = listOf('goals').filter((g) => g.status === 'Done');
  const career = careerSummary(S);

  const activeTab = UI.reportTab || 'weekly';

  return `
    <h1>Reviews &amp; Reports</h1>
    <p class="muted">Every number below is calculated strictly from your saved records.</p>
    <div class="tabs" role="tablist" aria-label="Report period">
      <button type="button" class="${activeTab === 'weekly' ? 'btn-primary' : 'btn-ghost'}" data-report-tab="weekly">Weekly</button>
      <button type="button" class="${activeTab === 'monthly' ? 'btn-primary' : 'btn-ghost'}" data-report-tab="monthly">Monthly</button>
      <button type="button" class="${activeTab === 'yearly' ? 'btn-primary' : 'btn-ghost'}" data-report-tab="yearly">Yearly</button>
    </div>

    ${
      activeTab === 'weekly'
        ? card(
            `Weekly report (${esc(nice(weekly.start, { day: 'numeric', month: 'short' }))} – ${esc(
              nice(weekly.end, { day: 'numeric', month: 'short', year: 'numeric' })
            )})`,
            `<div class="btn-row" style="margin-bottom:10px;">
               <label style="margin:0;">
                 <span class="small muted">Pick any date in week </span>
                 <input type="date" id="week-ref-picker" min="${START}" max="${END}" value="${esc(UI.weekRef)}">
               </label>
               <button type="button" class="btn-primary btn-sm" id="dl-weekly-report">Download weekly .txt</button>
             </div>
             ${tableHtml(weekly.metrics)}
             <h3 style="margin-top:16px;">Day by day</h3>
             ${weekly.dates
               .map(
                 (d) =>
                   `<p style="margin:5px 0;"><a href="#diary-${esc(d)}">${esc(
                     nice(d, { weekday: 'short', day: 'numeric', month: 'short' })
                   )}</a>: ${countHabits(d)} habits, ${esc(dailyReport(d)['Tracked time'])} tracked, mood ${esc(
                     dailyReport(d).Mood
                   )}</p>`
               )
               .join('')}`,
            'card-accent'
          )
        : ''
    }

    ${
      activeTab === 'monthly'
        ? `${card(
            `Monthly report (${esc(nice(UI.month + '-01', { month: 'long', year: 'numeric' }))})`,
            `<div class="btn-row" style="margin-bottom:10px;">
               ${monthPicker()}
               <button type="button" class="btn-primary btn-sm" id="dl-monthly-report">Download monthly .txt</button>
             </div>
             ${tableHtml(monthly.metrics)}`,
            'card-accent'
          )}
          ${card(
            'Month by month',
            `<div class="table-wrap"><table>
              <tr><th>Month</th><th>Entries</th><th>Habits</th><th>Study hours</th><th>Savings</th><th>Career apps</th></tr>
              ${pastMonths
                .map((m) => {
                  const st = statsForMonth(m);
                  return `<tr><td>${esc(m)}</td><td>${esc(st['Journal entries'])}</td><td>${esc(
                    st['Habit completion']
                  )}</td><td>${esc(st['Study hours'])}</td><td>${esc(st.Savings)}</td><td>${esc(
                    st['Career applications']
                  )}</td></tr>`;
                })
                .join('')}
            </table></div>`
          )}`
        : ''
    }

    ${
      activeTab === 'yearly'
        ? card(
            `Yearly report (${esc(selectedYear)})`,
            `<div class="btn-row" style="margin-bottom:10px;">
               <select id="year-picker" aria-label="Select year">${years
                 .map(
                   (yr) =>
                     `<option value="${esc(yr)}" ${yr === selectedYear ? 'selected' : ''}>${esc(yr)}</option>`
                 )
                 .join('')}</select>
               <button type="button" class="btn-primary btn-sm" id="dl-yearly-report">Download yearly .txt</button>
             </div>
             ${tableHtml(yearly.metrics)}
             <h3 style="margin-top:16px;">Career pipeline</h3>
             ${
               career.total
                 ? `<p>${career.total} total — ${Object.entries(career.byStatus)
                     .map(([k, v]) => `${esc(k)}: ${v}`)
                     .join(', ')}</p>`
                 : '<p class="muted">Not recorded</p>'
             }
             <h3 style="margin-top:16px;">Completed goals</h3>
             ${doneGoals.length ? doneGoals.map((g) => `<p style="margin:3px 0;">✓ ${esc(g.title)}</p>`).join('') : '<p class="muted">Not recorded</p>'}
             <h3 style="margin-top:16px;">Favourite entries &amp; memories</h3>
             ${
               favDiary.length || memories.length
                 ? favDiary
                     .map((d) => `<p><a href="#diary-${esc(d)}">${esc(nice(d))}</a>: ${esc(S.diary[d].text)}</p>`)
                     .join('') +
                   memories
                     .map((m) => {
                       const src = m.photoId ? photoSrc(m.photoId) : '';
                       return `<p><strong>${esc(m.date || '')}</strong> ${esc(m.title || '')}</p>${
                         src ? `<img src="${esc(src)}" alt="${esc(m.title || 'Memory')}" style="max-width:260px;margin-bottom:10px;">` : ''
                       }`;
                     })
                     .join('')
                 : '<p class="muted">Not recorded</p>'
             }`,
            'card-accent'
          )
        : ''
    }
  `;
}

export function renderSearch() {
  const q = UI.query.trim().toLowerCase();
  const diaryHits = q
    ? D.filter((d) => {
        const e = S.diary[d];
        if (!e) return false;
        const haystack = JSON.stringify([e.text, e.tags, e.mood, e.energy, e.p, e.tasks]).toLowerCase();
        return haystack.includes(q);
      })
    : [];

  const itemHits = q
    ? Object.entries(S.items).flatMap(([col, arr]) =>
        (arr || [])
          .filter((row) => {
            const copy = { ...row };
            delete copy.photo;
            delete copy.photoId;
            return JSON.stringify(copy).toLowerCase().includes(q);
          })
          .map((row) => ({ col, row }))
      )
    : [];

  return `
    <h1>Search</h1>
    <div class="card">
      <div class="btn-row" style="margin-top:0;">
        <input class="w" id="search-input" style="flex:1;min-width:200px;" placeholder="Words, tags, mood, tasks, or companies…" value="${esc(UI.query)}" aria-label="Search query">
        <button type="button" class="btn-primary" id="search-go">Search</button>
        ${UI.query ? `<button type="button" class="btn-ghost" id="search-clear">Clear</button>` : ''}
      </div>
    </div>
    ${
      q
        ? `<div class="card">
             <h2>${diaryHits.length + itemHits.length} result(s)</h2>
             ${diaryHits
               .map(
                 (d) =>
                   `<p style="margin:6px 0;"><span class="chip">Diary</span> <a href="#diary-${esc(d)}">${esc(
                     nice(d)
                   )}</a> ${esc((S.diary[d].text || '').slice(0, 120))}</p>`
               )
               .join('')}
             ${itemHits
               .map(
                 ({ col, row }) =>
                   `<p style="margin:6px 0;"><span class="chip">${esc(F[col]?.[0] || col)}</span> <a href="#${esc(
                     col
                   )}">${esc(itemTitle(row))}</a> ${esc(row.date || row['applied on'] || '')}</p>`
               )
               .join('')}
             ${!diaryHits.length && !itemHits.length ? '<p class="muted">No matching entries found.</p>' : ''}
           </div>`
        : '<p class="muted">Search across your journal entries, tasks, moods, career applications, goals, learning, money, and more.</p>'
    }
  `;
}

function renderCsvPreview() {
  const prev = UI.csvPreview;
  if (!prev) return '';
  const fields = Object.keys(prev.rows[0]?.data || {}).filter((k) => k !== 'id').slice(0, 6);
  return `
    <div class="card card-accent" style="margin-top:16px;">
      <h3>Preview: ${esc(F[prev.module]?.[0] || prev.module)} (${esc(prev.fileName)})</h3>
      <div class="chip-row">
        <span class="chip">${prev.rows.length} rows</span>
        <span class="chip ${prev.existingDuplicateCount ? 'chip-danger' : 'chip-sage'}">${prev.existingDuplicateCount} existing duplicates</span>
        <span class="chip ${prev.fileDuplicateCount ? 'chip-danger' : 'chip-sage'}">${prev.fileDuplicateCount} duplicates in file</span>
        <span class="chip ${prev.warningCount ? 'chip-danger' : 'chip-sage'}">${prev.warningCount} warnings</span>
      </div>
      <div class="table-wrap">
        <table>
          <tr>
            <th>Import</th>
            <th>#</th>
            <th>Status</th>
            ${fields.map((f) => `<th>${esc(f)}</th>`).join('')}
          </tr>
          ${prev.rows
            .map((r) => {
              const cls = r.warnings.length ? 'err-row' : r.duplicateStatus ? 'dup-row' : '';
              const status = r.warnings.length
                ? r.warnings.join('; ')
                : r.duplicateStatus === 'existing'
                ? 'Duplicate (already saved)'
                : r.duplicateStatus === 'file'
                ? 'Duplicate (in CSV)'
                : 'Ready';
              return `<tr class="${cls}">
                <td><input type="checkbox" data-csv-row="${r.index - 1}" ${r.selected ? 'checked' : ''} aria-label="Import row ${r.index}"></td>
                <td>${r.index}</td>
                <td>${esc(status)}</td>
                ${fields.map((f) => `<td>${esc(r.data[f] || '')}</td>`).join('')}
              </tr>`;
            })
            .join('')}
        </table>
      </div>
      <div class="btn-row">
        <button type="button" class="btn-primary" id="csv-commit">Import selected (${prev.rows.filter((r) => r.selected).length})</button>
        <button type="button" class="btn-ghost" id="csv-select-nondup">Select non-duplicates</button>
        <button type="button" class="btn-ghost" id="csv-cancel">Cancel preview</button>
      </div>
    </div>
  `;
}

export function renderBackup() {
  return `
    <h1>Backup &amp; Import</h1>
    <p class="muted">Your diary, structured data, and compressed photos sync securely with your verified Firebase account and cache offline on this device.</p>

    <div class="g-2">
      ${card(
        'Export &amp; theme',
        `<div class="btn-row">
          <button type="button" class="btn-primary" id="exp-json">Download JSON backup</button>
          <button type="button" class="btn-ghost" id="exp-money-csv">Money CSV</button>
          <button type="button" class="btn-ghost" id="toggle-theme">Light / dark theme</button>
        </div>
        <div class="btn-row">
          <select id="exp-csv-col" aria-label="Module to export as CSV">
            ${CSV_MODULES.map((m) => `<option value="${esc(m)}">${esc(F[m][0])}</option>`).join('')}
          </select>
          <button type="button" class="btn-ghost btn-sm" id="exp-module-csv">Export CSV</button>
        </div>`
      )}

      ${card(
        'Restore JSON backup',
        `<p class="small muted">Compatible with both old single-file backups and new v1 backups.</p>
         <label>
           <span class="field-label">Import mode</span>
           <select id="imp-mode" class="w">
             <option value="merge">Merge with current data (safer)</option>
             <option value="replace">Replace all current data</option>
           </select>
         </label>
         <label>
           <span class="field-label">Choose backup JSON file</span>
           <input type="file" id="imp-json" accept=".json,application/json">
         </label>`
      )}
    </div>

    ${card(
      'CSV import with preview &amp; duplicate check',
      `<p class="small muted">Column names should match the module fields (case-insensitive). Duplicate rows are unchecked by default.</p>
       <div class="form-grid">
         <label>
           <span class="field-label">Target module</span>
           <select id="csv-target" class="w">
             ${CSV_MODULES.map((m) => `<option value="${esc(m)}">${esc(F[m][0])}</option>`).join('')}
           </select>
         </label>
         <label>
           <span class="field-label">Choose CSV file</span>
           <input type="file" id="csv-file" accept=".csv,text/csv">
         </label>
       </div>
       ${renderCsvPreview()}`
    )}
  `;
}

export function renderAccount(user) {
  return `
    <h1>Account</h1>
    <div class="g-2">
      ${card(
        'Profile &amp; security',
        `<p>Signed in as <strong>${esc(user?.email || '')}</strong></p>
         <p>Email verified: <span class="chip ${user?.emailVerified ? 'chip-sage' : 'chip-danger'}">${user?.emailVerified ? 'Verified' : 'Not verified'}</span></p>
         <div class="btn-row">
           <button type="button" class="btn-ghost" id="acc-reset">Send password reset email</button>
           <button type="button" class="btn-primary" id="acc-logout">Log out &amp; clear cache</button>
         </div>
         <p class="small muted" style="margin-top:10px;">Logging out clears Firestore’s offline cache on this browser so the next person cannot read your data.</p>`,
        'card-accent'
      )}

      ${card(
        'Delete account &amp; all data',
        `<p class="muted">Permanently deletes your account, diary entries, habits, synced photos, and all modules. This cannot be undone.</p>
         <button type="button" class="btn-danger" id="acc-delete-open">Delete account permanently</button>`
      )}
    </div>
  `;
}
