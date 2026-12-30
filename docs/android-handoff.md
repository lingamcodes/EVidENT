# Android launch handoff (written 2026-12-30)

Goal: Evlore on Android through the Play **closed test** on 2027-01-11, the same day as iOS.
The closed-test users are the launch users (opt-in link, not searchable on Play).
Package `com.evlore.app`. Work on a branch off `profiles`; merging to `main` needs both of us.
Never use prod secret keys or the Supabase CLI against prod.

Isaac does steps marked **(Isaac)** in dashboards and tells Claude Code when they're done.

## 1. Push on Android: Firebase (FCM)
- **(Isaac)** Firebase console: create a project "Evlore", add an Android app with package
  `com.evlore.app`, download `google-services.json` and put it in the repo root.
- Claude Code: wire it up (`android.googleServicesFile` in app config). Check whether the file
  should be committed or kept as an EAS file variable, and do that.
- **(Isaac)** Firebase → Project settings → Service accounts → Generate new private key.
  Upload that JSON on expo.dev → project → Credentials → Android → FCM V1 service account key.
  Never commit it or paste it into a chat. Delete the downloaded copy afterwards.

## 2. Google Maps key for Android
- **(Isaac)** Google Cloud console (same project as Firebase): enable "Maps SDK for Android",
  create an API key restricted to Android apps, package `com.evlore.app`.
- **(Isaac)** Add it on expo.dev as EAS environment variable `GOOGLE_MAPS_ANDROID_KEY`
  (production, Sensitive).
- After the first build (step 3), add the signing SHA-1 fingerprints to the key's restriction:
  the EAS upload key and the Play app signing key (Play Console → Test and release → App integrity).

## 3. Android production build
- Claude Code: check the Android config (permissions, icon/adaptive icon, version code), then
  `eas build -p android --profile production`. Let EAS create and keep the keystore.

## 4. Android app links: assetlinks.json
- **Done 2026-12-30:** `web/public/.well-known/assetlinks.json` has the EAS upload key
  (SHA-256 `4C:FF:F8:BF:…:F8:50`, from Android build 2). Intent filter for
  `https://evlore.app/invite/` already in app.json. Left: add the **Play app signing key**
  SHA-256 once the build is uploaded to Play, then merge to `main` so evlore.app serves it,
  then test from WhatsApp on Android.
- **Step 1 done 2026-12-30 (Claude Code side):** `google-services.json` is the EAS file
  variable `GOOGLE_SERVICES_JSON` (all environments), gitignored locally; app.config.js wires it.
  Left (Isaac): FCM V1 service account key on expo.dev.
- **Step 3 done 2026-12-30:** Android production build 2 (versionCode 2), keystore made and
  kept by EAS. Unneeded permissions blocked (microphone, draw over apps, old storage). Built
  WITHOUT a Maps key (step 2 not done yet): rebuild after adding it.
- Claude Code: add `web/public/.well-known/assetlinks.json` for `com.evlore.app` with the
  SHA-256 of **both** the EAS upload key and the **Play app signing key** (Play re-signs the
  app, so the upload key alone won't work for store installs). Add the intent filters for
  `https://evlore.app` invite links if missing. Test an invite link from WhatsApp on Android.

## 5. Account deletion web page
- Claude Code: build `https://evlore.app/delete-account` on the Vercel site: explains how to
  delete in the app (Settings → Delete account) and lets someone without the app request
  deletion (signed in on the web, or by emailing support@evlore.app). Say what is deleted and
  what is kept and for how long, matching the Privacy Policy.

## 6. Play Console setup (before any closed release can go out)
- **(Isaac)** "Set up your app" tasks: privacy policy URL, app access (reviewer login, same as
  App Store: `appreview`), ads (none), content rating questionnaire, target audience
  (not for children), data safety (use `docs/store-privacy-answers.md`), government app (no),
  financial features (none), health (none), delete-account URL from step 5.
- Store listing: name, short and full description (reuse `docs/app-store-listing.md`),
  icon 512x512, feature graphic 1024x500, at least 2 phone screenshots.
- Countries: Singapore only.

## 7. Test on a real phone first: internal testing track
- Upload the build to **Internal testing** (no review wait, up to 100 testers). Add Isaac and
  Danzel. Run through every screen: tab icons, date/time pickers, keyboard, sign-in with
  Google / email / username, invite links, push, photo upload, maps.
- Fix what breaks, rebuild, repeat.

## 8. Closed test (the launch)
- **(Danzel)** Create a Google Group (e.g. evlore-android@googlegroups.com), anyone can join.
  Collect 12+ people.
- **(Isaac)** Play Console → Closed testing: add the Google Group as the tester list,
  Singapore only, upload the tested build, send for review. Aim to submit by 2027-01-06;
  the first closed release is reviewed and can take several days.
- Copy the opt-in link: it goes on the invite page for Android guests and to launch users.
- The 14-day clock for production access starts once 12+ testers are opted in.

## When done
Tick the Android items in `docs/pre-launch-checklist.md` and note dates in `docs/team-notes.md`.
