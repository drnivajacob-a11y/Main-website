import type { CalendarEvent } from './providers';
export function isCalendarAvailability(event:CalendarEvent) {
  return ['session','consultation'].includes(event.extendedProperties?.private?.nivaAvailability||'')
    || ['Niva availability · Session','Niva availability · Consultation'].includes(event.summary||'');
}
// Transparent availability events are distinct from actual busy appointments.
export function calendarSlotMatches(event:CalendarEvent,start:number,end:number,consultation:boolean) {
  const kind=consultation?'consultation':'session';
  return event.status!=='cancelled' && event.transparency==='transparent'
    && (event.extendedProperties?.private?.nivaAvailability===kind || event.summary===`Niva availability · ${consultation?'Consultation':'Session'}`)
    && !!event.start.dateTime && !!event.end.dateTime
    && Date.parse(event.start.dateTime)===start && Date.parse(event.end.dateTime)>=end;
}
export function calendarSlotStarts(events:CalendarEvent[],date:string,duration:number,consultation:boolean) {
  const format=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'});
  const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  return [...new Set(events.filter(event=>{
    const start=Date.parse(event.start.dateTime||'');
    return Number.isFinite(start) && format.format(start)===date && calendarSlotMatches(event,start,start+duration*60000,consultation);
  }).map(event=>time.format(Date.parse(event.start.dateTime!))))].sort();
}
