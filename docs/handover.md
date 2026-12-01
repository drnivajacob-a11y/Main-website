# Practice website handover

- Website: https://drnivajacob.com/
- Staff portal: https://drnivajacob.com/portal (not linked from the public website).
- The portal password is stored privately in Vercel, never in this document or Git.

## Appointment workflow

1. A patient requests an available online appointment. The request holds the slot while awaiting staff review.
2. Staff approve the request. The patient receives the booked service's fee and bank/UPI payment instructions; the practice receives an update and a copy.
3. Staff verify the payment screenshot and actual receipt, then select **Confirm payment & appointment**.
4. Google Calendar creates the appointment and Google Meet link. The patient and practice receive confirmation. A private Google Sheets row records the booking and the original payment-verification timestamp in IST.

Do not confirm payment until receipt has been checked. Calendar, email and register deliveries retry independently; review integration status and failed deliveries if something is delayed. Never use a real patient booking to test delivery.

## Availability

Google Calendar availability templates control the online slots. Keep them separate from booked appointments. Calendar busy events and dashboard date/day blocks prevent new bookings; changing availability does not cancel existing appointments. Times use India Standard Time.

## Test cleanup and recovery

Authenticated staff maintenance endpoints archive only individually identified test records. Appointment cleanup requires its exact reference and `ARCHIVE TEST <reference>` confirmation. Calendar deletion first checks the event's private booking ID and sends no cancellation emails. A running delivery or ownership mismatch stops cleanup.

The encrypted `archived_test_records` table keeps recovery snapshots outside the active dashboard. Archived test access links and associated delivery/recovery requests are revoked. This is an archive, not permanent data erasure. Technical recovery should be performed by the maintainer after reviewing the snapshot and current Calendar state; never replay old delivery jobs automatically. Sent emails and WhatsApp messages are not erased. The payment register is not cleared by dashboard cleanup.

## Ownership and maintenance

- Keep GitHub, Vercel, Google Calendar/Gmail and the private register under the practice's accounts.
- Keep the database encryption key and provider credentials in private hosting settings. Do not put them in Git or share the patient register publicly.
- The privacy notice remains available at https://drnivajacob.com/privacy.html for the Google app connection. Its footer and policy-navigation links have been removed; the booking acknowledgement still links the applicable policies.
- Optional events remain hidden until staff complete and enable an event in the dashboard.
- A successful health check confirms the backend responds; it is not a guarantee of future third-party email delivery. Monitor failed deliveries during normal operation.
