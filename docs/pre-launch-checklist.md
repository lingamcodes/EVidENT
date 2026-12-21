# Pre-launch checklist

Work through this once every MVP screen is built, before the first App Store /
Play Store submission. Items came out of building sign-in and onboarding.

## Prod Supabase setup (EVidENT project, `geruengtswnxlobjvfid`)
Merging to `main` applies migrations automatically; auth settings are manual.
- [ ] Authentication → URL Configuration: **Site URL** `evlore://`, **Redirect URLs** `evlore://**`
- [ ] Google Cloud → OAuth client → add redirect URI
      `https://geruengtswnxlobjvfid.supabase.co/auth/v1/callback`
- [ ] Authentication → Providers → Google: on, with Client ID + secret
- [ ] Authentication → Providers → Email: **Confirm email** on
- [ ] Security Advisor: no warnings

## Required for store approval
- [ ] **Sign in with Apple** — Apple requires it when Google sign-in is offered
      (needs the Apple Developer account)
- [ ] **Delete account in the app** — Apple requires it for apps with sign-up
      (goes in Settings)
- [ ] **Publish the Google OAuth consent screen** — in "Testing" mode only
      listed test users can use Google sign-in
- [ ] **Custom SMTP** (e.g. Resend / Postmark) in Supabase for auth emails —
      the built-in sender is rate-limited and often lands in spam
- [ ] **Test sign-in on a development build** (not Expo Go) so `evlore://`
      links are verified end to end
- [ ] **Crash & performance reporting** with EAS Observe (`expo-observe`) — set up together
      with the first development build (it doesn't run in Expo Go); needs `eas init`,
      `ObserveRoot.wrap` in the root layout, and source map upload
- [ ] Prod `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` set as
      EAS environment variables (never the service_role key)

## Invite links (web page on Vercel, `web/`)
- [ ] Vercel env vars `SUPABASE_URL` / `SUPABASE_ANON_KEY` switched to **prod**
- [ ] App `EXPO_PUBLIC_INVITE_BASE_URL` set for prod builds (EAS env var)
- [ ] Universal links / App Links so `https://…/invite/CODE` opens the app directly:
      `apple-app-site-association` + `assetlinks.json` on the Vercel site, and
      `associatedDomains` / intent filters in `app.json`
- [ ] Real App Store / Google Play links on the invite page ("Get the app")
- [ ] Optional: custom domain (e.g. evident.sg) on Vercel
- [ ] Own domain: `evlore.app` (Cloudflare, bought 2026-12-20) is on the Vercel project
      `evlore-web`. Set `SITE_URL` = `https://evlore.app` there (Production); prod Supabase must
      accept `https://evlore.app/web`
- [ ] Swap `favicon.*`, `apple-touch-icon.png` and `social-preview.png` once the real Evlore icon exists
- [ ] **Website (`/web`)**: add `https://<vercel-site>/web` to Supabase → Authentication →
      URL Configuration → Redirect URLs (dev AND prod) so Google sign-in and password-reset
      emails can come back to the site
- [ ] After merging: check the Edge Function `sign-in-username` exists on **prod**
      (Supabase → Edge Functions). If the GitHub integration didn't deploy it, Isaac deploys
      it from the dashboard — never with the CLI against prod
- [ ] Username log-ins all reach Supabase from the Edge Function's address, so Auth's
      per-IP sign-in limit counts them together: raise it (Authentication → Rate Limits)
      before launch, or when people see "Lots of people are logging in right now"
- [ ] Vercel env vars `IOS_STORE_URL` / `ANDROID_STORE_URL` once the app is in the stores
      (the website's "Get the app" buttons)

## Nice-to-have once on a development build
- [ ] **Share a Google Maps link straight into Evlore** (Maps → Share → Evlore) and have it
      auto-fill the venue link on the event form. Needs a share extension (iOS) / share
      intent filter (Android), e.g. `expo-share-intent` — not possible in Expo Go. Today:
      the map button beside the venue link opens Maps, then copy + paste the link back.

## Security settings
- [ ] Supabase → Authentication → enable **leaked password protection** (flagged by Security Advisor; may need a paid plan)
- [ ] Supabase → Authentication → set **minimum password length to 8** (the app asks for 8; Supabase defaults to 6)
- [ ] **Rate limiting** on `check_account`, `get_invite_preview`, `join_event_by_code` — or drop
      `check_account`'s signed-out access so emails can't be tested in bulk
- [x] **"Reset invite link"** for hosts — built 2026-12-15 (Guests tab → Reset link)
- [x] **Org verification** — decided 2026-12-18: manual verified tick; only verified orgs in "Orgs to follow"
- [x] **Who-follows-whom** — decided 2026-12-18: visible on public profiles; private ones show it only to friends / accepted followers
- [x] Private-event cover photos keep public URLs — re-confirmed 2026-12-18

## Store & legal requirements
- [ ] **Privacy Policy & Terms wording** — `web/public/privacy.html` / `terms.html` are marked
      DRAFT placeholders; replace with real text (PDPA: questionnaire answers can be health data)
- [ ] **Apple sign-in, before App Review** — built 2026-12-21. Still to do: turn the Apple provider on in prod
      (client ID `com.evlore.app`), and revoke the Apple sign-in when an account is deleted (Apple requires it;
      needs an Apple key held on the server)
- [ ] **Promises in the policy pages to keep** — reports reviewed within 24 hours; reports deleted after 1 year (nightly
      job since 2026-12-21); push codes and crash reports are described already, so update the store privacy answers too
- [ ] **Support email** — set `EXPO_PUBLIC_SUPPORT_EMAIL` (Settings → Contact us / Report a problem)
- [x] **Review reports** — decided 2026-12-18: both founders, daily on alternate days (see team-notes)
- [ ] **Report & block** for events, photos and profiles, plus a way to act on reports
      (Apple 1.2 / Google UGC policy — apps with user content are rejected without it)
- [ ] **Privacy policy** (both stores require a URL) and **PDPA** compliance — questionnaire
      answers can hold health data (allergies), which is sensitive personal data
- [ ] **Delete account** in the app (Settings) — Apple requirement

## Workflow & operations
- [ ] Merging to `main` deploys migrations to prod instantly with no review/tests — add a
      review habit (read the migration in the PR) and consider CI (`tsc`, `supabase db lint`)
- [ ] **Upgrade prod to Supabase Pro** before real users: free projects pause after ~1 week
      idle and have no restorable backups. **Keep "Spend cap" on** (Billing → Cost control) so
      usage can never run up an open-ended bill — a hard cap, not just an alert
- [x] Event times — decided 2026-12-18: Singapore time everywhere, "SGT" shown when the device is elsewhere
- [ ] **Storage cleanup job** — files left behind with nothing pointing at them: covers of
      deleted events; event photos a host removed (only the uploader can delete the file);
      photos of guests who left / were removed; failed uploads. A scheduled job (Edge
      Function + cron) that deletes `event-media` / `event-covers` files no row refers to
- [ ] **Scale test** — seed thousands of fake users / events / photos on dev and time the
      main screens (profile + Archive, Home feed, event page, Planner); several database
      functions work per event / per photo. A lighter pass before the first real testers
- [ ] **Photo thumbnails** — grids/collages download full 1600px photos; save a ~400px
      thumbnail on upload and use it in grids (big egress saving). Consider lowering the
      50-photos-per-person-per-event limit while on the free plan
- [x] **Photo links are private** (2026-12-16) — 'event-media' is a private bucket; the app
      shows album and memory photos through 1-hour signed links (src/lib/signedUrls.ts).
      Covers and profile photos stay public on purpose (the web invite page shows covers).
      After the merge: check on prod that an old public photo link no longer opens
- [ ] Testing moves off Expo Go to a development build (no more LAN-IP Site URL changes)

## Device testing
- [ ] Run through every screen on an **Android** phone as well as iPhone
      (tab icons, date/time pickers, keyboard, sign-in links)

## Temporary pieces to remove / move
- [ ] "Add a password" and "Sign out" buttons on the placeholder You tab → Settings
- [ ] Dev-only components gallery (`src/app/dev-components.tsx` + its link on the You tab)
- [ ] Placeholder Explore / Planner / You / Home screens replaced by the real designs
