# CoreForge V2 — setup

Three things to do after pulling these files.

---

## 1. Firestore rules

V2 adds these collections:

- `activity` — in-house notifications
- `taskComms` — task communication threads
- `meetingMinutes` — minutes per person per meeting
- `calendarEntries` — personal + CoreForge calendar entries
- `chatChannels` (+ `messages` subcollection) — team chat
- `ideas` — Improvements & Innovation

**If your rules are a catch-all** (`allow read, write: if request.auth != null;`), everything already works. The rules below are still better: they lock ideas, keep personal calendar entries private and make chat messages tamper-proof.

Paste these blocks **inside** `match /databases/{database}/documents { ... }` in Firebase Console → Firestore → Rules, then **Publish**.

```
// ---------- CoreForge V2 ----------
function signedIn() { return request.auth != null; }
function myEmail() { return request.auth.token.email.lower(); }
function isAdmin() {
  return signedIn()
    && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin';
}

// In-house notifications: anyone can raise one; you can only mark them read.
match /activity/{id} {
  allow read, create: if signedIn();
  allow update: if signedIn()
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['readBy']);
  allow delete: if isAdmin();
}

// Task comms: append-only. Delete is open so deleting a task can clear its thread
// (the UI only shows delete to the author or an admin).
match /taskComms/{id} {
  allow read, create: if signedIn();
  allow update: if false;
  allow delete: if signedIn();
}

// Meeting minutes: everyone reads; you edit only your own.
match /meetingMinutes/{id} {
  allow read: if signedIn();
  allow create: if signedIn() && request.resource.data.authorEmail == myEmail();
  allow update: if signedIn() && resource.data.authorEmail == myEmail();
  allow delete: if signedIn();
}

// Calendar: personal entries are private; CoreForge entries are visible to all.
// Attendees may update (to accept / decline); only the owner deletes.
match /calendarEntries/{id} {
  allow read: if signedIn()
    && (resource.data.scope == 'coreforge' || resource.data.ownerEmail == myEmail());
  allow create: if signedIn() && request.resource.data.ownerEmail == myEmail();
  allow update: if signedIn()
    && (resource.data.ownerEmail == myEmail() || myEmail() in resource.data.attendeeEmails);
  allow delete: if signedIn() && resource.data.ownerEmail == myEmail();
}

// Chat: admins manage channels; anyone bumps the "last message" marker.
match /chatChannels/{channelId} {
  allow read: if signedIn();
  allow create, delete: if isAdmin();
  allow update: if isAdmin() || (signedIn()
    && request.resource.data.diff(resource.data).affectedKeys()
         .hasOnly(['lastMessageAt', 'lastMessageAuthorEmail']));

  match /messages/{messageId} {
    allow read: if signedIn();
    allow create: if signedIn() && request.resource.data.authorEmail == myEmail();
    allow update: if false;
    allow delete: if signedIn() && (resource.data.authorEmail == myEmail() || isAdmin());
  }
}

// Improvements & Innovation: locked once logged. Admins remove after review.
match /ideas/{id} {
  allow read, create: if signedIn();
  allow update: if false;
  allow delete: if isAdmin();
}
// ---------- end V2 ----------
```

**Note:** `isAdmin()` reads `users/{your login uid}`. That is the record created on first login. Make sure each admin's login record has `role: "admin"`.

**No indexes needed.** Every V2 query uses single-field indexes Firestore creates automatically.

---

## 2. Email notifications (EmailJS)

Email goes out for:

- calendar approval requests, confirmations, declines and cancellations
- @mentions in chat
- a task assigned to you
- new entries in a task's comms thread you're part of

Everything else stays in-app only, to protect the free quota (200 emails / month).

**Setup (about 10 minutes):**

1. Create a free account at emailjs.com.
2. **Email Services → Add New Service** → connect the CoreForge Gmail (or other) inbox. Copy the **Service ID**.
3. **Email Templates → Create New Template**:
   - **To Email:** `{{to_email}}`
   - **Subject:** `{{subject}}`
   - **Body:**
     ```
     Hi {{to_name}},

     {{message}}

     Open in CoreForge: {{link}}
     ```
   - Save. Copy the **Template ID**.
4. **Account → General** → copy the **Public Key**.
5. **Account → Security** → add your Vercel domain under allowed origins (stops others using your key).

**Add the keys:**

- Locally: copy `.env.example` to `.env.local` and fill it in. Restart `npm run dev`.
- Vercel: Project → Settings → Environment Variables → add the same four. Redeploy.

Until the keys are set, email is simply off. Everything else works.

---

## 3. First run

- **Chat:** as an admin, open Chat → **Create default channels** (mirrors your Discord list). Add more with **+**.
- **Rules of Engagement:** paste the PDF content into `src/content/rulesOfEngagement.js`, then set `pending: false`.
- **Team names:** names come from Administration records. Give everyone a first and last name there so mentions and approvals show real names.
