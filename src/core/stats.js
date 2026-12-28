import { D, today } from '../config/schema.js';
import { S, listOf } from './state.js';

export function occurs(event, date) {
  if (!event || !event.date || !date) return false;
  if (event.date === date) return true;
  if (date < event.date) return false;
  const repeat = event.repeat || 'None';
  if (repeat === 'Weekly') {
    return (Date.parse(date) - Date.parse(event.date)) % 6048e5 === 0;
  }
  if (repeat === 'Monthly') {
    const evDay = Number(event.date.slice(8, 10));
    const curDay = Number(date.slice(8, 10));
    if (curDay === evDay) return true;
    // Clamp month-end dates (e.g., 31st occurs on 28th/29th/30th if month is shorter)
    const [y, m] = date.split('-').map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return evDay > lastDay && curDay === lastDay;
  }
  if (repeat === 'Yearly') {
    return date.slice(5) === event.date.slice(5);
  }
  return false;
}

export function eventsOn(date) {
  const regular = listOf('events').filter((e) => occurs(e, date));
  const seen = new Set();
  const deadlines = [...listOf('applications'), ...listOf('career')]
    .filter((c) => {
      if (!c || c.deadline !== date || c.archived || c.status === 'Archived') return false;
      const key = `${(c.company || '').toLowerCase()}|${(c.role || '').toLowerCase()}|${c.deadline}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((c) => ({
      title: `Deadline: ${c.company || 'Company'}${c.role ? ' — ' + c.role : ''}`,
      category: 'Placement',
      date,
      fromCareer: true,
    }));
  return [...regular, ...deadlines];
}

export function streak(habitId, state = S, todayDate = today()) {
  let cur = 0;
  let best = 0;
  let total = 0;
  for (const d of D) {
    if (d > todayDate) break;
    if (state.done[d]?.[habitId]) {
      cur++;
      total++;
      if (cur > best) best = cur;
    } else if (d !== todayDate) {
      cur = 0;
    }
  }
  return [cur, best, total];
}

export function minutesBetween(a) {
  if (!a?.start || !a?.end) return 0;
  const parse = (t) => {
    const parts = String(t).split(':');
    if (parts.length < 2) return NaN;
    return Number(parts[0]) * 60 + Number(parts[1]);
  };
  const s = parse(a.start);
  const e = parse(a.end);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return 0;
  return (e - s + 1440) % 1440;
}

export const formatHm = (mins) => `${Math.floor(mins / 60)}h ${mins % 60}m`;

const nr = (hasData, value) => (hasData ? value : 'Not recorded');

function sumField(arr, field) {
  return arr.reduce((acc, row) => acc + (Number(row[field]) || 0), 0);
}

/**
 * Pure report calculator for any inclusive date list.
 * Strictly derives every metric from saved data — never invents values.
 */
export function rangeStats(dates, state = S) {
  const dateSet = new Set(dates);
  const inRange = (col, field = 'date') =>
    (state.items[col] || []).filter((x) => x[field] && dateSet.has(x[field]));

  const actHab = (state.habits || []).filter((h) => !h.off);
  const journalDates = dates.filter((d) => {
    const e = state.diary[d];
    return (
      e &&
      (Boolean(e.text?.trim()) ||
        Object.values(e.p || {}).some((v) => String(v || '').trim()) ||
        (e.photoIds || []).length > 0)
    );
  });

  const habitTicks = dates.reduce(
    (sum, d) => sum + actHab.filter((h) => state.done[d]?.[h.id]).length,
    0
  );
  const possibleTicks = dates.length * actHab.length;

  const learning = inRange('learning');
  const money = inRange('money');
  const wellness = inRange('wellness');
  const activities = inRange('activities');
  const doneActivities = activities.filter((a) => a.status === 'Done');
  const trackedMins = doneActivities.reduce((s, a) => s + minutesBetween(a), 0);
  const career = [
    ...(state.items.applications || []),
    ...(state.items.career || []),
  ].filter((x) => {
    const dt = x.appliedDate || x['applied on'];
    return dt && dateSet.has(dt);
  });
  const memories = inRange('memories');

  const tasks = dates.flatMap((d) => state.diary[d]?.tasks || []);
  const moods = {};
  for (const d of dates) {
    const m = state.diary[d]?.mood;
    if (m) moods[m] = (moods[m] || 0) + 1;
  }

  const byKind = (k) => money.filter((m) => m.kind === k);
  const incomeRows = byKind('Income');
  const expenseRows = byKind('Expense');
  const savingsRows = byKind('Savings');
  const incomeSum = sumField(incomeRows, 'amount');
  const expenseSum = sumField(expenseRows, 'amount');
  const savingsSum = sumField(savingsRows, 'amount');

  const studyHours = sumField(learning, 'hours');
  const problems = sumField(learning, 'problems solved');

  return {
    'Journal entries': nr(journalDates.length, `${journalDates.length}`),
    'Habit completion': nr(
      habitTicks,
      `${Math.round((habitTicks * 100) / (possibleTicks || 1))}% (${habitTicks}/${possibleTicks})`
    ),
    'Tracked time': nr(trackedMins, formatHm(trackedMins)),
    'Study hours': nr(learning.length, `${Number(studyHours.toFixed(2))}`),
    'Coding problems': nr(learning.length, `${problems}`),
    'Wellness logs': nr(wellness.length, `${wellness.length}`),
    'Career applications': nr(career.length, `${career.length}`),
    Income: nr(incomeRows.length, `₹${incomeSum}`),
    Expenses: nr(expenseRows.length, `₹${expenseSum}`),
    Savings: nr(savingsRows.length, `₹${savingsSum}`),
    'Savings rate': nr(
      incomeSum > 0 && savingsRows.length > 0,
      `${Math.round((savingsSum * 100) / (incomeSum || 1))}%`
    ),
    Moods: nr(
      Object.keys(moods).length,
      Object.entries(moods)
        .map(([m, n]) => `${m} ${n}`)
        .join(', ')
    ),
    'Tasks done': nr(
      tasks.length,
      `${tasks.filter((t) => t.done).length} of ${tasks.length}`
    ),
    'Unfinished tasks': nr(
      tasks.length,
      `${tasks.filter((t) => !t.done).length}`
    ),
    Memories: nr(memories.length, `${memories.length}`),
  };
}

export function datesForMonth(monthPrefix, upToToday = true) {
  const t = today();
  const base = D.filter((d) => d.startsWith(monthPrefix));
  return upToToday ? base.filter((d) => d <= t) : base;
}

export function datesForYear(yearPrefix, upToToday = true) {
  const t = today();
  const base = D.filter((d) => d.startsWith(yearPrefix));
  return upToToday ? base.filter((d) => d <= t) : base;
}

/**
 * Returns the ISO Monday..Sunday week containing refDate (YYYY-MM-DD).
 */
export function weekDates(refDate) {
  const ms = Date.parse(refDate + 'T12:00:00Z');
  const dow = (new Date(ms).getUTCDay() + 6) % 7; // Mon=0..Sun=6
  const monMs = ms - dow * 864e5;
  const out = [];
  for (let i = 0; i < 7; i++) {
    out.push(new Date(monMs + i * 864e5).toISOString().slice(0, 10));
  }
  return out;
}

export function dailyReport(date, state = S) {
  const e = state.diary[date] || { tasks: [], p: {} };
  const on = (col) => (state.items[col] || []).filter((x) => x.date === date);
  const acts = on('activities').sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  const doneActs = acts.filter((a) => a.status === 'Done');
  const total = doneActs.reduce((s, a) => s + minutesBetween(a), 0);
  const byCat = {};
  for (const a of doneActs) {
    byCat[a.category || 'Other'] = (byCat[a.category || 'Other'] || 0) + minutesBetween(a);
  }
  const learn = on('learning');
  const tasks = e.tasks || [];
  const listOrNr = (arr) => (arr.length ? arr.join('; ') : 'Not recorded');
  const actHab = (state.habits || []).filter((h) => !h.off);
  const doneMap = state.done?.[date] || {};
  const hCount = actHab.filter((h) => doneMap[h.id]).length;
  const hTotal = actHab.length;

  return {
    Timeline: listOrNr(acts.map((a) => `${a.start || '?'} to ${a.end || '?'} ${a.title} (${a.status})`)),
    'Tracked time': total ? formatHm(total) : 'Not recorded',
    'Time by category': listOrNr(Object.entries(byCat).map(([k, v]) => `${k} ${formatHm(v)}`)),
    Unallocated: total ? formatHm(Math.max(0, 1440 - total)) : 'Not recorded',
    'Study and coding': listOrNr(learn.map((l) => `${l.topic || l.area} ${l.hours || 0}h`)),
    Habits: hCount ? `${hCount} of ${hTotal}` : 'Not recorded',
    Wellness: listOrNr(on('wellness').map((w) => w.type)),
    Money: listOrNr(on('money').map((m) => `${m.kind} ₹${m.amount}`)),
    Achievements: listOrNr(on('memories').filter((m) => m.category === 'Achievement').map((m) => m.title)),
    Journal: e.text ? e.text.slice(0, 300) : 'Not recorded',
    Mood: e.mood || 'Not recorded',
    'Tasks done': listOrNr(tasks.filter((t) => t.done).map((t) => t.t)),
    Pending: listOrNr(tasks.filter((t) => !t.done).map((t) => t.t)),
    'For tomorrow':
      e.p?.['My top three priorities'] || listOrNr(tasks.filter((t) => !t.done).map((t) => t.t)),
  };
}

export function careerSummary(state = S) {
  const rows = [
    ...(state.items.applications || []),
    ...(state.items.career || []),
  ];
  const byStatus = {};
  for (const r of rows) {
    const st = r.status || 'Saved';
    byStatus[st] = (byStatus[st] || 0) + 1;
  }
  return { total: rows.length, byStatus };
}

export function statsForMonth(monthPrefix, state = S) {
  return rangeStats(datesForMonth(monthPrefix, true), state);
}

export function weeklyReport(refDate, state = S) {
  const dates = weekDates(refDate);
  return {
    start: dates[0],
    end: dates[6],
    dates,
    metrics: rangeStats(dates, state),
  };
}

export function monthlyReport(monthPrefix, state = S) {
  const dates = datesForMonth(monthPrefix, true);
  return {
    month: monthPrefix,
    metrics: rangeStats(dates, state),
  };
}

export function yearlyReport(yearPrefix, state = S) {
  const dates = datesForYear(yearPrefix, true);
  return {
    year: yearPrefix,
    metrics: rangeStats(dates, state),
  };
}
