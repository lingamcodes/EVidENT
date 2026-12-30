# Fixing a problem an organiser reports (written 2026-12-30)

Organisers use the TestFlight / App Store app, which talks to the **prod** database. A fix goes
through three places, and only the last one reaches them:

1. **Your dev build + the dev database** (laptop running): find and fix it with fake data.
2. **Staging on Expo**: the fixed app as organisers will get it, opened only in dev builds.
3. **Production on Expo**: organisers' apps download it.

Most fixes are app code (screens, wording, logic) and go out this way in minutes, with no new
build and no Apple review. A change to `app.json`, permissions, the icon or a new native
package needs a new build instead (`eas build`, then TestFlight / review).

## 1. Write it down
Who, which phone, what they tapped, what they expected, a screenshot. If it's about data
("my event is missing"), look it up in the prod SQL editor with a **read-only** query.

## 2. Reproduce and fix on dev
- New branch off `profiles`: `git checkout profiles && git pull && git checkout -b fix/<short-name>`
- Start the app on your laptop: `npm run dev`, open **Evlore Dev** (the dev build, its own app
  next to the TestFlight one) on your phone and pick your laptop. It uses the dev database (`.env.local`), so nothing real is touched.
- Make the fix. Check it on the phone. Run `npx tsc --noEmit`, and `npm run test:dev` if the
  database or its rules changed (warn Danzel first, the dev data is shared).
- **Needs a database change?** Migration → `npm run db:push-dev` → `npm run db:types` as usual.
  It must reach prod (merge to `main`, both agree) **before** step 3, because staging uses the
  prod database. Write it so the app organisers have now keeps working too.
- Commit.

## 3. Send it to staging and check it yourself
```
npm run update:staging -- "Fix sign-up skipping step 1"
```
It refuses if anything isn't committed, type-checks, then sends the app code to the `staging`
branch on Expo. Organisers' apps never see this branch.

On your phone: **Evlore Dev → Extensions → (sign in to Expo) → staging → newest update**.
This is exactly what organisers will get, on the **real database**: test with your own
account, signed in with email or username + password (Google sign-in in a staging preview
bounces to the TestFlight app). Danzel can open it the same way.

Not right? Fix, commit, run `update:staging` again.

## 4. Release it to organisers
```
npm run update:release
```
It shows what's on staging and production, and only goes ahead when you type `release`. It
copies the **same** staging update to production, so what you checked is what they get.

Their app downloads it the next time it opens and switches to it the time after. Tell them:
"close Evlore fully and open it again twice". `npm run update:status` shows what's live.

**Undo:** `npx eas-cli@latest update:rollback`, pick the `production` branch.

## 5. Back to normal
- Merge the fix into `profiles`: `git checkout profiles && git merge fix/<short-name> && git push`.
- Dev build back to your laptop: shake the phone → **Go home** → pick your laptop's server again.
- Note the fix in `docs/team-notes.md` if it changes how something works.

## Good to know
- Updates only reach builds with the same app version (`1.0.0` now). Raising the version in
  `app.json` starts a new line: older installs stop getting updates until they update the app.
- The next store build includes every fix released this way.
- Apple allows bug fixes and small changes by update; new features that change what the app is
  still go through review in a new build.
