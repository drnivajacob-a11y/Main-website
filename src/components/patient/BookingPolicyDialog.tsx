import {useEffect, useRef, useState} from 'react';
import {X} from 'lucide-react';
import {CANCELLATION_POLICY_SUMMARY} from '../../utils/bookingPolicies';

export function BookingPolicyDialog({onAcknowledge, onDismiss}: {
  onAcknowledge: () => void;
  onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    const element = dialog.current!;
    const previousOverflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = 'hidden';
    heading.current?.focus({preventScroll: true});
    return () => {
      element.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <dialog ref={dialog} className="booking-policy-dialog" aria-labelledby="booking-policy-title"
      onCancel={event => {event.preventDefault(); onDismiss();}}>
      <button type="button" className="booking-policy-close" aria-label="Close booking information" onClick={onDismiss}>
        <X size={17} aria-hidden="true"/>
      </button>
      <p className="booking-policy-eyebrow">ONLINE CONSULTATIONS</p>
      <h2 id="booking-policy-title" ref={heading} tabIndex={-1}>Before you book.</h2>
      <div className="booking-policy-copy">
        <p>Before booking, please note that all consultations are conducted exclusively online through Google Meet video calls. No in-person consultations are available.</p>
        <p>Online consultations are subject to clinical suitability and may not be appropriate for every situation. This service does not provide emergency or crisis care.</p>
        <section className="booking-policy-change-note" aria-label="Cancellation and rescheduling">
          <h3>Cancellation &amp; rescheduling</h3>
          {CANCELLATION_POLICY_SUMMARY.map(paragraph=><p key={paragraph}>{paragraph}</p>)}
        </section>
        <p>By booking an appointment, you acknowledge the online nature of the service and agree to the applicable <a href="/policies.html" target="_blank" rel="noreferrer">consultation</a>, <a href="/privacy.html" target="_blank" rel="noreferrer">privacy</a>, <a href="/cancellation-rescheduling.html" target="_blank" rel="noreferrer">cancellation</a> and <a href="/policies.html#clinical-suitability" target="_blank" rel="noreferrer">professional policies</a>.</p>
      </div>
      <form onSubmit={event => {event.preventDefault(); if (accepted) onAcknowledge();}}>
        <label className="booking-policy-agreement">
          <input type="checkbox" required checked={accepted} onChange={event => setAccepted(event.target.checked)}/>
          <span>I have read and acknowledge the information above.</span>
        </label>
        <button type="submit" className="booking-policy-continue" disabled={!accepted}>Continue to booking <span aria-hidden="true">→</span></button>
      </form>
    </dialog>
  );
}
