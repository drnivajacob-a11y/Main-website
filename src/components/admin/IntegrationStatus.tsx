import { useEffect, useState } from 'react';
import { api } from '../../utils/api';
export function IntegrationStatus() {
  const [data,setData]=useState<{calendarConnected:boolean;paymentsConnected:boolean;emailConnected:boolean;sheetsConnected:boolean;reviewRegisterConnected:boolean}|null>(null);
  const [jobs,setJobs]=useState<{id:number;kind:string;status:string;last_error?:string}[]>([]);
  const [registerUrl,setRegisterUrl]=useState('');
  const [reviewRegisterUrl,setReviewRegisterUrl]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const refresh=async()=>{const [config,result,register,reviews]=await Promise.all([api<any>('/config'),api<{jobs:typeof jobs}>('/admin/jobs'),api<{url?:string}>('/admin/payment-register'),api<{url?:string}>('/admin/review-register')]);setData(config);setRegisterUrl(register.url||'');setReviewRegisterUrl(reviews.url||'');setJobs(result.jobs.filter(job=>job.status!=='done'));};
  useEffect(()=>{void refresh().catch(err=>setError(err.message));},[]);
  return <section className="practice-card integration-status"><h2>Connected services</h2><div className="integration-badges">{[['Calendar',data?.calendarConnected],['Email',data?.emailConnected],['Google Sheets',data?.sheetsConnected],['Review register',data?.reviewRegisterConnected]].map(([name,ready])=><span key={String(name)}>{name} <strong>{!data?'Checking…':ready?'Configured':'Setup pending'}</strong></span>)}<span>Appointment payments <strong>Bank / UPI · admin verification</strong></span></div>{registerUrl&&<p className="muted"><a href={registerUrl} target="_blank" rel="noopener noreferrer">Open private payment register ↗</a></p>}{reviewRegisterUrl&&<p className="muted"><a href={reviewRegisterUrl} target="_blank" rel="noopener noreferrer">Open private review register ↗</a></p>}{jobs.length>0&&<><p className="muted">{jobs.length} queued or blocked delivery {jobs.length===1?'job':'jobs'}.</p><details><summary>View pending jobs</summary>{jobs.map(job=><p className="muted" key={job.id}>{job.kind.replaceAll('_',' ')} · {job.status}{job.last_error?' · '+job.last_error:''}</p>)}</details><button type="button" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await api('/admin/jobs/retry',{method:'POST',body:'{}'});await refresh();}catch(err){setError((err as Error).message);}finally{setBusy(false);}}}>{busy?'Retrying…':'Retry after configuring services'}</button></>}{error&&<p role="alert" className="error">{error}</p>}</section>;
}
