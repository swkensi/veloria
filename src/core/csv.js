import { fieldNamesFor, parseFieldSpec, F } from '../config/schema.js';
import { sanitizeCsvCell } from '../utils/download.js';
import { isValidDateStr, makeId } from '../utils/dom.js';

/**
 * RFC-4180 CSV parser supporting quoted fields, escaped quotes (""),
 * CRLF/LF newlines, embedded commas/newlines, and UTF-8 BOM stripping.
 */
export function parseCsvText(rawText) {
  const text = String(rawText ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);

  if (rows.length === 0) return { headers: [], records: [] };
  const headers = rows[0].map((h) => h.trim());
  const records = rows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = (r[idx] ?? '').trim();
    });
    return obj;
  });
  return { headers, records };
}

function norm(v) {
  return String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function duplicateKey(col, row) {
  switch (col) {
    case 'money':
      return [row.date, row.kind, row.category, Number(row.amount) || 0, row.description].map(norm).join('|');
    case 'learning':
      return [row.date, row.area, row.topic, row.hours].map(norm).join('|');
    case 'wellness':
      return [row.date, row.type, row.minutes, row.quantity, row.note].map(norm).join('|');
    case 'activities':
      return [row.date, row.title, row.start, row.end].map(norm).join('|');
    case 'events':
      return [row.date, row.title, row.category].map(norm).join('|');
    case 'career':
      return [row.company, row.role, row['applied on'], row.deadline].map(norm).join('|');
    case 'goals':
      return [row.title, row.category, row.start].map(norm).join('|');
    default:
      return JSON.stringify(row);
  }
}

export function buildCsvPreview(col, rawText, existingItems = []) {
  if (!F[col]) throw new Error('Unsupported module for CSV import.');
  const { headers, records } = parseCsvText(rawText);
  if (!records.length) {
    throw new Error('The CSV file has no data rows.');
  }

  const schemaFields = parseFieldSpec(F[col][1]).filter((f) => f.kind !== 'file');
  const headerLookup = new Map();
  for (const h of headers) headerLookup.set(norm(h), h);

  const existingKeys = new Set(existingItems.map((item) => duplicateKey(col, item)));
  const fileSeenKeys = new Set();

  const rows = records.map((raw, idx) => {
    const mapped = { id: makeId(col.slice(0, 3)) };
    const warnings = [];
    for (const f of schemaFields) {
      const matchedHeader = headerLookup.get(norm(f.name));
      let val = matchedHeader ? raw[matchedHeader] ?? '' : '';
      // Remove accidental leading apostrophe added by formula-safe CSV export
      if (/^'[=+\-@\t\r]/.test(val)) val = val.slice(1);
      if (f.kind === 'date' && val && !isValidDateStr(val)) {
        warnings.push(`Invalid date "${val}" in ${f.name} (expected YYYY-MM-DD)`);
      }
      if (f.kind === 'number' && val !== '' && !Number.isFinite(Number(val))) {
        warnings.push(`Invalid number "${val}" in ${f.name}`);
      }
      mapped[f.name] = val;
    }

    const key = duplicateKey(col, mapped);
    let duplicateStatus = '';
    if (existingKeys.has(key)) duplicateStatus = 'existing';
    else if (fileSeenKeys.has(key)) duplicateStatus = 'file';
    fileSeenKeys.add(key);

    return {
      index: idx + 1,
      data: mapped,
      warnings,
      duplicateStatus,
      selected: duplicateStatus === '' && warnings.length === 0,
    };
  });

  return {
    module: col,
    headers,
    rows,
    existingDuplicateCount: rows.filter((r) => r.duplicateStatus === 'existing').length,
    fileDuplicateCount: rows.filter((r) => r.duplicateStatus === 'file').length,
    warningCount: rows.filter((r) => r.warnings.length > 0).length,
  };
}

export function exportModuleCsv(col, items = []) {
  const fields = fieldNamesFor(col);
  const headerLine = fields.map(sanitizeCsvCell).join(',');
  const lines = items.map((row) =>
    fields.map((f) => sanitizeCsvCell(row[f] ?? '')).join(',')
  );
  return [headerLine, ...lines].join('\n');
}
