// Update when the booking acknowledgement or its linked policies materially change.
export const BOOKING_POLICY_VERSION = '2026-12-02';

export const CANCELLATION_POLICY_SUMMARY = [
  'No-shows and cancellations or rescheduling requests made 36 hours or less before the scheduled call are non-refundable.',
  'With more than 36 hours’ notice, one reschedule is allowed at no extra fee. Any further rescheduling is charged at the full session fee, with no refund of the original payment.',
] as const;
