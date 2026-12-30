# Running Evlore on your own laptop

For a teammate who wants to run the app on their own phone with Expo Go, from their own
laptop. It takes about 15 minutes the first time.

## Before you start
- **GitHub access** to `lingamcodes/EVidENT` (ask Isaac to add you as a collaborator if
  you can't open it).
- **Node.js 22 or newer** — https://nodejs.org (the LTS installer is fine). Check with
  `node -v`.
- **Git** and **VS Code**.
- **Expo Go** on your phone (App Store / Play Store), and an Expo account that's a member
  of the `meanddanzel` organization.
- Your phone and laptop on the **same Wi-Fi**.

## 1. Get the code
```
git clone https://github.com/lingamcodes/EVidENT.git
cd EVidENT
git checkout profiles
npm install
```
`profiles` is the branch with the current work; `main` is behind it until the next merge.

## 2. Add the app's settings
Copy `.env.example` to a new file called `.env.local` in the same folder, and fill in the two
Supabase values. **Isaac sends these to you privately** (not over a public channel, and never
committed — `.env.local` is already ignored by git):
```
EXPO_PUBLIC_SUPABASE_URL=...
EXPO_PUBLIC_SUPABASE_ANON_KEY=...
```
These point at the **dev** database, which is shared test data — never production.

## 3. Log in and start
```
npx expo login        # your own Expo account
npx expo start
```
Scan the QR code: iPhone → Camera app; Android → inside Expo Go. Being logged in to the
same Expo account in the CLI and in Expo Go avoids the "accounts need to match" error.

## 4. Sign in to Evlore
- **Sign up with email + password.** Google sign-in and password-reset / confirmation links
  are currently set up to return to Isaac's laptop, so they won't reach yours.
- If it says to confirm your email, ask Isaac to confirm you in the Supabase dashboard
  (Authentication → Users).
- Test accounts with data already in them: `racheltan@example.com`, `meiling@example.com`,
  `devkumar@example.com` … all with password `TestPass123!`.

## Please don't (for now)
- Run any `npm run db:*` or `npm run test:dev` command. They change the shared dev
  database (the test command resets the test accounts' data).
- Push to or merge into `main`. Merging to `main` updates the **live** database.
- Change anything in the Supabase dashboard — database changes go through
  `supabase/migrations/` (see `CLAUDE.md`).

## Updating to the latest code
```
git pull
npm install
npx expo start
```
If the app shows a red error after updating, stop the server, run `npx expo start -c`
(clears the cache), and reload Expo Go.

## Development build (our own app instead of Expo Go)

Set up on 2026-12-21. After pulling, run `npm install` (new native packages).

- **Expo Go still works:** `npx expo start --go`. Plain `npx expo start` now opens the development build.
- **Development build:** `npm run dev`, then open **Evlore Dev** on the phone. Since 2026-12-30 it is a separate app (com.evlore.app.dev, scheme evlore-dev://, set by APP_VARIANT=development in app.config.js) so it sits next to the TestFlight app; before that, installing one replaced the other. Builds made before that date are the old shared app: make a new one. It uses `.env.local` (dev database), like Expo Go.
- **Make one:** iPhone: `npx eas-cli@latest device:create`, then `npx eas-cli@latest build -p ios --profile development`. Android: `npx eas-cli@latest build -p android --profile development`.
- Make a new build only when `app.json`, the icon or a native package changes. Screens and code update from the laptop.
- The Android map needs `GOOGLE_MAPS_ANDROID_KEY` set on EAS (read by `app.config.js`, never in git).
- `expo-notifications`, `expo-observe` and `expo-apple-authentication` are in the build but not used by any screen yet. Importing them may break Expo Go.
- The "E" icon (`assets/images/evlore-*.png`) is a stand-in until the real logo is ready.
