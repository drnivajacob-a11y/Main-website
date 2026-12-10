import type {Booking} from './store';
import {CONSULTATION_CONCERNS} from '../src/data/bookingOptions';

export const PAYMENT_REGISTER_HEADERS = ['Booking reference','Patient name','Email','Phone','Date of birth','Preferred language','Service','Duration (min)','Fee (INR)','Appointment (IST)','Request received (IST)','Payment confirmed (IST)','Payment status','Reason for visit','Gender','Consultation focus'];
export const PREVIOUS_PAYMENT_REGISTER_HEADERS = PAYMENT_REGISTER_HEADERS.slice(0,14);
export type PaymentRegisterRecord = Pick<Booking,'id'|'referenceNo'|'patientName'|'patientEmail'|'patientPhone'|'dateOfBirth'|'preferredLanguage'|'patientGender'|'consultationConcerns'|'consultingFor'|'serviceId'|'durationMin'|'fee'|'startMs'|'createdAt'|'paymentVerifiedAt'|'paymentStatus'|'reason'>;
export function paymentRegisterRecord(b:Booking):PaymentRegisterRecord {
  const {id,referenceNo,patientName,patientEmail,patientPhone,dateOfBirth,preferredLanguage,patientGender,consultationConcerns,consultingFor,serviceId,durationMin,fee,startMs,createdAt,paymentVerifiedAt,paymentStatus,reason}=b;
  return {id,referenceNo,patientName,patientEmail,patientPhone,dateOfBirth,preferredLanguage,patientGender,consultationConcerns,consultingFor,serviceId,durationMin,fee,startMs,createdAt,paymentVerifiedAt,paymentStatus,reason};
}
// Numeric dates remain sortable; timestamps are displayed in India Standard Time.
const serial=(ms:number)=>ms/86400000+25569;
const ist=(date:string|number)=>serial((typeof date==='number'?date:Date.parse(date))+19800000);
export function paymentRegisterCells(b:PaymentRegisterRecord) {
  const focus=CONSULTATION_CONCERNS.filter(concern=>b.consultationConcerns?.includes(concern.value)).map(concern=>concern.label).join(', ');
  const values:(string|number)[]=[b.referenceNo,b.patientName,b.patientEmail,b.patientPhone,b.dateOfBirth?serial(Date.parse(b.dateOfBirth+'T00:00:00Z')):'',b.preferredLanguage||'',b.consultingFor||b.serviceId,b.durationMin,b.fee,ist(b.startMs),ist(b.createdAt),ist(b.paymentVerifiedAt!), 'Paid — verified by practice',b.reason||'',b.patientGender||'',focus];
  return values.map((value,index)=>({
    // Explicit stringValue prevents names, phone numbers and reasons becoming formulas.
    userEnteredValue:typeof value==='number'?{numberValue:value}:{stringValue:value},
    userEnteredFormat:{backgroundColor:{red:1,green:0.992,blue:0.976},textFormat:{fontFamily:'Arial',fontSize:11,foregroundColor:{red:0.2,green:0.17,blue:0.15}},verticalAlignment:'TOP',wrapStrategy:'WRAP',...(index===4?{numberFormat:{type:'DATE',pattern:'dd mmm yyyy'}}:[9,10,11].includes(index)?{numberFormat:{type:'DATE_TIME',pattern:'dd mmm yyyy, hh:mm:ss AM/PM'}}:index===8?{numberFormat:{type:'NUMBER',pattern:'"₹"#,##0'}}:index===7?{numberFormat:{type:'NUMBER',pattern:'0'}}:{numberFormat:{type:'TEXT'}})},
  }));
}
