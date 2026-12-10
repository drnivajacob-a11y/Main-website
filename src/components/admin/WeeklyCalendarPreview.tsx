import {api} from '../../utils/api';
import { useEffect, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, ArrowUpRight, Mail, Phone, Video } from 'lucide-react';
import type {CalendarPreviewEvent, CalendarPreviewBooking} from '../../types';
import { CONSULTATION_CONCERNS } from '../../data/bookingOptions';

const istDate = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());
const addDays = (date: string, days: number) => {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const mondayOf = (date: string) => addDays(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7));
const label = (date: string, options: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', {...options, timeZone: 'UTC'});


const formatTime=(value:string)=>new Date(value).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit',hour12:true,timeZone:'Asia/Kolkata'}).toUpperCase();
const bookingStatus=(booking:CalendarPreviewBooking)=>booking.calendarStatus==='conflict'?'Needs review':({pending:'Awaiting review',approved:'Awaiting payment verification',confirmed:booking.calendarStatus==='synced'?'Confirmed':'Approved',upcoming:'Scheduled',rejected:'Declined',cancelled:'Cancelled',completed:'Completed',blocked:'Unavailable'}[booking.status]);

function CalendarAppointmentRow({event}:{event:CalendarPreviewEvent}) {
  const booking=event.booking;
  const duration=event.start.dateTime&&event.end.dateTime
    ? Math.round((Date.parse(event.end.dateTime)-Date.parse(event.start.dateTime))/60000) : undefined;
  const meetingUrl=event.hangoutLink?.startsWith('https://meet.google.com/')?event.hangoutLink:undefined;
  return <article className="calendar-appointment-row">
    <div className="calendar-appointment-time">
      <span className="calendar-field-label">Appointment time</span>
      <time dateTime={event.start.dateTime||event.start.date}>{event.start.dateTime?formatTime(event.start.dateTime):'All day'}</time>
      {event.end.dateTime&&<span className="calendar-appointment-end">to {formatTime(event.end.dateTime)}</span>}
      <small>{duration&&duration>0?`${duration} min · IST`:event.start.dateTime?'IST':''}</small>
    </div>
    <div className="calendar-appointment-info">
      <div className="calendar-appointment-heading"><h4>{booking?.patientName||event.summary||'Private event'}</h4><span className={`calendar-appointment-badge ${booking?.calendarStatus==='synced'?'is-confirmed':''}`}>{booking?bookingStatus(booking):event.isBlocked?'Blocked time':'Calendar event'}</span></div>
      {booking&&<>
        <p className="calendar-appointment-service">{booking.consultingFor||'Consultation'} <span>· Online</span></p>
        <dl className="calendar-appointment-contact">
          <div><dt><Mail size={15} aria-hidden="true"/> Email</dt><dd><a href={`mailto:${encodeURIComponent(booking.patientEmail)}`}>{booking.patientEmail}</a></dd></div>
          <div><dt><Phone size={15} aria-hidden="true"/> Phone</dt><dd><a href={`tel:${booking.patientPhone}`}>{booking.patientPhone}</a></dd></div>
          {booking.dateOfBirth&&<div><dt>Date of birth</dt><dd>{new Date(booking.dateOfBirth+'T12:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})}</dd></div>}
          {booking.preferredLanguage&&<div><dt>Preferred language</dt><dd>{booking.preferredLanguage}</dd></div>}
          {booking.patientGender&&<div><dt>Gender</dt><dd>{booking.patientGender}</dd></div>}
          {booking.consultationConcerns?.length ? <div><dt>Consultation focus</dt><dd>{CONSULTATION_CONCERNS.filter(concern=>booking.consultationConcerns?.includes(concern.value)).map(concern=>concern.label).join(' · ')}</dd></div> : null}
        </dl>
        <dl className="calendar-appointment-meta">
          <div><dt>Booking reference</dt><dd>{booking.referenceNo}</dd></div>
          <div><dt>Session fee</dt><dd>{new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(booking.fee)}</dd></div>
        </dl>
      </>}
    </div>
    {(meetingUrl||event.htmlLink?.startsWith('https://'))&&<div className="calendar-appointment-actions">{meetingUrl&&<a className="calendar-appointment-join" href={meetingUrl} target="_blank" rel="noopener noreferrer"><Video size={17} aria-hidden="true"/> Join Google Meet</a>}{event.htmlLink?.startsWith('https://')&&<a className="calendar-appointment-open" href={event.htmlLink} target="_blank" rel="noopener noreferrer">View in Calendar <ArrowUpRight size={15} aria-hidden="true"/></a>}</div>}
  </article>;

}

export function WeeklyCalendarPreview({onManageAvailability}:{onManageAvailability?:(date?:string)=>void}={}) {
  const [today, setToday] = useState(istDate);
  // null follows the current week; a selected week remains fixed during navigation.
  const [selectedWeek, setSelectedWeek] = useState<string | null>(null);
  const week = selectedWeek || mondayOf(today);
  const [calendar,setCalendar]=useState<{connected:boolean;events:CalendarPreviewEvent[];updatedAt?:string;closedWeekdays?:string[];blocks?:{start:string;end:string}[]}|null>(null);
  const [error,setError]=useState('');
  useEffect(()=>{let active=true;setCalendar(null);setError('');const refresh=()=>api<{connected:boolean;events:CalendarPreviewEvent[];updatedAt?:string;closedWeekdays?:string[];blocks?:{start:string;end:string}[]}>(`/admin/calendar?start=${week}`).then(data=>{if(active){setCalendar(data);setError('');}}).catch(err=>{if(active){setCalendar(null);setError(err.message);}});void refresh();const timer=window.setInterval(refresh,60_000);const visible=()=>{if(!document.hidden)void refresh();};document.addEventListener('visibilitychange',visible);return()=>{active=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',visible);};},[week]);
  const eventDay=(dateTime:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(dateTime));
  const eventsForDay=(day:string)=>(calendar?.events||[]).filter(event=>event.start.date ? event.start.date<=day&&(event.end.date||event.start.date)>day : event.start.dateTime&&eventDay(event.start.dateTime)===day);
  const days = Array.from({length: 7}, (_, index) => addDays(week, index));
  useEffect(() => {
    const timer = window.setInterval(() => setToday(istDate()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  return <section className="weekly-calendar" aria-labelledby="weekly-calendar-title">
    <div className="weekly-calendar-top">
      <div><p className="eyebrow">YOUR WEEK AT A GLANCE</p><h2 id="weekly-calendar-title">Weekly appointments</h2><p className="muted">Booked sessions from Google Calendar · India Standard Time</p></div>
      <div className="calendar-manage-actions"><span className="calendar-connection-badge"><span/> {calendar?.connected?'Connected':error?'Unavailable':calendar?'Not connected':'Loading…'}</span>{onManageAvailability&&<button type="button" onClick={()=>onManageAvailability()}>Manage availability</button>}</div>
    </div>
    <div className="weekly-calendar-toolbar">
      <div className="weekly-calendar-navigation"><button type="button" aria-label="Previous week" onClick={() => setSelectedWeek(addDays(week, -7))}><ChevronLeft size={17}/></button><button type="button" onClick={() => {setToday(istDate()); setSelectedWeek(null);}}>This week</button><button type="button" aria-label="Next week" onClick={() => setSelectedWeek(addDays(week, 7))}><ChevronRight size={17}/></button></div>
      <p aria-live="polite">{label(week, {day: 'numeric', month: 'short', year: 'numeric'})} – {label(days[6], {day: 'numeric', month: 'short', year: 'numeric'})}</p>
    </div>
    <div className="weekly-days" aria-label="Weekly calendar preview">
      {days.map(day => {
        const start=Date.parse(day+'T00:00:00+05:30');
        const closed=day>=today&&(calendar?.closedWeekdays?.includes(label(day,{weekday:'long'}))||calendar?.blocks?.some(block=>Date.parse(block.start)<=start&&Date.parse(block.end)>=start+86400000));
        return <button type="button" key={day} className={`weekly-day ${day === today ? 'is-today' : ''} ${closed?'is-closed':''}`} aria-current={day === today ? 'date' : undefined} aria-label={`Manage availability for ${label(day,{weekday:'long',day:'numeric',month:'long'})}`} disabled={!onManageAvailability||day<today} onClick={()=>onManageAvailability?.(day)}><span>{label(day, {weekday: 'short'})}</span><strong>{label(day, {day: 'numeric'})}</strong>{day === today && <small>Today</small>}<div className="weekly-day-placeholder">{calendar?.connected ? <small>{eventsForDay(day).length} {eventsForDay(day).length===1?'event':'events'}{closed&&<em>Bookings closed</em>}</small> : <><span/><span/></>}</div></button>;
      })}
    </div>
    {error ? <p className="error" role="alert">{error}</p> : calendar?.connected ? <div className="calendar-event-list">{calendar.events.length===0 ? <p className="muted">No events in Google Calendar for this week.</p> : days.filter(day=>eventsForDay(day).length).map(day=><div key={day}><h3>{label(day,{weekday:'long',day:'numeric',month:'short'})}</h3>{eventsForDay(day).map(event=><CalendarAppointmentRow key={event.id} event={event}/>)}</div>)}</div> : <div className="calendar-awaiting-connection"><span className="calendar-awaiting-icon"><CalendarDays size={25} strokeWidth={1.3} aria-hidden="true"/></span><h3>Your calendar will live here.</h3><p>Once Google Calendar is connected, this view will show the selected week’s booked appointments and update as your calendar changes.</p><span className="calendar-setup-later">{calendar?'Calendar credentials pending':'Loading calendar status…'}</span></div>}
    <div className="weekly-calendar-footer"><span>{calendar?.connected ? `Auto-refreshes every minute · Last updated ${new Date(calendar.updatedAt!).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'})} IST` : 'No calendar events have been loaded.'}</span><a href="https://calendar.google.com/" target="_blank" rel="noopener noreferrer">Open Google Calendar <ArrowUpRight size={14} aria-hidden="true"/></a></div>
  </section>;
}
