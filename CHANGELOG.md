# Changelog

## 1.2.0

### Forms are now driven by a manifest (Part A)
- New `public/templates/manifest.json` lists every form (code, name, file, type, description, categories with mandatory/optional and order). `src/lib/starter.ts` is gone and `src/db/seed.ts` no longer holds any form list; the 3 built-in HTML templates now live in `public/templates/*.html`.
- `npm run build` runs `scripts/build-manifest.mjs`, which hashes every form file and writes `manifest.built.json`. You never bump a version by hand.
- New sync (`src/lib/formSync.ts`) runs on every start (and so after each app update): missing form → installed with its rules; unchanged-by-ME form → replaced silently, previous file kept for **Undo update**; form the ME replaced → **Update available** with Keep mine / Use new / Download new. A (form, category) rule is added once, ever (`appliedRules`): a rule the ME removed or changed is never re-added or reset. The sync only touches templates, rules and applied-rule records.
- Database v2 (adds `appliedRules`, `issuedDocuments`; nothing removed or renamed) with an upgrade tested from a Phase 5 database. Backups are now schema 2 (schema 1 files still restore).
- `npm run check:forms` (also run by the GitHub Action before deploy) reports missing files, duplicate codes, malformed or unknown `{{tags}}`, and unlisted files (warning).

### Official forms (Part B)
- The seven Word forms were already tagged. Audited with the project's own merge code: `reports/FORM-REPORTS.md`. Originals copied to `originals/` untouched. No wording changed. No new tags were needed.

### Bug fixes (Part C)
1. Reference numbers: previews never use a number; a number is issued only when a file is downloaded or Print is tapped; the same customer + forms reuse their number ("Use a new number instead" on request); every issued number is stored and listed on the customer page; two customers never share a number.
2. HTML is sanitised with DOMPurify 3.4.18 everywhere (the old filter let `javascript:` through when hidden with a tab, and allowed remote CSS/images).
3. Dashboard category cards count from live categories (renaming no longer zeroes them) and the ME can choose which show.
4. Wizard auto-saves drafts (1.2 s after the last change, at most every 4 s), moves to `/customers/:id/edit`, and warns before leaving unsaved work. Needed `createHashRouter` (same URLs).
5. Real GSTIN format + check character, PAN format (with 4th-letter hint), IEC format, GSTIN/state and GSTIN/PAN agreement. Drafts still bypass.
6. Template codes must be unique when creating or renaming; official forms keep their code.
7. Expiring agreements: next 60 days or expired in the last 90 days, with the cap shown.
8. `xlsx` removed; replaced by a small write-only writer on the JSZip already in the app (no new dependency). Same export columns and CSV rules. `react-router-dom` stays on 6.30.6: it is the latest 6.x and no patched 6.x exists.
9. GitHub Actions pinned by commit SHA; Dependabot added for npm and github-actions.

### Themes, help and documents (added after the first 1.2.0 delivery)
- **Themes:** Settings → Appearance. Light, Dark or Match my phone, and six colour themes (India Post red, Ocean blue, Forest green, Violet, Saffron, Teal). Stored on the device, applied before the first paint, colours the phone's status bar. Printed and downloaded forms are always black on white.
- **Help & guide** page inside the app (works offline): how to use it, and what it can do. The same text produces `FEATURES.md` and `USER-GUIDE.md` (`npm run make:docs`).
- `DEPLOYMENT-GUIDE.md`: step-by-step for publishing and updating.

### Behaviour changes to know about
- The "Use next number after generating" tick box is replaced by the automatic rules above (typing your own number never uses the counter).
- Auto-save applies to drafts only. Completed records are saved when the ME taps Save.
- The PAN check is now strict (5 letters, 4 digits, 1 letter).
