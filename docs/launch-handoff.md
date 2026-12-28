# Launch handoff (2026-12-28)

Isaac asked for these to be worked through in Claude Code. Read `docs/team-notes.md` and
`docs/pre-launch-checklist.md` first. Isaac has no coding background: explain each step in
plain words, say what he clicks and where, and stop before anything that changes **prod**
until he confirms (merging to `main` needs Danzel's OK too).

## In this order

1. **Merge `profiles` → `main`.** Check it is ready (typecheck, `npm run test:dev`, read the
   9 new migrations), list what could go wrong, then guide the merge. Prod needs `pg_cron`
   and `pg_net` allowed. Afterwards confirm the Edge Functions `sign-in-username` and
   `apple-revoke` exist on prod; if not, Isaac deploys them from the dashboard editor
   (Verify JWT off for `sign-in-username`) — never with the CLI against prod. Type the name
   BEFORE the first deploy: renaming later changes only the label, not the address (done
   2026-12-28: both live on prod). Then check an
   old public photo link no longer opens.
2. **Sign-up emails on prod.** Connect Resend (domain `mail.evlore.app`, sender
   `noreply@mail.evlore.app`) as custom SMTP in Supabase prod; raise the email rate limit.
   Fix the `_dmarc` record in Cloudflare: `rua=mailto:hello@yourdomain` → `hello@evlore.app`.
   In Resend, remove the duplicate `evlore.app` domain if it is still there, and its records.
3. **Apple keys.** Sign in with Apple key (.p8) and the APPLE_TEAM_ID / APPLE_KEY_ID /
   APPLE_PRIVATE_KEY secrets on dev and prod; Team ID in
   `web/public/.well-known/apple-app-site-association`; APNs push key in EAS credentials.
4. **iPad scope.** Recommend `ios.supportsTablet: false` unless there is a reason for iPad
   (iPad support means iPad screenshots and iPad review testing). Ask Isaac before changing.
5. **A TestFlight build.** Internal TestFlight now, pointed at **dev**, for Isaac, Danzel and
   a product-manager tester. The submission build comes after step 1, pointed at **prod**
   (EAS env vars: prod Supabase URL + anon key, `EXPO_PUBLIC_SUPPORT_EMAIL=support@evlore.app`,
   `EXPO_PUBLIC_INVITE_BASE_URL=https://evlore.app`, `GOOGLE_MAPS_ANDROID_KEY`).
   Create the App Store Connect app record for `com.evlore.app` if it doesn't exist.
6. **Reviewer demo account** on prod (`appreview`, `evloredemo`) and
   `scripts/review-account/review-data.sql`; log-in details in App Review Information.
7. **App Store Connect listing:** privacy answers (incl. push, crash reports), age rating,
   availability Singapore only, description, screenshots. Then submit.
8. **Publish the Google OAuth consent screen** (Google Cloud Console → OAuth consent screen →
   Publish app). In "Testing" mode only listed test users can sign in with Google. Check
   what Google asks for (app name, logo, privacy policy `https://evlore.app/privacy`,
   authorised domain `evlore.app`).
9. **Android closed test:** upload the same build to Play's closed track and invite the 12+
   testers Danzel collects (not yet on the checklist — add it).
