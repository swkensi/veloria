import { esc } from '../utils/dom.js';

let alertTimer = null;

export function dismissAlert() {
  const el = document.getElementById('alert-bar');
  if (!el) return;
  el.hidden = true;
  el.innerHTML = '';
  clearTimeout(alertTimer);
}

/**
 * Replaces the missing alertBar() from the original single-file app.
 * @param {string} message
 * @param {'error'|'ok'|'info'} tone
 * @param {number} autoHideMs - pass 0 to keep visible until dismissed
 */
export function alertBar(message, tone = 'error', autoHideMs = 6000) {
  const el = document.getElementById('alert-bar');
  if (!el) {
    console.warn(`[alertBar:${tone}]`, message);
    return;
  }
  clearTimeout(alertTimer);
  el.className = 'alert-bar' + (tone === 'ok' ? ' ok' : tone === 'info' ? ' info' : '');
  el.innerHTML = `<span>${esc(message)}</span><button type="button" id="alert-close" aria-label="Dismiss notification">×</button>`;
  el.hidden = false;
  const closeBtn = document.getElementById('alert-close');
  if (closeBtn) closeBtn.onclick = dismissAlert;
  if (autoHideMs > 0) {
    alertTimer = setTimeout(dismissAlert, autoHideMs);
  }
}

export function statusPill(message, tone = 'ok') {
  const el = document.getElementById('status-pill');
  if (!el) return;
  if (!message) {
    el.hidden = true;
    return;
  }
  el.className = 'status-pill ' + (tone === 'warn' ? 'warn' : 'ok');
  el.textContent = message;
  el.hidden = false;
}
