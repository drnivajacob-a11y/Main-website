import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Booking } from './store';
import {PAYMENT_REGISTER_HEADERS, PREVIOUS_PAYMENT_REGISTER_HEADERS, paymentRegisterCells, type PaymentRegisterRecord} from './paymentRegister';
import {REVIEW_REGISTER_HEADERS, reviewRegisterCells, type PatientReview} from './reviewRegister';
export type Config = {
  encryptionKey?:string; gatewaySecret?:string; enablePayments?:boolean; enableCalendar?:boolean; enableEmail?:boolean; calendarSlots?:boolean;
  appUrl: string; adminPassword: string; production: boolean; databasePath: string;
  razorpayKey?: string; razorpaySecret?: string; webhookSecret?: string;
  resendKey?: string; mailFrom?: string; emailProvider?: 'gmail'|'resend'; gmailSender?: string;
  enableSheets?: boolean; paymentSpreadsheetId?: string; paymentSheetId?: number; reviewSpreadsheetId?: string; reviewSheetId?: number;
  calendarId?: string; googleClientId?: string; googleClientSecret?: string; googleRefreshToken?: string;
};
export class AppError extends Error { constructor(public status:number,message:string){super(message);} }
export const requireValue = (condition:unknown,status:number,message:string) => {if(!condition) throw new AppError(status,message);};
export const validHmac = (body:string|Buffer,signature:string|undefined,key:string) => {
  if(typeof signature!=='string' || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  return timingSafeEqual(Buffer.from(signature,'hex'),createHmac('sha256',key).update(body).digest());
};
export type CalendarEvent = {id:string;summary?:string;start:{dateTime?:string;date?:string};end:{dateTime?:string;date?:string};htmlLink?:string;hangoutLink?:string;status?:string;attendees?:{email:string;[key:string]:unknown}[];transparency?:string;extendedProperties?:{private?:Record<string,string>}};
export function createProviders(config:Config, http:typeof fetch=fetch) {
  async function json(url:string,init:RequestInit={},missingOkay=false) {
    const response=await http(url,{...init,redirect:'error',signal:AbortSignal.timeout(15_000)});
    if(init.method==='DELETE' && (response.status===404||response.status===204)) return {};
    if(missingOkay && (response.status===404||response.status===410))return null;
    if(!response.ok) throw new AppError(502,`Provider request failed (${response.status}).`);
    return response.json() as Promise<any>;
  }
  const googleConfigured=!!(config.googleClientId&&config.googleClientSecret&&config.googleRefreshToken);
  const calendarConfigured=config.enableCalendar!==false&&!!config.calendarId&&googleConfigured;
  const validMailbox=(value:string)=>/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(value);
  const mailConfigured=config.enableEmail!==false&&(config.emailProvider==='gmail'
    ? googleConfigured&&!!config.gmailSender&&validMailbox(config.gmailSender)
    : !!(config.resendKey&&config.mailFrom));
  const sheetsConfigured=!!(config.enableSheets && googleConfigured && /^[a-zA-Z0-9_-]+$/.test(config.paymentSpreadsheetId||'') && Number.isInteger(config.paymentSheetId) && config.paymentSheetId!>=0);
  const reviewSheetsConfigured=!!(config.enableSheets && googleConfigured && /^[a-zA-Z0-9_-]+$/.test(config.reviewSpreadsheetId||'') && Number.isInteger(config.reviewSheetId) && config.reviewSheetId!>=0);
  let googleToken={value:'',expires:0};
  async function googleAccessToken() {
    requireValue(googleConfigured,503,'Google authorization is not configured yet.');
    if(googleToken.expires<Date.now()) {
      const data=await json('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:config.googleClientId!,client_secret:config.googleClientSecret!,refresh_token:config.googleRefreshToken!,grant_type:'refresh_token'})});
      googleToken={value:data.access_token,expires:Date.now()+(Number(data.expires_in)-60)*1000};
    }
    return googleToken.value;
  }
  async function google(path:string,init:RequestInit={},missingOkay=false) {
    requireValue(calendarConfigured,503,'Google Calendar is not connected yet.');
    return json(`https://www.googleapis.com/calendar/v3/${path}`,{...init,headers:{'Content-Type':'application/json',Authorization:`Bearer ${await googleAccessToken()}`,...init.headers}},missingOkay);
  }
  const calendarPath=`calendars/${encodeURIComponent(config.calendarId||'')}/events`;
  const bookingTitle=(booking:Booking)=>{
    const name=booking.patientName?.replace(/\s+/g,' ').trim();
    const service=booking.consultingFor?.replace(/\s+/g,' ').trim();
    requireValue(name,409,'The confirmed appointment needs a patient name.');
    requireValue(service,409,'The confirmed appointment needs a selected service.');
    return `${name} · ${service}`;
  };
  async function updateBookingTitle(booking:Booking,event:CalendarEvent|null) {
    requireValue(event&&event.status!=='cancelled',409,'The appointment is no longer active in Google Calendar.');
    requireValue(event!.extendedProperties?.private?.nivaBookingId===booking.id,409,'This calendar event is not owned by this booking.');
    const summary=bookingTitle(booking);
    if(event!.summary===summary)return event!;
    // Only the title changes. Preserve the doctor's Calendar edits, attendees
    // and Meet conference; do not resend confirmation/invitation emails.
    return google(`${calendarPath}/${encodeURIComponent(event!.id)}?sendUpdates=none`,{method:'PATCH',body:JSON.stringify({summary})}) as Promise<CalendarEvent>;
  }
  async function listEvents(start:string,end:string):Promise<CalendarEvent[]> {
    let pageToken='';const events:CalendarEvent[]=[];
    do {const params=new URLSearchParams({timeMin:start,timeMax:end,singleEvents:'true',orderBy:'startTime',showDeleted:'false',maxResults:'2500',timeZone:'Asia/Kolkata',...(pageToken?{pageToken}:{})});const data=await google(`${calendarPath}?${params}`);events.push(...(data.items||[]));pageToken=data.nextPageToken||'';}while(pageToken);
    return events.filter(event=>event.status!=='cancelled');
  }
  async function busy(start:number,end:number) {
    const data=await google('freeBusy',{method:'POST',body:JSON.stringify({timeMin:new Date(start).toISOString(),timeMax:new Date(end).toISOString(),items:[{id:config.calendarId}]})});
    const calendar=data.calendars?.[config.calendarId!];requireValue(calendar&&!calendar.errors,502,'Could not check Google Calendar availability.');
    return calendar.busy as {start:string;end:string}[];
  }
  async function syncBooking(booking:Booking) {
    // A deterministic Google event ID makes retries safe, including a timeout after insertion.
    const eventId='b'+booking.id.replaceAll('-','');
    const summary=bookingTitle(booking);
    const existing=(await listEvents(new Date(booking.startMs-1).toISOString(),new Date(booking.endMs+1).toISOString())).find(event=>event.id===eventId);
    let event=existing;
    if(!event) {
      requireValue(!(await busy(booking.startMs,booking.endMs)).length,409,'This appointment conflicts with Google Calendar. Staff review is required.');
      // Generate the conference before inviting the patient, so the invitation has its join link.
      event=await google(calendarPath+'?sendUpdates=none&conferenceDataVersion=1',{method:'POST',body:JSON.stringify({id:eventId,summary,start:{dateTime:new Date(booking.startMs).toISOString(),timeZone:'Asia/Kolkata'},end:{dateTime:new Date(booking.endMs).toISOString(),timeZone:'Asia/Kolkata'},extendedProperties:{private:{nivaBookingId:booking.id}},conferenceData:{createRequest:{requestId:eventId,conferenceSolutionKey:{type:'hangoutsMeet'}}}})}) as CalendarEvent;
    }
    else if(event.summary!==summary)event=await updateBookingTitle(booking,event);
    if(event.hangoutLink && /^https:\/\/meet\.google\.com\//.test(event.hangoutLink) && !(event.attendees||[]).some(guest=>guest.email.toLowerCase()===booking.patientEmail.toLowerCase())) {
      event=await google(`${calendarPath}/${eventId}?sendUpdates=all`,{method:'PATCH',body:JSON.stringify({attendees:[...(event.attendees||[]),{email:booking.patientEmail}]})}) as CalendarEvent;
    }
    return event;
  }
  const paymentConfigured=config.enablePayments!==false&&!!(config.razorpayKey&&config.razorpaySecret);
  async function razorpay(path:string,init:RequestInit={}) {
    requireValue(paymentConfigured,503,'Live payments are not configured yet.');
    return json(`https://api.razorpay.com/v1/${path}`,{...init,headers:{'Content-Type':'application/json',Authorization:'Basic '+Buffer.from(`${config.razorpayKey}:${config.razorpaySecret}`).toString('base64')}});
  }
  return {
    calendarConfigured,paymentConfigured,mailConfigured,sheetsConfigured,reviewSheetsConfigured,listEvents,busy,syncBooking,
    async syncPaymentRegister(booking:PaymentRegisterRecord) {
      requireValue(sheetsConfigured,503,'The payment register is not connected to Google Sheets yet.');
      requireValue(booking.paymentStatus==='paid' && !!booking.paymentVerifiedAt && Number.isFinite(Date.parse(booking.paymentVerifiedAt)),409,'Only verified payments can be written to the register.');
      const base=`https://sheets.googleapis.com/v4/spreadsheets/${config.paymentSpreadsheetId}`;
      const request=async(suffix:string,init:RequestInit={})=>json(base+suffix,{...init,headers:{Authorization:`Bearer ${await googleAccessToken()}`,'Content-Type':'application/json'}});
      const marker={metadataKey:'niva_verified_payment',metadataValue:createHash('sha256').update(booking.id).digest('hex'),visibility:'DOCUMENT'};
      const matched=await request('/developerMetadata:search',{method:'POST',body:JSON.stringify({dataFilters:[{developerMetadataLookup:marker}]})});
      if(matched.matchedDeveloperMetadata?.length)return;
      const meta=await request('?fields=sheets(properties(sheetId,title))');
      const sheet=meta.sheets?.find((s:any)=>s.properties.sheetId===config.paymentSheetId)?.properties;
      requireValue(sheet,409,'The payment register tab is missing. Staff setup is required.');
      const range=`'${sheet.title.replaceAll("'","''")}'!A1:P1`;
      const header=await request('/values/'+encodeURIComponent(range));
      const headerRow=header.values?.[0]||[];
      if(JSON.stringify(headerRow)===JSON.stringify(PREVIOUS_PAYMENT_REGISTER_HEADERS)) {
        const addRange=`'${sheet.title.replaceAll("'","''")}'!O1:P1`;
        await request('/values/'+encodeURIComponent(addRange)+'?valueInputOption=RAW',{method:'PUT',body:JSON.stringify({values:[PAYMENT_REGISTER_HEADERS.slice(14)]})});
        await request(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[
          {repeatCell:{range:{sheetId:config.paymentSheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:14,endColumnIndex:16},cell:{userEnteredFormat:{backgroundColor:{red:0.2,green:0.17,blue:0.15},textFormat:{fontFamily:'Arial',fontSize:10,bold:true,foregroundColor:{red:1,green:0.97,blue:0.88}},verticalAlignment:'MIDDLE',wrapStrategy:'WRAP'}},fields:'userEnteredFormat'}},
          {updateDimensionProperties:{range:{sheetId:config.paymentSheetId,dimension:'COLUMNS',startIndex:14,endIndex:16},properties:{pixelSize:190},fields:'pixelSize'}},
        ]})});
      } else requireValue(JSON.stringify(headerRow)===JSON.stringify(PAYMENT_REGISTER_HEADERS),409,'Payment register headers have changed. Review the register before retrying.');
      // The caller holds the durable database transaction lock. Insert, values and
      // retry marker are one atomic Google request, including timeout-after-commit.
      await request(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[
        {insertDimension:{range:{sheetId:config.paymentSheetId,dimension:'ROWS',startIndex:1,endIndex:2},inheritFromBefore:false}},
        {updateCells:{start:{sheetId:config.paymentSheetId,rowIndex:1,columnIndex:0},rows:[{values:paymentRegisterCells(booking)}],fields:'userEnteredValue,userEnteredFormat'}},
        {createDeveloperMetadata:{developerMetadata:{...marker,location:{dimensionRange:{sheetId:config.paymentSheetId,dimension:'ROWS',startIndex:1,endIndex:2}}}}},
        {autoResizeDimensions:{dimensions:{sheetId:config.paymentSheetId,dimension:'ROWS',startIndex:1,endIndex:2}}},
      ]})});
    },
    async syncPatientReview(review:PatientReview) {
      requireValue(reviewSheetsConfigured,503,'The private review register is not connected to Google Sheets yet.');
      requireValue(review.bookingId && review.referenceNo && review.patientName && review.patientEmail && review.review,409,'The review register record is incomplete.');
      const base=`https://sheets.googleapis.com/v4/spreadsheets/${config.reviewSpreadsheetId}`;
      const request=async(suffix:string,init:RequestInit={})=>json(base+suffix,{...init,headers:{Authorization:`Bearer ${await googleAccessToken()}`,'Content-Type':'application/json'} });
      const metadata=await request('?fields=sheets(properties(sheetId,title))');
      const sheet=metadata.sheets?.find((s:any)=>s.properties.sheetId===config.reviewSheetId)?.properties;
      requireValue(sheet,409,'The review register tab is missing. Check its gid in the Google Sheet link.');
      const escapedTitle=sheet.title.replaceAll("'","''");
      const range=`'${escapedTitle}'!A1:I1`;
      const header=await request('/values/'+encodeURIComponent(range));
      if(!header.values?.length || !header.values[0]?.length) {
        await request('/values/'+encodeURIComponent(range)+'?valueInputOption=RAW',{method:'PUT',body:JSON.stringify({values:[REVIEW_REGISTER_HEADERS]})});
        await request(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[
          {updateSheetProperties:{properties:{sheetId:config.reviewSheetId,gridProperties:{frozenRowCount:1}},fields:'gridProperties.frozenRowCount'}},
          {repeatCell:{range:{sheetId:config.reviewSheetId,startRowIndex:0,endRowIndex:1},cell:{userEnteredFormat:{backgroundColor:{red:0.2,green:0.17,blue:0.15},textFormat:{fontFamily:'Arial',fontSize:10,bold:true,foregroundColor:{red:1,green:0.97,blue:0.88}},verticalAlignment:'MIDDLE',wrapStrategy:'WRAP'}},fields:'userEnteredFormat'}},
          {updateDimensionProperties:{range:{sheetId:config.reviewSheetId,dimension:'ROWS',startIndex:0,endIndex:1},properties:{pixelSize:42},fields:'pixelSize'}},
          {setBasicFilter:{filter:{range:{sheetId:config.reviewSheetId,startRowIndex:0,endRowIndex:1000,startColumnIndex:0,endColumnIndex:9}}}},
          {autoResizeDimensions:{dimensions:{sheetId:config.reviewSheetId,dimension:'COLUMNS',startIndex:0,endIndex:9}}},
          {updateDimensionProperties:{range:{sheetId:config.reviewSheetId,dimension:'COLUMNS',startIndex:5,endIndex:6},properties:{pixelSize:420},fields:'pixelSize'}},
          {updateDimensionProperties:{range:{sheetId:config.reviewSheetId,dimension:'COLUMNS',startIndex:7,endIndex:9},properties:{pixelSize:210},fields:'pixelSize'}},
        ]})});
      } else requireValue(JSON.stringify(header.values[0])===JSON.stringify(REVIEW_REGISTER_HEADERS),409,'Review register headers differ from the expected format. Keep row 1 unchanged and review the sheet before retrying.');
      const marker={metadataKey:'niva_patient_review',metadataValue:createHash('sha256').update(review.id).digest('hex'),visibility:'DOCUMENT'};
      const found=await request('/developerMetadata:search',{method:'POST',body:JSON.stringify({dataFilters:[{developerMetadataLookup:marker}]})});
      const matched=found.matchedDeveloperMetadata?.[0];
      // A retry after Google committed the row must never reset a doctor's manual decision.
      if(matched)return;
      const requests:any[]=[];
      let rowIndex=1;
      requests.push({insertDimension:{range:{sheetId:config.reviewSheetId,dimension:'ROWS',startIndex:1,endIndex:2},inheritFromBefore:false}});
      requests.push({updateCells:{start:{sheetId:config.reviewSheetId,rowIndex,columnIndex:0},rows:[{values:reviewRegisterCells(review)}],fields:'userEnteredValue,userEnteredFormat'}});
      requests.push({setDataValidation:{range:{sheetId:config.reviewSheetId,startRowIndex:rowIndex,endRowIndex:rowIndex+1,startColumnIndex:6,endColumnIndex:7},rule:{condition:{type:'ONE_OF_LIST',values:[{userEnteredValue:'Pending review'},{userEnteredValue:'Approved for testimonial'},{userEnteredValue:'Not approved'}]},strict:true,showCustomUi:true}}});
      requests.push({createDeveloperMetadata:{developerMetadata:{...marker,location:{dimensionRange:{sheetId:config.reviewSheetId,dimension:'ROWS',startIndex:rowIndex,endIndex:rowIndex+1}}}}});
      requests.push({autoResizeDimensions:{dimensions:{sheetId:config.reviewSheetId,dimension:'ROWS',startIndex:rowIndex,endIndex:rowIndex+1}}});
      await request(':batchUpdate',{method:'POST',body:JSON.stringify({requests})});
    },
    getBookingEvent:(booking:Booking)=>google(`${calendarPath}/${encodeURIComponent(booking.calendarEventId||('b'+booking.id.replaceAll('-','')))}`,{},true) as Promise<CalendarEvent|null>,
    async syncBookingTitle(booking:Booking) {
      const id=booking.calendarEventId||('b'+booking.id.replaceAll('-',''));
      return updateBookingTitle(booking,await google(`${calendarPath}/${encodeURIComponent(id)}`,{},true) as CalendarEvent|null);
    },
    async archiveBookingEvent(booking:Booking) {
      const id=booking.calendarEventId||('b'+booking.id.replaceAll('-',''));
      const path=`${calendarPath}/${encodeURIComponent(id)}`;
      const event=await google(path,{},true) as CalendarEvent|null;
      if(!event||event.status==='cancelled')return;
      requireValue(event.extendedProperties?.private?.nivaBookingId===booking.id,409,'This calendar event is not owned by this booking. Review it in Google Calendar.');
      // Test cleanup must not send cancellation emails or touch availability templates.
      await google(path+'?sendUpdates=none',{method:'DELETE'});
    },
    async syncBlock(block:{id:string;start:string;end:string},remove:boolean) {
      const id='a'+block.id.replaceAll('-','');
      if(remove){await google(`${calendarPath}/${id}`,{method:'DELETE'});return;}
      const events=await listEvents(block.start,block.end);
      if(events.some(event=>event.id===id))return;
      await google(calendarPath,{method:'POST',body:JSON.stringify({id,summary:'Unavailable',start:{dateTime:block.start,timeZone:'Asia/Kolkata'},end:{dateTime:block.end,timeZone:'Asia/Kolkata'},transparency:'opaque',extendedProperties:{private:{nivaBlockId:block.id}}})});
    },
    async syncClosedWeekday(day:string,closed:boolean,today:string) {
      const names=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
      const index=names.indexOf(day);requireValue(index>=0,400,'Invalid weekday.');
      const id='c'+createHash('sha256').update('niva-closed-weekday:'+day).digest('hex').slice(0,32);
      const existing=await google(`${calendarPath}/${id}`,{},true);
      requireValue(!existing || existing.status==='cancelled' || existing.extendedProperties?.private?.nivaClosedWeekday===day,409,'Calendar weekday block needs review.');
      if(!closed) {if(existing)await google(`${calendarPath}/${id}`,{method:'DELETE'});return;}
      if(existing && existing.status!=='cancelled')return;
      const start=new Date(today+'T12:00:00Z');
      start.setUTCDate(start.getUTCDate()+((index-((start.getUTCDay()+6)%7)+7)%7));
      const end=new Date(start);end.setUTCDate(end.getUTCDate()+1);
      await google(existing?`${calendarPath}/${id}`:calendarPath,{method:existing?'PUT':'POST',body:JSON.stringify({id,status:'confirmed',summary:'Unavailable',start:{dateTime:start.toISOString().slice(0,10)+'T00:00:00+05:30',timeZone:'Asia/Kolkata'},end:{dateTime:end.toISOString().slice(0,10)+'T00:00:00+05:30',timeZone:'Asia/Kolkata'},recurrence:[`RRULE:FREQ=WEEKLY;BYDAY=${['MO','TU','WE','TH','FR','SA','SU'][index]}`],transparency:'opaque',extendedProperties:{private:{nivaClosedWeekday:day}}})});
    },
    createOrder:(booking:Pick<Booking,'fee'|'referenceNo'>)=>razorpay('orders',{method:'POST',body:JSON.stringify({amount:booking.fee*100,currency:'INR',receipt:booking.referenceNo})}),
    getPayment:(id:string)=>razorpay(`payments/${encodeURIComponent(id)}`),
    async sendMail(to:string,subject:string,text:string,idempotencyKey:string,html?:string) {
      requireValue(mailConfigured,503,'Email delivery is not configured yet.');
      if(config.emailProvider==='gmail') {
        requireValue(validMailbox(to)&&!/[\r\n]/.test(subject),400,'Invalid email message.');
        // Gmail needs RFC 2822 MIME encoded as base64url. A stable Message-ID helps
        // identify retries; Gmail does not promise idempotent delivery on timeout.
        const messageId=createHash('sha256').update(idempotencyKey).digest('hex');
        const encodeBody=(body:string)=>Buffer.from(body,'utf8').toString('base64').match(/.{1,76}/g)?.join('\r\n')||'';
        const boundary=`niva-${messageId}`;
        const contentType=html ? `multipart/alternative; boundary="${boundary}"` : 'text/plain; charset=UTF-8';
        const body=html ? [
          `--${boundary}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', encodeBody(text),
          `--${boundary}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', encodeBody(html),
          `--${boundary}--`, '',
        ].join('\r\n') : encodeBody(text);
        const message=[`From: Niva Appointments <${config.gmailSender}>`,`To: ${to}`,`Subject: =?UTF-8?B?${Buffer.from(subject,'utf8').toString('base64')}?=`,`Date: ${new Date().toUTCString()}`,`Message-ID: <${messageId}@niva-appointments.local>`,'MIME-Version: 1.0',`Content-Type: ${contentType}`,...(html?[]:['Content-Transfer-Encoding: base64']),'',body].join('\r\n');
        await json('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',headers:{Authorization:`Bearer ${await googleAccessToken()}`,'Content-Type':'application/json'},body:JSON.stringify({raw:Buffer.from(message,'utf8').toString('base64url')})});
        return;
      }
      await json('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${config.resendKey}`,'Content-Type':'application/json','Idempotency-Key':idempotencyKey},body:JSON.stringify({from:config.mailFrom,to:[to],subject,text,...(html?{html}:{})})});
    },
  };
}
export type Providers=ReturnType<typeof createProviders>;
