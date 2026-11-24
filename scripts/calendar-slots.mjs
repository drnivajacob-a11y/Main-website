// One-time recurring availability setup. Run without --apply to review first.
// Credentials come from server-only environment variables, never CLI arguments.
import {createHash} from 'node:crypto';
const weekdays=['MO','TU','WE','TH','FR','SA'];
const consultations=process.argv.includes('--include-consultations');
const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const first=new Date(`${date}T12:00:00+05:30`);first.setUTCDate(first.getUTCDate()+1);
if(first.getUTCDay()===0)first.setUTCDate(first.getUTCDate()+1);
const firstDate=first.toISOString().slice(0,10);
const rows=[['12:00','13:15','session'],['13:30','14:45','session'],['15:30','16:45','session'],['18:00','19:15','session'],['19:30','20:20','session'],...(consultations?[['11:30','11:50','consultation'],['15:00','15:20','consultation'],['17:30','17:50','consultation']]:[])];
const events=rows.map(([start,end,kind])=>({
 id:'v'+createHash('sha256').update(`niva-availability-v1:${kind}:${start}`).digest('hex'),
 summary:`Niva availability · ${kind==='session'?'Session':'Consultation'}`,
 description:'Website availability. Move or delete this occurrence to change the times offered on the Niva booking page. Keep this event marked Free. This is an availability window, not a booked appointment.',
 start:{dateTime:`${firstDate}T${start}:00+05:30`,timeZone:'Asia/Kolkata'},
 end:{dateTime:`${firstDate}T${end}:00+05:30`,timeZone:'Asia/Kolkata'},
 recurrence:[`RRULE:FREQ=WEEKLY;BYDAY=${weekdays.join(',')}`],
 transparency:'transparent',visibility:'private',
 extendedProperties:{private:{nivaAvailability:kind}},
}));
if(!process.argv.includes('--apply')){
 console.log(JSON.stringify({mode:'review only',timeZone:'Asia/Kolkata',firstDate,weekdays,slots:rows.map(([start,end,kind])=>({start,end,kind})),note:'75-minute couple therapy fits the first four session windows. The final session ends at 20:20 and therefore offers only 50-minute therapy. Consultation windows are excluded unless --include-consultations is supplied.'},null,2));
}else{
 const required=['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REFRESH_TOKEN','GOOGLE_CALENDAR_ID'];
 if(required.some(key=>!process.env[key]))throw new Error('Missing server-side Google configuration.');
 const tokenResponse=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID,client_secret:process.env.GOOGLE_CLIENT_SECRET,refresh_token:process.env.GOOGLE_REFRESH_TOKEN,grant_type:'refresh_token'})});
 if(!tokenResponse.ok)throw new Error(`Google authorization failed (${tokenResponse.status}).`);
 const {access_token}=await tokenResponse.json();
 const headers={Authorization:`Bearer ${access_token}`,'Content-Type':'application/json'};
 const base=`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(process.env.GOOGLE_CALENDAR_ID)}/events`;
 let created=0,existing=0;
 for(const event of events){
  const found=await fetch(`${base}/${event.id}`,{headers});
  if(found.ok){const prior=await found.json();if(prior.extendedProperties?.private?.nivaAvailability!==event.extendedProperties.private.nivaAvailability)throw new Error('Existing event ownership could not be verified.');existing++;continue;}
  if(found.status!==404)throw new Error(`Calendar lookup failed (${found.status}).`);
  const result=await fetch(`${base}?sendUpdates=none`,{method:'POST',headers,body:JSON.stringify(event)});
  if(!result.ok)throw new Error(`Availability creation failed (${result.status}).`);
  created++;
 }
 console.log(JSON.stringify({created,existing,calendarSlotsReady:true}));
}
