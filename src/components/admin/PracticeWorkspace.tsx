import { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { CalendarDays, ClipboardCheck, LogOut, ArrowUpRight, Check, X, Clock3, CalendarHeart } from 'lucide-react';
import { EventsCommunity } from './EventsCommunity';
import { IntegrationStatus } from './IntegrationStatus';
import { AvailabilityWorkspace } from './AvailabilityWorkspace';
import { WeeklyCalendarPreview } from './WeeklyCalendarPreview';
import { CONSULTATION_CONCERNS } from '../../data/bookingOptions';

export const PracticeWorkspace = () => {
  const app = useApp();
  const [tab, setTab] = useState<'week' | 'approvals' | 'events' | 'availability'>('week');
  const [availabilityDate,setAvailabilityDate]=useState<string|undefined>();
  const manageAvailability=(date?:string)=>{setAvailabilityDate(date);setTab('availability');};
  const [filter, setFilter] = useState('pending');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string|null>(null);
  const [verifyId, setVerifyId] = useState<string|null>(null);
  const [paymentAcknowledged, setPaymentAcknowledged] = useState(false);
  const [actionError, setActionError] = useState('');
  const awaitingPayment = app.appointments.filter(appointment => appointment.status === 'approved');
  const review = async (id:string, status:'approved'|'rejected') => {
    setBusyId(id);setActionError('');
    try {await app.updateAppointmentStatus(id,status);if(status==='approved')setFilter('approved');}
    catch(error){setActionError((error as Error).message);}
    finally{setBusyId(null);}
  };
  const pending = app.appointments.filter(appointment => appointment.status === 'pending');
  const requests = app.appointments.filter(appointment => (filter === 'all' || appointment.status === filter) && `${appointment.patientName} ${appointment.patientEmail} ${appointment.referenceNo}`.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b) => b.createdAt.localeCompare(a.createdAt));
  const staffName = app.staffId === 'doctor' ? 'Dr. Niva Jacob' : app.associates.find(staff => staff.id === app.staffId)?.name || 'Associate';

  return <div className="practice-shell approvals-workspace">
    <aside className="practice-sidebar">
      <a href="/" onClick={event => {event.preventDefault();app.setActiveView('patient-home');}} className="practice-brand">Niva<span>ONLINE PRACTICE</span></a>
      <nav aria-label="Practice dashboard">
        <button type="button" className={tab === 'week' ? 'active' : ''} aria-current={tab === 'week' ? 'page' : undefined} onClick={() => setTab('week')}><CalendarDays size={18}/> This week</button>
        {app.can('appointments') && <button type="button" className={tab === 'approvals' ? 'active' : ''} aria-current={tab === 'approvals' ? 'page' : undefined} onClick={() => setTab('approvals')}><ClipboardCheck size={18}/> Approvals {pending.length + awaitingPayment.length > 0 && <small>{pending.length + awaitingPayment.length}</small>}</button>}
        {app.can('appointments') && <button type="button" className={tab === 'availability' ? 'active' : ''} aria-current={tab === 'availability' ? 'page' : undefined} onClick={()=>manageAvailability()}><CalendarDays size={18}/> Availability</button>}
        {app.can('appointments') && <button type="button" className={tab === 'events' ? 'active' : ''} aria-current={tab === 'events' ? 'page' : undefined} onClick={() => setTab('events')}><CalendarHeart size={18}/> Events & Community</button>}
      </nav>
      <div className="staff-badge"><strong>{staffName}</strong><span>Appointment workspace</span><button type="button" onClick={app.logoutAdmin}><LogOut size={15}/> Sign out</button></div>
    </aside>
    <div className="practice-main">
      <header><span>Online practice · IST</span><button type="button" onClick={() => app.setActiveView('patient-home')}>View website <ArrowUpRight size={15}/></button></header>
      <main>
        <div className="workspace-heading"><div><p className="eyebrow">A LITTLE SPACE TO STAY ORGANIZED</p><h1>{tab === 'week' ? 'Your week, in view.' : tab === 'events' ? 'Events & Community' : tab === 'availability' ? 'Calendar availability' : 'Appointment approvals'}</h1></div><span>{new Date().toLocaleDateString('en-IN', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata'})}</span></div>
        {tab === 'week' ? <>
          {app.can('appointments') && <button type="button" className="pending-requests-card" onClick={() => {setFilter(pending.length || !awaitingPayment.length ? 'pending' : 'approved'); setTab('approvals');}}><span className="pending-requests-icon"><ClipboardCheck size={21} strokeWidth={1.5}/></span><span><strong>{pending.length || !awaitingPayment.length ? `${pending.length} ${pending.length === 1 ? 'request' : 'requests'} awaiting review` : `${awaitingPayment.length} ${awaitingPayment.length === 1 ? 'payment' : 'payments'} awaiting verification`}</strong><small>Review requests and verify received payments before confirmation.</small></span><ArrowUpRight size={18}/></button>}
          <WeeklyCalendarPreview onManageAvailability={app.can('appointments')?manageAvailability:undefined}/><IntegrationStatus/>
        </> : !app.can('appointments') ? <div className="practice-card">Appointment approval access is restricted.</div> : tab === 'events' ? <EventsCommunity/> : tab === 'availability' ? <AvailabilityWorkspace initialDate={availabilityDate} onBack={()=>setTab('week')}/> : <>
          <div className="approval-session-note"><Clock3 size={15} aria-hidden="true"/><p>Approve a request to email payment details. After verifying the full bank or UPI payment, confirm payment below. Only then will Google Calendar and the Meet confirmation email be created.</p></div>
          <div className="toolbar"><input aria-label="Search requests" placeholder="Search name, email or reference" value={search} onChange={event => setSearch(event.target.value)}/><select aria-label="Filter requests by status" value={filter} onChange={event => setFilter(event.target.value)}><option value="pending">Awaiting review</option><option value="approved">Awaiting payment verification</option><option value="confirmed">Payment verified / confirmed</option><option value="rejected">Declined</option><option value="all">All requests</option></select></div>
          {actionError && <p className="error" role="alert">{actionError}</p>}<div className="appointment-list">{requests.map(appointment => <article className="practice-card approval-request" key={appointment.id}>
            <div className="appointment-top"><div><span className={`status-pill ${appointment.status}`}>{appointment.status === 'confirmed' ? appointment.calendarStatus==='synced'?'Calendar confirmed':appointment.calendarStatus==='conflict'?'Calendar conflict':'Payment verified · calendar pending' : appointment.status === 'approved' ? 'Awaiting payment verification' : appointment.status === 'rejected' ? 'Declined' : appointment.status === 'pending' ? 'Awaiting review' : appointment.status}</span><h2>{appointment.patientName}</h2><p>{appointment.consultingFor || appointment.serviceId} · {appointment.durationMin} min · Online</p><p className="muted">{appointment.patientEmail} · {appointment.patientPhone}</p></div><div><strong>{new Date(`${appointment.date}T12:00:00+05:30`).toLocaleDateString('en-IN', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata'})}</strong><p>{appointment.time} IST</p><small>{appointment.referenceNo}</small></div></div>
            {(appointment.dateOfBirth||appointment.preferredLanguage||appointment.patientGender)&&<dl className="approval-profile">{appointment.dateOfBirth&&<div><dt>Date of birth</dt><dd>{new Date(appointment.dateOfBirth+'T12:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})}</dd></div>}{appointment.preferredLanguage&&<div><dt>Preferred language</dt><dd>{appointment.preferredLanguage}</dd></div>}{appointment.patientGender&&<div><dt>Gender</dt><dd>{appointment.patientGender}</dd></div>}</dl>}
            {appointment.consultationConcerns?.length ? <p className="approval-request-reason"><strong>Consultation focus:</strong> {CONSULTATION_CONCERNS.filter(concern=>appointment.consultationConcerns?.includes(concern.value)).map(concern=>concern.label).join(' · ')}</p> : null}
            {appointment.reason && <p className="approval-request-reason">{appointment.reason}</p>}
            {appointment.status === 'pending' && <div className="quick-actions"><button type="button" className="primary" disabled={busyId!==null} onClick={() => void review(appointment.id, 'approved')}><Check size={15}/> Approve & email payment details</button><button type="button" disabled={busyId!==null} onClick={() => void review(appointment.id, 'rejected')}><X size={15}/> Decline</button></div>}
            {appointment.status === 'approved' && <div className="payment-review-panel">
              <p className="muted">Payment details are queued by email. Verify receipt of <strong>{new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(appointment.fee)}</strong> against the screenshot received on WhatsApp before confirming.</p>
              {verifyId === appointment.id ? <form className="payment-verification-form" onSubmit={async event=>{
                event.preventDefault();if(!paymentAcknowledged)return;setBusyId(appointment.id);setActionError('');
                try{await app.confirmAppointmentPayment(appointment.id);setVerifyId(null);setPaymentAcknowledged(false);setFilter('confirmed');}
                catch(error){setActionError((error as Error).message);}finally{setBusyId(null);}
              }}>
                <label className="check-label"><input type="checkbox" checked={paymentAcknowledged} onChange={event=>setPaymentAcknowledged(event.target.checked)}/><span>I have checked the bank or UPI receipt and verified the full payment was received.</span></label>
                <p className="muted">This confirms the appointment and sends the Google Meet link once Calendar synchronization succeeds.</p>
                <div className="quick-actions"><button type="submit" className="primary" disabled={!paymentAcknowledged || busyId!==null}>{busyId===appointment.id?'Confirming…':'Confirm payment & appointment'}</button><button type="button" disabled={busyId!==null} onClick={()=>{setVerifyId(null);setPaymentAcknowledged(false);}}>Cancel</button></div>
              </form> : <button type="button" disabled={busyId!==null} onClick={()=>{setVerifyId(appointment.id);setPaymentAcknowledged(false);setActionError('');}}>Verify received payment</button>}
            </div>}
            {appointment.paymentVerifiedAt && <p className="muted">Payment verified {new Date(appointment.paymentVerifiedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</p>}
            {appointment.status === 'confirmed' && <p className="muted">{appointment.calendarStatus==='synced'?'Google Calendar synchronized. The meeting link is ready.':appointment.calendarStatus==='conflict'?'Google Calendar has a conflict. Review this booking before confirming.':'Payment verified. Calendar synchronization and the Google Meet link are pending.'}</p>}
          </article>)}{requests.length === 0 && <div className="practice-card approvals-empty"><ClipboardCheck size={28} strokeWidth={1.2}/><h2>{filter === 'pending' && !search ? 'All caught up.' : 'No matching requests.'}</h2><p className="muted">{filter === 'pending' && !search ? 'New requests will appear here for your review.' : 'Try another filter or search.'}</p></div>}</div>
        </>}
      </main>
    </div>
  </div>;
};
