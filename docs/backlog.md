# Backlog — deferred pieces of built screens

Things left out of screens that already exist, grouped by the feature that
unlocks them. When starting that feature, pick these up too. Launch-only items
live in `pre-launch-checklist.md` instead.

## With post-event photos & videos (MVP #6)
- [ ] **Album** on the event page (11a host / 4c guest): grid, "+ Add photos",
      "N photos · anyone going can add"
- [ ] Feed item "**X added N photos to** <event>" (Home 6b)
- [ ] Unclear design piece: "+ Add photos" under **Where** in the event form (5b) —
      ask what it's for (venue photos?) before building
- [ ] Question photos in the questionnaire (the photo slot is a placeholder today)

## With notifications (push provider still an open decision)
- [ ] Real **Notifications** screen (9a) behind the Home bell (placeholder today)
- [ ] Tell the host about new RSVPs / answers; tell guests about **waitlist promotion**
- [ ] "**Remind**" pending guests (11a guest list)
- [ ] Notify invitees when they're invited to a private event

## With profiles (3b org / 3c personal) — built 2026-12-01
- [x] "followed" feed items link to the person's / org's profile
- [x] Host name on event pages links to their profile
- [x] "See all" on Home's Your events
- [x] Settings screen: change password, sign out, delete account, edit profile
- [ ] Individual ↔ org switch (locked after onboarding today) — decide if needed
- [ ] Notification preferences in Settings (with notifications)
- [ ] In-app review screen for reports (today: Supabase dashboard → `reports` table)

## With Explore (8a)
- [ ] "**Suggested to invite**" in the host's guest list (11a)
- [ ] Following orgs/people from outside onboarding

## Event page & hosting
- [ ] **Add to calendar** (4c/4e/11a) — CLAUDE.md lists calendar sync as out of scope;
      decide whether a one-off "add this event" counts
- [ ] **Reset invite link** (new invite code) — forwarded links can't be revoked today
- [x] ~~Payments section~~ — PayNow scrapped; "How to pay" (confirmed guests only, "I've paid" tick) added 2026-12-15
- [ ] Payment QR files aren't deleted from Storage when the host removes/changes the QR or deletes the event
- [ ] Raising capacity doesn't auto-promote the waitlist yet

## Before opening to countries beyond Singapore (decided 2026-12-29)
Launch is App Store / Play availability **Singapore only**. Overseas guests can already reply
through invite links on evlore.app/web, and TestFlight works abroad.
- [ ] **Per-event time zone**: each event keeps the zone it happens in (picked from the place,
      or the host's phone), shown in that zone with its label; today everything is
      Singapore time with "SGT" (decided 2026-12-18). Touches the event form, event page,
      Planner, calendar export, reminders, RSVP-by and the website.
- [ ] Then non-EU countries (e.g. Malaysia, Australia, US): check the Privacy Policy still fits.
- [ ] Then UK and EU: GDPR / UK GDPR sections in the Privacy Policy (lawyer check) and the EU
      "trader" details (public address and phone) on the store listing.
