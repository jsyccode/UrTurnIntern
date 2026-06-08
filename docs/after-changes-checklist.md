# What To Do After Changes

Use this after pulling new code.

## App code changed

This means frontend or backend code changed.

1. Run `npm run dev`
2. Open the app in the browser
3. Refresh the page

## Extension changed

This means files in `client/extension/src` or `client/extension/manifest.json` changed.

1. Run `npm --prefix client run build:extension`
2. Open `chrome://extensions`
3. Find the Internship Tracker extension
4. Click the reload button

Only use `Load unpacked` again if the extension is no longer loaded in Chrome.

## Supabase changed

This means files in `supabase/migrations` changed.

1. Run `npm run supabase:start`
2. Run `npm run supabase:reset`
3. Wait for it to finish
4. Restart the app if it was already running
5. Refresh the page and test again

## Dependencies changed

This means `package.json` or `package-lock.json` changed.

1. Run `npm run install:all`
2. Run `npm run dev`
3. Open the app and test again

## Want to check if the code still builds

1. Run `npm --prefix server run build`
2. Run `npm --prefix client run build`
