# Pre-launch checklist

Everything to do before the first App Store / Play Store submission.
Last brought up to date 2026-12-29. Items marked "(check)" are dashboard settings only
Isaac can see; tick them once confirmed.

## 0. Merge `profiles` → `main` (unlocks most of the rest)
- [x] Run-through on the dev build, then merge with Danzel's OK. Prod gets 9 migrations:
      20261218100000, 20261218110000, 20261218120000, 20261220235000, 20261221100000 (pg_cron),
      20261221120000 (terms), 20261221130000 (remove guest), 20261221140000 (export),
      20261221150000 (push, pg_net). pg_cron and pg_net must be allowed on prod.
- [x] After merging: Edge Functions `sign-in-username` and `apple-revoke` exist on **prod**
      (deploy from the dashboard editor if not — never with the CLI against prod)
- [x] After merging: an old public photo link no longer opens on prod (private photos)

## Prod Supabase setup (Evlore.app project, `geruengtswnxlobjvfid`)
- [x] Authentication → URL Configuration: Site URL `evlore://`, Redirect URLs `evlore://**` and
      `https://evlore.app/web` (check)
- [x] Providers → Google on (with prod OAuth client) and Apple on (client ID `com.evlore.app`)
- [x] Providers → Email: **Confirm email** on
- [x] Custom SMTP through **Resend** on prod, and the `_dmarc` record fixed
      (DMARC → `hello@evlore.app`; sender must be `noreply@mail.evlore.app` — done 2026-12-29)
- [x] Security Advisor checked 2026-12-29: only the expected "definer function callable" warnings
- [x] `check_account` (log-in hints) limited to 200 lookups per address per 15 min (2026-12-29, dev; prod on next merge). It still tells whether an email has an account (log-in screen
      hints), by design
- [x] Leaked password protection on; minimum password length 8 (check)
- [x] Auth rate limit for sign-ins raised (username log-ins share one address)
- [x] **Upgrade to Pro** (done 2026-12-29: daily backups confirmed, no pausing); keep the
      **spend cap on**

## Apple / App Store
- [x] Sign in with Apple (2026-12-21)
- [x] Delete account in the app; revoke Apple sign-in on delete (built 2026-12-25)
- [x] Apple key (.p8, Sign in with Apple) created; secrets APPLE_TEAM_ID / APPLE_KEY_ID /
      APPLE_PRIVATE_KEY set on dev and prod
- [x] Team ID filled into `web/public/.well-known/apple-app-site-association` (invite links — tested from WhatsApp 2026-12-29)
- [x] APNs push key in EAS credentials (push notifications on iPhone)
- [x] New development build (push, invite links) — 2026-12-29; push tested on iPhone
- [x] iPad: off for launch (supportsTablet false, 2026-12-29; iPads run the iPhone layout).
      If turned on later: test on an iPad + iPad screenshots
- [x] EAS environment variables (production, set 2026-12-29): prod Supabase URL + publishable key,
      `EXPO_PUBLIC_SUPPORT_EMAIL`, `EXPO_PUBLIC_INVITE_BASE_URL`. Still to add for Android: `GOOGLE_MAPS_ANDROID_KEY` (Sensitive)
- [x] Reviewer accounts `appreview` + `evloredemo` on prod (2026-12-29), then run
      `scripts/review-account/review-data.sql` in the prod SQL editor; log-in in App Review Information
- [x] App Store Connect app record for com.evlore.app created
- [ ] App Store Connect listing: privacy answers (incl. push, crash reports), age rating, availability
      **Singapore only** (keeps GDPR and the EU trader-address rule out), screenshots, description
- [ ] TestFlight round with a few real organisers before submitting

## Google / Android
- [x] Google OAuth consent screen published (2026-12-29)
- [ ] Android push: Firebase (FCM) set up for Expo Push
- [ ] `assetlinks.json` for Android app links (needs the app's SHA-256)
- [x] Play Console app created (com.evlore.app, 2026-12-29)
- [ ] Run through every screen on an **Android** phone
- [ ] `evlore.app/delete-account` page (Google asks for a web link to request deletion) before the Play listing
- [ ] Play closed test: upload the build to the closed track, invite the 12+ testers Danzel collects

## Website (evlore.app)
- [x] Own domain on Vercel `evlore-web`, `SITE_URL` set
- [x] Privacy Policy and Terms final (2026-12-21), in the sitemap; go live with the merge
- [ ] Real store links once listed (`IOS_STORE_URL` / `ANDROID_STORE_URL` on Vercel)
- [ ] Real Evlore logo (1024×1024) → app icon, favicon, social preview

## Legal & safety
- [x] Report (event, photo, post, profile) and block; agree-to-Terms checkbox; Remove guest;
      Download my data; nightly deletion of year-old reports
- [ ] Lawyer check of the Terms and Privacy Policy (PDFs sent to a law-school friend 2026-12-28)
- [x] Test that support@ and hello@ reach you (Cloudflare Email Routing) — tested 2026-12-28
- [ ] Two-factor sign-in on Supabase, Vercel, Apple, Google, Cloudflare, GitHub, Expo and Resend: Isaac done 2026-12-29; Danzel still to do his
- [x] Written breach plan: docs/breach-plan.md (2026-12-29; both read it once)
- [ ] Staff side: built 2026-12-29 on dev (`/staff`: report queue with the reported content,
      delete content, mark reviewed/actioned, undoable ban that hides everything, admin vs
      moderator, log of every staff action; tests in test:dev). Left: Danzel's OK, merge to
      `main` (both agree), add ourselves as staff on prod in the SQL editor, add
      `https://evlore.app/staff` to prod's Auth Redirect URLs for Google sign-in

## Workflow & operations
- [ ] Merging to `main` deploys to prod instantly: read every migration in the PR; consider CI
- [ ] Storage clean-up: built 2026-12-29 on dev (storage_orphans + clean-storage, report first, delete only when asked). Left: try a delete on dev, then deploy to prod and decide on a schedule
- [x] Scale test on dev (2026-12-29, `npm run test:scale-dev`): every main call under 0.1 s after fixing Explore For you (2.8 s) and the going list
- [x] Photo thumbnails; private photo links; no location/camera data in uploads (checked 2026-12-29); crash reporting (EAS Observe); development build
- [x] Push notifications (built 2026-12-21, working on iPhone 2026-12-29)

## Nice-to-have once on a development build
- [ ] Share a Google Maps link straight into Evlore (share extension)
