# AD Billing Pro: setup guide

Everything here is free. Total time: about 20 minutes, once.

The app is a static website (a PWA). It runs in the browser, saves to the device, and syncs to a file in **adfor360@gmail.com's Google Drive** so every phone and tablet shows the same data. There is no server to sleep or lose data.

---

## Part 1: Put the app online (GitHub Pages)

1. Sign in to GitHub as `smartkanhatech-boop`.
2. Click **New repository**. Name it `ad-billing`. Choose **Public** (free GitHub Pages needs public). Create it.
3. Click **Add file > Upload files**. Drag in **everything inside this folder** (index.html, the .js and .css files, `lib`, `icons`, `manifest.webmanifest`, `sw.js`, `.nojekyll`) including **Logo.png** (already processed with a transparent background). Commit.
4. Go to **Settings > Pages**. Under *Build and deployment* choose **Deploy from a branch**, branch `main`, folder `/ (root)`. Save.
5. After a minute your app is live at:
   **https://smartkanhatech-boop.github.io/ad-billing/**

The app already works at this point, saving on each device. Parts 2 and 3 add the Google Drive sync.

> The repository is public, so never upload real data or a backup file to it. Your data lives only in Google Drive.

---

## Part 2: Google sign-in (Google Cloud, free, no card)

Sign in at https://console.cloud.google.com as **adfor360@gmail.com**.

1. **Create a project**: top bar > project picker > *New project* > name it `AD Billing` > Create. Make sure it is selected.
2. **Enable the Drive API**: menu > *APIs and services* > *Library* > search **Google Drive API** > *Enable*.
3. **Consent screen** (menu > *APIs and services* > *OAuth consent screen*, also called *Google Auth Platform*):
   - User type: **External**. App name: `AD Billing Pro`. Support email and developer email: adfor360@gmail.com.
   - **Data access / Scopes**: add `.../auth/drive.file` and `.../auth/userinfo.email`. Both are low-risk scopes, so Google does not require a verification review. `drive.file` means the app can only see the one file it creates, never the rest of the Drive.
   - **Audience**: add adfor360@gmail.com (and any other account that will test) as a **test user**.
   - Then click **Publish app** (move from *Testing* to *In production*). This stops the 7-day re-approval of Testing mode. With only these low-risk scopes no review is needed. People may still see an "unverified app" notice once; choose *Advanced > Continue*.
4. **Create the client ID**: *Credentials* > *Create credentials* > *OAuth client ID* > type **Web application**.
   - **Authorized JavaScript origins**: add `https://smartkanhatech-boop.github.io` (no path, no slash at the end).
   - Leave *redirect URIs* empty. Create.
5. Copy the **Client ID** (ends in `.apps.googleusercontent.com`). It is not a secret.

---

## Part 3: Connect the app

1. In your GitHub repo open **config.js**, click the pencil (edit), and paste the Client ID:
   ```js
   GOOGLE_CLIENT_ID: '123456789-abc....apps.googleusercontent.com',
   ```
   `ALLOWED_EMAILS` is already set to adfor360@gmail.com. Add more addresses there if Aman needs to sign in too (use his own Google account only if you add it to the list).
   Commit the change.
2. Open the app, go to **Settings > Connect Google Drive**, sign in as adfor360@gmail.com, and allow access.
3. The top bar shows **Synced**. A file `AD-Billing-Data.json` now exists in that Drive, plus a dated backup each day (last 14 kept).

To use the same data on another phone or tablet, open the same link there and press *Connect Google Drive* with the same account.

---

## Part 4: Install on phone and tablet

- **Android (Chrome)**: open the link, menu (three dots) > **Install app** / **Add to Home screen**.
- **iPhone / iPad (Safari)**: open the link, tap **Share** > **Add to Home Screen**.
- It opens full screen like a normal app, and works offline. Anything done offline syncs when the connection returns.

---

## Part 5: First-time use

1. **Settings**: company name, address, phone, GSTIN, bank details, logo, signature. These print on every document.
2. **New**: create a quotation, **Quotes > Confirm as bill** when the client agrees (the quotation is kept and marked converted).
3. **Bills**: open a bill to record payments. Each payment gives a **receipt (acknowledgement) PDF**.
4. **Progress**: update each work stage and download a progress report.
5. **Reports**: monthly and yearly income, GST, pending by client and by age, client statements, Excel and PDF summaries.

### Showing it to others
**Settings > Load demo data** fills the app with realistic sample data for a walk-through. Demo data is never synced to Drive, and **Exit demo** brings back the real data untouched.

### Restoring data
- **Settings > Drive backups > Restore** picks any of the last 14 daily backups.
- **Settings > Download backup / Restore from file** makes or loads a copy on the device.

---

## Reminders and notifications

**What you get**
- **Bills have a payment due date.** Set it on the bill, or leave it empty and the app uses *15 days after the bill date* (changeable). The due date is printed on the bill.
- **Payment reminders:** from 3 days before the due date, then every day while overdue, until the bill is paid.
- **Quotation reminders:** a follow-up reminder 7 days after a quotation is made, and "expired" after 30 days. Both numbers are changeable (0 turns one off).
- The **bell** at the top shows how many things need action. The **Reminders** screen and the top of the Dashboard list them with one-tap actions: *Record payment*, *Confirm as bill*, *Snooze*, *Followed up*, *Declined*, and *Add to calendar*.
- All of this is in **Settings > Reminders**, where the rules can be changed.

**Device notifications (optional, per device)**
1. Open **Settings > Reminders > Turn on device notifications** on each phone or tablet and allow the prompt.
2. At most one notification a day, and only when something needs action.
3. How reliable it is depends on the device. This is a free app with no server, so it cannot push messages to a device that has not run it:
   - **Android (Chrome, app installed):** shows when the app is opened, and Chrome also wakes the app roughly once a day in the background. Chrome decides the exact time.
   - **iPhone / iPad:** the app must be on the Home Screen (iOS 16.4 or newer). The notification shows when the app is opened, not in the background.
   - **Guaranteed alerts while the app is closed:** tap **Add to calendar** on a reminder. It opens a prefilled Google Calendar event, and your calendar app then alerts you reliably on every device.

---

## Updating the app later
Edit or replace files in the GitHub repo. If you change app files, also change `CACHE = 'adb-shell-v2'` in `sw.js` to `v3`, `v4`, and so on, so devices pick up the new version quickly.

## Safety notes
- The old Streamlit app showed a login password and bank account in its code. Change that password anywhere it is reused. This app has no password in its code; access is controlled by the Google account.
- Anyone who can open the web address can see an empty app, but cannot see your data without signing in to the allowed Google account.
- A quotation or bill can be edited at any time; deleting always asks for confirmation.

*AD Billing Pro. Built by Smart Kanha Tech.*

## SKT Sahayak AI (the chat assistant)

Open the **Sahayak** tab, or tap the round robot button at the bottom right.

- Type or speak in English, Hinglish or Hindi, for example: `pending of Rahul`, `received 25k from Priya by UPI`, `income last month`, `new quotation for Mehta 800 sqft structural design at 40`, `convert QUOT-2026-004 to bill`, `write a reminder for Anil in Hinglish`, `check my data`, `gst on 25000`.
- It works offline and runs fully on the device. No AI server, no cost, nothing is sent anywhere.
- It never saves, converts, settles or changes anything without asking **Yes / No** first. New quotations and bills are only filled into the form; you press Save.
- Voice: tap the microphone (EN / हि switches the language). Voice recognition uses the browser's speech service, so it needs internet and works in Chrome, Edge and Safari. Typing always works.
- Chat history stays on that device only; use **Clear chat** to remove it. It is not kept in demo mode.
- It understands set phrases and keywords, it is not a free-talking AI. If it misunderstands, rephrase or tap one of the suggestion buttons.

When updating GitHub, upload **all** files again (new ones: `sahayak-nlp.js`, `sahayak-skills.js`, `sahayak-ui.js`).
