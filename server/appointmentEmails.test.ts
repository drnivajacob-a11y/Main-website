import test from 'node:test';
import assert from 'node:assert/strict';
import { SERVICES } from '../src/data/initialData';
import { paymentApprovalEmail, paymentApprovalEmailHtml, practiceUpdate, appointmentConfirmationEmail, appointmentConfirmationEmailHtml } from './appointmentEmails';
import type { Booking } from './store';
const base: Booking={id:'test',accessHash:'private',startMs:1,endMs:2,referenceNo:'APT-TEST',patientName:'Sample Client',patientEmail:'sample@example.com',patientPhone:'+919876543210',serviceId:'consultation',consultingFor:'Consultation',durationMin:20,fee:1500,date:'2027-01-04',time:'12:00',status:'approved',paymentStatus:'pending',calendarStatus:'waiting_payment',clinicId:'online',createdAt:'2026-11-29',reason:'PRIVATE REASON'};
test('payment email retains the supplied bank, UPI and WhatsApp copy and uses the stored service fee',()=>{
 for(const service of SERVICES){
  const body=paymentApprovalEmail({...base,serviceId:service.id,consultingFor:service.name,fee:service.fee,durationMin:service.durationMin});
  assert.match(body,/Dear Sample Client,/);
  assert.ok(body.includes(`₹${service.fee.toLocaleString('en-IN')} for a ${service.durationMin}-minute`));
  for(const value of ['NIVA JACOB','State Bank of India (SBI)','20176888381','SBIN0008643','Mattancherry','notestoself2020forinsta@oksbi','+91 77365 08553'])assert.ok(body.includes(value));
  assert.ok(body.includes('reserved only upon payment confirmation'));
  assert.ok(!body.includes('PRIVATE REASON'));
  assert.ok(!body.includes('meet.google.com/'));
 }
});
test('practice updates and confirmation emails exclude intake notes and access credentials',()=>{
 const practice=practiceUpdate(base,'Request received','https://drnivajacob.com/');
 assert.match(practice,/https:\/\/drnivajacob.com\/portal/);
 assert.match(practice,/sample@example.com/);
 const confirmed=appointmentConfirmationEmail({...base,status:'confirmed',paymentStatus:'paid',meetingUrl:'https://meet.google.com/test'});
 assert.match(confirmed,/Your payment has been verified/);
 assert.match(confirmed,/https:\/\/meet.google.com\/test/);
 assert.ok(!practice.includes('PRIVATE REASON'));assert.ok(!confirmed.includes('PRIVATE REASON'));
 assert.ok(!practice.includes('accessHash'));
});

test('HTML payment email preserves every word, separates paragraphs and safely escapes the client name',()=>{
 const normalize=(value:string)=>value.replace(/\s+/g,' ').trim();
 for(const service of SERVICES){
  const booking={...base,serviceId:service.id,fee:service.fee,durationMin:service.durationMin,patientName:'Alex <script>alert("x")</script> & Sam'};
  const html=paymentApprovalEmailHtml(booking);
  const rendered=html.replace(/<[^>]*>/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
  assert.equal(normalize(rendered),normalize(paymentApprovalEmail(booking).replace(/^- /gm,'')));
  assert.ok(html.includes('padding:0 0 20px'));
  assert.ok(html.includes('line-height:1.7'));
  assert.ok(html.includes('<h2'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
 }
});

test('final confirmation HTML preserves spacing, copy and safe clickable Meet links',()=>{
 const booking={...base,status:'confirmed' as const,paymentStatus:'paid' as const,meetingUrl:'https://meet.google.com/sample-link'};
 const html=appointmentConfirmationEmailHtml(booking);
 const normalize=(text:string)=>text.replace(/\s+/g,' ').trim();
 assert.equal(normalize(html.replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&')),normalize(appointmentConfirmationEmail(booking)));
 assert.ok(html.includes('padding:0 0 20px'));
 assert.ok(html.includes('href="https://meet.google.com/sample-link"'));
 const unsafe=appointmentConfirmationEmailHtml({...booking,patientName:'<script>bad</script>',meetingUrl:'javascript:alert(1)'});
 assert.ok(!unsafe.includes('<script>'));assert.ok(!unsafe.includes('href="javascript:'));
});
