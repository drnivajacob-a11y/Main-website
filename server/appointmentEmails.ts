import type { Booking } from './store';

export const PRACTICE_EMAIL = 'drnivajacob@gmail.com';
export const PRACTICE_WHATSAPP = '+91 77365 08553';
const fee = (booking: Booking) => new Intl.NumberFormat('en-IN', {style: 'currency', currency: 'INR', maximumFractionDigits: 0}).format(booking.fee);
export const appointmentDetails = (booking: Booking) => `${booking.consultingFor || 'Consultation'} · ${booking.durationMin} minutes · ${fee(booking)}\nDate: ${booking.date} at ${booking.time} IST\nReference: ${booking.referenceNo}`;

export function paymentApprovalEmail(booking: Booking) {
  const consultation = booking.serviceId === 'consultation';
  const label = consultation ? 'consultation' : 'session';
  return `Dear ${booking.patientName},

Your ${label} request has been approved.

The ${label} fee is ${fee(booking)} for a ${booking.durationMin}-minute ${label}. To confirm your appointment, kindly complete the payment using any of the payment methods mentioned below.

Payment Details

Bank Transfer:
- Account Name: NIVA JACOB
- Bank Name: State Bank of India (SBI)
- Account Number: 20176888381
- IFSC Code: SBIN0008643
- Branch: Mattancherry

UPI Payment:
- UPI ID: notestoself2020forinsta@oksbi

Payment & Appointment Confirmation

Once the payment is completed, kindly share the payment screenshot via WhatsApp at ${PRACTICE_WHATSAPP}.

Your appointment will be confirmed upon receipt and verification of payment. The ${label} will be conducted online via Google Meet, and the meeting link will be shared with you prior to your scheduled appointment.

Please note that your ${label} slot will be reserved only upon payment confirmation.

If you have any queries regarding your booking, feel free to reach out via WhatsApp at ${PRACTICE_WHATSAPP}.

Looking forward to speaking with you.

Warm regards,
Dr. Niva Jacob
Psychiatrist | Sexologist | Therapist`;
}

export function practiceUpdate(booking: Booking, update: string, appUrl: string) {
  // Keep clinical intake notes and patient access credentials out of notifications.
  return `${update}\n\n${appointmentDetails(booking)}\n\nClient: ${booking.patientName}\nEmail: ${booking.patientEmail}\nPhone: ${booking.patientPhone}\n\nReview in your dashboard: ${appUrl.replace(/\/$/, '')}/portal`;
}
export function appointmentConfirmationEmail(booking: Booking) {
  return `Dear ${booking.patientName},\n\nYour appointment is confirmed.\n\n${appointmentDetails(booking)}\n\n${booking.paymentStatus === 'paid' ? 'Your payment has been verified.\n\n' : ''}Join Google Meet at your scheduled time:\n${booking.meetingUrl}\n\nFor booking queries, contact WhatsApp at ${PRACTICE_WHATSAPP}.\n\nWarm regards,\nDr. Niva Jacob\nPsychiatrist | Sexologist | Therapist`;
}
