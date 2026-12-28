# Veloria Job Clipper (Chrome Extension — Manifest V3)

One-click job portal clipper for **LinkedIn, Unstop, Workday, Internshala, Naukri**, and any site with JSON-LD `JobPosting` or OpenGraph tags. Posts directly to your Veloria **`#career`** page (`users/{uid}/applications` in Firestore) with `source: "extension"`.

---

## Setup Steps

### 1. Paste your Firebase config
Open [config.js](./config.js) and replace the two placeholders:

```js
export const VELORIA_CONFIG = {
  FIREBASE_PROJECT_ID: 'your-real-project-id',
  FIREBASE_API_KEY: 'your-real-firebase-web-api-key',
  TIME_ZONE: 'Asia/Kolkata',
};
```

*(Same values as `VITE_FIREBASE_PROJECT_ID` and `VITE_FIREBASE_API_KEY` in your Veloria `.env.local`.)*

### 2. Deploy the updated Firestore rules
Make sure `'applications'` is deployed in `firestore.rules`:

```bash
firebase deploy --only firestore:rules
```

### 3. Load the extension in Chrome
1. Open `chrome://extensions` in Chrome (or Edge / Brave).
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked**.
4. Select this folder: `extension/veloria-job-clipper`.
5. Pin **Veloria Job Clipper** to your toolbar for one-click access.

### 4. Sign in & clip jobs
1. Click the extension icon on any job page.
2. Sign in once with your verified Veloria email & password (only a short-lived Firebase Auth token is saved locally in `chrome.storage.local` — your password is never saved).
3. Verify/edit the auto-extracted **Company**, **Role**, **Work type**, **Location**, and **URL**.
4. Click **`+ Add to Veloria`**.
5. Open Veloria → **`#career`** — the row pops in immediately with an **`EXTENSION`** badge via real-time `onSnapshot()` sync!
