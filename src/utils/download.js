import { alertBar } from '../ui/notify.js';

export function sanitizeCsvCell(value) {
  let str = String(value ?? '');
  // Neutralize spreadsheet formula injection including after leading whitespace or tabs/CR
  if (/^[\s]*[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  return '"' + str.replace(/"/g, '""') + '"';
}

export function downloadBlob(filename, content, mimeType) {
  try {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Delay revoke so browsers finish initiating the download
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch (err) {
    console.error('Download failed:', err);
    alertBar('The file could not be downloaded. Please try again.');
    return false;
  }
}
