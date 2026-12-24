# VELORIA: THE QUIET MAKING

**Live app:** https://veloria-quiet.web.app

Veloria is a private, multi-user digital diary and life planner built for **22 December 2026 to 31 December 2027** (using `Asia/Kolkata` dates). It runs on Vite, plain JavaScript modules, and Firebase's free Spark plan (Auth, Firestore, and Hosting — no Cloud Storage and no paid services).

---

## Features

- **Account & Security**
  - Email/password sign-up with mandatory email verification gate
  - Sign-in and password reset emails
  - Logout that terminates listeners and clears Firestore's offline IndexedDB cache
  - Permanent account and Firestore data deletion with password re-authentication
- **Dashboard (`home`)**
  - Daily quote, countdown to 31 December 2027, today's priorities, habit count, mood, weekly habit ticks, upcoming events and career deadlines, goal summary, career pipeline, and monthly snapshot
- **Daily Diary (`diary`)**
  - Date navigation (`2026-12-22` to `2027-12-31`), events/deadlines for the day, journal text, mood, energy, tags, favourite toggle, 4 collapsible reflection prompts, tasks (ID-based toggle and two-tap delete), habit checkboxes (future dates disabled), photo uploads with remove buttons, and downloadable daily report (`.txt`)
- **Calendar (`calendar`)**
  - Month picker, Mon–Sun calendar grid with journal/activity/habit/event/career-deadline indicators, and a full-year heatmap
- **Habits (`habits`)**
  - Daily checks, current/best/total streaks, monthly heatmaps, inline rename, pause/resume, two-tap removal, and quick add
- **Structured Life Modules**
  - **Timeline (`activities`)**: date, title, category, start/end times, status, description
  - **Goals (`goals`)**: category, priority, status, progress, start/target dates, milestones, notes
  - **Learning (`learning`)**: area, topic, difficulty, hours, problems solved, mock score, accuracy, revision status, clickable GitHub/live link, notes
  - **Career (`career`)**: internship/job/campus/hackathon tracker with stages, deadlines synced to the calendar, compensation, location, link, contact/referral, round notes, and pipeline summary
  - **Money (`money`)**: income, expense, savings, investment, and business experiment log
  - **Wellness (`wellness`)**: workout, yoga, walking, nutrition, water, sleep, skincare, haircare, posture, grooming
  - **Events (`events`)**: deadlines, exams, placements, birthdays, milestones, appointments with `None`/`Weekly`/`Monthly`/`Yearly` repeats (with month-end clamping)
  - **Memories (`memories`)**: Pinterest-style masonry photo gallery with categories, tags, and captions
  - **Vision & Bucket List (`vision`)**: Pinterest-style masonry photo gallery with status tracking
  - **Becoming (`growth`)**: monthly self-reflection scores (out of 10) and reflection prompts
  - **Letters (`letters`)**: time-sealed letters hidden until their `open on` date
- **Reviews & Reports (`review`)**
  - **Weekly**, **Monthly**, and **Yearly** reports calculated strictly from saved data (empty metrics display `"Not recorded"`), month-by-month comparison table, career pipeline summary, completed goals, favourites, and memories, with `.txt` downloads
- **Search (`search`)**
  - Searches diary entries (text, tags, mood, energy, prompts, tasks) and all structured modules (excluding image payloads)
- **Backup & Import (`backup`)**
  - JSON backup export (`schemaVersion: 1`) including compressed photos
  - Backward-compatible JSON restore for both legacy single-file backups and v1 backups (**Merge** or **Replace** mode)
  - RFC-4180 **CSV import** with live preview, field validation warnings, and duplicate detection (against existing saved records and within the uploaded file)
  - **CSV export** for `money`, `learning`, `wellness`, `activities`, `events`, `career`, and `goals` with formula-injection sanitization
  - Light/dark theme toggle synced per user
- **Offline Sync & Photos**
  - Uses Firestore's built-in persistent offline cache (multi-tab manager)
  - Photos are automatically compressed in the browser to under 200 KB (`data:image/jpeg;base64,...`) and stored one per document in `users/{uid}/photos/{id}` — no Cloud Storage required
- **Design**
  - Pinterest-like digital journal aesthetic with Cormorant Garamond headings, Jost body text (15.5px), light and dark themes, soft pink glow on the dashboard heading, gentle hover states, and `prefers-reduced-motion` support

---

## Tech Stack

- **Frontend:** Vite 6, plain ES JavaScript modules, HTML5, CSS3
- **Backend / Platform:** Firebase v11 (Authentication, Cloud Firestore with persistent local cache, Firebase Hosting — Spark free plan)
- **Testing:** Node.js built-in test runner (`node:test`) and `@firebase/rules-unit-testing` with the Firestore Emulator

---

## Windows Setup (PowerShell)

1. **Prerequisites**
   - Node.js (tested on Node 24) and npm
   - Java JDK 25+ (required only if you want to run Firestore security rules tests in the latest Firebase Emulator)
   - A free Firebase project (Spark plan — do not enable billing) with **Authentication → Email/Password** and **Cloud Firestore** enabled

2. **Install dependencies**
   ```powershell
   npm install
   ```

3. **Configure environment variables**
   ```powershell
   Copy-Item .env.example .env.local
   ```
   Open `.env.local` and fill in your Firebase Web App keys from Firebase Console (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`). Never commit `.env.local`.

   For local Firebase Emulators, you can also set `VITE_FIREBASE_EMULATOR=true` in `.env.local`.

4. **Run locally**
   ```powershell
   npm run dev
   ```

5. **Build for production**
   ```powershell
   npm run build
   ```

---

## Security Rules & Tests

Firestore rules (`firestore.rules`) default-deny all access and enforce:
- Signed-in **and** email-verified owner only (`request.auth.uid == uid && request.auth.token.email_verified == true`)
- Strict subcollection allowlist and `YYYY-MM-DD` diary document IDs
- Photo documents capped at `<= 200000` bytes with allowed MIME types (`image/jpeg`, `image/png`, `image/webp`) and `data:image/` regex validation
- No raw `photo` field allowed inside structured item documents
- Security headers and Content Security Policy (CSP) configured in `firebase.json`

### Running Tests

- **Unit tests** (schema dates, security escaping helpers, recurrence rules, strict saved-data reports, CSV parser & duplicate check, legacy v0/v1 backup normalization):
  ```powershell
  npm test
  ```
- **Firestore rules tests** (requires JDK 25+ and `firebase-tools` installed or run via `npx firebase-tools`):
  ```powershell
  npx firebase-tools emulators:exec --only firestore --project my-life-os-rules-test "node --test tests/rules/firestore.rules.test.js"
  ```
  Verified scenarios:
  - Signed-out users cannot read, write, or delete User A's data (including photos)
  - Unverified users cannot read, write, or delete their own or User A's data (including photos)
  - Verified User B cannot read, write, or delete User A's data (including photos)
  - Verified User A can read, write, update, and delete their own data (including photos)
  - Oversized photos, invalid MIME/URLs, raw `photo` fields on items, unknown collections, and malformed diary dates are rejected

---

## Privacy Note

> Your data is stored in Google Firebase. Other users cannot see it. The project owner can access it through the Firebase Console. It is not end-to-end encrypted.

---

## Firebase Free-Plan (Spark) Limits

- **Cloud Firestore:** 1 GiB stored data, 50,000 reads / 20,000 writes / 20,000 deletes per day, 1 MiB max document size
- **Cloud Storage:** Not available on the free Spark plan (photos are compressed under 200 KB and stored in Firestore documents instead)
- **Firebase Hosting:** Free static hosting with 10 GB storage and 360 MB/day transfer limits (subject to Firebase's current Spark plan terms)
- **Photos:** Each photo document contributes to the 1 GiB Firestore storage quota; storing many photos will consume quota faster than text entries

---

## Known Limitations

- Planner date range is fixed to **22 December 2026 – 31 December 2027** (`Asia/Kolkata`).
- Data is not end-to-end encrypted.
- Time-sealed letters (`open on` date) are enforced on the client side only.
- Clearing Firestore's offline cache on logout requires other open tabs of Veloria to be closed first.
- `firestore.rules` must be deployed separately from Hosting (`firebase deploy --only firestore:rules`).
- The built JavaScript bundle is currently a single chunk (~632 kB uncompressed / ~158 kB gzipped).
- Automated headless browser QA against the live Firebase Auth/Firestore flows has not been run yet.
- The legacy single-file app (`my-life-os-2027.html`) remains in the repository for reference.

---

## Author

**Swati Sagarika**
