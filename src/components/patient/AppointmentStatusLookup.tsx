import {useEffect, useRef, useState} from 'react';
import {ArrowLeft, ArrowRight, LockKeyhole, Mail, ChevronRight} from 'lucide-react';
import {parsePhoneNumberFromString, getCountryCallingCode, CountryCode} from 'libphonenumber-js';
import {Appointment} from '../../types';
import {InternationalPhone} from './InternationalPhone';
import {api, savedAccess, loadBooking, rememberAccess} from '../../utils/api';

type Details={name:string;email:string;phone:string;country:CountryCode;national:string};
const initialDetails:Details={name:'',email:'',phone:'',country:'IN',national:''};
const newest=(items:Appointment[])=>items.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
const statusLabel=(appointment:Appointment)=>({pending:'Awaiting review',approved:'Awaiting payment verification',confirmed:appointment.calendarStatus==='synced'?'Confirmed':'Approved',upcoming:'Confirmed',rejected:'Declined',cancelled:'Cancelled',completed:'Completed',blocked:'Unavailable'}[appointment.status]);

export function AppointmentStatusLookup({onFound,onBack}:{onFound:(appointment:Appointment)=>void;onBack:()=>void}) {
  const [error,setError]=useState('');
  const [feedback,setFeedback]=useState('');
  const [challenge,setChallenge]=useState('');
  const [code,setCode]=useState('');
  const [busy,setBusy]=useState(false);
  const [details,setDetails]=useState(initialDetails);
  const [cooldown,setCooldown]=useState(0);
  const [emailAvailable,setEmailAvailable]=useState<boolean|null>(null);
  const [saved,setSaved]=useState<Appointment[]>([]);
  const [verified,setVerified]=useState<Appointment[]|null>(null);
  const codeInput=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    let active=true;
    void api<{emailConnected:boolean}>('/config').then(data=>{if(active)setEmailAvailable(data.emailConnected);}).catch(()=>{});
    void Promise.all(Object.keys(savedAccess()).map(id=>loadBooking(id).catch(()=>null))).then(items=>{if(active)setSaved(newest(items.filter((item):item is Appointment=>!!item)));});
    return()=>{active=false;};
  },[]);
  useEffect(()=>{if(challenge)codeInput.current?.focus();},[challenge]);
  useEffect(()=>{if(!cooldown)return;const timer=window.setTimeout(()=>setCooldown(value=>Math.max(0,value-1)),1000);return()=>window.clearTimeout(timer);},[cooldown]);

  const startVerification=async(value:Details)=>{
    const response=await api<{challengeId:string}>('/lookup/start',{method:'POST',body:JSON.stringify({name:value.name,email:value.email,phone:value.phone})});
    setChallenge(response.challengeId);setCode('');setCooldown(60);
  };
  const reset=()=>{setChallenge('');setCode('');setError('');setFeedback('');setVerified(null);};
  const requests=(items:Appointment[])=>items.map(appointment=><button type="button" key={appointment.id} className="status-saved-item" onClick={()=>onFound(appointment)}><span><strong>{appointment.consultingFor||'Consultation'}</strong><span>{new Date(`${appointment.date}T12:00:00+05:30`).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'})} · {appointment.time} IST</span><small>{statusLabel(appointment)} · {appointment.referenceNo}</small></span><ChevronRight size={16} aria-hidden="true"/></button>);

  return <div className="status-lookup">
    <p className="status-lookup-eyebrow">YOUR APPOINTMENT</p>
    <h1>{verified?'Choose your appointment':challenge?'Check your email':'Appointment status'}</h1>
    <p className="status-lookup-intro">{verified?'Select a request to view its latest status and session details.':challenge?<>If your details match a booking, a six-digit code will be sent to <strong>{details.email}</strong>.</>:'Find your request using the details you booked with.'}</p>

    {!challenge&&!verified&&saved.length>0&&<section className="status-saved" aria-label="Appointments saved on this device"><p className="status-section-label">Saved on this device</p>{requests(saved.slice(0,3))}<p className="status-saved-caption">Or find another appointment below.</p></section>}
    {verified ? <div className="status-saved status-verified">{requests(verified)}<button type="button" className="status-text-button" onClick={reset}>Use different details</button></div> : <>
      {emailAvailable===false&&!challenge&&<div className="status-service-note" role="status"><Mail size={18} aria-hidden="true"/><p>Email checks are temporarily unavailable. You can open an appointment saved on this device, use your private booking link, or <a href="mailto:drnivajacob@gmail.com">contact the practice</a>.</p></div>}
      <form className="appointment-status-lookup" onSubmit={async event=>{
        event.preventDefault();const data=new FormData(event.currentTarget);setBusy(true);setError('');setFeedback('');
        try{
          if(challenge){
            const response=await api<{results:{appointment:Appointment;accessToken:string}[]}>('/lookup/verify',{method:'POST',body:JSON.stringify({challengeId:challenge,code})});
            for(const result of response.results)rememberAccess(result.appointment.id,result.accessToken);
            const matches=newest(response.results.map(result=>result.appointment));
            if(matches.length===1)onFound(matches[0]);else if(matches.length)setVerified(matches);else setError('No matching appointment was found. Check your booking details and try again.');
          }else{
            const country=String(data.get('phoneCountry')) as CountryCode,national=String(data.get('phoneNational'));
            const phone=parsePhoneNumberFromString(national,country);
            if(!phone?.isPossible()||phone.countryCallingCode!==getCountryCallingCode(country))throw new Error('Enter a valid phone number for the selected country code.');
            const value:Details={name:String(data.get('name')).trim(),email:String(data.get('email')).trim().toLowerCase(),phone:phone.number,country,national};setDetails(value);
            const matches=saved.filter(item=>item.patientName.toLowerCase()===value.name.toLowerCase()&&item.patientEmail===value.email&&item.patientPhone===value.phone);
            if(matches.length===1){onFound(matches[0]);return;}
            if(matches.length>1){setVerified(matches);return;}
            await startVerification(value);
          }
        }catch(err){setError((err as Error).message);}finally{setBusy(false);}
      }}>
        {challenge ? <div className="status-code-panel"><label htmlFor="lookup-code">Email verification code</label><input ref={codeInput} id="lookup-code" className="status-code-input" name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required placeholder="000000" value={code} onChange={event=>setCode(event.target.value.replace(/\D/g,'').slice(0,6))} aria-describedby="lookup-code-help"/><p id="lookup-code-help">The code expires in 10 minutes. Check your spam folder if it hasn’t arrived.</p></div> : <div className="status-lookup-fields"><label>Full name<input name="name" autoComplete="name" required maxLength={100} placeholder="Your full name" defaultValue={details.name}/></label><label>Email address<input name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" defaultValue={details.email}/></label><InternationalPhone initialCountry={details.country} initialNumber={details.national}/></div>}
        {error&&<p className="error" role="alert">{error}</p>}
        <button type="submit" className="primary status-lookup-submit" disabled={busy||(!challenge&&emailAvailable===false&&saved.length===0)||(!!challenge&&code.length!==6)} aria-busy={busy}>{busy?(challenge?'Verifying…':'Checking…'):challenge?'Verify and view appointment':'Continue'}</button>
        {!challenge&&<p className="status-privacy-note"><LockKeyhole size={13} aria-hidden="true"/><span>On a new device, we verify your email first.</span></p>}
        {challenge&&<div className="status-code-actions"><button type="button" className="status-text-button" disabled={busy||cooldown>0} onClick={async()=>{setBusy(true);setError('');setFeedback('');try{await startVerification(details);setFeedback('A new code has been requested. If your details match, it will arrive shortly.');}catch(err){setError((err as Error).message);}finally{setBusy(false);}}}>{cooldown>0?`Resend code in ${cooldown}s`:'Resend code'}</button><button type="button" className="status-text-button" disabled={busy} onClick={reset}>Use different details</button></div>}
        <p className="status-lookup-feedback" role="status" aria-live="polite">{feedback}</p>
      </form>
    </>}
    <div className="status-lookup-footer"><button type="button" className="appointment-status-return" onClick={onBack} disabled={busy}><ArrowLeft size={15} aria-hidden="true"/> Back to booking</button><a href="mailto:drnivajacob@gmail.com">Need help? <ArrowRight size={13} aria-hidden="true"/></a></div>
  </div>;
}
