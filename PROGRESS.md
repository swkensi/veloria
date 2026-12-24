# Veloria — Build & Deploy Progress

Branding: **Veloria** — *The Quiet Making*
Firebase project: `my-life-os-2027` (Spark free plan — Hosting site `veloria-quiet` only, no Cloud Storage, no billing)
Live URL: https://veloria-quiet.web.app

## Milestones
- [x] M1: Scaffold Vite, Firebase config, Firestore rules, `.gitignore`, `index.html`, `package.json`
- [x] M2: Core modules (styles, schema, utils, notify/alertBar, state, photo compression <200 KB, download)
- [x] M3: Firebase Auth (signup, email verification, password reset, logout + cache clear, account + data deletion) & Firestore built-in offline cache
- [x] M4: App views, forms, Pinterest masonry galleries, career/placement tracker, weekly/monthly/yearly reports
- [x] M5: CSV import with preview & duplicate detection, backward-compatible legacy JSON backup import/export
- [x] M6a: Unit tests (`node --test tests/unit/*.test.js`) — **6/6 passed**
- [x] M6b: Firestore Emulator security rules tests (`tests/rules/firestore.rules.test.js`) — **5/5 passed** (JDK 25 session-scoped)
- [x] M7: Rebranded to **Veloria — The Quiet Making**; Vite production build (`npm run build`) — **passed**
- [x] M8: Created Hosting site `veloria-quiet` in `my-life-os-2027`, set in `firebase.json`, deployed **hosting only** to https://veloria-quiet.web.app, verified HTTP 200 + live CSP/security headers
- [x] M9: Added privacy note on login/create-account screens and professional `README.md`

## Notes
- Original single-file app `my-life-os-2027.html` kept untouched.
- Backup JSON files, `.env*`, and private keys are gitignored and never opened, printed, or committed.
- Dates use `Asia/Kolkata`.
- Java 22 remains untouched; JDK 25 was only set in-session for emulator rules testing.
- `firestore.rules` was NOT changed or deployed during Hosting deploy.
