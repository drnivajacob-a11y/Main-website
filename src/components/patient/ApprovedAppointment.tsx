import React, {useState} from 'react';
import {CalendarDays, Clock3, Video, Check, ArrowUpRight, Copy, RefreshCw, CircleAlert, LoaderCircle} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {Appointment} from '../../types';

export function ApprovedAppointment({appointment, onReturn, onBookAgain}: {appointment: Appointment; onReturn: () => void; onBookAgain: () => void}) {
  const {refreshPatientBooking}=useApp();
  const [refreshing,setRefreshing]=useState(false);
  const [feedback,setFeedback]=useState('');
  const [error,setError]=useState('');
  const awaitingPayment=appointment.status==='approved' || appointment.calendarStatus==='waiting_payment';
  const confirmed=appointment.status==='confirmed' && appointment.calendarStatus==='synced';
  const conflict=appointment.calendarStatus==='conflict';
  const meetingUrl=confirmed && appointment.meetingUrl?.startsWith('https://meet.google.com/') ? appointment.meetingUrl : undefined;
  const start=new Date(`${appointment.date}T${appointment.time}:00+05:30`);
  const date=start.toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});
  const formatTime=(value:Date)=>value.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit',hour12:true,timeZone:'Asia/Kolkata'}).toUpperCase();
  const StatusIcon=confirmed?Check:conflict?CircleAlert:Clock3;

  const refresh=async()=>{
    setRefreshing(true);setError('');setFeedback('');
    try{await refreshPatientBooking(appointment.id);setFeedback('Appointment status updated.');}
    catch(err){setError((err as Error).message);}
    finally{setRefreshing(false);}
  };
  const copyLink=async()=>{
    if(!meetingUrl)return;
    setError('');setFeedback('');
    try{await navigator.clipboard.writeText(meetingUrl);setFeedback('Meeting link copied.');}
    catch{setError('Could not copy the link. You can open Google Meet using the button above.');}
  };

  return <div className="approved-appointment" data-status={conflict?'review':confirmed?'confirmed':awaitingPayment?'payment':'preparing'}>
    <div className="approved-kicker"><StatusIcon size={15} aria-hidden="true"/>{confirmed?'Appointment confirmed':conflict?'Scheduling review':'Request approved'}</div>
    <h1>{confirmed?'A little time, just for you.':conflict?'Let’s find the right time.':'Your request is approved.'}</h1>
    <p className="approved-intro">{appointment.patientName}, {confirmed?'your time with Dr. Niva is confirmed. Your session details are below.':conflict?'there is a scheduling conflict. Please contact the practice to arrange another time.':awaitingPayment?'please complete the payment using the details in your approval email, then share the screenshot on WhatsApp. The practice will verify payment before confirming your appointment.':'your payment has been verified. We’re preparing your Google Meet link, which will appear here once your calendar appointment is ready.'}</p>

    <section className="approved-summary" aria-labelledby="approved-service-title">
      <div className="approved-summary-top"><div><p className="approved-detail-label">Your appointment</p><h3 id="approved-service-title">{appointment.consultingFor || 'Consultation'}</h3></div><span className="approved-online"><Video size={14} aria-hidden="true"/> Online</span></div>
      <dl className="approved-details">
        <div><dt><CalendarDays size={16} aria-hidden="true"/> Date</dt><dd>{date}</dd></div>
        <div><dt><Clock3 size={16} aria-hidden="true"/> Time <span>IST</span></dt><dd>{formatTime(start)} <span className="approved-time-dash">–</span> {formatTime(new Date(start.getTime()+appointment.durationMin*60000))}</dd></div>
      </dl>
      <div className="approved-reference"><span>{appointment.durationMin}-minute session</span><span>Reference <strong>{appointment.referenceNo}</strong></span></div>
    </section>

    <section className="approved-meeting" aria-label="Join your online session">
      {meetingUrl ? <>
        <a className="approved-join" href={meetingUrl} target="_blank" rel="noopener noreferrer"><span><Video size={19} aria-hidden="true"/> Join Google Meet</span><ArrowUpRight size={19} aria-hidden="true"/></a>
        <p className="approved-meeting-note">Join at your scheduled time. Google Meet opens in a new tab.</p>
      </> : <div className="approved-waiting"><span>{conflict?<CircleAlert size={20} aria-hidden="true"/>:<Clock3 size={20} aria-hidden="true"/>}</span><div><h4>{conflict?'Your meeting link is on hold':awaitingPayment?'Payment verification comes next':'Your meeting link is on its way'}</h4><p>{conflict?'The practice will review your time before a meeting link is shared.':awaitingPayment?'Your appointment is confirmed only after the practice verifies payment. Your Google Meet link will then be shared by email.':'You can stay on this page or return later. Your link will also be sent in a Google Calendar invitation once ready.'}</p></div></div>}
      {awaitingPayment && <div className="approved-payment-next"><p>Amount due <strong>{new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(appointment.fee)}</strong> · {appointment.durationMin} minutes</p><a href="https://wa.me/917736508553" target="_blank" rel="noopener noreferrer">Share payment screenshot on WhatsApp ↗</a><p className="muted">+91 77365 08553 · Check your approval email for bank and UPI details.</p></div>}
      <div className="approved-tools">
        {meetingUrl && <button type="button" onClick={copyLink}><Copy size={14} aria-hidden="true"/> Copy meeting link</button>}
        <button type="button" disabled={refreshing} onClick={refresh} aria-busy={refreshing}>{refreshing?<LoaderCircle className="approved-spinner" size={14} aria-hidden="true"/>:<RefreshCw size={14} aria-hidden="true"/>}{refreshing?'Checking…':'Refresh status'}</button>
      </div>
      <div className="approved-feedback" aria-live="polite" role="status">{feedback}</div>
      {error && <p className="error" role="alert">{error}</p>}
    </section>

    <div className="approved-footer"><button type="button" onClick={onReturn}>Return to website</button><button type="button" onClick={onBookAgain}>Request another appointment</button></div>
  </div>;
}
