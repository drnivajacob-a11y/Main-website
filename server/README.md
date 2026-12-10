# Booking backend

Node 24 and Express, with shared Postgres for Vercel and encrypted SQLite for local development. The frontend and API use the same origin.

## Local development

```sh
npm ci
cp .env.example .env.local
npm run dev
```

The public gateway listens on localhost:3000 and forwards to the private API on 127.0.0.1:3001 and Vite on 127.0.0.1:3002. SQLite defaults to `data/niva.sqlite`; the local admin password defaults to `2026`. Override ADMIN_PASSWORD before sharing a development environment. Database, key and environment files are ignored by Git.

## Vercel deployment

The existing Vercel project builds the frontend into `dist/`. `api/index.js` exports `server/vercel.ts` as a Function without opening a listening port or writing a temporary database. The API rewrite precedes the SPA fallback, so `/api/admin/login` reaches Express instead of `index.html`. Node 24 runs in `sin1`, with a 120-second invocation limit.

Set these server-only variables for **Production**, then deploy:

| Variable | Requirement |
| --- | --- |
| DATABASE_URL or POSTGRES_URL | Shared Postgres connection string, preferably the provider's pooled endpoint. Remote connections require verified TLS. |
| ADMIN_PASSWORD | Unique password of at least 10 characters. |
| DATA_ENCRYPTION_KEY | 32 random bytes encoded as 64 hex characters. Preserve separately from the database. |
| APP_URL | Exact public HTTPS origin, such as `https://niva-wheat.vercel.app`. |
| CRON_SECRET | Random secret used to authenticate Vercel's scheduled job request. |
| NODEJS_HELPERS | `0`, so Express receives the original Node request and parses the body itself. |
| ENABLE_PAYMENTS, ENABLE_CALENDAR, ENABLE_EMAIL | Keep `false` until intentionally configuring and testing the respective providers. |

Never prefix secrets with `VITE_`. The schema initializes automatically and verifies the encryption key. Postgres transactions and advisory locks coordinate booking intervals, idempotency and mutations across Function instances. Sessions and approvals survive cold starts and redeployments.

Production credentials must not be shared automatically with every Preview deployment. A preview needs its own database, encryption key and admin credentials; its origin is derived from VERCEL_URL. An unconfigured preview fails closed. Do not use SQLite or `/tmp` for durable Vercel storage.

Vercel's managed platform protection is the outer layer in this deployment; API authentication, validation and rate controls remain the inner layer. The custom local gateway does not run on Vercel. See [SECURITY.md](SECURITY.md) for the boundaries.

## Booking lifecycle and access

1. `GET /api/availability?month=YYYY-MM&serviceId=...` returns slots using server-owned prices, durations and hours. A configured Google calendar removes busy intervals; provider errors fail closed.
2. `POST /api/appointments` accepts name, email, international phone, date, time and serviceId, with a unique `Idempotency-Key` header. The response includes the appointment and a private access token. A shared database transaction prevents overlapping requests and duplicate retries. Client-supplied fee, status and payment fields are ignored.
3. An authenticated admin approves or declines through `POST /api/admin/appointments/:id/decision`. Declining releases the interval. Approval changes the request to `approved` / `waiting_payment` and queues the supplied bank/UPI payment email, using the stored service fee and duration. It never creates a calendar event.
4. Calendar synchronization creates an app-owned event and unique Google Meet conference. It waits for a valid meeting link before marking the calendar synchronized and queuing the confirmation email.
5. Online appointment checkout is disabled (the order endpoint returns HTTP 410). Missing provider configuration remains blocked/retryable; calendar conflicts require staff review.

When Google Calendar is connected, a confirmed patient’s status refresh also reads its app-owned event and updates rescheduled times, duration, Meet link or cancellation.

Private status endpoints require the booking's bearer access token. The browser retains it in sessionStorage. Recovery on another device requires an emailed, single-use verification code through `/api/lookup/start` and `/api/lookup/verify`. With email disabled, existing access links still work but cross-device recovery reports setup pending.

Pending, awaiting-payment and unsynced confirmed requests hold intervals in this application's database. They do not block an independent Google booking page until admin payment verification creates the calendar event. Website holds and Google Calendar writes cannot share an atomic transaction: external conflicts are flagged for staff review. Once synchronized, Google's current busy times determine availability.

## Providers and background delivery

Providers are intentionally off until ENABLE_CALENDAR, ENABLE_PAYMENTS or ENABLE_EMAIL is set to `true` along with the respective credentials:

- **Google:** GOOGLE_CALENDAR_ID, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REFRESH_TOKEN. Authorize the calendar owner with `calendar.events` and `calendar.events.freebusy`. The public appointment-schedule URL is not a Calendar ID.
- **Razorpay (event registrations only):** RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET. Configure automatic capture and the `payment.captured` webhook at `/api/webhooks/razorpay`. Test calendar handling and test-mode payments before enabling live charges.
- **Email:** Google Calendar sends the guest invitation after the unique Meet link is ready; this works independently of the app mailer. Separate approval/status emails and cross-device verification use RESEND_API_KEY and a verified MAIL_FROM sender. Status recovery requires email verification; existing private booking links carry credentials only in the URL fragment. Clinical reasons are excluded from email bodies and calendar titles.

On Vercel, successful API activity triggers queued work through `waitUntil`. Jobs use database leases so concurrent instances do not claim the same active job; expired leases can be recovered. Provider calls use idempotent identifiers where supported. Temporary failures use capped exponential retries. The Hobby-compatible daily cron (`0 0 * * *`, UTC) calls `/api/cron/jobs` with CRON_SECRET as a fallback. There is no ten-second timer on Vercel, and retries during an idle period may wait for activity or the next cron. The persistent local Node launcher retains its ten-second timer.

After configuring providers, redeploy and use **Connected services → Retry after configuring services**. No live email, charge or calendar write is performed by the test suite.

## Admin and event endpoints

The doctor workspace is available directly at `/portal`. It is not linked from public navigation or the footer. The former public hash routes (`/#admin`, `/#admin-portal`, `/#portal`, `/#login`) no longer open sign-in. Refresh and browser navigation preserve `/portal`; access still requires the server-verified admin session. Vercel sends `X-Robots-Tag: noindex, nofollow` on the portal path.

- Admin authentication: `/api/admin/login`, `/session`, `/logout`. Hashed random sessions expire after eight hours; cookies are HttpOnly, SameSite=Strict and Secure in production. Mutation origins must match the configured app origin.
- `/api/admin/appointments` lists approval requests. `/api/admin/calendar?start=YYYY-MM-DD` reads the configured Google calendar for seven days; without credentials it returns `{connected:false,events:[]}`.
- `/api/admin/availability` reads or updates weekly rules for this custom booking UI. Google's Appointment Schedule hours must be edited in Google.
- `/api/admin/blocks` adds or deletes future busy intervals, rejecting appointment overlaps and syncing only app-owned Google events.
- `/api/admin/jobs` lists delivery status without private payloads; `/api/admin/jobs/retry` retries blocked or failed work.
- `/api/admin/event` edits one event/community draft; `/visibility` publishes or hides it. `/api/events` exposes only an enabled entry. Published content requires a heading, description and details; prices have at most two decimals.
- `/api/events/register` saves an attendee with an Idempotency-Key and current `eventVersion`. Free registrations confirm immediately; paid ones require captured payment. Registration status and payment endpoints require its private token. `/api/admin/event/registrations` is admin-only.

Event registrations preserve a snapshot of the event and price. Hiding or editing an event stops new orders for its earlier version; an already-issued order may still capture and is honored. Capacity limits, refunds, cancellations, cross-device event recovery, multi-staff identities and automatic data retention are not implemented.

## Checks and backups

```sh
npm test
npm run lint
npm run build
```

Tests cover authentication, cross-site rejection, encrypted storage, authoritative pricing, interval conflicts, concurrent idempotency, single-use recovery, payment verification, provider adapters and leased jobs. For a persistent Node installation, `npm start` runs the filtering gateway and private API. `npm run backup` snapshots **local SQLite only**; use the managed Postgres provider's backup and restore facilities for Vercel. Protect and retain the encryption key separately, and test restores before relying on real data.


## Calendar-managed appointment slots

Set `GOOGLE_CALENDAR_SLOTS=true` only after connecting Calendar and creating the availability events. The website reads these timed events, with `transparency: transparent` (Google Calendar "Free"), as exact bookable starts:

- `Niva availability · Consultation`: a window fitting the 20-minute consultation.
- `Niva availability · Session`: a window fitting 50-minute therapy or 75-minute couple therapy.

These may be recurring Monday–Saturday events. Moving, deleting or shortening an occurrence changes public availability on the next refresh. Ordinary busy calendar events remove overlapping times. Availability events contain no patient details. A 50-minute window does not offer a 75-minute couple appointment.

New requests immediately hold their entire duration in the shared database, including during admin review; simultaneous requests are serialized. Declining releases the hold. Approval queues the payment-details email; separate admin payment verification queues the calendar event, unique Meet conference and confirmation email. Google connection failures never mark a request calendar-confirmed. Patient availability refreshes every 30 seconds and on returning to the tab; requests revalidate calendar availability on submission. Synced appointments rely on Google's current busy times so moving them in Calendar releases the former time.

This is a custom schedule in Google Calendar; it does not edit Google's separate Appointment Schedules booking-page configuration. Event changes are polled, not instantaneous push updates. Calendar credentials and email delivery must be configured before this works live.


One-time Calendar template setup: `node scripts/calendar-slots.mjs` prints a dry-run schedule. With the four Google variables supplied securely in the process environment, `node scripts/calendar-slots.mjs --apply` creates recurring private, Free availability windows Monday–Saturday. Repeating the command preserves existing app-owned templates and does not overwrite later edits. `--include-consultations` also creates the three consultation windows; leave it off on a session-only schedule. The first four session windows allow a 75-minute couple session; the final 19:30 window ends at 20:20 and therefore fits only a 50-minute session. Enable `GOOGLE_CALENDAR_SLOTS` only after verifying these events in the correct calendar.

## Send-only Gmail email delivery

`EMAIL_PROVIDER=gmail`, `GOOGLE_GMAIL_SENDER=<the authorized doctor's Gmail address>` and `ENABLE_EMAIL=true` use Gmail for verification codes and appointment notifications. Enable Gmail API in the same Google project and renew the server-side OAuth refresh token with `https://www.googleapis.com/auth/gmail.send` alongside the existing Calendar scopes. No Gmail inbox, message-read or search scope is required. Retain the existing Calendar permissions when renewing so scheduling continues to work. `EMAIL_PROVIDER=resend` remains available with its original sender configuration.

Messages are plain-text MIME encoded as base64url and sent to Gmail's `users/me/messages/send` endpoint. Codes expire after ten minutes, require a matching booking and are not delivered by delayed jobs once expired or redeemed. Verification remains required before issuing cross-device access grants; contact details alone never reveal an appointment. Gmail may retain a Sent copy. The queue leases still apply, but Gmail does not offer Resend's idempotency guarantee: an ambiguous transport timeout can lead to a repeated email on retry. The sender account's Gmail quotas and OAuth access policies apply.

## Manual appointment payment verification

New appointments follow `pending → approved (waiting_payment) → confirmed (queued) → confirmed (synced)`. Only authenticated `POST /api/admin/appointments/:id/confirm-payment` with `{paymentVerified:true}` may record receipt of the full bank/UPI payment. It records a server timestamp and audit action, then queues the Calendar/Meet job. The request and payment actions are idempotent. Appointment Razorpay checkout, verification and legacy webhook completion cannot bypass this step; separate event registration payment support is unchanged.

`server/appointmentEmails.ts` contains the practice-supplied bank/UPI details and email copy, kept out of the browser bundle. Each booking uses its stored fee and duration. Practice notifications go only to `drnivajacob@gmail.com`, covering request, approval/decline, payment verification, Calendar completion and blocked/failed delivery. Clinical intake reasons and private access tokens are excluded. Confirmation emails require a synced Calendar event and valid Meet URL, plus payment verification for the new workflow. Existing appointments already confirmed under the prior workflow are preserved; startup must never auto-upgrade an unpaid request to confirmation.

The website temporarily holds the requested interval during review and payment verification to prevent overlapping website requests. Final Calendar reservation follows payment verification. Google Calendar conflicts remain blocked for staff review. No automated cancellation deadline, payment collection, screenshot upload, WhatsApp integration or refund action is added. Screenshots are checked manually by the practice. Gmail can deliver a duplicate after a provider timeout despite stable Message-IDs; job keys prevent ordinary repeated clicks from duplicating work.

Payment-details and final confirmation emails include spaced HTML with a plain-text fallback. After client delivery, an encrypted snapshot is queued separately to `drnivajacob@gmail.com` with a `Copy` subject and booking reference. Copy failures retry independently without repeating a successful client delivery. Verification codes and private booking-access credentials are never copied; existing operational payment-verification updates continue.

## Patient background and availability controls

New requests require `dateOfBirth` (real ISO date, 1900 or later, not future) and a `preferredLanguage` from `src/data/bookingOptions.ts`. Consultation requests also collect optional gender and support-area selections (anxiety, sexual problem, relationship issues, trauma, attachment styles, personality related, other). These details are stored in encrypted booking records and shown only in private patient access and signed-in dashboard responses; they are excluded from email templates and Google Calendar payloads. Payment-confirmed appointment records include the new fields in the private payment register. Existing bookings can omit them.

The Availability dashboard blocks inclusive date ranges via the existing block endpoints and closes recurring weekdays via authenticated `PUT /api/admin/availability/weekdays`. The encrypted `closedWeekdays` setting defaults to empty and overrides Google-derived slot windows during both availability reads and transactional booking checks. Existing bookings are retained. Explicit `keepExistingAppointments:true` is required to create a date block overlapping a booking; otherwise the previous conflict protection remains. Whole-day blocks may begin at midnight today and must end in the future.

Weekday changes enqueue leased, idempotent Google Calendar sync jobs. Workers read the latest saved rule inside a transaction; a failed provider write cannot reopen the website. Each closed weekday uses a deterministic private, opaque weekly series at midnight IST, with no attendees or patient details. Reopening removes only its own series, and re-closing restores a cancelled organizer-owned event using Google's writable event status (https://developers.google.com/workspace/calendar/api/v3/reference/events/update). Date blocks also sync using existing queue handling. Calendar time windows continue to be edited in Google. The website's extra closure rules are managed in the dashboard and take precedence over open windows.

### Private Google Sheets payment register

Every new admin payment confirmation transaction queues a `sheets_payment` job with an encrypted snapshot of the patient and booking details and the original server-generated `paymentVerifiedAt` timestamp. Approval alone and unverified payment never create a row. The register includes reference, patient name/email/phone, DOB, language, service, duration, fee, appointment time, request time, payment confirmation time, verified-payment status, optional visit reason, and for consultations the optional gender and support areas. Date/time columns display IST and use sortable numeric Sheets date values. Access tokens, session credentials, booking-access secrets and payment screenshots are excluded. When a verified-payment row is next written, the integration adds the two new headers to a register that still has the previous 14-column header format; any other header changes fail closed.

Configure `ENABLE_GOOGLE_SHEETS=true`, `GOOGLE_PAYMENT_SPREADSHEET_ID` and `GOOGLE_PAYMENT_SHEET_ID` (the numeric tab ID, including `0` when appropriate). Enable Sheets API and retain the existing doctor-owned Calendar and Gmail scopes. An app-created register can use `drive.file`. For a manually created existing register, request the Google `spreadsheets` permission only with explicit owner approval: Google grants it across spreadsheets in the account, while this implementation addresses only the configured register ID. Do not claim this OAuth scope is file-limited. The owner supplied and approved an existing private register for this deployment; no new workbook is created. Header row A1:P1 must match `PAYMENT_REGISTER_HEADERS` in `server/paymentRegister.ts` after the next verified-payment row; the previous A1:N1 schema is extended automatically with Gender and Consultation focus columns. Keep the header row in place. The doctor owns the register; no public or link-sharing permission is added. The authenticated dashboard displays setup status and a private register link; public config exposes only a boolean.

Writes insert the newest verified payment immediately below the header. A single Google `batchUpdate` inserts the row, writes explicit literal/numeric cells, and tags the row with a hashed booking ID as developer metadata. Worker transactions serialize writes across Vercel instances, and retries search the tag before inserting, including when Google committed but its response timed out. Sheet rows are not addressed by mutable stored row numbers, so normal row insertion and sorting cannot overwrite another patient's entry. Altered headers or a missing tab fail closed. Temporary errors retry through the existing durable job queue; connection failures are visible in Connected services and can be retried after setup. Failure to write the register does not undo payment verification or block Calendar/Meet and email confirmation. This is a payment-time snapshot, not a live clinical record or a retroactive export of older bookings.

### Private consultation feedback

Only an appointment that is admin-confirmed, payment-verified when applicable, and synced to Google Calendar with a live event is eligible. A single optional email is queued for 24 hours after the scheduled consultation ends. If the Calendar event is cancelled, no reminder is sent; if it is moved, the reminder is deferred until 24 hours after the new end time. The reminder is limited to `consultation` bookings, not therapy sessions. The daily Vercel cron means actual delivery can be up to about a day later than that target.

The email contains a 90-day, one-use private link. The patient form shows no identity fields; the booking identity is taken from the encrypted appointment record and is visible only to the practice through its private register. Reviews are not published or displayed on the website. Keep the review register private and do not enable public/link sharing. Configure `GOOGLE_REVIEW_SPREADSHEET_ID` and numeric `GOOGLE_REVIEW_SHEET_ID` alongside `ENABLE_GOOGLE_SHEETS=true` and the existing doctor-owned Sheets OAuth connection. The selected tab is initialized with formatted headers on the first review write; its decision column is for the doctor’s manual review only. Review text and identifying details are encrypted in the app database while queued and in storage. The review page is marked `noindex`.

Google references: [atomic batch updates](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate), [developer metadata](https://developers.google.com/workspace/sheets/api/guides/metadata), [file-scoped authorization](https://developers.google.com/workspace/sheets/api/scopes).

### Calendar appointment names

Confirmed appointment titles use `<patient name> · <selected service>`, such as `Asha Mathew · Couple Therapy`. The service label comes from the stored booking. Only the patient name and selected service label are added; DOB, phone, language and intake notes are not put in the title. The staff-only `POST /api/admin/appointments/:id/calendar-title` maintenance action updates an already-confirmed, synced appointment after the same payment eligibility checks. It verifies the event's private booking ID, patches only `summary`, and suppresses repeat invitations. Existing date/time edits, attendees and the Meet link are preserved. Missing, cancelled or unrelated events require staff review instead of being recreated by this action.
