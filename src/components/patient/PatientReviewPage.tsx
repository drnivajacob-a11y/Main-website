import { useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, LockKeyhole, Star } from 'lucide-react';
import { api } from '../../utils/api';

export function PatientReviewPage() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
  const [rating, setRating] = useState('');
  const [review, setReview] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token) { setError('This private feedback link is missing or incomplete.'); return; }
    setSubmitting(true);setError('');
    try {
      await api('/reviews',{method:'POST',headers:{Authorization:`Bearer ${token}`},body:JSON.stringify({rating:Number(rating),review})});
      setSubmitted(true);
    } catch (err) { setError((err as Error).message); }
    finally { setSubmitting(false); }
  };

  return <main className="patient-review-page">
    <a className="patient-review-brand" href="/">Dr. Niva Jacob<span>PSYCHIATRIST · SEXOLOGIST · THERAPIST</span></a>
    <section className="patient-review-card" aria-labelledby="review-title">
      {submitted ? <div className="patient-review-thanks" role="status"><span className="patient-review-icon"><CheckCircle2 size={24}/></span><p className="eyebrow">FEEDBACK RECEIVED</p><h1 id="review-title">Thank you for sharing.</h1><p>Your feedback has been sent privately to Dr. Niva. It will not be published automatically.</p><a href="/">Return to the website <ArrowRight size={16}/></a></div> : <>
        <p className="eyebrow">A PRIVATE INVITATION</p>
        <h1 id="review-title">Would you like to share a few words?</h1>
        <p className="patient-review-intro">If you feel comfortable, your feedback can help the practice understand what is working well and what could be better. Sharing is completely optional.</p>
        {!token ? <div className="patient-review-notice" role="alert"><LockKeyhole size={18}/> This private feedback link is missing or incomplete. Please open the invitation link from your email.</div> : <form onSubmit={submit}>
          <fieldset className="patient-review-rating"><legend>Your experience</legend><div role="radiogroup" aria-label="Rate your consultation" className="patient-review-stars">{[1,2,3,4,5].map(value=><label key={value} className={Number(rating)>=value?'selected':''}><input type="radio" name="rating" value={value} checked={rating===String(value)} onChange={e=>setRating(e.target.value)} required/><Star size={23} fill={Number(rating)>=value?'currentColor':'none'}/><span className="sr-only">{value} {value===1?'star':'stars'}</span></label>)}</div></fieldset>
          <label className="patient-review-label" htmlFor="review-text">What would you like to share?</label>
          <textarea id="review-text" value={review} onChange={e=>setReview(e.target.value)} minLength={10} maxLength={2500} rows={7} required placeholder="Share only what you feel comfortable sharing." aria-describedby="review-guidance"/>
          <div className="patient-review-guidance" id="review-guidance"><LockKeyhole size={16}/><p>Your review is anonymous to website visitors. Dr. Niva can see your name and email privately to verify which appointment it relates to. Reviews are kept in a private practice sheet and are not published automatically. Please avoid detailed personal or medical information.</p></div>
          {error&&<p className="patient-review-error" role="alert">{error}</p>}
          <button className="patient-review-submit" type="submit" disabled={submitting||!rating||review.trim().length<10}>{submitting?'Sending privately…':'Send feedback'} <ArrowRight size={17}/></button>
          <p className="patient-review-optional">This is entirely optional. You can close this page at any time.</p>
        </form>}
      </>}
    </section>
  </main>;
}
