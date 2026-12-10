import type { Booking } from './store';
import {CANCELLATION_POLICY_SUMMARY} from '../src/utils/bookingPolicies';

export const PRACTICE_EMAIL = 'drnivajacob@gmail.com';
export const PRACTICE_WHATSAPP = '+91 77365 08553';
const fee = (booking: Booking) => new Intl.NumberFormat('en-IN', {style: 'currency', currency: 'INR', maximumFractionDigits: 0}).format(booking.fee);
export const appointmentDetails = (booking: Booking) => `${booking.consultingFor || 'Consultation'} · ${booking.durationMin} minutes · ${fee(booking)}\nDate: ${booking.date} at ${booking.time} IST\nReference: ${booking.referenceNo}`;
const cancellationReminder = `Cancellation & Rescheduling\n\n${CANCELLATION_POLICY_SUMMARY.join('\n\n')}`;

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

${cancellationReminder}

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
  return `Dear ${booking.patientName},\n\nYour appointment is confirmed.\n\n${appointmentDetails(booking)}\n\n${booking.paymentStatus === 'paid' ? 'Your payment has been verified.\n\n' : ''}Join Google Meet at your scheduled time:\n${booking.meetingUrl}\n\n${cancellationReminder}\n\nFor booking queries, contact WhatsApp at ${PRACTICE_WHATSAPP}.\n\nWarm regards,\nDr. Niva Jacob\nPsychiatrist | Sexologist | Therapist`;
}

export function consultationReviewEmail(booking:Booking, reviewUrl:string) {
  return `Dear ${booking.patientName},

Thank you for taking the time to meet with Dr. Niva. If you feel comfortable, you are welcome to share a few words about your experience. This is entirely optional.

Share your feedback:
${reviewUrl}

Your review is anonymous to website visitors. Dr. Niva can see your name and email privately to verify which appointment it relates to. Reviews are stored in the practice’s private feedback sheet and are not published automatically. Please share only what you are comfortable sharing, and avoid including detailed personal or medical information.

Thank you for helping the practice improve.

Warm regards,
Dr. Niva Jacob`;
}

export function consultationReviewEmailHtml(booking:Booking,reviewUrl:string) {
  return appointmentEmailHtml(consultationReviewEmail(booking,reviewUrl));
}

const escapeEmailHtml = (value: string) => value.replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]!));

export function paymentApprovalEmailHtml(booking: Booking, appUrl = 'https://drnivajacob.com') {
  const paymentQrUrl = new URL('/images/upi-payment-qr.png', appUrl).toString();
  return appointmentEmailHtml(paymentApprovalEmail(booking), paymentQrUrl);
}
export function appointmentConfirmationEmailHtml(booking: Booking) {
  return appointmentEmailHtml(appointmentConfirmationEmail(booking));
}
function appointmentEmailHtml(text: string, paymentQrUrl?: string) {
  // Use the same copy as the plain-text version. Table-cell padding survives
  // email clients that collapse paragraph margins or strip blank text lines.
  const headings = new Set(['Payment Details', 'Payment & Appointment Confirmation', 'Cancellation & Rescheduling']);
  const rows = text.split('\n\n').map(paragraph => {
    const lines = paragraph.split('\n');
    let content: string;
    let padding = '0 0 20px';
    if (headings.has(paragraph)) {
      padding = '10px 0 14px';
      content = `<h2 style="margin:0;font-size:18px;line-height:1.5;font-weight:600;color:#332b27;">${escapeEmailHtml(paragraph)}</h2>`;
    } else if (lines.some(line => line.startsWith('- '))) {
      const title = lines.shift()!;
      const qr = paymentQrUrl && title === 'UPI Payment:'
        ? `<div style="padding-top:16px;"><img src="${escapeEmailHtml(paymentQrUrl)}" alt="UPI payment QR code for notestoself2020forinsta@oksbi" width="240" style="display:block;width:100%;max-width:240px;height:auto;border:0;border-radius:12px;"></div>`
        : '';
      content = `<p style="margin:0 0 10px;font-weight:600;">${escapeEmailHtml(title)}</p><ul style="margin:0;padding:0 0 0 20px;">${lines.map(line => `<li style="margin:0;padding:0 0 6px;">${escapeEmailHtml(line.replace(/^- /, ''))}</li>`).join('')}</ul>${qr}`;
    } else {
      content = `<p style="margin:0;">${lines.map(line => safeEmailLink(line) ? `<a href="${escapeEmailHtml(line)}" style="color:#6b5737;text-decoration:underline;word-break:break-all;">${escapeEmailHtml(line)}</a>` : line === 'Dr. Niva Jacob' ? `<strong>${escapeEmailHtml(line)}</strong>` : escapeEmailHtml(line)).join('<br>')}</p>`;
    }
    return `<tr><td style="padding:${padding};font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.7;color:#332b27;overflow-wrap:anywhere;">${content}</td></tr>`;
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:0;background-color:#ffffff;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="padding:24px 16px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:640px;text-align:left;">${rows}</table></td></tr></table></body></html>`;
}

function safeEmailLink(value:string) {
  try {
    const url=new URL(value);
    return url.protocol==='https:' && ((url.hostname==='meet.google.com' && /^\/[a-zA-Z0-9-]+$/.test(url.pathname)) || (url.pathname==='/review' && /^#token=[A-Za-z0-9_-]{40,}$/.test(url.hash)));
  } catch { return false; }
}
