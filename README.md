# ME Customer Enrolment Assistant (v1.2)

Offline-first PWA for India Post Marketing Executives. Everything stays in this browser (IndexedDB) — there is no server.
Capture customer details in the field → auto-fill the official forms → track KYC → export and back up.

## 1. Run it
```bash
npm install
npm run dev        # http://localhost:5173  (development)
npm run build      # production build → dist/
npm run preview    # serves dist/ — this is the real offline/PWA build
```
Needs Node 18 or newer. `npm run typecheck` checks the code without building.

## 2. Publish it once, then update everyone by pushing to GitHub
1. Create a GitHub repository and push this folder to its **main** branch.
2. In GitHub: **Settings → Pages → Build and deployment → Source = GitHub Actions**.
3. The included workflow (`.github/workflows/deploy.yml`) builds and publishes the app on every push to `main`. Your link is `https://<your-name>.github.io/<repo-name>/`.
4. Each ME opens that link **once online**, then *Install app* / *Add to Home Screen*. It works offline afterwards.

**Rolling out a change:** edit the code or forms → commit → push to `main` (about 2 minutes). Installed apps check for a new version when opened and every hour; the ME sees a blue **Update now** bar (also in Settings → About & Updates). Customer data is never touched by an update.

| You changed… | What the ME sees |
|---|---|
| Screens, fields, features | “Update now” bar, tap once |
| A **new standard form field** added in `src/lib/formFields.ts` | Appears automatically after updating (as Optional/Required per your default) |
| A new or corrected **form** in `public/templates/` | Follow *How to publish a new or revised form* below. No version numbers to edit and no code to change |
| Version number | Bump `"version"` in `package.json` so you can see who is on what (Settings → About & Updates) |

Each device keeps its own data. Move data between devices with Backup / Restore (below). Manual hosting (Netlify, Cloudflare Pages, office PC) still works: `VITE_BASE=/repo-name/ npm run build` and upload `dist/`.

### How to publish a new or revised form
1. Put the finished `.docx` (or `.html`) file in `public/templates/`. To revise a form, replace the file with the same name.
2. New form only: add one entry to `public/templates/manifest.json` (code, name, file, type, description, and the categories that use it with `mandatory` true/false and `order`). Category names must match exactly.
3. Run `npm run check:forms`. It lists, in plain English, a missing file, a repeated code, a broken or unknown `{{tag}}`, or a file nobody will receive.
4. Push to GitHub. The build works out each file's version itself, and the deploy stops if the check fails.
5. On each phone, after the app update: new forms appear; unchanged forms update silently (with an **Undo update** button); forms the ME replaced with their own file show **Update available** (Keep mine / Use new / Download new). A rule the ME removed or changed is never put back.

## 3. First-time setup (5 minutes)
1. **Settings → ME & Office:** your name, designation, employee ID, office, division, witnesses, place, reference prefix.
2. **Settings → Form Fields:** for every question in the New Customer form choose **Required / Optional / Hidden** and rename it if you wish. Also set the default KYC checklist and which documents are *Required*.
3. **Settings → Categories & Fields:** check the five default categories; add category-specific questions (each can be Required).
4. **Settings → Document Rules:** choose which documents each category gets (Mandatory = ticked automatically, Optional = unticked).
5. **Forms & Templates:** the 7 official Word forms load automatically on first launch. To use a changed form, put tags like `{{legal_name}}`
   in the Word file (type each tag in one go) and use *Replace*. *Placeholder tag reference* lists every tag with one-tap copy.
   Optional text: `{{#cin}}CIN: {{cin}}{{/cin}}` prints only when CIN is filled.

## 4. Daily flow
New Customer → 4 steps (Save as Draft anytime) → Generate Docs → pick customer → tick documents →
**Download ZIP** (Word files) or **A4 Print / PDF**.

## 5. Export & Backup
| Need | Where |
|---|---|
| Spreadsheet of customers | Export & Backup → *Export to Excel / CSV* (filter by text, category, status; or tap **Export** on the Customers page to carry your current filters). Category answers and KYC counts become columns. |
| Safety copy of everything | *Download Backup* — one `.json` file with customers, categories, templates **including your Word files**, rules and settings. |
| Send backup from phone | *Share Backup* (WhatsApp, Gmail, Drive…). On devices that cannot share files it downloads instead. |
| New phone / laptop, or after clearing browser data | *Restore from backup* → **Merge** (adds customers whose record number is not here yet; your settings are untouched) or **Replace all data** (erases this device first; offers to download a safety copy). |

A yellow banner appears when the last backup is older than 14 days. **Back up weekly and keep a copy off the phone.**

### Keeping data safe
- Install the app to the home screen. On **iPhone/iPad**, Safari can delete the data of websites you have not opened for about 7 days;
  an installed Home-Screen app is exempt. Settings → ME & Office → *This device* shows whether storage is protected.
- Never "Clear site data" / "Clear browsing data" for this site without a fresh backup.
- Merge matches customers by **record number** (CUST-2026-0001). Two devices that both created CUST-2026-0001 for different firms will clash:
  the second one is skipped. If you work on two devices, use **Replace** in one direction, or enrol on one device only.

## 6. Troubleshooting
- *"Could not load official forms"* — open the app once online (the forms ship with it), then Templates → *Load official forms*.
- *Word file shows a tag error* — a tag was edited half-way in Word. Delete it and retype the whole `{{tag}}` in one go.
- *Old version still showing after an update* — close all tabs/the installed app and reopen; the service worker updates itself.
