# Store privacy answers (updated 2026-12-29: push notifications and crash reports added)

Answers for **App Store Connect → App Privacy** and **Play Console → Data safety**, worked out
from the code on `profiles` (a1ea785+). Re-check before each submission, and update both
(and `web/public/privacy.html`) the day we add **push notifications, crash reporting
(EAS Observe) or analytics (PostHog)** — see "When this changes" at the end.

Ground rules both stores use:
- **Collected** = sent off the phone and kept longer than the request. Calendar checks and
  place look-ups happen on the phone, so they're not collected.
- **Shared** (Google only) = given to a third party. Service providers (Supabase, Vercel, Expo)
  and things a user chooses to show other users don't count as sharing.
- **Tracking** (Apple) = linking our data with other companies' data for ads, or selling to
  data brokers. We do neither.

## Apple App Store — App Privacy

Answer **"Yes, we collect data"**. Every type below is **not used for tracking**. All are
**linked to the user** (they sit on their account) except the two Diagnostics types, which
EAS Observe records without any account ID.

| Category | Data type | Why we collect it |
|---|---|---|
| Contact Info | Name | Profile, guest lists |
| Contact Info | Email Address | Sign-in, account emails |
| Contact Info | Other User Contact Info | Instagram / LinkedIn links on the profile |
| Financial Info | Other Financial Info | A host's payment details and PayNow QR (How to pay) |
| User Content | Photos or Videos | Profile photo, covers, albums, memory photos |
| User Content | Other User Content | Events, notes, announcements, questionnaire answers, bio, reports |
| Identifiers | User ID | Account ID |
| Usage Data | Product Interaction | RSVPs, follows, which feed items were seen (Home badges) |
| Identifiers | Device ID | Push notification token (Expo Push), saved with the account. Purpose: App Functionality |
| Diagnostics | Crash Data | Crash reports (EAS Observe). **Not linked** to the user. Purpose: App Functionality |
| Diagnostics | Performance Data | Start-up and screen times (EAS Observe). **Not linked** to the user. Purpose: App Functionality |

Not collected: Health & Fitness, Location, Sensitive Info, Contacts, Browsing History, Search
History (search is answered and not stored), Purchases, Other Diagnostic Data, Surroundings,
Body, Other Data.

Judgement calls (decide together):
- **Questionnaire answers** are free text the host asks for. Apple says free-form text is
  "Other User Content" unless *we* ask for a specific type. Hosts might ask about allergies
  (health) or dietary needs (religion), but Evlore doesn't ask — so Other User Content. If
  we ever add ready-made health questions, add Health and Sensitive Info.
- **Customer Support**: "Contact us" opens the phone's email app, so it's not collected in the
  app. If we add an in-app form, add User Content → Customer Support.

Links Apple asks for: **Privacy Policy URL** (required) = `https://evlore.app/privacy`; Privacy
Choices URL (optional) — can point to the same page, section 8.

## Google Play — Data safety

**Does your app collect or share any of the required user data types?** Yes.
**Is all of the user data collected by your app encrypted in transit?** Yes (HTTPS/TLS only).
**Do you provide a way for users to request that their data is deleted?** Yes — in-app
(Settings → Delete account) and by email to the DPO.

Per data type — **collected: yes · shared: no · processed ephemerally: no**:

| Category | Data type | Required or optional | Purposes |
|---|---|---|---|
| Personal info | Name | Required | App functionality, Account management |
| Personal info | Email address | Required | App functionality, Account management |
| Personal info | User IDs | Required | App functionality, Account management |
| Personal info | Other info (username, bio, city, social links) | Optional | App functionality |
| Financial info | Other financial info (host's payment details / QR) | Optional | App functionality |
| Photos and videos | Photos | Optional | App functionality |
| Messages | Other in-app messages (host announcements) | Optional | App functionality |
| App activity | App interactions (RSVPs, follows, seen items) | Required | App functionality |
| App activity | Other user-generated content (events, notes, answers, reports) | Optional | App functionality, Fraud prevention, security, and compliance |
| Device or other IDs | Device or other IDs (push token) | Optional (only if push is turned on) | App functionality |
| App info and performance | Crash logs | Required | App functionality |
| App info and performance | Diagnostics (start-up and screen times) | Required | App functionality |

Not collected: Location, Health and fitness (same free-text reasoning as Apple), Audio, Files
and docs, Calendar (on the phone only), Contacts, Web browsing, In-app search history (not
stored), Installed apps.

Account deletion (verify in Play Console): Google's account-deletion rules ask apps that let
people create accounts for a **web link** where they can ask for deletion without the app.
Plan: a short `https://evlore.app/delete-account` page saying how (in-app steps + the DPO
email support@evlore.app). Not built yet: needed before the Play listing.

## When this changes

| When we add | Apple | Google | Privacy Policy |
|---|---|---|---|
| ~~Push notifications (Expo Push)~~ | done 2026-12-29 (above) | done | in the policy |
| ~~Crash reporting (EAS Observe)~~ | done 2026-12-29 (above) | done | in the policy |
| Analytics (PostHog) | Usage Data → Product Interaction gets purpose Analytics | App interactions gets purpose Analytics | Sections 2, 3, 6 |
| Email provider (Resend / SES) | — | — | Name it in section 6 |

## Open questions for the policy (both founders)

1. Operator's legal name: the two of us as individuals until incorporation?
2. DPO: who, and the DPO email on the Evlore domain (needs the domain). PDPA requires this
   contact to be public, with an email or postal address.
3. Supabase project region (prod) — for the overseas-transfer line.
4. Backup retention (7 days on Pro) and how long to keep reports (draft says 1 year).
5. Register the DPO with PDPC's DPO registry (optional but recommended):
   https://go.gov.sg/registerdpoinfo
6. Show the policy before sign-up: PDPC says people should be able to see it before their
   data is collected. The welcome screen mentions the community rules but doesn't link the
   Privacy Policy yet.

## Sources used

- Apple, App privacy details on the App Store — https://developer.apple.com/app-store/app-privacy-details/
- Google Play Console Help, Data safety section — https://support.google.com/googleplay/android-developer/answer/10787469
- PDPC, Advisory Guidelines on Key Concepts in the PDPA (revised 29 Apr 2026) — the ten
  obligations, policy as notice, 30-day access replies, DPO contact (s 11(5), s 20),
  comparable protection for overseas transfers.
  https://www.pdpc.gov.sg/-/media/files/pdpc/pdf-files/advisory-guidelines/ag-on-key-concepts/advisory-guidelines-on-key-concepts-in-the-pdpa-17-may-2022.pdf
- PDPC, Guide on Managing and Notifying Data Breaches — assess within 30 days, notify PDPC
  within 3 calendar days, notifiable if significant harm or 500+ people.
  https://www.pdpc.gov.sg/-/media/files/pdpc/pdf-files/other-guides/guide-on-managing-and-notifying-data-breaches-under-the-pdpa-15-mar-2021.pdf
- Instagram / Meta Privacy Policy (structure: a short summary first, "who can see what",
  sharing split into other users vs service providers, rights in one place) —
  https://privacycenter.instagram.com/policy
- Luma privacy policy (host ↔ guest sharing) — https://luma.com/privacy-policy
- Not read: Eventbrite and Meetup (both block automated readers); PDPC's minors guidance
  (Advisory Guidelines on Selected Topics, ch. 7) — the policy relies on our 13+ age rule.
