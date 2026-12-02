import test from 'node:test';
import assert from 'node:assert/strict';
import { createProviders, type Config } from './providers';
import {SERVICES} from '../src/data/initialData';
const config:Config={production:false,appUrl:'http://localhost:3000',adminPassword:'test-password',databasePath:':memory:',calendarId:'bookings@example.com',googleClientId:'client',googleClientSecret:'secret',googleRefreshToken:'refresh'};
const response=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});

test('calendar adapter refreshes tokens on the server and paginates week events',async()=>{
  const requests:{url:string;init:RequestInit}[]=[];
  const http:typeof fetch=async(input,init:RequestInit={})=>{const url=String(input);requests.push({url,init});if(url.includes('oauth2.googleapis.com'))return response({access_token:'access',expires_in:3600});return url.includes('pageToken=second')?response({items:[{id:'two',start:{},end:{}}]}):response({items:[{id:'one',start:{},end:{}}],nextPageToken:'second'});};
  const api=createProviders(config,http);const events=await api.listEvents('2026-11-02T00:00:00Z','2026-11-09T00:00:00Z');assert.equal(events.length,2);assert.equal(requests.filter(r=>r.url.includes('oauth2.googleapis.com')).length,1);assert.ok(requests[1].url.includes('singleEvents=true'));assert.ok(requests[1].url.includes('timeZone=Asia%2FKolkata'));assert.ok((requests[1].init.headers as any).Authorization.includes('access'));
});

test('calendar errors fail closed instead of showing every slot available',async()=>{
  const http:typeof fetch=async input=>String(input).includes('oauth2.googleapis.com')?response({access_token:'a',expires_in:3600}):response({calendars:{'bookings@example.com':{errors:[{reason:'notFound'}]}}});
  await assert.rejects(createProviders(config,http).busy(Date.now(),Date.now()+60000),/Could not check/);
});

test('retrying an inserted booking reuses its app-owned event without writing again',async()=>{
  let writes=0;const id='12345678-1234-1234-1234-123456789abc';const eventId='b'+id.replaceAll('-','');
  const http:typeof fetch=async(input,init:RequestInit={})=>{if(String(input).includes('oauth2.googleapis.com'))return response({access_token:'a',expires_in:3600});if(init.method==='POST')writes++;return response({items:[{id:eventId,summary:'Test Patient · Consultation',start:{},end:{}}]});};
  const event=await createProviders(config,http).syncBooking({id,patientName:'Test Patient',consultingFor:'Consultation',startMs:Date.now(),endMs:Date.now()+60000} as any);assert.equal(event.id,eventId);assert.equal(writes,0);
});

test('removing a block addresses only its deterministic app-owned event',async()=>{
  let deleted='';const id='12345678-1234-1234-1234-123456789abc';
  const http:typeof fetch=async(input,init:RequestInit={})=>{if(String(input).includes('oauth2.googleapis.com'))return response({access_token:'a',expires_in:3600});if(init.method==='DELETE'){deleted=String(input);return new Response(null,{status:204});}throw new Error('Unexpected request');};
  await createProviders(config,http).syncBlock({id,start:'2026-11-03T09:00:00Z',end:'2026-11-03T10:00:00Z'},true);assert.ok(deleted.endsWith('/a'+id.replaceAll('-','')));
});

test('booking requests a unique Google Meet conference without clinical notes',async()=>{
  let written:any;let insertUrl='';let invitationUrl='';
  const http:typeof fetch=async(input,init:RequestInit={})=>{
    const url=String(input);
    if(url.includes('oauth2.googleapis.com'))return response({access_token:'a',expires_in:3600});
    if(url.endsWith('/freeBusy'))return response({calendars:{'bookings@example.com':{busy:[]}}});
    if(init.method==='POST'){insertUrl=url;written=JSON.parse(String(init.body));return response({...written,hangoutLink:'https://meet.google.com/test'});}
    if(init.method==='PATCH'){invitationUrl=url;written={...written,...JSON.parse(String(init.body))};return response({...written,hangoutLink:'https://meet.google.com/test'});}
    return response({items:[]});
  };
  await createProviders(config,http).syncBooking({id:'12345678-1234-1234-1234-123456789abc',patientName:'Test Patient',consultingFor:'Consultation',patientEmail:'patient@example.com',reason:'private clinical notes',startMs:Date.now(),endMs:Date.now()+3000000} as any);
  assert.ok(insertUrl.includes('conferenceDataVersion=1'));
  assert.ok(insertUrl.includes('sendUpdates=none'));
  assert.ok(invitationUrl.includes('sendUpdates=all'));
  assert.equal(written.conferenceData.createRequest.conferenceSolutionKey.type,'hangoutsMeet');
  assert.equal(written.conferenceData.createRequest.requestId,written.id);
  assert.deepEqual(written.attendees,[{email:'patient@example.com'}]);
  assert.equal(written.summary,'Test Patient · Consultation');
  assert.ok(!JSON.stringify(written).includes('private clinical notes'));
});

test('Google sends the calendar invitation only after the Meet link is ready, once',async()=>{
 const booking={id:'12345678-1234-1234-1234-123456789abc',patientName:'Test Patient',consultingFor:'Consultation',patientEmail:'patient@example.com',startMs:Date.now()+600000,endMs:Date.now()+3600000} as any;
 let event:any;let invited=0;let created=0;
 const http:typeof fetch=async(input,init:RequestInit={})=>{
  const url=String(input);
  if(url.includes('oauth2.googleapis.com'))return response({access_token:'a',expires_in:3600});
  if(url.endsWith('/freeBusy'))return response({calendars:{'bookings@example.com':{busy:[]}}});
  if(init.method==='PATCH'){assert.ok(event.hangoutLink);assert.ok(url.includes('sendUpdates=all'));invited++;event={...event,...JSON.parse(String(init.body))};return response(event);}
  if(init.method==='POST'){created++;event=JSON.parse(String(init.body));assert.equal(event.attendees,undefined);return response(event);}
  return response({items:event?[event]:[]});
 };
 const api=createProviders(config,http);
 assert.equal((await api.syncBooking(booking)).hangoutLink,undefined);
 assert.equal(invited,0);
 event.hangoutLink='https://meet.google.com/test';
 await api.syncBooking(booking);await api.syncBooking(booking);
 assert.equal(created,1);assert.equal(invited,1);
});

test('Gmail sends UTF-8 MIME using send-only API and shared server token',async()=>{
 const requests:{url:string;init:RequestInit}[]=[];
 const http:typeof fetch=async(input,init:RequestInit={})=>{const url=String(input);requests.push({url,init});return url.includes('oauth2.googleapis.com')?response({access_token:'private-access',expires_in:3600}):response({id:'sent'});};
 const providers=createProviders({...config,emailProvider:'gmail',gmailSender:'doctor@example.com',enableEmail:true,enableCalendar:false},http);
 assert.equal(providers.mailConfigured,true);
 await providers.sendMail('patient@example.com','Your verification code','Your code is 123456.\nNiva — online practice.','lookup-1');
 await providers.sendMail('patient@example.com','Your verification code','Your code is 123456.\nNiva — online practice.','lookup-1');
 assert.equal(requests.filter(r=>r.url.includes('oauth2.googleapis.com')).length,1);
 const sends=requests.filter(r=>r.url.includes('gmail.googleapis.com'));
 assert.equal(sends.length,2);assert.ok(sends.every(r=>r.url==='https://gmail.googleapis.com/gmail/v1/users/me/messages/send'&&r.init.method==='POST'));
 const mime=Buffer.from(JSON.parse(String(sends[0].init.body)).raw,'base64url').toString('utf8');
 assert.match(mime,/From: Niva Appointments <doctor@example.com>/);assert.match(mime,/To: patient@example.com/);
 assert.equal(Buffer.from(mime.split('\r\n\r\n')[1].replaceAll('\r\n',''),'base64').toString('utf8'),'Your code is 123456.\nNiva — online practice.');
 assert.equal(mime.match(/Message-ID: (.+)/)![1],Buffer.from(JSON.parse(String(sends[1].init.body)).raw,'base64url').toString('utf8').match(/Message-ID: (.+)/)![1]);
 assert.equal(requests.some(r=>r.url.includes('/messages?')||r.url.includes('/profile')),false);
});

test('Gmail configuration stays off until enabled and rejects header injection',async()=>{
 let calls=0;const http:typeof fetch=async()=>{calls++;return response({});};
 const gmail={...config,emailProvider:'gmail' as const,gmailSender:'doctor@example.com',enableEmail:true};
 assert.equal(createProviders({...gmail,enableEmail:false},http).mailConfigured,false);
 assert.equal(createProviders({...gmail,gmailSender:'doctor@example.com\r\nBcc: other@example.com'},http).mailConfigured,false);
 const provider=createProviders(gmail,http);
 await assert.rejects(provider.sendMail('patient@example.com\r\nBcc: other@example.com','Subject','body','key'),/Invalid email/);
 await assert.rejects(provider.sendMail('patient@example.com','Subject\r\nBcc: other@example.com','body','key'),/Invalid email/);
 assert.equal(calls,0);
});

test('Gmail delivers HTML paragraph spacing alongside the unchanged plain-text fallback',async()=>{
 const requests:{url:string;init?:RequestInit}[]=[];
 const http:typeof fetch=async(input,init)=>{requests.push({url:String(input),init});return String(input).includes('oauth2.googleapis.com')?response({access_token:'send-only-token',expires_in:3600}):response({id:'sent'});};
 const provider=createProviders({...config,emailProvider:'gmail',gmailSender:'doctor@example.com',enableEmail:true},http);
 const text='Dear Client,\n\nYour fee is ₹1,500.\n\nBank Transfer:';
 const html='<p style="padding-bottom:20px">Dear Client,</p><p>Your fee is ₹1,500.</p>';
 await provider.sendMail('client@example.com','Payment details',text,'formatted-payment',html);
 const send=requests.find(request=>request.url.includes('gmail.googleapis.com'))!;
 const mime=Buffer.from(JSON.parse(String(send.init!.body)).raw,'base64url').toString('utf8');
 assert.match(mime,/Content-Type: multipart\/alternative;/);
 const boundary=mime.match(/boundary="([^"]+)"/)![1];
 const parts=mime.split('--'+boundary).slice(1,-1);
 assert.equal(parts.length,2);
 const decode=(part:string)=>Buffer.from(part.split('\r\n\r\n')[1].trim().replaceAll('\r\n',''),'base64').toString('utf8');
 assert.match(parts[0],/Content-Type: text\/plain; charset=UTF-8/);
 assert.match(parts[1],/Content-Type: text\/html; charset=UTF-8/);
 assert.equal(decode(parts[0]),text);assert.equal(decode(parts[1]),html);
 assert.ok(mime.endsWith('--'+boundary+'--\r\n'));
});

test('Resend receives both the HTML and plain-text versions of a formatted payment email',async()=>{
 let body:any;
 const http:typeof fetch=async(_input,init)=>{body=JSON.parse(String(init?.body));return response({id:'sent'});};
 const provider=createProviders({...config,emailProvider:'resend',resendKey:'key',mailFrom:'doctor@example.com'},http);
 await provider.sendMail('client@example.com','Payment details','Plain copy','formatted-payment','<p>Spaced copy</p>');
 assert.equal(body.text,'Plain copy');assert.equal(body.html,'<p>Spaced copy</p>');
});

test('weekday blocks create one IST recurrence, unblock safely and restore a cancelled series',async()=>{
 let event:any=null;const writes:{method:string;data:any}[]=[];
 const http:typeof fetch=async(input,init)=>{
  const url=String(input),method=init?.method||'GET';
  if(url.includes('oauth2.googleapis.com'))return response({access_token:'a',expires_in:3600});
  if(method==='GET')return event?response(event):response({},404);
  if(method==='DELETE'){event={...event,status:'cancelled'};writes.push({method,data:null});return new Response(null,{status:204});}
  event=JSON.parse(String(init?.body));writes.push({method,data:event});return response(event);
 };
 const provider=createProviders(config,http);
 await provider.syncClosedWeekday('Tuesday',true,'2026-11-30');await provider.syncClosedWeekday('Tuesday',true,'2026-11-30');
 assert.equal(writes.length,1);assert.deepEqual(writes[0].data.recurrence,['RRULE:FREQ=WEEKLY;BYDAY=TU']);
 assert.equal(writes[0].data.start.dateTime,'2026-12-01T00:00:00+05:30');assert.equal(writes[0].data.end.dateTime,'2026-12-02T00:00:00+05:30');
 assert.equal(writes[0].data.transparency,'opaque');assert.equal(writes[0].data.attendees,undefined);
 const id=event.id;await provider.syncClosedWeekday('Tuesday',false,'2026-11-30');assert.equal(event.status,'cancelled');
 await provider.syncClosedWeekday('Tuesday',true,'2026-11-30');assert.equal(writes.at(-1)!.method,'PUT');assert.equal(event.status,'confirmed');assert.equal(event.id,id);
});

test('Sheets payment log is atomic and retry-safe after a committed request times out',async()=>{
 const {PAYMENT_REGISTER_HEADERS}=await import('./paymentRegister');let inserted=false,writes=0;let written:any;
 const booking={id:'private-booking-id',referenceNo:'APT-TEST',patientName:'=HYPERLINK("evil")',patientEmail:'sample@example.com',patientPhone:'+919876543210',dateOfBirth:'1994-05-17',preferredLanguage:'Malayalam',serviceId:'consultation',consultingFor:'Consultation',durationMin:20,fee:1500,startMs:Date.parse('2026-12-03T11:30:00+05:30'),createdAt:'2026-12-01T06:00:00Z',paymentVerifiedAt:'2026-12-01T07:45:30Z',paymentStatus:'paid',reason:'=IMPORTDATA("evil")'} as any;
 const http:typeof fetch=async(input,init:RequestInit={})=>{
  const url=String(input);
  if(url.includes('oauth2.googleapis.com'))return response({access_token:'a',expires_in:3600});
  if(url.endsWith('/developerMetadata:search'))return response({matchedDeveloperMetadata:inserted?[{developerMetadata:{}}]:[]});
  if(url.endsWith(':batchUpdate')){writes++;written=JSON.parse(String(init.body));inserted=true;throw new Error('Timeout after commit');}
  if(url.includes('/values/'))return response({values:[PAYMENT_REGISTER_HEADERS]});
  return response({sheets:[{properties:{sheetId:7,title:'Payments'}}]});
 };
 const api=createProviders({...config,enableSheets:true,paymentSpreadsheetId:'private-register',paymentSheetId:7},http);
 await assert.rejects(api.syncPaymentRegister(booking),/Timeout/);await api.syncPaymentRegister(booking);assert.equal(writes,1);
 assert.equal(written.requests[0].insertDimension.range.startIndex,1);
 const cells=written.requests[1].updateCells.rows[0].values;
 assert.deepEqual(cells[1].userEnteredValue,{stringValue:booking.patientName});assert.deepEqual(cells[13].userEnteredValue,{stringValue:booking.reason});
 assert.deepEqual(cells[3].userEnteredValue,{stringValue:'+919876543210'});assert.equal(cells[8].userEnteredValue.numberValue,1500);
 const paymentDate=new Date((cells[11].userEnteredValue.numberValue-25569)*86400000).toISOString();assert.ok(paymentDate.startsWith('2026-12-01T13:15:30'));
 assert.equal(written.requests[2].createDeveloperMetadata.developerMetadata.visibility,'DOCUMENT');
 assert.ok(!JSON.stringify(written).includes('accessHash'));
});

test('Sheets adapter fails closed for unpaid bookings, missing connection and changed register headers',async()=>{
 const {PAYMENT_REGISTER_HEADERS}=await import('./paymentRegister');let writes=0,reads=0;
 const http:typeof fetch=async(input,init:RequestInit={})=>{reads++;const url=String(input);if(url.includes('oauth2.googleapis.com'))return response({access_token:'a',expires_in:3600});if(url.endsWith('developerMetadata:search'))return response({});if(url.includes('/values/'))return response({values:[[...PAYMENT_REGISTER_HEADERS].reverse()]});if(url.endsWith(':batchUpdate'))writes++;return response({sheets:[{properties:{sheetId:0,title:'Payments'}}]});};
 const b={id:'a',paymentStatus:'pending'} as any;
 await assert.rejects(createProviders(config,http).syncPaymentRegister(b),/not connected/);assert.equal(reads,0);
 const api=createProviders({...config,enableSheets:true,paymentSpreadsheetId:'register',paymentSheetId:0},http);
 await assert.rejects(api.syncPaymentRegister(b),/verified payments/);assert.equal(reads,0);
 await assert.rejects(api.syncPaymentRegister({...b,paymentStatus:'paid',paymentVerifiedAt:'2026-12-01T06:00:00Z'}),/headers have changed/);assert.equal(writes,0);
});

test('test cleanup deletes only booking-owned Calendar events without sending emails',async()=>{
 const booking={id:'12345678-1234-1234-1234-123456789abc',calendarEventId:'event-1'} as any;
 let owner='different-booking';let gone=false;const deletes:string[]=[];
 const http:typeof fetch=async(input,init:RequestInit={})=>{
  const url=String(input);
  if(url.includes('oauth2.googleapis.com'))return response({access_token:'a',expires_in:3600});
  if(init.method==='DELETE'){deletes.push(url);gone=true;return new Response(null,{status:204});}
  if(gone)return new Response(null,{status:410});
  return response({id:'event-1',extendedProperties:{private:{nivaBookingId:owner}}});
 };
 const providers=createProviders(config,http);
 await assert.rejects(providers.archiveBookingEvent(booking),/not owned/);assert.equal(deletes.length,0);
 owner=booking.id;await providers.archiveBookingEvent(booking);await providers.archiveBookingEvent(booking);
 assert.equal(deletes.length,1);assert.ok(deletes[0].endsWith('/event-1?sendUpdates=none'));
});


test('confirmed booking title repair preserves Calendar time, attendees and Meet, and is idempotent',async()=>{
 const booking={id:'12345678-1234-1234-1234-123456789abc',calendarEventId:'owned-event',patientName:'  Asha   Mathew  ',consultingFor:'Couple Therapy'} as any;
 let event:any={id:'owned-event',summary:'Online consultation',start:{dateTime:'2026-12-04T12:00:00+05:30'},end:{dateTime:'2026-12-04T12:20:00+05:30'},hangoutLink:'https://meet.google.com/existing',attendees:[{email:'patient@example.com',responseStatus:'accepted'}],extendedProperties:{private:{nivaBookingId:booking.id}}};
 const before=structuredClone(event);let writes=0;
 const http:typeof fetch=async(input,init:RequestInit={})=>{
  const url=String(input);
  if(url.includes('oauth2.googleapis.com'))return response({access_token:'a',expires_in:3600});
  if(init.method==='PATCH'){
   assert.ok(url.endsWith('/owned-event?sendUpdates=none'));
   const patch=JSON.parse(String(init.body));assert.deepEqual(patch,{summary:'Asha Mathew · Couple Therapy'});
   writes++;event={...event,...patch};
  }
  return response(event);
 };
 const providers=createProviders(config,http);
 await providers.syncBookingTitle(booking);await providers.syncBookingTitle(booking);
 assert.equal(writes,1);
 for(const key of ['id','start','end','hangoutLink','attendees','extendedProperties'])assert.deepEqual(event[key],before[key]);
});

test('Calendar title repair fails closed for missing, cancelled and unrelated events',async()=>{
 const booking={id:'booking-id',patientName:'Test Patient',calendarEventId:'event-1'} as any;
 let state='unrelated',writes=0;
 const http:typeof fetch=async(input,init:RequestInit={})=>{
  if(String(input).includes('oauth2.googleapis.com'))return response({access_token:'a',expires_in:3600});
  if(init.method==='PATCH')writes++;
  if(state==='missing')return response({},404);
  return response({id:'event-1',summary:'Online consultation',status:state==='cancelled'?'cancelled':'confirmed',extendedProperties:{private:{nivaBookingId:'some-other-booking'}}});
 };
 const providers=createProviders(config,http);
 for(const value of ['unrelated','missing','cancelled']){state=value;await assert.rejects(providers.syncBookingTitle(booking));}
 assert.equal(writes,0);
});


test('Calendar titles show the booked service for every offering without copying intake data',async()=>{
 for(const service of SERVICES) {
  let written:any;
  const http:typeof fetch=async(input,init:RequestInit={})=>{
   const url=String(input);
   if(url.includes('oauth2.googleapis.com'))return response({access_token:'a',expires_in:3600});
   if(url.endsWith('/freeBusy'))return response({calendars:{'bookings@example.com':{busy:[]}}});
   if(init.method==='POST'){written=JSON.parse(String(init.body));return response({...written,hangoutLink:'https://meet.google.com/test',attendees:[{email:'patient@example.com'}]});}
   return response({items:[]});
  };
  await createProviders(config,http).syncBooking({id:'12345678-1234-1234-1234-123456789abc',patientName:'Test Patient',patientEmail:'patient@example.com',serviceId:service.id,consultingFor:service.name,reason:'PRIVATE INTAKE NOTE',dateOfBirth:'1990-01-01',startMs:Date.now()+60000,endMs:Date.now()+3600000} as any);
  assert.equal(written.summary,`Test Patient · ${service.name}`);
  assert.ok(!JSON.stringify(written).includes('PRIVATE INTAKE NOTE'));assert.ok(!JSON.stringify(written).includes('1990-01-01'));
 }
});
