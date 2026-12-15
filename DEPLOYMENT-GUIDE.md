# How to use this project (for the person who publishes it)

You do this once. After that, every change is just "push to GitHub".

## A. What you need (once)
- A computer with **Node.js 20 or newer** (https://nodejs.org, choose "LTS").
- A free **GitHub** account.
- Optional but handy: **Git** (https://git-scm.com), or GitHub Desktop.

## B. Try it on your computer (10 minutes)
1. Unzip `me-enrolment-v1.2.0.zip`. You get a folder called `me-enrolment`.
2. Open a terminal in that folder (on Windows: open the folder, type `cmd` in the address bar, press Enter).
3. Run `npm ci`. It downloads the libraries (needs internet, takes a minute).
4. Run `npm test`. You should see `Tests 106 passed`.
5. Run `npm run dev` and open http://localhost:5173 on your computer. Try New customer → Generate docs.
6. For the real offline app, run `npm run build` then `npm run preview` and open the link it prints.

## C. Publish it for all MEs (first time, 10 minutes)
1. On GitHub, create a new **empty repository** (for example `me-enrolment`). Do not add a README.
2. In the project folder run:
   ```
   git init
   git add .
   git commit -m "ME Enrolment Assistant 1.2.0"
   git branch -M main
   git remote add origin https://github.com/<your-name>/me-enrolment.git
   git push -u origin main
   ```
3. On GitHub open the repository → **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Open the **Actions** tab. The "Deploy" run checks the forms, the types and the tests, builds, and publishes. When it is green (about 2 minutes) your link is `https://<your-name>.github.io/me-enrolment/`.
5. If the run is red, open it: the message says in plain English which form or test is wrong. Nothing is published until it is green.
6. Send the link to the MEs. Each opens it **once online** and installs it (Android: *Install app*; iPhone: Share → *Add to Home Screen*). After that it works with no signal.

## D. Every later change
1. Change the code or a form.
2. Raise `"version"` in `package.json` (so you can see who is on what in Settings → About & Updates).
3. `git add . && git commit -m "what changed" && git push`.
4. In about 2 minutes every ME sees a blue **Update now** bar. Tap once. Their customers and settings are untouched.

### Publishing a new or corrected form
1. Put the `.docx` in `public/templates/` (same file name to revise one).
2. New form only: add an entry to `public/templates/manifest.json`.
3. Run `npm run check:forms` and fix anything it lists.
4. Push. Phones get the form with the next update. A form an ME replaced with their own file is never overwritten; they are asked.

## E. Upgrading an ME who already uses the old version
Nothing special. They tap **Update now**. The app upgrades its own database (the old data is kept) and brings in the manifest forms. Ask each ME to take a **Backup** before the first update, to be safe.

## F. Useful commands
| Command | What it does |
|---|---|
| `npm run dev` | Try the app on your computer |
| `npm test` | Runs all the checks |
| `npm run check:forms` | Checks every form and tag, in plain English |
| `npm run build` | Makes the real app in `dist/` |
| `npm run make:docs` | Rewrites FEATURES.md and USER-GUIDE.md from `src/content/guide.ts` |
| `npm run report:forms` | Re-renders every Word form with sample data into `reports/` |

## G. If you host it somewhere other than GitHub Pages
Run `VITE_BASE=/your-folder/ npm run build` and upload everything inside `dist/`.
