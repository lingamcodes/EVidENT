# Team notes

Shared context for everyone working on Evlore, and their Claude Code. `CLAUDE.md` holds
the locked product and technical rules; this file holds the decisions, working agreements
and current state that grew out of building it. Update it when something here changes.

## Current state (2026-12-18)
- **App ID `com.evlore.app` (iOS + Android), link scheme `evlore://`** (was `evident://`,
  changed 2026-12-18 before the first build). Supabase Redirect URLs need `evlore://**` on dev
  and prod. The Supabase projects keep their names (internal only). Store seller name:
  ThePioneers.
- **Website for people without the app** (`/web` on the Vercel site, `web/public/web*`) and
  **log in with username or email** (app + web, Edge Function `sign-in-username`) are on
  `profiles`, not merged yet. Fits phones and computers (two columns from 860px wide).
  Questionnaires are answered on the web too, so hosts aren't penalised for guests without
  the app.
- **`profiles` was merged into `main` on 2026-12-17** (Isaac). Prod has every migration up to
  `20261217100000_remove_group_chat_link`. **Pull `main`.** Newer work continues on `profiles`.
- Prod (free plan) pauses after about a week idle. If the Supabase check on a merge fails with
  "failed to connect to postgres", open that check on GitHub and click **Re-run**. An empty
  commit doesn't retrigger it (no `supabase/` changes → skipped).
- Prod Security Advisor (2026-12-29): 0 errors; 52 "definer function callable" warnings (+ leaked passwords, now on),
  which is how the app's RPCs work on purpose (only `check_account` and `get_invite_preview`
  work signed out).
- **Rename:** the app is called **Evlore** in everything users see. Internal names stay
  (`evIDent` Expo slug, `evident-dev` project, storage keys) — changing
  them would break links, sign-in redirects and the Expo project.
- Dev was reset on 2026-12-03: everyone signs up again on dev; the test accounts are back.
  (A dev reset keeps Storage, so the buckets must be emptied and deleted first, or the
  migrations that create them fail.)

- **Two Vercel sites build this repo:** `evident-app` (evident-app-ruby.vercel.app, **dev**
  database) and `evlore-web` (evlore-web.vercel.app, **prod** database). Merging to `main`
  updates both. Only publishable keys go in `SUPABASE_ANON_KEY`; the build refuses secret ones.
- **Invite links need approval** (2026-12-20, Isaac): with "Approve each guest" on, someone who
  joins by link asks like everyone else. Only people the host picks by name are already in.
- **Orgs can remove followers** (2026-12-20), and onboarding suggests verified orgs only.

- **Back office (2026-12-29, Isaac — Danzel's OK on this scope still to come; dev only,
  migration `20261229150000_staff_back_office`, not on `main`):** a `/staff` page on the
  website for staff listed in the `staff` table (admin or moderator, set in the SQL editor
  only). Report queue with the reported photo / post / event / profile beside each report;
  delete content; mark reviewed / actioned; **ban that an admin can lift** (no sign-in, no API,
  everything of theirs hidden from everyone, nothing deleted); a log of every staff action and
  every look at the queue. Run it on your computer with `npm run web:local` →
  http://localhost:3000/staff (needs `web/public/config.js` with the dev keys).

- **Fixing what organisers report (2026-12-30):** dev build + dev database first, then an
  Expo update to the `staging` branch that only dev builds open, then `npm run update:release`
  copies that exact update to organisers' apps. No new build for app-code fixes. Steps:
  `docs/fix-workflow.md`.

## Working together
- **Branches:** do new work on your own branch off `profiles` (e.g. `danzel/<feature>`),
  then merge it into `profiles`. Don't commit straight to `main`.
- **Database changes:** both of us share one dev database. Before writing a migration, say
  so, so two don't land with clashing changes. Name it with the current timestamp
  (`YYYYMMDDHHMMSS_name.sql`), run `npm run db:push-dev`, then `npm run db:types`, and commit
  both. Never edit a migration that's already on `main`.
- **Shared dev data:** `npm run test:dev` resets the test accounts' data, and a dev reset
  wipes everything. Warn the other person first.
- **Merging to `main`** applies migrations to prod immediately. Only with both of us agreeing.
- **Never** run Supabase CLI commands against prod, or change tables in the dashboard.
- **Every night after coding:** a security re-check (Supabase advisors + an audit of access
  rules for what changed) and an independent code review of the day's changes — not the
  same Claude grading its own work.

## Decisions (and why)

- **New look, on main since 2027-01-01 (Isaac):** red #CA3537 (main), cream #F7FEEE, a peach-to-yellow page
  fade (drawn by React Native itself), maroon #8E1F22 for delete / leave / remove, green kept for success; event
  cards solid soft yellow with a stronger shadow; Home's fanned card deck; Explore cards with the date on top and
  the title under the photo, plus a row per category on All. Headings in **Inter Tight** (Google Fonts, OFL:
  free for app and web; Butler and Caprasimo before). An opening video (assets/animations, expo-video: muted,
  can't be skipped, 8 s safety net). The website (/web, invite page) matches. All colours in src/theme/tokens.ts.
  expo-video needs a new build, so the version is **1.0.1**: updates from main only reach 1.0.1 builds. A fix
  for the 1.0.0 builds (TestFlight build 4) must be sent from a branch that still says 1.0.0 (e.g. `profiles`).
  Coolvetica and Cocogoose were tried: both need paid app (and web) licences.
- **Explore v2 (2026-12-15, Isaac — Danzel please confirm):** "For you" is rules-based,
  never AI, and every suggestion shows its reason. Categories instead of hashtags: a fixed
  list of 12, ticked automatically from the title / notes / place (all 12 shown, suggested
  ones highlighted, host can change, max 3), plus up to 3 of the host's own tags with
  existing tags suggested first so they don't split. The category chips are ordered per person
  (2026-12-18): most friends going first, then your most recent events' categories. Design: board 4 of the design canvas. Migration
  `20261215160000_explore_categories` (it also re-creates `get_suggested_orgs` with new
  columns — pull before touching Explore).
- **How to pay (2026-12-15):** replaces putting PayNow numbers in the questionnaire (which
  everyone sees before they're accepted). Optional on the event: an amount (public), plus
  details / a PayNow QR photo shown only to the host and guests confirmed going (also in the
  "You're in!" notification), and an "I've paid" tick the host sees in the Guests tab. No
  payment processing; PayNow integration stays scrapped. "For you" also skips events
  you're already invited to.
- **Light mode only** for the MVP. No dark variants or theme switching.
- **Design source:** the Claude Design deck "Gen Z Event Management Design" (Isaac has the
  link). Fonts Caprasimo (headings) + Figtree (body); sand / clay / sage palette.
- **Scope additions** (all noted in `CLAUDE.md`): friends + private profiles, the Planner
  map of your own events, Add to calendar, the clash warning and calendar Sync. Kept for
  **v2**: friends seeing when you're free (opt-in, busy blocks only, no titles) and live
  calendar feeds.
- **Photos:** stay in Supabase Storage for now. Move event photos to **Cloudflare R2** (no
  download fees) once download overage reaches ~$100–200/month. A storage clean-up job is
  on the pre-launch checklist.
- **Private event photos** (2026-12-16): album + memory photos ('event-media') are private
  files. The stored addresses didn't change (they're the photo's id); the app turns them
  into 1-hour signed links (`PhotoImage` / src/lib/signedUrls.ts). Who can open a file =
  who sees the photo in the app (`can_read_event_media`). Covers and profile photos stay
  public. Any new screen showing event photos must use `PhotoImage`, not expo-image directly.
- **Supabase free plan** (both projects): 1 GB storage, 5 GB downloads/month, a few auth
  emails an hour, pauses after a week idle, no backups. Raise the relevant limit when
  starting a feature that hits it; move to Pro before launch.
- **Crash reporting** (EAS Observe) is added when we move from Expo Go to development builds.
- **Expo:** the project is `@meanddanzel/evIDent` on expo.dev (org `meanddanzel`).
- **Links in notes** (2026-12-17): no separate group-chat field (built 12-16, removed 12-17).
  Hosts paste links (WhatsApp group, Google Form…) into the notes; the event page makes
  them tappable. Notes are visible to everyone who can see the event, so a group link in
  the notes of a public event is public. There's no guests-only text field (only online
  links and How to pay are guests-only).
- **Invite links in Explore search** (2026-12-17): pasting an invite link (or a bare
  12-character code) into the Explore search bar shows that invitation instead of search
  results; tapping it opens the invite screen (src/lib/events.ts inviteCodeInSearch).
- **Decisions of 2026-12-18 (Isaac):**
  - **Reports:** both of us can check the `reports` table (prod Supabase dashboard) and act:
    delete the content, ban the account (Auth → user → Ban), mark the report `actioned`.
    Check daily on alternate days; Apple expects action within 24 hours. An email alert per
    report comes once the custom email is set up.
  - **Private orgs:** orgs can be private too. Public org = followed at once; private org =
    follow requests it accepts or declines (one-way). Everyone can accept / decline.
  - **Private profiles:** friends / accepted followers see everything (full list, all events,
    activity). Others see only what they share. Public profiles: everyone signed in sees all.
  - **Verified orgs:** `users.verified_at`, set by us in the SQL editor after checking (e.g.
    an email from the CCA's official address). Only verified orgs are in "Orgs to follow";
    unverified orgs still work. `update public.users set verified_at = now() where username = '…';`
  - **Cover photos:** stay public (anyone with the exact link); no extra hint.
  - **Time zone:** event times show in Singapore time in the app and on the invite page,
    with "SGT" added when the phone/browser is in another zone. Pickers and the Planner
    calendar still use the phone's own time.
  - Home → Invites: the "paste an invite link" box is gone (Explore search does it).
- **Invite screen** (2026-12-18): the host and anyone already in (going, waitlist, asked,
  invited, declined) see where they stand and "View event", never "Join event"
  (get_invite_status).
- **Links in announcements** (2026-12-18): tappable, like notes.
- **"Post only" photos** (2026-12-18): photos added in Edit memory are only on your post.
  The memory page and Edit memory now tag them "Post only" and say they're not in the
  event's photos. Hosts add to the event's photos from the event page or "Add photos for
  all" (unchanged).
- **Thumbnails** (2026-12-16): new photos upload a 480px copy (`.t.jpg`) beside the full one
  (`.m.jpg`); grids use the copy. Photos from before have none and load full size.
- **"Please update"** (2026-12-16): `app_config.min_version`; apps older than it show only
  an update screen. Bump it in the SQL editor only when old apps would break, and bump
  app.json `version` with every store release. Store links: `EXPO_PUBLIC_IOS_STORE_URL` /
  `EXPO_PUBLIC_ANDROID_STORE_URL`.

## Quirks worth knowing
- **Don't run `npx expo lint`** — it installs ESLint into `package.json`.
- **Sign-in links on dev** (Google, email confirmation, password reset) return to the
  address in dev's Supabase **Site URL**, which is set to Isaac's laptop
  (`exp://<his-LAN-IP>:8081`). On another laptop, use email + password. The lasting fix is a
  development build with the `evlore://` scheme.
- **Expo Go "accounts need to match":** the Expo account in Expo Go must match the one the
  dev server runs under. Run the server from your own laptop, logged in as yourself.
- **Test accounts:** `<username>@example.com` / `TestPass123!` — e.g. `racheltan`,
  `meiling` (hosts Bishan track night), `devkumar`, `hallensemble`, `kopiclub`,
  `sundownrunners`, `arjunrao`.

- **A ban works through the block check.** `is_blocked_between(me, them)` also says yes when
  they're banned, so every place that hides blocked people hides banned ones. Anything new
  that shows people or their things must use it (or `can_view_event`) to stay covered. Signed-out
  paths (`get_invite_preview`) check `private.is_banned` themselves. The API refuses a banned
  person's requests through PostgREST's pre-request hook (`public.refuse_banned_requests`,
  set on the `authenticator` role). Their guest spots still count towards capacity.
- **Reports whose person and event are both gone** are skipped by the staff queue. Dev's 1,196
  such leftovers from old test runs were deleted on 2026-12-29 (Isaac's OK); the seed now
  removes test reports itself.

## Where things live
- `CLAUDE.md` — product scope, data model, styling rules (read first).
- `docs/dev-setup.md` — running the app on your own laptop.
- `docs/backlog.md` — deferred pieces, grouped by the feature that unlocks them.
- `docs/pre-launch-checklist.md` — everything to do before real users.
- `scripts/dev-seed/` — test data and the regression test (`npm run test:dev`).
