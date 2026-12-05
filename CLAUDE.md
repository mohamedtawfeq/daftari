# دفتري: notes for Claude

The owner writes in Iraqi Arabic; reply in Iraqi Arabic, short. UI text is Iraqi Arabic, English digits, Tajawal font (Amiri for the dua title), black theme with sparse orange, white-only moving dots in the background.

## Deploy model
- Apps Script (bound to the owner's «دفتري» Google Sheet) serves the web app. `doGet` in `gas/Code.gs` pulls `dist/Index.html` from this repo (`main`). The repo is **public**, so it reads raw.githubusercontent.com with no key (or the GitHub API if Script Property `GITHUB_TOKEN` is set), with an ETag cache; it falls back to the bundled `Index` file. Because the repo is public: never commit secrets, the owner's real data, deployment URLs or script IDs.
- So: **front-end change = edit `src/`, run `python3 build.py`, commit `src/` + `dist/`, push to main.** Live on next open.
- **Backend change (`gas/*.gs`)** is NOT live from GitHub: after pushing, tell the owner to paste `dist/Code.gs` / `dist/AI.gs` into the Apps Script editor and deploy a new version (نشر ← إدارة عمليات النشر ← ✏️ ← إصدار جديد ← نشر). Keep backend changes rare and backward-compatible with the deployed front end.
- Never commit secrets or the owner's real data. `seed/` is generated demo data.

## Home-screen launcher
`docs/` is served by GitHub Pages (mohamedtawfeq.github.io/daftari). It only carries the app icon (apple-touch-icon) and redirects to `https://script.google.com/macros/s/<id>/exec` with the id taken from the `?app=` query, so the deployment id never lives in the repo. Apps Script can't set an iOS home-screen icon itself.

## Data contract
Front end talks only through `google.script.run` → `api_load`, `api_apply(ops)`, `api_ai` (see `src/google.js`). Ops: `{o:'tx'|'plan'|'month'|'debt'|'debts'|'profile'}`. Sheet tabs/headers are defined at the top of `gas/Code.gs`; don't rename them (the owner edits rows by hand and the code reads them back).

## Before pushing
`python3 build.py && node test/gas_unit.js`; for UI changes also `test/flows.js`, `test/gas_e2e.js`, `test/motion.js` (need `REACT_LIB` pointing at react/react-dom 18.3.1 UMD files). Test clock is pinned to 2026-11-06 to match the seed (`DAFTARI_NOW`).
