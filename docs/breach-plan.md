# Data breach plan

For Isaac and Danzel. Read it once now, and open it the moment something looks wrong.
Last updated 2026-12-29.

**What we promised** (Privacy Policy, section 9): if a breach is likely to harm people, or
affects 500 or more people, we tell the PDPC within **3 days of confirming it**, and tell the
people affected as soon as we can. Singapore's PDPA also expects us to decide whether it's a
breach quickly: within **30 days** at the very most, and much sooner in practice.

## What counts as a breach

Someone saw, copied, changed or deleted personal data they shouldn't have, or we lost it. For
example:

- Someone signs in to one of our accounts (Supabase, GitHub, Expo, Vercel, Cloudflare, Apple,
  Google, Resend).
- A secret key leaks (the Supabase secret key, the Apple .p8 key, the Resend key), for example
  pasted into a chat or a public place, or committed to git.
- A bug lets people see what they shouldn't: someone else's private event, guest list,
  answers, payment QR or photos.
- A report from a user or a stranger says "I can see other people's data".
- Data is deleted by mistake and can't be restored.

When in doubt, treat it as one and follow the steps. It costs little to stand down later.

## Who does what

| Role | Person | Backup |
|---|---|---|
| Leads, makes the calls, contacts the PDPC | Isaac (data contact in the Privacy Policy) | Danzel |
| Locks things down, fixes the cause | whoever is at a laptop first | the other |

Phone each other straight away, even at night. Don't just message.

## Hour 1: stop it getting worse

Do only what applies. Write down what you do and when (see "The log" below).

1. **Write down the time you first noticed**, and how. The 3-day clock is counted from when we
   confirm it, so the times matter.
2. **Leaked key or account taken over:**
   - Change that account's password and sign out all of its other sessions.
   - Check that two-factor is still on and is still ours.
   - **Supabase secret key / service_role:** Evlore.app → Project Settings → API Keys →
     create a new secret key, then delete the old one. The app and website only use the
     publishable key, so they keep working. Update the Edge Function secrets if needed.
   - **Apple .p8 key:** developer.apple.com → Keys → revoke it, make a new one, update the
     three APPLE_ secrets in Supabase (dev and prod).
   - **Resend key:** Resend → API Keys → delete it, make a new one, paste it into Supabase →
     Authentication → SMTP.
   - **GitHub / Expo / Vercel tokens:** delete every token in that account's settings and
     make new ones only where needed.
3. **A bug is showing data it shouldn't:**
   - If it's on the website, roll back: Vercel → evlore-web → Deployments → the last good
     one → Promote / Instant Rollback.
   - If it's the database rules, fix them with a new migration (dev first, then merge).
     If it's bad and the fix will take hours, consider taking the app offline by switching off
     the **Data API** (Supabase → Evlore.app → Project Settings → Data API). The app and website
     stop working for everyone until it's switched back on, so it's Isaac's call. (Paid
     projects can't simply be paused.)
4. **Someone may be signed in as users:** Supabase → Authentication → Users → the account →
   sign out / delete their sessions. For many accounts, ask Supabase support to revoke all
   sessions.
5. **Keep the evidence.** Don't delete logs, rows or files the attacker touched. Save copies of
   Supabase logs (Logs → API Gateway / Auth / Postgres → download) right away. They only go
   back a few days.

## Day 1: work out what happened

Answer these, in the log:

- What data was involved? Names, usernames, emails, photos, event details, questionnaire
  answers, payment details or QR codes, passwords (we never store them in plain text, but a
  leaked session counts).
- How many people? Count them with a query in the SQL editor if possible.
- When did it start, and when did it stop?
- Who did it, if known, and how did they get in?
- Is it fully stopped?

## Decide: do we have to tell the PDPC?

We **must** tell the PDPC if **either** is true:

- **It's likely to cause significant harm** to the people affected. Examples: their
  account was taken over; payment details, PayNow QR codes or private photos got out;
  private questionnaire answers (health, allergies, ID numbers) got out; or the data could be
  used for scams or harassment.
- **It affects 500 or more people.**

If we decide it is notifiable, tell the PDPC **within 3 calendar days**. If neither is true,
write down why we decided that, and keep it.

## Telling the PDPC

- Use the PDPC's online data breach form (search "PDPC data breach notification", on
  pdpc.gov.sg).
- Have ready: what happened, when, what data and how many people, what we've done to stop it
  and fix it, how we're telling people, and Isaac's contact details.
- Send what we know within 3 days, even if it's incomplete. We can add more later.

## Telling the people affected

Do this as soon as we can, at the same time as the PDPC or straight after, unless the PDPC
tells us to wait.

- **How:** email from support@evlore.app (Resend, or our inboxes for a few people). If it's
  many people, also post a short notice on evlore.app.
- **Say plainly:** what happened, what of theirs was involved, what we've done, what they
  should do (for example change their password, or watch for scam messages), and how to
  contact us (support@evlore.app).
- Don't guess or play it down. If we don't know something yet, say so.

## Afterwards

- Fix the cause properly, add a check to `npm run test:dev` so it can't come back, and merge.
- Write a short note in `docs/team-notes.md`: what happened, why, what we changed.
- Update this plan with whatever was missing.

## The log

Keep one running note (a shared doc is fine) with the time of each event, what we found and
what we did. Start it at step 1. The PDPC may ask for it.

## Contacts and links

- PDPC: pdpc.gov.sg (data breach notification form and guides)
- Supabase support: supabase.com/dashboard/support (Pro plan, so we get email support)
- Our inboxes: support@evlore.app and hello@evlore.app (forwarded by Cloudflare)
- Where things are: `docs/team-notes.md`, `docs/pre-launch-checklist.md`
