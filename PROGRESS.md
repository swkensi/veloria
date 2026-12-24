# My Life OS 2027 — Build Progress

Stack: Vite + plain JavaScript modules + Firebase (Spark free plan: Auth, Firestore, Hosting — no Cloud Storage)

## Milestones
- [x] M1: Scaffold Vite, Firebase config, Firestore rules, `.gitignore`, `index.html`, `package.json`
- [x] M2: Core modules (styles, schema, utils, notify/alertBar, state, photo compression <200 KB, download)
- [x] M3: Firebase Auth (signup, email verification, password reset, logout + cache clear, account + data deletion) & Firestore built-in offline cache
- [x] M4: App views, forms, Pinterest masonry galleries, career/placement tracker, weekly/monthly/yearly reports
- [x] M5: CSV import with preview & duplicate detection, backward-compatible legacy JSON backup import/export
- [x] M6a: Unit tests (`node --test tests/unit/*.test.js`) — **6/6 passed**
- [x] M6b: Firestore Emulator security rules tests (`tests/rules/firestore.rules.test.js`) — **5/5 passed** (JDK 25.0.5.1 session-scoped, latest `firebase-tools`, `cloud-firestore-emulator-v1.23.0.jar`)
- [x] M7: Vite production build (`npm run build`) — **passed** (`dist/` built cleanly)
- [ ] M8: Firebase Console config (`.env.local`), browser manual testing, and deploy (do NOT deploy until user says "deploy")

## Notes
- Original single-file app `my-life-os-2027.html` kept untouched.
- Backup JSON files, `.env*`, and private keys are gitignored and never opened or committed.
- Dates use `Asia/Kolkata`.
- Java 22 remains untouched; JDK 25 was only set in-session to run the emulator.
