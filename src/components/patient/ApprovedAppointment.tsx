import React, {useState} from 'react';
import {CalendarDays, Clock3, Video, Check, ArrowRight} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {Appointment} from '../../types';

export function ApprovedAppointment({appointment, onReturn, onBookAgain}: {appointment: Appointment; onReturn: () => void; onBookAgain: () => void}) {
  const {refreshPatientBooking}=useApp();
  const [refreshing,setRefreshing]=useState(false);
  const [error,setError]=useState('');
  const confirmed=appointment.calendarStatus==='synced';
  const conflict=appointment.calendarStatus==='conflict';
  const meetingUrl=confirmed && appointment.meetingUrl?.startsWith('https://meet.google.com/') ? appointment.meetingUrl : undefined;
  const date=new Date(`${appointment.date}T12:00:00+05:30`).toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Kolkata'});
  return <div className="approved-appointment" aria-live="polite">
    <div className="approved-kicker"><span><Check size={15} aria-hidden="true"/></span> {confirmed?'APPOINTMENT CONFIRMED':'REQUEST APPROVED'}</div>
    <h2>{confirmed?'A little time, just for you.':conflict?'Your time needs a review.':'Your request is approved.'}</h2>
    <p className="approved-intro">{appointment.patientName}, {confirmed?'your appointment is confirmed in Google Calendar. Use the link below to join at your scheduled time.':conflict?'the requested time conflicts with Google Calendar. Please contact the practice to arrange another time.':'your meeting link is being arranged. It will appear here and be sent by email once your appointment is confirmed in Google Calendar.'}</p>
    <div className="approved-summary">
      <div className="approved-summary-top"><span>{appointment.consultingFor || 'Consultation'}</span><span className="approved-online"><Video size={13} aria-hidden="true"/> Online</span></div>
      <div className="approved-summary-date"><span><CalendarDays size={16} aria-hidden="true"/>{date}</span><span><Clock3 size={16} aria-hidden="true"/>{appointment.time} IST</span></div>
      <div className="approved-reference"><span>{appointment.durationMin} minute session</span><span>{appointment.referenceNo}</span></div>
    </div>
    {meetingUrl && <a className="primary approved-pay" href={meetingUrl} target="_blank" rel="noopener noreferrer"><span><Video size={17} aria-hidden="true"/> Join Google Meet</span><ArrowRight size={17} aria-hidden="true"/></a>}
    {!meetingUrl && <p className="approved-payment-note">{conflict?'A meeting link will be shared after the practice resolves the scheduling conflict.':'Your meeting link is not ready yet. Check back here for updates.'}</p>}
    <button type="button" className="booking-status-trigger" disabled={refreshing} onClick={async()=>{setRefreshing(true);setError('');try{await refreshPatientBooking(appointment.id);}catch(err){setError((err as Error).message);}finally{setRefreshing(false);}}}>{refreshing?'Checking…':'Refresh appointment status'}</button>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="approved-footer"><button type="button" onClick={onReturn}>Return to website</button><button type="button" onClick={onBookAgain}>Request another appointment</button></div>
  </div>;
}
