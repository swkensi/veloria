import { today } from '../config/schema.js';
import { isValidDateStr, makeId } from '../utils/dom.js';

export const CAREER_STATUSES = [
  'Saved',
  'Applied',
  'Online test',
  'Interview',
  'Offer',
  'Deadline Passed',
  'Rejected',
  'Withdrawn',
  'Archived',
];

export const CAREER_TYPES = [
  'Full-time',
  'Internship',
  'Campus',
  'Freelance',
  'Hackathon',
  'Other',
];

export const WORK_MODES = ['Remote', 'Hybrid', 'On-site', ''];

export const APPLICATION_SOURCES = ['manual', 'email', 'extension'];

const ALLOWED_STATUS_SET = new Set(CAREER_STATUSES);

/**
 * Normalizes either a canonical `applications` Firestore doc or a legacy `career` doc
 * into a single consistent shape matching the `applications` schema.
 */
export function normalizeApplicationDoc(raw = {}, docId = '') {
  const id = String(raw.id || docId || makeId('app'));
  const typePart = String(raw.type || '').trim();
  const modePart = String(raw.workMode || '').trim();
  const derivedWorkType = [typePart, modePart].filter(Boolean).join(' • ');
  const workType = String(raw.workType || derivedWorkType || '').trim();
  const appliedDate = String(raw.appliedDate || raw['applied on'] || '').trim();
  const deadline = String(raw.deadline || '').trim();
  const rawStatus = String(raw.status || 'Saved').trim();
  const status = raw.archived
    ? 'Archived'
    : ALLOWED_STATUS_SET.has(rawStatus)
    ? rawStatus
    : 'Applied';
  const statusSubtext = String(raw.statusSubtext ?? raw.stage ?? '').trim();
  const location = String(raw.location || '').trim();
  const compensation = String(raw.compensation || '').trim();
  const notes = String(raw.notes ?? raw['notes and round updates'] ?? '').trim();
  const rawSource = String(raw.source || 'manual').trim().toLowerCase();
  const source = APPLICATION_SOURCES.includes(rawSource) ? rawSource : 'manual';
  const interviewDate = String(raw.interviewDate || raw['interview date'] || '').trim();
  const contact = String(raw.contact || raw['contact or referral'] || '').trim();
  const link = String(raw.link || '').trim();

  return {
    id,
    company: String(raw.company || '').trim(),
    role: String(raw.role || '').trim(),
    workType,
    appliedDate,
    deadline,
    status,
    statusSubtext,
    location,
    compensation,
    notes,
    source,
    ...(interviewDate ? { interviewDate } : {}),
    ...(contact ? { contact } : {}),
    ...(link ? { link } : {}),
    ...(status === 'Archived' || raw.archived ? { archived: true } : {}),
  };
}

/**
 * Produces a clean Firestore document payload matching the `applications` schema.
 */
export function toApplicationDoc(input = {}) {
  const norm = normalizeApplicationDoc(input, input.id);
  const doc = {
    company: norm.company,
    role: norm.role,
    workType: norm.workType,
    appliedDate: norm.appliedDate,
    deadline: norm.deadline || '',
    status: norm.status,
    statusSubtext: norm.statusSubtext,
    location: norm.location,
    compensation: norm.compensation || '',
    notes: norm.notes,
    source: norm.source,
  };
  if (norm.link) doc.link = norm.link;
  if (norm.contact) doc.contact = norm.contact;
  if (norm.interviewDate) doc.interviewDate = norm.interviewDate;
  if (norm.archived) doc.archived = true;
  return { id: norm.id, data: doc };
}

const PROTECTED_FROM_EXPIRY = new Set([
  'Offer',
  'Interview',
  'Rejected',
  'Withdrawn',
  'Archived',
]);

const INACTIVE_STATUSES = new Set([
  'Deadline Passed',
  'Rejected',
  'Withdrawn',
  'Archived',
]);

export function parseIsoDateMs(dateStr) {
  if (!isValidDateStr(dateStr)) return NaN;
  return Date.parse(`${dateStr}T12:00:00Z`);
}

export function diffDaysFromToday(targetDate, refDate = today()) {
  const tMs = parseIsoDateMs(targetDate);
  const rMs = parseIsoDateMs(refDate);
  if (!Number.isFinite(tMs) || !Number.isFinite(rMs)) return null;
  return Math.round((tMs - rMs) / 864e5);
}

export function formatShortDate(dateStr, includeYear = true) {
  if (!isValidDateStr(dateStr)) return '';
  const ms = parseIsoDateMs(dateStr);
  if (!Number.isFinite(ms)) return dateStr;
  return new Date(ms).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    ...(includeYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
}

export function effectiveCareerStatus(row, refDate = today()) {
  if (!row || typeof row !== 'object') return 'Saved';
  if (row.archived) return 'Archived';
  const raw = String(row.status || 'Saved').trim() || 'Saved';
  if (raw === 'Archived') return 'Archived';
  if (
    row.deadline &&
    isValidDateStr(row.deadline) &&
    isValidDateStr(refDate) &&
    row.deadline < refDate &&
    !PROTECTED_FROM_EXPIRY.has(raw)
  ) {
    return 'Deadline Passed';
  }
  return raw;
}

export function isInactiveCareerRow(row, refDate = today()) {
  return INACTIVE_STATUSES.has(effectiveCareerStatus(row, refDate));
}

export function isActivePipelineRow(row, refDate = today()) {
  const st = effectiveCareerStatus(row, refDate);
  return st === 'Saved' || st === 'Applied' || st === 'Online test' || st === 'Interview' || st === 'Offer';
}

export function careerDeadlineMeta(row, refDate = today()) {
  const effStatus = effectiveCareerStatus(row, refDate);
  const rawStatus = String(row.status || 'Saved').trim() || 'Saved';
  const daysLeft = diffDaysFromToday(row.deadline, refDate);
  const isAutoExpired =
    effStatus === 'Deadline Passed' && rawStatus !== 'Deadline Passed';

  if (effStatus === 'Archived') {
    return { label: 'Archived', tone: 'ash', daysLeft, isAutoExpired: false };
  }
  if (effStatus === 'Rejected') {
    return { label: 'Rejected', tone: 'ash', daysLeft, isAutoExpired: false };
  }
  if (effStatus === 'Withdrawn') {
    return { label: 'Withdrawn', tone: 'ash', daysLeft, isAutoExpired: false };
  }
  if (effStatus === 'Deadline Passed') {
    const label =
      rawStatus === 'Deadline Passed'
        ? 'Deadline Passed / No response'
        : 'Deadline Passed - Faded Ash';
    return { label, tone: 'ash', daysLeft, isAutoExpired };
  }
  if (effStatus === 'Offer') {
    return { label: 'Offer received', tone: 'offer', daysLeft, isAutoExpired: false };
  }
  if (effStatus === 'Interview') {
    const intDate = row.interviewDate || row['interview date'] || '';
    if (isValidDateStr(intDate)) {
      return {
        label: `Interview scheduled ${formatShortDate(intDate, false)}`,
        tone: 'teal',
        daysLeft,
        isAutoExpired: false,
      };
    }
    if (daysLeft !== null && daysLeft >= 0) {
      return {
        label: daysLeft === 0 ? 'Interview · Due today' : `Interview • ${daysLeft}d to deadline`,
        tone: 'teal',
        daysLeft,
        isAutoExpired: false,
      };
    }
    return { label: 'Interview in progress', tone: 'teal', daysLeft, isAutoExpired: false };
  }

  // Saved / Applied / Online test
  if (daysLeft === null) {
    return { label: 'No deadline set', tone: 'muted', daysLeft: null, isAutoExpired: false };
  }
  if (daysLeft === 0) {
    return { label: 'Active • Due today!', tone: 'urgent', daysLeft: 0, isAutoExpired: false };
  }
  if (daysLeft === 1) {
    return { label: 'Active • 1 day left', tone: 'urgent', daysLeft: 1, isAutoExpired: false };
  }
  if (daysLeft <= 3) {
    return { label: `Active • ${daysLeft} days left`, tone: 'urgent', daysLeft, isAutoExpired: false };
  }
  return { label: `Active • ${daysLeft} days left`, tone: 'amber', daysLeft, isAutoExpired: false };
}

export function careerTrackingMeta(row, refDate = today()) {
  const effStatus = effectiveCareerStatus(row, refDate);
  const stage = String(row.statusSubtext ?? row.stage ?? '').trim();
  const intDate = row.interviewDate || row['interview date'] || '';
  const intDateShort = isValidDateStr(intDate) ? formatShortDate(intDate, false) : '';

  switch (effStatus) {
    case 'Applied':
      return {
        badge: 'Applied',
        subtitle: stage || 'Under Review • In Process',
        tone: 'amber',
        inactive: false,
      };
    case 'Online test':
      return {
        badge: 'Online test',
        subtitle: stage || 'Assessment • In Process',
        tone: 'amber',
        inactive: false,
      };
    case 'Saved':
      return {
        badge: 'Saved',
        subtitle: stage || 'Draft • Ready to Apply',
        tone: 'saved',
        inactive: false,
      };
    case 'Interview': {
      const sub = stage
        ? intDateShort && !stage.toLowerCase().includes(intDateShort.toLowerCase())
          ? `${stage} • ${intDateShort}`
          : stage
        : intDateShort
        ? `Interview • ${intDateShort}`
        : 'In Progress';
      return {
        badge: 'Interview',
        subtitle: sub,
        tone: 'teal',
        inactive: false,
      };
    }
    case 'Offer':
      return {
        badge: 'Offer',
        subtitle: stage || 'Offer Received',
        tone: 'offer',
        inactive: false,
      };
    case 'Deadline Passed':
      return {
        badge: 'Deadline Passed',
        subtitle: stage || 'No Response / Expired',
        tone: 'ash',
        inactive: true,
      };
    case 'Rejected':
      return {
        badge: 'Rejected',
        subtitle: stage || '',
        tone: 'ash',
        inactive: true,
      };
    case 'Withdrawn':
      return {
        badge: 'Withdrawn',
        subtitle: stage || 'Withdrawn by you',
        tone: 'ash',
        inactive: true,
      };
    case 'Archived':
      return {
        badge: 'Archived',
        subtitle: stage || 'Hidden from active view',
        tone: 'ash',
        inactive: true,
      };
    default:
      return {
        badge: effStatus,
        subtitle: stage || '',
        tone: 'muted',
        inactive: false,
      };
  }
}

export function computeCareerStats(rows = [], refDate = today()) {
  let active = 0;
  let interviews = 0;
  let offers = 0;
  let inactive = 0;
  let passedDeadline = 0;
  let archived = 0;
  let dueSoon = 0;

  for (const row of rows) {
    const st = effectiveCareerStatus(row, refDate);
    if (st === 'Interview') {
      interviews++;
    } else if (st === 'Offer') {
      offers++;
    } else if (st === 'Applied' || st === 'Online test' || st === 'Saved') {
      active++;
      const d = diffDaysFromToday(row.deadline, refDate);
      if (d !== null && d >= 0 && d <= 3) dueSoon++;
    } else if (st === 'Deadline Passed') {
      passedDeadline++;
      inactive++;
    } else if (st === 'Archived') {
      archived++;
      inactive++;
    } else {
      inactive++;
    }
  }

  return {
    total: rows.length,
    active,
    interviews,
    offers,
    inactive,
    passedDeadline,
    archived,
    dueSoon,
  };
}

function statusSortRank(st) {
  switch (st) {
    case 'Offer':
      return 0;
    case 'Interview':
      return 1;
    case 'Online test':
      return 2;
    case 'Applied':
      return 3;
    case 'Saved':
      return 4;
    case 'Deadline Passed':
      return 5;
    case 'Rejected':
      return 6;
    case 'Withdrawn':
      return 7;
    case 'Archived':
      return 8;
    default:
      return 9;
  }
}

export function filterAndSortCareerRows(rows = [], options = {}, refDate = today()) {
  const {
    filter = 'all',
    search = '',
    sort = 'smart',
    hideInactive = false,
  } = options;

  const q = String(search || '').trim().toLowerCase();

  let out = rows.filter((row) => {
    const eff = effectiveCareerStatus(row, refDate);
    const inactive = INACTIVE_STATUSES.has(eff);

    if (filter === 'active') {
      if (eff !== 'Applied' && eff !== 'Online test' && eff !== 'Saved') return false;
    } else if (filter === 'interviews') {
      if (eff !== 'Interview') return false;
    } else if (filter === 'offers') {
      if (eff !== 'Offer') return false;
    } else if (filter === 'inactive') {
      if (!inactive) return false;
    } else if (filter === 'archived') {
      if (eff !== 'Archived') return false;
    } else if (hideInactive && inactive) {
      return false;
    }

    if (q) {
      const hay = [
        row.company,
        row.role,
        row.workType,
        row.type,
        row.location,
        row.workMode,
        row.compensation,
        row.statusSubtext,
        row.stage,
        row.contact,
        row['contact or referral'],
        row.notes,
        row['notes and round updates'],
        row.source,
        eff,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  out = [...out];
  out.sort((a, b) => {
    const stA = effectiveCareerStatus(a, refDate);
    const stB = effectiveCareerStatus(b, refDate);
    const inA = INACTIVE_STATUSES.has(stA) ? 1 : 0;
    const inB = INACTIVE_STATUSES.has(stB) ? 1 : 0;
    const appA = String(a.appliedDate || a['applied on'] || '');
    const appB = String(b.appliedDate || b['applied on'] || '');

    if (sort === 'company') {
      return String(a.company || '').localeCompare(String(b.company || ''));
    }
    if (sort === 'newest') {
      return appB.localeCompare(appA);
    }
    if (sort === 'deadline') {
      if (inA !== inB) return inA - inB;
      const dA = a.deadline || '9999-12-31';
      const dB = b.deadline || '9999-12-31';
      return dA.localeCompare(dB);
    }
    // Default 'smart': active rows stay on top, inactive sink below
    if (inA !== inB) return inA - inB;
    if (!inA && !inB) {
      const rA = statusSortRank(stA);
      const rB = statusSortRank(stB);
      if (rA !== rB) return rA - rB;
    }
    return appB.localeCompare(appA);
  });

  return out;
}

const BRAND_COLORS = {
  gitlab: { bg: '#FC6D26', fg: '#FFFFFF', glyph: 'GL' },
  stripe: { bg: '#635BFF', fg: '#FFFFFF', glyph: 'S' },
  atlassian: { bg: '#0052CC', fg: '#FFFFFF', glyph: 'A' },
  razorpay: { bg: '#2B84EA', fg: '#FFFFFF', glyph: 'R' },
  zepto: { bg: '#D12687', fg: '#FFFFFF', glyph: 'Z' },
  google: { bg: '#EA4335', fg: '#FFFFFF', glyph: 'G' },
  microsoft: { bg: '#00A4EF', fg: '#FFFFFF', glyph: 'M' },
  amazon: { bg: '#FF9900', fg: '#1F1216', glyph: 'a' },
  meta: { bg: '#0668E1', fg: '#FFFFFF', glyph: 'M' },
  netflix: { bg: '#E50914', fg: '#FFFFFF', glyph: 'N' },
  uber: { bg: '#1B1B1E', fg: '#FFFFFF', glyph: 'U' },
  swiggy: { bg: '#FC8019', fg: '#FFFFFF', glyph: 'S' },
  zomato: { bg: '#E23744', fg: '#FFFFFF', glyph: 'Z' },
  flipkart: { bg: '#2874F0', fg: '#FFE500', glyph: 'F' },
  cred: { bg: '#1F1E24', fg: '#F7E9EC', glyph: 'C' },
};

const FALLBACK_PALETTES = [
  { bg: '#8E44AD', fg: '#FFFFFF' },
  { bg: '#D97706', fg: '#FFFFFF' },
  { bg: '#0D9488', fg: '#FFFFFF' },
  { bg: '#E11D48', fg: '#FFFFFF' },
  { bg: '#2563EB', fg: '#FFFFFF' },
  { bg: '#B45309', fg: '#FFFFFF' },
  { bg: '#059669', fg: '#FFFFFF' },
  { bg: '#7C3AED', fg: '#FFFFFF' },
];

export function companyBadgeInfo(companyName = '') {
  const clean = String(companyName || '').trim();
  const key = clean.toLowerCase();
  for (const [brand, cfg] of Object.entries(BRAND_COLORS)) {
    if (key.includes(brand)) {
      return { ...cfg, brandKey: brand };
    }
  }
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  const pal = FALLBACK_PALETTES[Math.abs(hash) % FALLBACK_PALETTES.length];
  const glyph = clean ? clean[0].toUpperCase() : '?';
  return { ...pal, glyph, brandKey: '' };
}

export function buildSampleCareerRows() {
  return [
    {
      id: makeId('app'),
      company: 'GitLab',
      role: 'Solutions Architect (SMB)',
      workType: 'Full-time • Remote',
      appliedDate: '2026-12-26',
      deadline: '2027-01-15',
      status: 'Applied',
      statusSubtext: 'Under Review • In Process',
      location: 'Remote / India',
      compensation: 'Remote / India, competitive',
      notes: 'Resume tailored for SMB DevSecOps POV. Follow up Jan 2.',
      source: 'manual',
    },
    {
      id: makeId('app'),
      company: 'Stripe',
      role: 'Solutions Engineer',
      workType: 'Full-time • Hybrid',
      appliedDate: '2026-12-10',
      deadline: '2027-01-05',
      status: 'Interview',
      statusSubtext: 'Round 2 • 03 Jan',
      interviewDate: '2027-01-03',
      location: 'Bengaluru / Hybrid',
      compensation: 'Bengaluru / Hybrid',
      notes: 'Tech assessment cleared. Prep for system design.',
      source: 'manual',
    },
    {
      id: makeId('app'),
      company: 'Atlassian',
      role: 'Senior Solutions Architect',
      workType: 'Full-time • Remote',
      appliedDate: '2026-11-28',
      deadline: '2026-12-15',
      status: 'Applied', // deliberately "Applied" with past deadline to demonstrate auto-expiry!
      statusSubtext: 'No Response / Expired',
      location: 'Remote',
      compensation: 'Remote',
      notes: 'Passed deadline with no callback.',
      source: 'manual',
    },
    {
      id: makeId('app'),
      company: 'Razorpay',
      role: 'Technical Solutions Engineer',
      workType: 'Full-time • Bengaluru',
      appliedDate: '2026-11-15',
      deadline: '2026-11-30',
      status: 'Rejected',
      statusSubtext: '',
      location: 'Bengaluru',
      compensation: 'Bengaluru',
      notes: 'Resume reviewed, position filled.',
      source: 'manual',
    },
    {
      id: makeId('app'),
      company: 'Zepto',
      role: 'Software Engineer / SA',
      workType: 'Full-time • Mumbai',
      appliedDate: '2026-11-01',
      deadline: '2026-11-20',
      status: 'Deadline Passed',
      statusSubtext: 'Inactive',
      location: 'Mumbai',
      compensation: 'Mumbai',
      notes: 'No activity post deadline.',
      source: 'manual',
    },
  ];
}
