# Internship Tracker Job Clipper

Chrome Extension MV3 helper for opening Internship Tracker with supported job fields prefilled.

## Development

1. Run `npm --prefix client run build:extension`.
2. Open `chrome://extensions`.
3. Enable Developer mode.
4. Click Load unpacked.
5. Select `client/extension`.
6. Start the app with `npm run dev` from the repository root.

The extension opens `http://localhost:3000/` by default. For production, update `TRACKER_BASE_URL` in `src/background.ts`, rebuild, then package the `client/extension` folder.
