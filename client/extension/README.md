# Internship Tracker Job Clipper

Chrome Extension MV3 helper for opening Internship Tracker with supported job fields prefilled.

`TRACKER_BASE_URL` in `src/background.ts` is currently set to the production deployment
(`https://internship-tracker-green-seven.vercel.app/`), so a freshly loaded build opens
production, not your local dev server.

## Development

1. In `src/background.ts`, temporarily change `TRACKER_BASE_URL` to `http://localhost:3000/`.
2. Run `npm --prefix client run build:extension`.
3. Open `chrome://extensions`.
4. Enable Developer mode.
5. Click Load unpacked.
6. Select `client/extension`.
7. Start the app with `npm run dev` from the repository root.

Revert `TRACKER_BASE_URL` back to the production URL before committing — the checked-in
value is what real users' installed extensions point to.

## Packaging a release

1. Confirm `TRACKER_BASE_URL` in `src/background.ts` points at the production URL above.
2. Run `npm --prefix client run build:extension`.
3. Package the `client/extension` folder.
