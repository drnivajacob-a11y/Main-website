export const REVIEW_REGISTER_HEADERS = [
  'Submitted (IST)',
  'Booking reference',
  'Appointment (IST)',
  'Service',
  'Rating (1–5)',
  'Review',
  'Doctor decision',
  'Patient name (private)',
  'Patient email (private)',
];

export type PatientReview = {
  id: string;
  bookingId: string;
  referenceNo: string;
  patientName: string;
  patientEmail: string;
  service: string;
  appointmentStartMs: number;
  rating: number;
  review: string;
  status: 'pending';
  submittedAt: string;
};

const serial = (ms: number) => ms / 86_400_000 + 25_569;
const ist = (value: string | number) => serial((typeof value === 'number' ? value : Date.parse(value)) + 19_800_000);

export function reviewRegisterCells(review: PatientReview) {
  const values: (string | number)[] = [
    ist(review.submittedAt),
    review.referenceNo,
    ist(review.appointmentStartMs),
    review.service,
    review.rating,
    review.review,
    'Pending review',
    review.patientName,
    review.patientEmail,
  ];
  return values.map((value, index) => ({
    userEnteredValue: typeof value === 'number' ? { numberValue: value } : { stringValue: value },
    userEnteredFormat: {
      backgroundColor: { red: 1, green: 0.992, blue: 0.976 },
      textFormat: { fontFamily: 'Arial', fontSize: 11, foregroundColor: { red: 0.2, green: 0.17, blue: 0.15 } },
      verticalAlignment: 'TOP',
      wrapStrategy: 'WRAP',
      ...(index === 0 || index === 2 ? { numberFormat: { type: 'DATE_TIME', pattern: 'dd mmm yyyy, hh:mm AM/PM' } }
        : index === 4 ? { numberFormat: { type: 'NUMBER', pattern: '0' } }
          : { numberFormat: { type: 'TEXT' } }),
    },
  }));
}
