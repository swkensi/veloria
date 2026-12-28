import { VELORIA_CONFIG } from './config.js';

const STORAGE_KEY = 'veloria_auth_session';

const $ = (id) => document.getElementById(id);

function todayIso() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: VELORIA_CONFIG.TIME_ZONE || 'Asia/Kolkata',
  }).format(new Date());
}

function isConfigured() {
  const { FIREBASE_PROJECT_ID, FIREBASE_API_KEY } = VELORIA_CONFIG;
  return (
    FIREBASE_PROJECT_ID &&
    !FIREBASE_PROJECT_ID.startsWith('YOUR_') &&
    FIREBASE_API_KEY &&
    !FIREBASE_API_KEY.startsWith('YOUR_')
  );
}

function showBanner(msg, tone = 'ok') {
  const el = $('status-banner');
  el.textContent = msg;
  el.className = `banner ${tone === 'err' ? 'err' : 'ok'}`;
  el.hidden = false;
}

function clearBanner() {
  const el = $('status-banner');
  el.hidden = true;
  el.textContent = '';
}

async function getSession() {
  const res = await chrome.storage.local.get(STORAGE_KEY);
  return res[STORAGE_KEY] || null;
}

async function saveSession(session) {
  await chrome.storage.local.set({ [STORAGE_KEY]: session });
}

async function clearSession() {
  await chrome.storage.local.remove(STORAGE_KEY);
}

async function signInWithPassword(email, password) {
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(VELORIA_CONFIG.FIREBASE_API_KEY)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const data = await res.json();
  if (!res.ok || !data.idToken) {
    throw new Error(data?.error?.message || 'Sign in failed. Check email and password.');
  }
  const session = {
    uid: data.localId,
    email: data.email,
    idToken: data.idToken,
    refreshToken: data.refreshToken,
    expiresAt: Date.now() + (Number(data.expiresIn) || 3600) * 1000 - 60000,
  };
  await saveSession(session);
  return session;
}

async function ensureFreshSession() {
  const session = await getSession();
  if (!session || !session.refreshToken) return null;
  if (session.expiresAt && Date.now() < session.expiresAt && session.idToken) {
    return session;
  }

  const url = `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(VELORIA_CONFIG.FIREBASE_API_KEY)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(session.refreshToken)}`,
  });
  if (!res.ok) {
    await clearSession();
    return null;
  }
  const data = await res.json();
  const updated = {
    ...session,
    uid: data.user_id || session.uid,
    idToken: data.id_token,
    refreshToken: data.refresh_token || session.refreshToken,
    expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000 - 60000,
  };
  await saveSession(updated);
  return updated;
}

async function postApplicationToFirestore(session, app) {
  const projectId = VELORIA_CONFIG.FIREBASE_PROJECT_ID;
  const url =
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
    `/databases/(default)/documents/users/${encodeURIComponent(session.uid)}/applications`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.idToken}`,
    },
    body: JSON.stringify({
      fields: {
        company: { stringValue: app.company },
        role: { stringValue: app.role },
        workType: { stringValue: app.workType },
        appliedDate: { stringValue: app.appliedDate },
        deadline: { stringValue: app.deadline },
        status: { stringValue: app.status },
        statusSubtext: { stringValue: app.statusSubtext },
        location: { stringValue: app.location },
        compensation: { stringValue: app.compensation },
        notes: { stringValue: app.notes },
        link: { stringValue: app.link },
        source: { stringValue: 'extension' },
        updatedAt: { timestampValue: new Date().toISOString() },
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore error (${res.status}): ${errText.slice(0, 180)}`);
  }
  return res.json();
}

/**
 * Injected into the active tab (read-only) to extract job details cleanly
 * from LinkedIn, Unstop, Workday, Internshala, Naukri, Greenhouse, Lever,
 * structured JSON-LD JobPosting, or OpenGraph/title fallbacks.
 */
function scrapeActiveJobPage() {
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const pickText = (selectors) => {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el && clean(el.textContent)) return clean(el.textContent);
    }
    return '';
  };
  const pickMeta = (name) => {
    const el = document.querySelector(`meta[property="${name}"], meta[name="${name}"]`);
    return clean(el?.getAttribute('content'));
  };

  const host = location.hostname.toLowerCase();
  let portal = host.replace(/^www\./, '');
  let role = '';
  let company = '';
  let locationText = '';
  let workType = '';

  // 1. JSON-LD JobPosting (supported by LinkedIn, Workday, Greenhouse, Lever, many career sites)
  const ldScripts = document.querySelectorAll('script[type="application/ld+json"]');
  for (const script of ldScripts) {
    try {
      const parsed = JSON.parse(script.textContent || '{}');
      const items = Array.isArray(parsed)
        ? parsed
        : parsed['@graph'] && Array.isArray(parsed['@graph'])
        ? parsed['@graph']
        : [parsed];
      const jp = items.find((x) => x && String(x['@type'] || '').includes('JobPosting'));
      if (jp) {
        role = role || clean(jp.title);
        company = company || clean(jp.hiringOrganization?.name);
        const addr = jp.jobLocation?.address || jp.jobLocation?.[0]?.address;
        if (addr) {
          locationText = locationText || clean([addr.addressLocality, addr.addressRegion, addr.addressCountry].filter(Boolean).join(', '));
        }
        if (jp.employmentType) {
          workType = workType || clean(Array.isArray(jp.employmentType) ? jp.employmentType[0] : jp.employmentType);
        }
        break;
      }
    } catch {
      // ignore invalid JSON-LD
    }
  }

  // 2. Portal-specific selectors
  if (host.includes('linkedin.com')) {
    portal = 'LinkedIn';
    role = role || pickText([
      '.job-details-jobs-unified-top-card__job-title h1',
      '.job-details-jobs-unified-top-card__job-title',
      '.top-card-layout__title',
      'h1',
    ]);
    company = company || pickText([
      '.job-details-jobs-unified-top-card__company-name a',
      '.job-details-jobs-unified-top-card__company-name',
      '.topcard__org-name-link',
      '.top-card-layout__second-subline a',
    ]);
    locationText = locationText || pickText([
      '.job-details-jobs-unified-top-card__primary-description-container span',
      '.topcard__flavor--bullet',
    ]);
  } else if (host.includes('unstop.com')) {
    portal = 'Unstop';
    role = role || pickText(['h1.title', 'h1', '.opportunity_title']);
    company = company || pickText([
      '.org_name',
      '.organisation-name',
      'a[href*="/c/"]',
      '.cptn h2',
    ]);
    locationText = locationText || pickText(['.location', '.item .loc']);
  } else if (host.includes('myworkdayjobs.com') || host.includes('workday')) {
    portal = 'Workday';
    role = role || pickText(['[data-automation-id="jobPostingHeader"]', 'h2[data-automation-id]', 'h1']);
    const hostPrefix = host.split('.')[0];
    if (!company && hostPrefix && hostPrefix !== 'www') {
      company = hostPrefix.charAt(0).toUpperCase() + hostPrefix.slice(1);
    }
    locationText = locationText || pickText(['[data-automation-id="locations"] dd', '[data-automation-id="locations"]']);
  } else if (host.includes('internshala.com')) {
    portal = 'Internshala';
    role = role || pickText(['.profile_on_detail_page', 'h1']);
    company = company || pickText(['.company_name a', '.company_name']);
    locationText = locationText || pickText(['#location_names a', '#location_names']);
    workType = workType || 'Internship';
  } else if (host.includes('naukri.com')) {
    portal = 'Naukri';
    role = role || pickText(['h1.styles_jd-header-title__rZwM1', 'h1']);
    company = company || pickText(['.styles_jd-header-comp-name__MvqAI a', 'a[title][class*="comp"]']);
    locationText = locationText || pickText(['.styles_jhc__location__W_pVs a', '[class*="loc"]']);
  } else {
    role = role || pickText(['h1']) || pickMeta('og:title');
    company = company || pickMeta('og:site_name');
  }

  // 3. Fallback title parsing ("Role at Company | Site" or "Role - Company")
  if (!company && document.title) {
    const title = clean(document.title);
    const atMatch = title.match(/^(.+?)\s+at\s+([^|\-–—]+)(?:[|\-–—].*)?$/i);
    if (atMatch) {
      role = role || clean(atMatch[1]);
      company = clean(atMatch[2]);
    } else {
      const dashParts = title.split(/[|\-–—]/).map(clean).filter(Boolean);
      if (dashParts.length >= 2) {
        role = role || dashParts[0];
        company = dashParts[1];
      }
    }
  }

  // Infer Remote / Hybrid hint
  const combined = `${locationText} ${role}`.toLowerCase();
  const modeHint = combined.includes('remote')
    ? 'Remote'
    : combined.includes('hybrid')
    ? 'Hybrid'
    : '';
  const formattedWorkType = workType
    ? modeHint && !workType.toLowerCase().includes(modeHint.toLowerCase())
      ? `${workType} • ${modeHint}`
      : workType
    : modeHint
    ? `Full-time • ${modeHint}`
    : '';

  return {
    portal,
    role: role.slice(0, 160),
    company: company.slice(0, 120),
    location: locationText.slice(0, 120),
    workType: formattedWorkType.slice(0, 80),
    url: location.href,
  };
}

function updateAuthUI(session) {
  const authSec = $('auth-section');
  const clipForm = $('clip-form');
  const toggleBtn = $('toggle-auth-btn');
  const signOutBtn = $('auth-signout');
  const authHint = $('auth-hint');

  if (session) {
    authSec.hidden = true;
    clipForm.hidden = false;
    toggleBtn.hidden = false;
    toggleBtn.textContent = session.email.split('@')[0];
    signOutBtn.hidden = false;
    authHint.textContent = `Signed in as ${session.email}`;
  } else {
    authSec.hidden = false;
    clipForm.hidden = true;
    toggleBtn.hidden = true;
    signOutBtn.hidden = true;
    authHint.textContent = 'Sign in with your verified Veloria account to clip jobs directly into your private tracker.';
  }
}

async function autoFillFromActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) return;

    if (tab.url && /^https?:\/\//i.test(tab.url)) {
      $('field-link').value = tab.url;
    }
    if (tab.url && (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://'))) {
      return;
    }

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapeActiveJobPage,
    });
    const info = results?.[0]?.result;
    if (!info) return;

    if (info.company) $('field-company').value = info.company;
    if (info.role) $('field-role').value = info.role;
    if (info.location) $('field-location').value = info.location;
    if (info.workType) $('field-workType').value = info.workType;
    if (info.url) $('field-link').value = info.url;
    if (info.portal) $('detected-source').textContent = info.portal;
  } catch {
    // Some restricted pages block scripting — leave fields editable
  }
}

async function init() {
  $('field-appliedDate').value = todayIso();

  if (!isConfigured()) {
    showBanner(
      'Paste your FIREBASE_PROJECT_ID and FIREBASE_API_KEY in extension/veloria-job-clipper/config.js first.',
      'err'
    );
  }

  const session = await ensureFreshSession();
  updateAuthUI(session);
  await autoFillFromActiveTab();

  $('toggle-auth-btn').addEventListener('click', () => {
    const authSec = $('auth-section');
    const clipForm = $('clip-form');
    const showAuth = authSec.hidden;
    authSec.hidden = !showAuth;
    clipForm.hidden = showAuth;
  });

  $('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearBanner();
    const btn = $('auth-submit');
    btn.disabled = true;
    try {
      const s = await signInWithPassword(
        $('auth-email').value.trim(),
        $('auth-password').value
      );
      $('auth-password').value = '';
      updateAuthUI(s);
      showBanner('Signed in! Ready to clip jobs.', 'ok');
    } catch (err) {
      showBanner(err.message || 'Sign in failed.', 'err');
    } finally {
      btn.disabled = false;
    }
  });

  $('auth-signout').addEventListener('click', async () => {
    await clearSession();
    updateAuthUI(null);
    showBanner('Signed out.', 'ok');
  });

  $('clip-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearBanner();
    if (!isConfigured()) {
      showBanner('Configure config.js with your Firebase keys first.', 'err');
      return;
    }

    const btn = $('clip-submit');
    btn.disabled = true;
    try {
      const activeSession = await ensureFreshSession();
      if (!activeSession) {
        updateAuthUI(null);
        showBanner('Session expired. Please sign in again.', 'err');
        return;
      }

      const status = $('field-status').value || 'Applied';
      const defaultSubtext =
        status === 'Saved'
          ? 'Draft • Ready to Apply'
          : status === 'Applied'
          ? 'Under Review • In Process'
          : '';

      const app = {
        company: $('field-company').value.trim(),
        role: $('field-role').value.trim(),
        workType: $('field-workType').value.trim(),
        appliedDate: $('field-appliedDate').value || todayIso(),
        deadline: $('field-deadline').value || '',
        status,
        statusSubtext: defaultSubtext,
        location: $('field-location').value.trim(),
        compensation: $('field-compensation').value.trim(),
        link: $('field-link').value.trim(),
        notes: $('field-notes').value.trim(),
      };

      await postApplicationToFirestore(activeSession, app);
      showBanner(`Added "${app.company} — ${app.role}" to Veloria!`, 'ok');
      $('clip-submit').textContent = '✓ Added to Veloria';
    } catch (err) {
      showBanner(err.message || 'Could not add job.', 'err');
    } finally {
      btn.disabled = false;
    }
  });
}

init();
