# Evlore — CLAUDE.md

Read this file at the start of every session. It reflects locked product and
technical decisions — do not deviate from scope without asking first.

**Two people build Evlore** (renamed from Evident on 2026-12-11; code, project and
database names still say evident/evIDent and stay that way). Also read `docs/team-notes.md` (current state, working
agreements, past decisions and quirks) and, for a fresh laptop, `docs/dev-setup.md`.

## Product

Community-organiser event platform. Primary users for GO-TO-MARKET are
university CCA, dorm, and orientation-group organisers in Singapore — this
determines acquisition/marketing priority only.

This is NOT a feature restriction. Any user (individual or org account) can
create, host, and manage their own events with full autonomy — event
creation is never gated to org accounts. Individuals are simply not the
primary group being recruited first; once onboarded (typically via an org
they follow or attend events with), they have identical event-hosting
capability to an org account.

Core hook: replace the WhatsApp + Google Forms + PayNow-screenshot patchwork
organisers currently use to run recurring events. The memory/photo timeline
is a retention feature, not the acquisition pitch — do not lead product
copy or onboarding with it.

## MVP scope — build ONLY these features

1. Org profile & event management
2. Event creation
3. RSVP management
4. ~~PayNow integration~~ — scrapped on 2026-12-15 (Isaac). The old events.paynow_*
   columns were dropped (2026-12-15); don't build payment processing. Instead (2026-12-15): an optional
   **How to pay** — the amount (events.cost, public) plus details / a PayNow QR photo that
   only the host and guests CONFIRMED going see (event_payments), and an "I've paid" tick
   (rsvps.paid_at). Nothing is paid or checked through Evlore.
5. Announcements-only event page — no comment thread, no in-app chat
6. Post-event photo/video upload → auto-sync to uploader's profile
7. Profile memory timeline
8. Org public event history

Brought in on 2026-12-14 (both founders): **Explore tab** — search people, orgs and
public events, "On this week" (public events in the next 7 days) and orgs to follow.
Public, published events only; no map or geographic discovery (src/lib/explore.ts,
get_suggested_orgs).
Extended on 2026-12-15 (Isaac; Danzel to confirm): filter chips (This weekend, Free and
12 fixed **categories**), a rules-based **"For you"** row that always says why (friends
going, hosts you follow, categories of events you went to — get_explore_events; NOT AI),
"On this week" as a carousel split by day, and orgs to follow with a reason. Categories
are ticked automatically from words in the title / notes / place (fixed word lists in
src/lib/categories.ts, no AI); the host can change them (max 3) and add up to 3 tags of
their own (existing tags suggested first). Tapping a category/tag on an event opens
Explore filtered by it. Chip order is personal (2026-12-18): categories with the most friends going to
upcoming public events first, then those of your most recent events (get_category_order).

## Explicitly out of scope — do not add even if it seems natural

- In-app chat / comments on events (deferred, should-have for a later
  version)
- Island map / geographic discovery (the Planner map of YOUR events is in, 2026-12-02;
  discovering others' events on a map is not)
- Followers-only event visibility ('followers' is reserved — see Data model).
  (Friend requests + private profiles WERE brought into scope on 2026-12-02.)
- Ticketing or payment processing beyond PayNow request links
- Any platform take-rate logic
- A full web app. (Brought in on 2026-12-18, Isaac: a LIMITED website at `/web` on the
  Vercel site, `web/public/web.html` + `web/public/web/` — a bridge for invitees without
  the app: sign in (email or username + password, or Google), sign up, onboarding (name +
  unique username), your open invites and events you're going to, join by invite link, reply
  (going / not going / ask to join) INCLUDING the questionnaire, and for confirmed guests the
  online link and How to pay. Nothing else — no memories, photos, profiles, Explore,
  hosting or announcements; every page points to the app. Vanilla JS, no build step,
  supabase-js vendored in `web/public/vendor/`; all user text via textContent. Plus the staff-only
  back office at `/staff` (2026-12-29, see staff in the data model); run both locally with
  `npm run web:local`.)
- Analytics dashboard for organisers
- AI-generated event suggestions or photo curation (the rules-based "For you" and
  word-list categories above are not AI and are in scope)
- Third-party calendar sync. (Brought in on 2026-12-02: "Add to calendar" — the phone's
  own add-event sheet, a one-off copy — and an on-device clash warning before "I'm
  going"; plus a Planner "Sync" button that copies hosting/going events one way into
  an "Evlore" calendar on the phone (adds, updates, removes; event↔phone mapping kept
  on the phone). src/lib/calendar.ts, nothing uploaded. Planned for v2: friends see when
  you're free — opt-in, busy blocks only, no titles — and live calendar feeds.)

## Stack

- **Framework:** React Native + Expo, TypeScript
- **Backend / data layer:** Supabase (Postgres, Auth, Storage)
- **Distribution during build:** Expo Go / EAS internal distribution for
  tester previews — not App Store/Play Store submission yet
- **Dev environment:** Physical device via Expo Go only — no Xcode/Android
  Studio simulators set up. Preview and test on-device throughout build.
- **Deep linking:** Universal Links / App Links for already-installed users;
  web fallback landing page for not-yet-installed users (deferred deep
  linking via Branch.io only if reliability becomes a real problem
  post-launch — not needed for MVP)

## Data model

```
users
  id, email, name, avatar_url, account_type ('individual' | 'org'), created_at,
  username (unique, lowercase), bio (≤120), city, has_password, onboarded_at,
  last_seen_friends_at, last_seen_invites_at,  -- Home badge watermarks (private)
  instagram, linkedin,  -- optional social links: handle / full linkedin.com URL (checked);
               --   icons on the profile, readable like bio
  is_private   -- private profile (people AND orgs, 2026-12-18): friends / accepted followers
               --   see everything; others see only shared friends/events
               --   (private.sees_all(me, owner); get_profile returns sees_all)
  terms_accepted_at  -- ticked "I'm 13+ and agree to the Terms and Privacy Policy" in onboarding
               --   step 1 (app + website). Server sets the time once; onboarding can't finish
               --   without it (guard_user_update). Null for accounts made before 2026-12-21.
  verified_at  -- verified org: set by us in the SQL editor only (never via the API).
               --   Only verified orgs appear in "Orgs to follow"; the app shows a tick.
  -- avatar_url = profile photo. Storage bucket 'avatars' at <user_id>/avatar.jpg
  --   (512px JPEG)
  -- rows hidden between blocked pairs (users select policy)
  -- column grants: others can read only id, name, username, avatar_url, bio, city,
  --   account_type, created_at, onboarded_at, is_private, instagram, linkedin, verified_at. Own full row (email, has_password)
  --   via RPC get_my_profile(). Users may update only name, username, avatar_url,
  --   bio, city, account_type, has_password, onboarded_at, is_private, instagram, linkedin;
  --   account_type and onboarded_at are locked after onboarding (trigger guard_user_update).
  --   New columns must be added to these grants explicitly.

follows
  id, target_id (→users), follower_id (→users),
  status ('pending' | 'accepted' | 'rejected'), created_at, decided_at
  -- people are FRIENDS (request → accept, like LinkedIn); orgs are FOLLOWED: a public org
  --   at once, a PRIVATE org by request it accepts/declines (one-way — accepting adds no
  --   mirror row). An org going public accepts its waiting requests (private.org_went_public).
  --   Request = 'pending' row; accepting adds the mirror row, so a friendship is two
  --   'accepted' rows ("people I follow" queries must filter status = 'accepted').
  --   Declining deletes the request (asker sees "Add friend" again; 'rejected'
  --   is unused). Removing either side
  --   removes both. Asking someone who asked you accepts theirs. Rules live in
  --   triggers (private.before_follow / after_follow_*); writes only via RPCs
  --   follow_user, unfollow_user, respond_to_request, remove_follower (orgs only: × in their
  --   own followers list); rows readable by the two parties.
  --   private.relation(me, other) → 'me'|'friends'|'following'|'requested'|'incoming'|'none'
  -- profiles: get_profile(user), get_profile_events(user, 'upcoming'|'past')
  --   (hosted + going; private profiles show non-friends only shared events),
  --   past rows carry 'went' {count, faces}: faces = everyone if you went, else
  --   your friends/follows + the host (private.event_went),
  --   get_followers(user) (private: full list for friends / accepted followers, else
  --   mutual only). Requests appear at the
  --   top of get_home_feed (verb 'request').

blocks                     -- either side blocking hides both from each other
  blocker_id (→users), blocked_id (→users), created_at
  -- enforced via public.is_blocked_between(a, b) (answers only for the caller's
  --   own pairs) in can_view_event, follows/invites insert, feed, invites,
  --   participants, profiles, followers. Blocking removes follows both ways and
  --   the blocked person's RSVPs/invites on the blocker's events (waitlist promoted)

reports                    -- insert-only for users; reviewed in the dashboard
  id, reporter_id, target_user_id | target_event_id, reason, details,
  status ('open' | 'reviewed' | 'actioned'), created_at   -- max 20/day/person
  target_photo  -- one photo's url (album: + event; on a memory post: + person and event).
  -- "Report post" (someone's memory) = target_user_id + target_event_id.
  -- Deleted after 1 year by a nightly pg_cron job ('delete-old-reports'; Privacy Policy promise).
  --   'delete-old-login-attempts' clears login_attempts older than a day.

staff                      -- back office (2026-12-29, dev only; Danzel's OK pending)
  user_id (pk →users), role ('admin' | 'moderator'), created_at
  -- set by us in the SQL editor only. No API access to staff, bans or staff_log: the /staff
  --   page (web/public/staff.html + staff/, like /web) uses staff_* RPCs, which check the role
  --   (private.require_staff) and log. Moderators: staff_get_reports (queue + reported
  --   content), staff_delete_content (photo / post / profile; event = admins), staff_set_report_status,
  --   staff_get_bans; staff_act_on_report(report, delete, clear_profile, ban, reason) applies any
  --   ticked mix at once (all or nothing; ban = admins). Admins also: staff_ban / staff_unban, staff_find_user, staff_get_log, staff_list.
  --   my_staff_role() lets the page in. Staff may sign photo files of reported events only
  --   (private.staff_may_see_file in can_read_event_media).
bans                       -- undoable: user_id, reason, banned_by, banned_at, lifted_at, lifted_by
  -- one in force per person (lifted_at null). While banned: Auth ban (no sign-in), sessions
  --   ended, the API refuses them (public.refuse_banned_requests = PostgREST db-pre-request),
  --   and is_blocked_between counts them as blocked for everyone, so their profile, events,
  --   photos and posts are hidden. Nothing is deleted; staff_unban restores it all.
staff_log                  -- every staff action and look at the queue: staff_id, action,
  target_user_id, target_event_id, report_id, details (jsonb), created_at   -- never edited

-- export_my_data(): Settings → "Download my data" — the caller's own data as JSON (others by
--   name/username only); the app adds 7-day links for their own photos (src/lib/exportData.ts).
-- delete_my_account(): deletes the caller's auth user → cascades everything;
--   the app removes their Storage files first (SQL can't delete storage objects)
--   Also used by "Not you? Sign out" during onboarding (StartOverButton, 2026-12-31): an account
--   that hasn't finished onboarding is deleted on sign-out, so the next sign-in starts fresh.
--   Apple-linked accounts confirm with Apple first; Edge Function `apple-revoke` swaps that
--   code and revokes Evlore's access (App Store 5.1.1(v); secrets APPLE_TEAM_ID, APPLE_KEY_ID,
--   APPLE_PRIVATE_KEY; deploy like sign-in-username, dev only by CLI). If it fails, deletion
--   still goes ahead (reported to Observe).
-- App Store reviewer: accounts appreview + evloredemo; their private sample events come from
--   scripts/review-account/review-data.sql (run in the prod SQL editor; only touches them).
-- Universal links: web/public/.well-known/apple-app-site-association (Team ID + /invite/*).

events
  id, host_id (→users), title, description, date_time, location,
  cover_image, capacity, visibility ('public' | 'followers' | 'private'),
  external_chat_link, created_at,
  ends_at, rsvp_by, map_link, status ('draft' | 'published'),
  allow_guest_invites, invite_code (unique), updated_at, approve_guests,
  categories (text[] of the 12 keys, ≤ 3), tags (text[], host's own, lowercase ≤ 24 chars, ≤ 3),
  cost (numeric, public amount; null / 0 = no amount. "Free" in Explore = no amount AND no
  event_payments row)
  -- categories/tags: public events only (the app saves [] for private). Suggested from the
  --   title/notes/place by src/lib/categories.ts; checks on the table enforce the limits.
  --   Explore reads them via get_explore_events(from, to, categories, tag, free, order),
  --   tag suggestions via get_popular_tags(prefix).
  -- invite_code is NOT readable directly: column grants on events list every other
  --   column (new events columns must be added to that grant, and never select '*'
  --   from events). Read it via get_invite_code(event) — host, or guests allowed to
  --   invite. Hosts can reset it: reset_invite_code(event).
  -- raising capacity moves the waitlist up (approve_guests off); with approval on they
  --   stay waitlisted and the host lets them in (let_in_from_waitlist)
  -- MVP uses 'public' and 'private' only; 'followers' reserved for v2
  -- location_type 'place' | 'online': a place needs a location to publish; "TBC"/"TBA"
  --   typed as the place = not known yet (isPlaceTbc: no pin, host reminders). Online
  --   stores location = 'Online'. Online links live
  --   in event_links (readable by host + confirmed guests only). location_updated_at is
  --   set when a published event's place changes ("Updated" for guests).
  -- location_lat / location_lng: exact spot (both or neither), found by the phone's
  --   geocoder from `location` in the event form (draggable pin; src/components/
  --   event-form/LocationPicker.tsx). Used by the Planner map and Directions.
  -- description = "Additional notes"; capacity null = unlimited
  -- saved via RPC save_event(p_event, p_questions) in one transaction
  -- cover photos: Storage bucket 'event-covers' at <user_id>/<ts>.m.jpg (1600px JPEG)
  -- thumbnails (since 2026-12-16): covers, album and memory photos are saved as <name>.m.jpg
  --   with a 480px copy <name>.t.jpg beside it (uploaded first). Grids show thumbOf(url)
  --   (src/lib/images.ts); older <name>.jpg files have no copy and show full size. Deleting a
  --   photo deletes both (withThumbPath).

event_invites              -- who can see/join a private event
  id, event_id (→events), invitee_id (→users), invited_by (→users), created_at,
  via_link (joined with an invite link; invited_by = whoever's link it was)
  -- who may insert (can_invite_to_event): host; guests CONFIRMED going (not just invited
  --   or waitlisted) of PUBLIC events, and of PRIVATE events with allow_guest_invites
  -- invite links: join_event_by_code(code); public preview: get_invite_preview(code)
  --   (title, host, when, where, cover, invited_by_name — never guests or media)
  --   get_invite_status(code) (signed in): hosting | going | waitlist | requested | refused |
  --   declined | invited | none, plus action accept | ask | join — the invite screen shows
  --   Accept / Decline, Ask to join or Join (then the event page sends the reply, handed over in
  --   memory by src/lib/pendingReply.ts — never in the link, so a link can't RSVP anyone),
  --   or "View event" once you're further in.
  -- PERSONAL LINKS (WhatsApp invite rules, 2026-12-31, Isaac): the host's link is
  --   events.invite_code; each guest who may invite gets their own in table invite_links
  --   (code, event_id, owner_id; RPCs only, no API access) via get_invite_code, so we know who
  --   shared it (private.resolve_invite). A guest's link only works while they may invite.
  --   reset_invite_code: host = the event's link, guest = their own.
  --   Straight in (Accept / Decline): the host's link, or picked by the host by name.
  -- ADD TO A PAST EVENT (2027-01-01): once it has ended, the host or anyone who went adds people
  --   (add_to_past_event → 'added_to_past_event' notification); they answer "Did you go?" on the
  --   event page (get_past_invite, answer_past_event): yes = going (went), no = invite removed.
  --   People the host declined/removed: only the host can add them.
  --   A guest's link / invite: private events ALWAYS ask to join ("Approve each guest" is hidden
  --   for private events and saved as on); public events ask when approve_guests, else Join.

app_config                 -- one row: min_version ("Please update" screen, src/lib/appVersion.ts)
  -- readable by everyone, writable by nobody through the API; raise it in the SQL editor
  --   only when old apps would break.

event_payments             -- How to pay (optional): only the host + guests confirmed going read it
  event_id (pk →events), details (≤ 300), qr_path, updated_at
  -- saved by save_event (p_event.payment = {details, qr_path} | null). qr_path is in the
  --   PRIVATE Storage bucket 'event-payments' at <host_id>/<event_id>-<ts>.jpg; the file is
  --   readable by whoever can read the row (signed URLs, never public links).

rsvps
  id, event_id (→events), user_id (→users),
  paid_at ("I've paid": mark_paid(event, paid) by a guest going; set_guest_paid(event,
  user, paid) by the host),
  -- Host changes their mind (2027-01-01): let_back_in(event, user) for a declined / removed person,
  --   or inviting them by name clears it (never a link). Going is final once an event has ended.
  --   Nobody moves up the waitlist while it's at/over the limit or ended (trigger guard_promotion);
  --   moving up always sends "You're in!" (after_off_waitlist).
  removed_at (host's "Remove" on a going/waitlisted guest until the event ends: remove_guest(event,
  user) → 'refused' + removed_at, invite deleted, album photos go, waitlist moves up,
  'removed_from_event' notification; they see my_status / invite status 'removed', can't rejoin),
  status ('yes' | 'no' | 'requested' | 'refused'; 'maybe' is refused by a check since
  2026-12-14), waitlist_position, created_at, updated_at
  -- host approval (events.approve_guests, on by default; "Approve each guest" in the form):
  --   "Ask to join" / the questionnaire makes a 'requested' row (no spot, answers kept).
  --   People the host picked by name, or who came with the host's link, skip it; guests'
  --   invites follow the personal-link rules above (private.needs_approval). The host answers
  --   with respond_to_join_request: accept → going (waitlist if full), decline → 'refused'
  --   (can't ask again). Requests close at RSVP-by / start; unanswered ones read like a
  --   decline ("Your request for X wasn't accepted this time"). Turning approval off lets
  --   everyone waiting in. Notifications: join_requests (host), request_accepted/declined.
  -- written ONLY via RPC set_rsvp(event, status|null): visibility, RSVP-by,
  --   start time, capacity → waitlist (waitlist_position), auto-promotion.
  --   Guests can't insert/update/delete directly; hosts may update/delete.
  -- events WITH a questionnaire: "Accept"/"I'm going" only opens the questions;
  --   you become going via rsvp_with_answers(event, answers), which requires
  --   every question answered and RSVPs + saves answers in one transaction.
  --   set_rsvp refuses 'yes' for such events. Shared rules: private.apply_rsvp.
  -- editing answers later: save_rsvp_answers(event, answers)
  -- other people's RSVPs are never readable directly; counts/feeds come from
  --   get_event_social, get_my_going, get_my_invites, get_home_feed
  --   (feed "is going to" = PUBLIC events only until a privacy setting exists)
  -- Planner tab (design 7a): Calendar + Map (your events, one date at a time — not discovery):
  --   get_planner(from, to) → your events with status hosting | going | waitlist | invited
  -- full participant list: get_event_participants(event) — for confirmed
  --   going guests (not waitlisted), the host, and anyone invited (before they reply,
  --   since 2026-12-15); everyone else gets []

media
  id, event_id (→events), uploader_id (→users),
  type ('photo' | 'video'), url, thumbnail_url, created_at
  -- PRIVATE FILES (2026-12-16): bucket 'event-media' is private. url keeps its
  --   ".../object/public/event-media/<path>" form as the photo's id; the app shows it via a
  --   1-hour signed link (components/PhotoImage, src/lib/signedUrls.ts). Storage read rule:
  --   public.can_read_event_media(name) = uploader, or anyone who sees the album photo
  --   (media rules) / the memory post (profile_events, not hidden). Never show event photos
  --   with expo-image directly. Covers and avatars stay public buckets.
  -- the event's shared album (event page "Photos"; src/lib/media.ts): added by the
  --   host + guests confirmed going, any time; url must be in the
  --   uploader's own folder of Storage bucket 'event-media'; max 100/person/event.
  --   Readable with the event (minus blocked uploaders). Removed by the uploader or
  --   the host. Shows on attendees' Archive posts by default (memories).
  -- reviewed_at: guests' photos go live at once but start unreviewed; the host gets a
  --   'photos' item at the top of the Home feed (+ a notifications row 'photos_added'
  --   for push later) and reviews them on the event page: Keep (keep_event_photos)
  --   or Delete. The host's own uploads are reviewed automatically (trigger).

memories                   -- "Edit memory" (··· on your own Archive posts, hosted or went)
  user_id, event_id, hidden, deleted, photos (text[] of chosen URLs in order;
  null = default), updated_at
  -- deleted ("Delete from my archive" / host Delete once started, via
  --   delete_from_archive; undone from Settings → Your events via restore_to_archive,
  --   which lists everything you hosted/went to: get_my_all_events): gone from YOUR profile, Archive and counts; the event,
  --   album, others' memories and your own photos stay (so a restore is complete). Events can't be deleted for everyone once started.
  --   Once started, a published event's start is locked and it can't go back to draft
  --   (trigger lock_started_event); its end time can still change.
  -- photos per person per event: album + post-only ≤ 50 (my_event_photo_count);
  --   a post shows ≤ 20 (save_memory). Choices order (private.memory_choices): the cover,
  --   then your own photos newest first, then others' newest first; a post never edited
  --   shows the first 20; new uploads past 20 wait unticked in Edit memory.
  --   Leaving an event deletes your album photos (trigger).
  -- hidden: others don't see the post or count it; the owner sees it tagged.
  -- writes only via save_memory(event, hidden, photos); popup data via get_memory(event)
  -- choices = cover + your memory_photos + shared album (private.memory_choices)

memory_photos              -- your OWN photos of an event: only on your post, never the
  id, user_id, event_id, url, created_at   -- shared album.
  -- removed via delete_memory_photo(event, url) (app deletes the file)
  -- added via add_memory_photo(event, url) after uploading to Storage bucket
  --   'event-media' at <user_id>/<event_id>-<ts>-<n>.jpg (1600px JPEG)

announcements              -- host updates on the event page (src/lib/announcements.ts)
  id, event_id (→events), posted_by (→users), content, created_at
  -- readable by anyone who can see the event; only the host posts/deletes.
  --   content 1–1000 chars (check), ≤ 50 per event (trigger); only content is updatable.
  --   Posting notifies guests confirmed going ('announcement' notifications).

notifications
  id, user_id (→users), type, related_event_id, read (boolean), created_at
  announcement_id (→announcements, cascade)
  -- written by triggers / definer functions only: 'photos_added' (one unread row per
  --   hosted event while guest photos await review), 'announcement' (a host's update),
  --   'join_requests' (one unread row per hosted event while requests wait),
  --   'request_accepted' / 'request_declined', 'invite_accepted' (to the host when an invitee
  --   gets a spot; actor_id = who), 'reminder' (host's Remind button for
  --   invitees who haven't replied: remind_pending = Remind all, remind_guest = one person; no limit, one unread per person). Shown on the
  --   Notifications screen (bell on Home, dot when unread; src/lib/notifications.ts).
  --   Users may only update `read`. Every new row is also sent as a push (below).

push_tokens                -- Expo push tokens, one per device (no API access; RPCs only)
  token (pk, 'ExponentPushToken[…]'), user_id, platform, created_at, updated_at
  -- register_push_token / unregister_push_token (src/lib/push.ts: asks once after
  --   onboarding, re-saves each launch, removed on sign-out / Settings switch off).
  --   Trigger notifications_send_push → private.push_body (same words as the bell
  --   screen) → pg_net POST to exp.host. Tap opens the event. Unused 60 days → dropped
  --   ('clean-push-tokens' cron). Our own builds only — not Expo Go.

seen_items                 -- Home badges: items viewed since the watermark (own rows only)
  user_id (→users), kind ('friends' | 'invites'), item_key, seen_at
  -- unseen = newer than users.last_seen_<kind>_at AND not here; when all are
  --   seen the app moves the watermark to the newest item and clears the rows

event_questions            -- RSVP questionnaire (host-defined)
  id, event_id (→events), position, text,
  type ('short' | 'mc' | 'check'), image_url, important, created_at
  -- important: host wants answers flagged ("Needs attention") on the host-only
  --   Responses screen (/events/[id]/responses: summary, by guest, text/CSV export;
  --   logic in src/lib/responses.ts — "nil/none/N/A" answers don't flag)

event_question_options
  id, question_id (→event_questions), position, label

rsvp_answers               -- one row per answer; checkbox = one row per ticked option
  id, rsvp_id (→rsvps), question_id (→event_questions),
  option_id (→event_question_options, null for short text), text_answer, created_at
```

## Database

Two Supabase projects (both free tier):
- **evident-dev** — used by Expo Go and the CLI. Safe to break or reset.
- **Evlore.app (prod; was "evident", renamed 2026-12-28 — label only, ref unchanged)** — the project connected to the GitHub integration.
  Only changes merged into `main` reach it; never run CLI commands
  against prod.

Workflow for a schema change:
1. Write a new file in `supabase/migrations/`.
2. `npm run db:push-dev` → test on the phone against dev.
3. `npm run db:types` → commit the regenerated types with the migration.
4. PR → merge to `main` → GitHub integration applies it to prod.

One-time CLI setup: `npx supabase login`, then
`npm run db:link-dev -- <dev-project-ref>`.

- Schema lives in `supabase/migrations/` as SQL files. Never create or alter
  tables in the Supabase dashboard — write a new migration instead.
- Every table has row-level security. The app uses only the anon key
  (`.env.local`, see `.env.example`); the service_role key never ships.
- After each migration is applied to dev, regenerate types with `npm run db:types`.
- Supabase client: `src/lib/supabase.ts`.
- Test data (dev only): `npm run db:seed-dev` creates 7 fake accounts
  (`<username>@example.com` / `TestPass123!`) with events, RSVPs, follows and
  invites to the real account; `npm run db:unseed-dev` removes them all.
  Scripts in `scripts/dev-seed/`. Never run against prod.
- Regression test (dev only): `npm run test:dev` signs in as each fake account
  and exercises privacy, private events/invites, questionnaire RSVPs,
  capacity/waitlist, deadlines, editing, feed, badges, guest invites, host
  responses and storage through the real API (~400 checks). Resets the fake data before and after; refuses to run unless
  `.env.local` points at the linked dev project. Run it after any migration.
- Scale test (dev only): `npm run test:scale-dev` makes ~1,000 people, 800 events and 12,000
  RSVPs inside ONE transaction, times the main RPCs as one of them, then raises an error with
  the results so everything is rolled back (scripts/dev-seed/scale-test.sql). The CLI query
  limit is ~2 minutes, so keep it about this size. Watch for per-row function calls on
  guest lists (fixed 2026-12-29: friends are worked out once in get_explore_events and
  get_my_going).
- Storage clean-up: `public.storage_orphans(min_age)` (service role only) lists files in our
  four buckets that no row points to; Edge Function `clean-storage` (service role only)
  reports them, and deletes them only when called with {"delete": true}. Not scheduled yet:
  run it by hand after checking the report.

## Styling conventions

- All colors, spacing, and typography defined as design tokens in `/theme`
- No hardcoded hex values or magic numbers in screen components
- Shared components (Button, Card, Input, etc.) live in `/components` —
  screens compose these, never define their own inline button/card styles

## Authentication

Supabase Auth. Three methods supported, all writing to the same `users`
table:
- **Google OAuth** — primary, one-tap
- **Apple Sign-In** — required alongside Google for App Store approval
- **Email/password** — fallback for users who don't want to link an
  OAuth account. MVP scope: standard signup + login + Supabase-triggered
  password reset email. Do NOT build custom email verification-on-signup
  or custom password-reset UI beyond Supabase defaults — out of scope
  for MVP, not worth the build cost here.

Username sign-in (2026-12-18): the log-in field takes an email OR a username (no "@" in
it = username), in the app and on the website. Supabase Auth only knows emails, so the
Edge Function `supabase/functions/sign-in-username` (service role, server side) finds the
email and signs in, returning only the session — never the email. Same error for a wrong
password and an unknown username; 10 wrong passwords per username / 300 per IP (campuses share
one) in 15 minutes (table `login_attempts`, no API access). If Auth is busy or down it says so
and counts nothing. Deploy changes with
`npx supabase functions deploy sign-in-username --project-ref <dev-ref> --no-verify-jwt --use-api`
(dev only — never CLI against prod).

Account linking: if a user signs up via email/password and later logs in
via Google/Apple using the same email, MERGE into a single account/user
row rather than creating a duplicate. Same identity, multiple auth methods.

## Decided
- Push notifications: **Expo Push** (decided 2026-12-15, built 2026-12-21 — see push_tokens).
  iOS needs the APNs push key in EAS credentials; Android needs FCM (not set up yet).

## Open items not yet resolved (do not assume — ask)

- (none right now)

Resolved: **media compression** (2026-12-17) — photos are re-saved on the phone as 1600px
JPEG (quality 0.75; covers cropped square) with a 480px copy for grids (src/lib/images.ts),
then uploaded. No server-side processing.

## Styling rules
- All colours, font sizes, spacing, radii come from src/theme/tokens.ts. No hex codes or magic numbers anywhere else.
- Screens compose components from src/components/. Screens may only apply layout styles (flex, margin, gap, width). Never colour, typography, border, or radius.
- Visual variations are component props (variant, size), not style overrides.
- Before creating a new component, check src/components/ for an existing one to extend.
- iPad: OFF for launch (2026-12-29, supportsTablet false — iPads run the iPhone layout). The
  layout is ready if we turn it back on: `Screen` caps content at
  layout.contentMaxWidth, centred; dialogs/toasts at layout.dialogMaxWidth. Measure widths with
  onLayout, never the window width, so things size to the column.
- Keyboard must never cover what the user is typing. Every screen is wrapped in
  `<Screen>`, which scrolls a focused field above the iOS keyboard (Android
  resizes natively). Text fields use `<Input>`, which hooks into this; any new
  text-entry component must call `useRevealAboveKeyboard()` on focus the same way.
  (react-native-keyboard-controller would be nicer but isn't in Expo Go.)