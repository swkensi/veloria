# Veloria Gmail Job Tracker (Google Apps Script)

Automatically scans your unread job application emails in Gmail, extracts structured data using **Gemini (`gemini-2.5-flash`)**, and pushes matching entries in real time to your Veloria **`#career`** page (`users/{uid}/applications` in Firestore) with `source: "email"`.

---

## Setup Steps

### 1. Deploy the updated Firestore rules
Before running the script, make sure the updated `firestore.rules` (which adds `'applications'` to `isValidCollection`) is deployed to your Firebase project:

```bash
firebase deploy --only firestore:rules
```

*(Note: Keep your rules owner-only — this script signs in with your verified Veloria account so your data stays private.)*

### 2. Create a Google Apps Script project
1. Open [script.google.com](https://script.google.com) and click **New project**.
2. Rename it to **Veloria Gmail Job Tracker**.
3. Replace the contents of `Code.gs` with [Code.gs](./Code.gs).

### 3. Add your keys in Script Properties (recommended)
Open **Project Settings (gear icon)** → **Script Properties** → **Add script property** and add:

| Property | Value |
| :--- | :--- |
| `FIREBASE_PROJECT_ID` | Your Firebase Project ID (e.g. `my-life-os-2027`) |
| `FIREBASE_API_KEY` | Your Firebase Web API key (from Firebase Console → Project Settings → General) |
| `GEMINI_API_KEY` | Your Gemini API key (from [aistudio.google.com/apikey](https://aistudio.google.com/apikey)) |
| `VELORIA_EMAIL` | Your verified Veloria sign-in email |
| `VELORIA_PASSWORD` | Your Veloria password |

*(Alternatively, you can paste them into the `CONFIG` object at the top of `Code.gs`, though Script Properties are safer because you never accidentally commit them.)*

### 4. Test it once
1. In the Apps Script editor toolbar, select **`runOnce`** and click **Run**.
2. Approve the Gmail & external URL permissions when Google prompts you.
3. Open **Execution log** to confirm it scanned emails and pushed any valid applications.
4. Open Veloria → **`#career`** — new entries appear live with an **`EMAIL`** badge!

### 5. Automate with a Time-Driven Trigger
1. Click the **Triggers (clock icon)** in the left sidebar.
2. Click **Add Trigger**:
   - Choose function: `scanAndTrackJobEmails`
   - Event source: **Time-driven**
   - Type of time based trigger: **Minutes timer**
   - Select interval: **Every 15 minutes** (or 10 / 30 minutes)
3. Click **Save**.

---

## How it avoids duplicates & spam
- Only scans **unread** emails matching job keywords (`applied`, `"thank you for applying"`, `"application received"`, `interview`, `"online test"`).
- Gemini returns `null` for newsletters, job digests, and non-application emails.
- Every checked email gets labeled `Veloria/Tracked` (without deleting or marking unrelated emails read by default).
- Processed message IDs and `(company, role, appliedDate)` hashes prevent duplicate rows.
