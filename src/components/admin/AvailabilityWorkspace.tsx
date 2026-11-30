import {useEffect,useState} from 'react';
import {CalendarDays, ShieldCheck, Trash2} from 'lucide-react';
import {api} from '../../utils/api';
import {BookingCalendar} from '../patient/BookingCalendar';
import {WEEKDAYS} from '../../data/bookingOptions';

type DateBlock={id:string;start:string;end:string;reason?:string;syncStatus:string};
const todayIST=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const nextDay=(date:string)=>{const day=new Date(date+'T12:00:00Z');day.setUTCDate(day.getUTCDate()+1);return day.toISOString().slice(0,10);};
const formatDate=(date:string)=>new Date(date).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});

const blockLabel=(block:DateBlock)=>{
 const time=(date:string)=>new Date(date).toLocaleTimeString('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 return time(block.start)==='00:00'&&time(block.end)==='00:00'?`${formatDate(block.start)} – ${formatDate(new Date(Date.parse(block.end)-1).toISOString())}`:`${formatDate(block.start)} ${time(block.start)} – ${formatDate(block.end)} ${time(block.end)} IST`;
};
export function AvailabilityWorkspace({initialDate,onBack}:{initialDate?:string;onBack:()=>void}) {
 const today=todayIST();
 const [closed,setClosed]=useState<string[]>([]),[saved,setSaved]=useState<string[]>([]),[blocks,setBlocks]=useState<DateBlock[]>([]);
 const [start,setStart]=useState(initialDate&&initialDate>=today?initialDate:today),[end,setEnd]=useState(initialDate&&initialDate>=today?initialDate:today),[reason,setReason]=useState('');
 const [ready,setReady]=useState(false);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const load=async(preserveDraft=false)=>{const data=await api<{closedWeekdays:string[];blocks:DateBlock[]}>('/admin/availability');if(!preserveDraft)setClosed(data.closedWeekdays);setSaved(data.closedWeekdays);setBlocks(data.blocks);setReady(true);};
 useEffect(()=>{let active=true;void api<{closedWeekdays:string[];blocks:DateBlock[]}>('/admin/availability').then(data=>{if(active){setClosed(data.closedWeekdays);setSaved(data.closedWeekdays);setBlocks(data.blocks);setReady(true);}}).catch(err=>{if(active)setError(err.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[]);
 const dirty=WEEKDAYS.some(day=>closed.includes(day)!==saved.includes(day));
 const perform=async(action:()=>Promise<unknown>,success:string,saveWeekdays=false)=>{setBusy(true);setError('');setMessage('');try{await action();await load(!saveWeekdays);setMessage(success);}catch(err){setError((err as Error).message);}finally{setBusy(false);}};
 return <div className="availability-workspace">
  <div className="availability-intro"><div><p className="eyebrow">YOUR SCHEDULE, YOUR CONTROL</p><h2>Manage availability</h2><p>Keep Google Calendar’s appointment slots, with extra control over days off and date blocks.</p></div><button type="button" onClick={onBack}>Back to weekly calendar</button></div>
  <div className="availability-notice"><ShieldCheck size={19} aria-hidden="true"/><p>Blocks stop new booking requests. Existing requests and appointments are kept, so review those before closing a date. Calendar updates are queued for sync.</p></div>
  {error&&<p className="error" role="alert">{error}</p>}{message&&<p className="availability-success" role="status">{message}</p>}
  {loading?<p role="status">Loading availability…</p>:!ready?<button type="button" onClick={async()=>{setLoading(true);setError('');try{await load();}catch(err){setError((err as Error).message);}finally{setLoading(false);}}}>Retry loading availability</button>:<>
   <section className="practice-card availability-section" aria-labelledby="weekly-rules-title"><div className="availability-section-heading"><div><h3 id="weekly-rules-title">Recurring weekdays</h3><p>Turn off a weekday to close it every week. Turning it on uses the time slots available in Google Calendar.</p></div><span className="availability-count">{closed.length} blocked {closed.length===1?'day':'days'}</span></div>
    <div className="availability-weekdays">{WEEKDAYS.map(day=><div key={day} className={`availability-weekday ${closed.includes(day)?'is-closed':''}`}><div><strong>{day}</strong><span>{closed.includes(day)?'Closed every week':'Uses Calendar slots'}</span></div><button type="button" role="switch" aria-label={`${day} accepts new bookings`} aria-checked={!closed.includes(day)} disabled={busy} onClick={()=>setClosed(current=>current.includes(day)?current.filter(value=>value!==day):[...current,day])}><span aria-hidden="true"/></button></div>)}</div>
    <div className="availability-save"><span>{dirty?'You have unsaved changes.':'Weekday rules are up to date.'}</span><button type="button" className="primary" disabled={busy||!dirty} onClick={()=>void perform(()=>api('/admin/availability/weekdays',{method:'PUT',body:JSON.stringify({closedWeekdays:closed})}),'Weekday availability saved. Google Calendar sync is queued.',true)}>{busy?'Saving…':'Save weekday availability'}</button></div>
   </section>
   <section className="practice-card availability-section" aria-labelledby="date-block-title"><div className="availability-section-heading"><div><h3 id="date-block-title">Block specific dates</h3><p>Choose one day or an inclusive date range for leave, holidays or other time off. All times use IST.</p></div><CalendarDays size={24} aria-hidden="true"/></div>
    <form className="availability-date-form" onSubmit={event=>{event.preventDefault();void perform(()=>api('/admin/blocks',{method:'POST',body:JSON.stringify({start:start+'T00:00:00+05:30',end:nextDay(end)+'T00:00:00+05:30',reason,keepExistingAppointments:true})}),'Dates blocked for new bookings. Google Calendar sync is queued.');}}>
     <div className="availability-date-fields"><BookingCalendar fieldId="availability-from" label="From date" value={start} disabled={busy} onChange={date=>{setStart(date);if(date>end)setEnd(date);}} available={date=>date>=today} availableLabel="Select a date to block"/><BookingCalendar fieldId="availability-through" label="Through date" value={end} disabled={busy} onChange={setEnd} available={date=>date>=start} availableLabel="Last date to block (included)"/><label><span className="availability-input-label">Label <small>Optional</small></span><input value={reason} disabled={busy} maxLength={120} onChange={event=>setReason(event.target.value)} placeholder="e.g. Leave or holiday"/></label></div>
     <button type="submit" className="primary" disabled={busy||!start||!end||end<start}>{busy?'Saving…':'Block selected dates'}</button>
    </form>
   </section>
   <section className="practice-card availability-section" aria-labelledby="blocked-dates-title"><div className="availability-section-heading"><div><h3 id="blocked-dates-title">Date blocks</h3><p>Remove a block to return to your Calendar’s available slots.</p></div></div>
    {blocks.length===0?<p className="availability-empty">No date blocks added. Recurring weekday rules still apply.</p>:<div className="availability-block-list">{[...blocks].sort((a,b)=>a.start.localeCompare(b.start)).map(block=><article key={block.id}><div><strong>{block.reason||'Time off'}</strong><p>{blockLabel(block)}</p><small>{block.syncStatus==='synced'?'Calendar synced':'Calendar sync pending'}</small></div><button type="button" disabled={busy} aria-label={`Remove ${block.reason||'time off'} block starting ${formatDate(block.start)}`} onClick={()=>void perform(()=>api(`/admin/blocks/${block.id}`,{method:'DELETE'}),'Date block removed. Calendar update is queued.')}><Trash2 size={16} aria-hidden="true"/> Remove block</button></article>)}</div>}
   </section>
  </>}
 </div>;
}
