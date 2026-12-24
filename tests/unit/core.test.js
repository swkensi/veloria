import test from 'node:test';
import assert from 'node:assert/strict';

import { D, START, END, today, clamp } from '../../src/config/schema.js';
import { esc, isSafeImageDataUrl, isSafeHttpUrl, isValidDateStr } from '../../src/utils/dom.js';
import { sanitizeCsvCell } from '../../src/utils/download.js';
import {
  occurs,
  streak,
  rangeStats,
  dailyReport,
  weeklyReport,
  careerSummary,
} from '../../src/core/stats.js';
import { parseCsvText, buildCsvPreview, exportModuleCsv } from '../../src/core/csv.js';
import { normalizeBackupData, buildBackupJson } from '../../src/core/backup.js';

function fakeState() {
  return {
    schemaVersion: 1,
    theme: 'light',
    habits: [
      { id: 'h0', n: 'Yoga' },
      { id: 'h1', n: 'Coding' },
      { id: 'h2', n: 'Paused', off: true },
    ],
    diary: {
      '2026-12-22': {
        text: 'First entry',
        mood: 'Happy',
        energy: 'High',
        tags: 'start',
        fav: true,
        p: { 'My top three priorities': 'Build app' },
        tasks: [
          { id: 't1', t: 'Write tests', done: true },
          { id: 't2', t: 'Review rules', done: false },
        ],
        photoIds: [],
      },
    },
    done: {
      '2026-12-22': { h0: true, h1: true, h2: true },
      '2026-12-23': { h0: true },
    },
    items: {
      activities: [
        { id: 'a1', date: '2026-12-22', title: 'Coding session', category: 'Coding', start: '09:00', end: '11:30', status: 'Done' },
      ],
      goals: [{ id: 'g1', title: 'Ship v2', status: 'Done' }],
      learning: [{ id: 'l1', date: '2026-12-22', area: 'DSA', topic: 'Graphs', hours: '2.5', 'problems solved': '4' }],
      money: [
        { id: 'm1', date: '2026-12-22', kind: 'Income', category: 'Freelance', amount: '1000', description: 'Logo' },
        { id: 'm2', date: '2026-12-22', kind: 'Savings', category: 'Bank', amount: '400', description: 'Deposit' },
      ],
      wellness: [{ id: 'w1', date: '2026-12-22', type: 'Yoga', minutes: '30' }],
      events: [{ id: 'e1', date: '2027-01-31', title: 'Monthly review', repeat: 'Monthly' }],
      memories: [{ id: 'mem1', date: '2026-12-22', title: 'First commit', category: 'Achievement' }],
      vision: [],
      growth: [],
      letters: [],
      career: [
        { id: 'c1', company: 'Acme Corp', role: 'SWE Intern', status: 'Applied', 'applied on': '2026-12-22', deadline: '2027-01-10' },
        { id: 'c2', company: 'Beta Labs', role: 'ML Intern', status: 'Interview', 'applied on': '2026-12-23', deadline: '2027-01-15' },
      ],
    },
    photos: {},
  };
}

test('schema dates span 2026-12-22 to 2027-12-31 (375 days)', () => {
  assert.equal(START, '2026-12-22');
  assert.equal(END, '2027-12-31');
  assert.equal(D.length, 375);
  assert.equal(clamp('2020-01-01'), START);
  assert.equal(clamp('2030-01-01'), END);
  assert.match(today(), /^\d{4}-\d{2}-\d{2}$/);
});

test('security helpers escape HTML, block bad image URIs and formula CSV cells', () => {
  assert.equal(esc('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  assert.equal(isSafeImageDataUrl('data:image/jpeg;base64,AAAA'), true);
  assert.equal(isSafeImageDataUrl('https://evil.example/tracker.png'), false);
  assert.equal(isSafeImageDataUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeHttpUrl('https://github.com/user/repo'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isValidDateStr('2026-12-24'), true);
  assert.equal(isValidDateStr('24-12-2026'), false);
  assert.equal(sanitizeCsvCell('=SUM(A1:A2)'), `"'=SUM(A1:A2)"`);
  assert.equal(sanitizeCsvCell('  +cmd|calc'), `"'  +cmd|calc"`);
  assert.equal(sanitizeCsvCell('\t@evil'), `"'\t@evil"`);
});

test('occurs() handles Weekly, Monthly month-end clamping, and Yearly repeats', () => {
  assert.equal(occurs({ date: '2026-12-22', repeat: 'Weekly' }, '2026-12-29'), true);
  assert.equal(occurs({ date: '2026-12-22', repeat: 'Weekly' }, '2026-12-30'), false);
  assert.equal(occurs({ date: '2027-01-31', repeat: 'Monthly' }, '2027-02-28'), true);
  assert.equal(occurs({ date: '2027-01-31', repeat: 'Monthly' }, '2027-03-31'), true);
  assert.equal(occurs({ date: '2026-12-25', repeat: 'Yearly' }, '2027-12-25'), true);
});

test('streak(), rangeStats(), dailyReport(), weeklyReport(), and careerSummary() calculate strictly from saved data', () => {
  const st = fakeState();
  assert.deepEqual(streak('h0', st, '2026-12-23'), [2, 2, 2]);
  assert.deepEqual(streak('h1', st, '2026-12-23'), [1, 1, 1]);

  const rs = rangeStats(['2026-12-22', '2026-12-23'], st);
  assert.equal(rs['Journal entries'], '1');
  assert.equal(rs['Habit completion'], '75% (3/4)'); // paused habit h2 excluded
  assert.equal(rs['Tracked time'], '2h 30m');
  assert.equal(rs['Study hours'], '2.5');
  assert.equal(rs['Coding problems'], '4');
  assert.equal(rs['Career applications'], '2');
  assert.equal(rs.Income, '₹1000');
  assert.equal(rs.Expenses, 'Not recorded');
  assert.equal(rs.Savings, '₹400');
  assert.equal(rs['Savings rate'], '40%');
  assert.equal(rs['Tasks done'], '1 of 2');

  const empty = rangeStats(['2027-06-01'], st);
  assert.equal(empty['Journal entries'], 'Not recorded');
  assert.equal(empty['Study hours'], 'Not recorded');
  assert.equal(empty.Income, 'Not recorded');

  const daily = dailyReport('2026-12-22', st);
  assert.equal(daily['Tracked time'], '2h 30m');
  assert.equal(daily.Habits, '2 of 2');
  assert.equal(daily.Mood, 'Happy');
  assert.equal(daily['For tomorrow'], 'Build app');

  const weekly = weeklyReport('2026-12-22', st);
  assert.equal(weekly.start, '2026-12-21');
  assert.equal(weekly.end, '2026-12-27');
  assert.equal(weekly.metrics['Career applications'], '2');

  const career = careerSummary(st);
  assert.equal(career.total, 2);
  assert.equal(career.byStatus.Applied, 1);
  assert.equal(career.byStatus.Interview, 1);
});

test('CSV parser, preview duplicate detection, and export work cleanly', () => {
  const csv = [
    'date,kind,category,amount,description',
    '2026-12-22,Income,Freelance,1000,Logo',
    '2026-12-24,Expense,Food,250,"Lunch, coffee"',
    '2026-12-24,Expense,Food,250,"Lunch, coffee"',
    'bad-date,Expense,Misc,abc,Oops',
  ].join('\r\n');

  const parsed = parseCsvText('\uFEFF' + csv);
  assert.equal(parsed.records.length, 4);
  assert.equal(parsed.records[1].description, 'Lunch, coffee');

  const existing = fakeState().items.money;
  const prev = buildCsvPreview('money', csv, existing);
  assert.equal(prev.existingDuplicateCount, 1);
  assert.equal(prev.fileDuplicateCount, 1);
  assert.equal(prev.warningCount, 1);
  assert.equal(prev.rows[0].selected, false); // existing duplicate
  assert.equal(prev.rows[1].selected, true); // fresh valid row
  assert.equal(prev.rows[2].selected, false); // duplicate in file
  assert.equal(prev.rows[3].selected, false); // warnings

  const exported = exportModuleCsv('money', existing);
  assert.match(exported, /"Income"/);
  assert.match(exported, /"1000"/);
});

test('legacy v0 backup JSON (fake data) normalizes without losing fields and exports v1', () => {
  const legacyV0 = {
    diary: {
      '2026-12-24': {
        text: 'Hello legacy',
        mood: 'Calm',
        energy: 'Medium',
        p: {},
        tasks: [{ t: 'Test task', done: false }],
        photos: [],
      },
    },
    habits: [{ id: 'h0', n: 'Hydration' }],
    done: { '2026-12-24': { h0: true } },
    items: {
      events: [],
      goals: [{ title: 'Legacy goal', status: 'In progress' }],
    },
    theme: 'dark',
    ts: { 'd2026-12-24': 123456789 },
  };

  const normalized = normalizeBackupData(legacyV0);
  assert.equal(normalized.schemaVersion, 1);
  assert.equal(normalized.theme, 'dark');
  assert.equal(normalized.diaryEntries['2026-12-24'].text, 'Hello legacy');
  assert.equal(normalized.diaryEntries['2026-12-24'].done.h0, true);
  assert.ok(normalized.diaryEntries['2026-12-24'].tasks[0].id);
  assert.ok(normalized.items.goals[0].id);
  assert.deepEqual(normalized.items.career, []);

  const roundTrip = JSON.parse(buildBackupJson(fakeState()));
  assert.equal(roundTrip.schemaVersion, 1);
  assert.equal(roundTrip.diary['2026-12-22'].text, 'First entry');
  assert.equal(roundTrip.items.career.length, 2);
});
