/**
 * Veloria — Automated Gmail → Gemini API → Firestore Job Application Tracker
 *
 * Scans unread Gmail messages matching job application keywords, uses Gemini
 * (gemini-2.5-flash) to extract structured JSON matching Veloria's `applications`
 * schema, and pushes valid entries to Firestore REST API with `source: "email"`.
 *
 * SECURITY BEST PRACTICE:
 * Instead of hardcoding secrets here, set them in Apps Script:
 * Project Settings (gear icon) → Script Properties.
 * This script reads Script Properties first, then falls back to the
 * placeholder constants below.
 */

const CONFIG = {
  FIREBASE_PROJECT_ID: 'YOUR_FIREBASE_PROJECT_ID',
  FIREBASE_API_KEY: 'YOUR_FIREBASE_API_KEY',
  GEMINI_API_KEY: 'YOUR_GEMINI_API_KEY',
  // Your verified Veloria account credentials (needed because Veloria's
  // Firestore rules strictly restrict reads/writes to the verified owner).
  VELORIA_EMAIL: 'YOUR_VELORIA_EMAIL',
  VELORIA_PASSWORD: 'YOUR_VELORIA_PASSWORD',

  GEMINI_MODEL: 'gemini-2.5-flash',
  GMAIL_LABEL: 'Veloria/Tracked',
  GMAIL_QUERY:
    'is:unread (applied OR "thank you for applying" OR "application received" OR interview OR "online test")',
  MAX_THREADS_PER_RUN: 15,
  MARK_AS_READ_AFTER_TRACK: false,
  TIME_ZONE: 'Asia/Kolkata',
};

const ALLOWED_STATUSES = [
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

function getSetting_(key) {
  const props = PropertiesService.getScriptProperties();
  const val = props.getProperty(key);
  if (val && String(val).trim()) return String(val).trim();
  return String(CONFIG[key] || '').trim();
}

function assertConfigured_() {
  const required = [
    'FIREBASE_PROJECT_ID',
    'FIREBASE_API_KEY',
    'GEMINI_API_KEY',
    'VELORIA_EMAIL',
    'VELORIA_PASSWORD',
  ];
  const missing = required.filter((k) => {
    const v = getSetting_(k);
    return !v || v.startsWith('YOUR_');
  });
  if (missing.length) {
    throw new Error(
      'Missing configuration for: ' +
        missing.join(', ') +
        '. Set them in Project Settings → Script Properties or CONFIG.'
    );
  }
}

/**
 * Main entry point — attach this function to a Time-driven Trigger
 * (e.g., every 10 or 15 minutes).
 */
function scanAndTrackJobEmails() {
  assertConfigured_();

  const label = getOrCreateLabel_(CONFIG.GMAIL_LABEL);
  const query = `${CONFIG.GMAIL_QUERY} -label:${CONFIG.GMAIL_LABEL}`;
  const threads = GmailApp.search(query, 0, CONFIG.MAX_THREADS_PER_RUN);

  if (!threads.length) {
    Logger.log('No new unread job application emails found.');
    return;
  }

  Logger.log(`Found ${threads.length} candidate thread(s).`);
  const authSession = signInFirebase_();
  let addedCount = 0;

  for (const thread of threads) {
    try {
      const messages = thread.getMessages();
      const latestMsg = messages[messages.length - 1];
      const msgId = latestMsg.getId();

      if (wasMessageProcessed_(msgId)) {
        thread.addLabel(label);
        continue;
      }

      const subject = latestMsg.getSubject() || '';
      const from = latestMsg.getFrom() || '';
      const rawBody = latestMsg.getPlainBody() || '';
      const body = rawBody.replace(/\r\n/g, '\n').slice(0, 6000);
      const emailDate = Utilities.formatDate(
        latestMsg.getDate(),
        CONFIG.TIME_ZONE,
        'yyyy-MM-dd'
      );

      const extracted = extractWithGemini_({
        subject,
        from,
        body,
        emailDate,
      });

      markMessageProcessed_(msgId);
      thread.addLabel(label);
      if (CONFIG.MARK_AS_READ_AFTER_TRACK) {
        thread.markRead();
      }

      if (!extracted) {
        Logger.log(`Skipped (not a job application): "${subject}"`);
        continue;
      }

      const dedupeKey = makeDedupeKey_(extracted);
      if (isDuplicateKey_(dedupeKey)) {
        Logger.log(`Skipped duplicate: ${extracted.company} — ${extracted.role}`);
        continue;
      }

      pushToFirestore_(authSession, extracted);
      recordDedupeKey_(dedupeKey);
      addedCount++;
      Logger.log(`Tracked [email]: ${extracted.company} — ${extracted.role} (${extracted.status})`);
    } catch (err) {
      Logger.log(`Error processing thread: ${err && err.message ? err.message : err}`);
    }
  }

  Logger.log(`Done. Added ${addedCount} new application(s) to Veloria.`);
}

/**
 * Convenience helper to run once from the Apps Script editor and inspect logs.
 */
function runOnce() {
  scanAndTrackJobEmails();
}

/**
 * Calls Gemini 2.5 Flash to extract structured application JSON (or null).
 */
function extractWithGemini_(email) {
  const apiKey = getSetting_('GEMINI_API_KEY');
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${CONFIG.GEMINI_MODEL}:generateContent` +
    `?key=${encodeURIComponent(apiKey)}`;

  const prompt = [
    'You extract structured job application records from emails for a personal tracker.',
    'Analyze the email below. If it is NOT about a real job/internship/placement application, assessment, interview, rejection, or offer (for example: newsletters, job alert digests, spam, marketing, or LinkedIn weekly emails), return the JSON literal null.',
    'Otherwise, return ONLY a valid JSON object matching this exact schema:',
    '{',
    '  "company": "string (required)",',
    '  "role": "string (best guess from email, empty string if unknown)",',
    '  "workType": "string (e.g. \'Full-time • Remote\', \'Internship • Hybrid\', or empty string)",',
    `  "appliedDate": "YYYY-MM-DD (use ${email.emailDate} if not explicitly mentioned)",`,
    '  "deadline": "YYYY-MM-DD or empty string if not mentioned",',
    '  "status": "One of: Saved | Applied | Online test | Interview | Offer | Deadline Passed | Rejected | Withdrawn",',
    '  "statusSubtext": "short summary like \'Under Review • In Process\', \'Online Assessment\', \'Round 2 • 03 Jan\', or \'Application Received\'",',
    '  "location": "string or empty string",',
    '  "compensation": "string or empty string",',
    '  "notes": "1-2 concise sentences summarizing next steps, test/interview time, or link hints",',
    '  "source": "email"',
    '}',
    '',
    `Email Date: ${email.emailDate}`,
    `From: ${email.from}`,
    `Subject: ${email.subject}`,
    'Body:',
    email.body,
  ].join('\n');

  const payload = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
    },
  };

  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });

  const code = res.getResponseCode();
  const text = res.getContentText();
  if (code < 200 || code >= 300) {
    throw new Error(`Gemini API error (${code}): ${text.slice(0, 300)}`);
  }

  const parsed = JSON.parse(text);
  const rawOutput =
    parsed?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || 'null';

  if (!rawOutput || rawOutput === 'null') return null;

  let obj;
  try {
    obj = JSON.parse(rawOutput);
  } catch {
    Logger.log('Gemini returned non-JSON output: ' + rawOutput.slice(0, 200));
    return null;
  }

  if (!obj || typeof obj !== 'object' || !String(obj.company || '').trim()) {
    return null;
  }

  const status = ALLOWED_STATUSES.includes(obj.status) ? obj.status : 'Applied';
  const appliedDate = isIsoDate_(obj.appliedDate) ? obj.appliedDate : email.emailDate;
  const deadline = isIsoDate_(obj.deadline) ? obj.deadline : '';

  return {
    company: String(obj.company || '').trim().slice(0, 120),
    role: String(obj.role || '').trim().slice(0, 160),
    workType: String(obj.workType || '').trim().slice(0, 80),
    appliedDate,
    deadline,
    status,
    statusSubtext: String(obj.statusSubtext || 'Email Received').trim().slice(0, 120),
    location: String(obj.location || '').trim().slice(0, 120),
    compensation: String(obj.compensation || '').trim().slice(0, 120),
    notes: String(obj.notes || `Auto-captured from email: ${email.subject}`)
      .trim()
      .slice(0, 1000),
    source: 'email',
  };
}

/**
 * Authenticates against Firebase Auth REST API to obtain a short-lived ID token
 * and user UID so requests pass Veloria's owner-only Firestore security rules.
 */
function signInFirebase_() {
  const apiKey = getSetting_('FIREBASE_API_KEY');
  const email = getSetting_('VELORIA_EMAIL');
  const password = getSetting_('VELORIA_PASSWORD');

  const url = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`;
  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      email,
      password,
      returnSecureToken: true,
    }),
    muteHttpExceptions: true,
  });

  const code = res.getResponseCode();
  const data = JSON.parse(res.getContentText() || '{}');
  if (code < 200 || code >= 300 || !data.idToken || !data.localId) {
    throw new Error(
      `Firebase Auth failed (${code}): ${data?.error?.message || 'Check VELORIA_EMAIL, VELORIA_PASSWORD, and FIREBASE_API_KEY'}`
    );
  }

  return {
    idToken: data.idToken,
    uid: data.localId,
  };
}

/**
 * Writes a single application document to Firestore REST API under:
 * projects/{projectId}/databases/(default)/documents/users/{uid}/applications
 */
function pushToFirestore_(authSession, app) {
  const projectId = getSetting_('FIREBASE_PROJECT_ID');
  const url =
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
    `/databases/(default)/documents/users/${encodeURIComponent(authSession.uid)}/applications`;

  const nowIso = new Date().toISOString();
  const body = {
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
      source: { stringValue: 'email' },
      updatedAt: { timestampValue: nowIso },
    },
  };

  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      Authorization: `Bearer ${authSession.idToken}`,
    },
    payload: JSON.stringify(body),
    muteHttpExceptions: true,
  });

  const code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error(`Firestore REST error (${code}): ${res.getContentText().slice(0, 300)}`);
  }
}

function isIsoDate_(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.trim());
}

function getOrCreateLabel_(name) {
  return GmailApp.getUserLabelByName(name) || GmailApp.createLabel(name);
}

function loadListProp_(key) {
  try {
    const raw = PropertiesService.getScriptProperties().getProperty(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveListProp_(key, arr) {
  // Keep last 400 entries to stay comfortably inside Script Properties quota
  PropertiesService.getScriptProperties().setProperty(
    key,
    JSON.stringify(arr.slice(-400))
  );
}

function wasMessageProcessed_(msgId) {
  return loadListProp_('PROCESSED_MSG_IDS').includes(msgId);
}

function markMessageProcessed_(msgId) {
  const list = loadListProp_('PROCESSED_MSG_IDS');
  if (!list.includes(msgId)) {
    list.push(msgId);
    saveListProp_('PROCESSED_MSG_IDS', list);
  }
}

function makeDedupeKey_(app) {
  return [app.company, app.role, app.appliedDate]
    .map((s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' '))
    .join('|');
}

function isDuplicateKey_(key) {
  return loadListProp_('DEDUPE_KEYS').includes(key);
}

function recordDedupeKey_(key) {
  const list = loadListProp_('DEDUPE_KEYS');
  if (!list.includes(key)) {
    list.push(key);
    saveListProp_('DEDUPE_KEYS', list);
  }
}
