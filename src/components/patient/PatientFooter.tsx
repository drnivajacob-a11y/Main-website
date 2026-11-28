import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { HandDrawnCurl } from '../common/OrganicMotifs';

export const PatientFooter: React.FC = () => {
  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <footer role="contentinfo" aria-label="Website footer" className="bg-[#332B27] text-[#FAF7F0] texture-cocoa-grain py-20 sm:py-28 relative overflow-hidden border-t border-[#FAF7F0]/10 font-sans-clean">
      <div className="max-w-6xl mx-auto px-6 space-y-16 relative z-10">
        
        {/* Main Footer Header */}
        <div className="space-y-4">
          <h2 className="font-editorial text-4xl sm:text-5xl lg:text-6xl font-normal tracking-tight text-[#FAF7F0]">
            DR. NIVA JACOB
          </h2>
          <p className="text-xs sm:text-sm font-semibold uppercase tracking-widest text-[#F1E3A6]">
            Psychiatrist • Sexologist • Therapist
          </p>

          {/* Subtle Curly-Line Signature Motif */}
          <div className="pt-2">
            <HandDrawnCurl width={68} strokeWidth={2} color="#F1E3A6" />
          </div>
        </div>

        {/* Understated Navigation & Channels */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-10 pt-4 text-xs text-[#FAF7F0]/70">
          
          {/* Col 1: Practice Links */}
          <div className="space-y-3">
            <p className="font-bold uppercase tracking-wider text-[#F1E3A6]">Practice</p>
            <ul className="space-y-2">
              <li>
                <a href="/#introduction" onClick={event => {if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); scrollToSection('introduction');}} className="hover:text-[#FAF7F0] transition-colors">
                  About Dr. Niva
                </a>
              </li>
              <li>
                <a href="/#consultations" onClick={event => {if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); scrollToSection('consultations');}} className="hover:text-[#FAF7F0] transition-colors">
                  Consultations & Therapy
                </a>
              </li>
              <li>
                <a href="/#areas-i-help-with" onClick={event => {if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); scrollToSection('areas-i-help-with');}} className="hover:text-[#FAF7F0] transition-colors">
                  Areas I Help With
                </a>
              </li>
              <li>
                <a href="/#the-curly-shrink" onClick={event => {if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); scrollToSection('the-curly-shrink');}} className="hover:text-[#FAF7F0] transition-colors">
                  The Curly Shrink
                </a>
              </li>
            </ul>
          </div>

          {/* Col 2: Existing help and policy pages */}
          <div className="space-y-3">
            <p className="font-bold uppercase tracking-wider text-[#F1E3A6]">Helpful links</p>
            <ul className="space-y-2">
              <li>
                <a href="/#faq" onClick={event => {if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); scrollToSection('faq');}} className="hover:text-[#FAF7F0] transition-colors">
                  Frequently Asked Questions
                </a>
              </li>
              <li>
                <a href="/privacy.html" className="hover:text-[#FAF7F0]">Privacy Policy</a>
              </li>
              <li>
                <a href="/policies.html" className="hover:text-[#FAF7F0]">Consultation Policies</a>
              </li>
              <li>
                <a href="/cancellation-rescheduling.html" className="hover:text-[#FAF7F0]">Cancellation &amp; Rescheduling</a>
              </li>
            </ul>
          </div>

          {/* Col 3: Channels */}
          <div className="space-y-3">
            <p className="font-bold uppercase tracking-wider text-[#F1E3A6]">Channels</p>
            <ul className="space-y-2">
              <li>
                <a 
                  href="https://www.instagram.com/thecurlyshrink?utm_source=ig_web_button_share_sheet&amp;mdxt=ZDNlZDc0MzIxNw=="
                  target="_blank" 
                  rel="noreferrer"
                  className="hover:text-[#FAF7F0] inline-flex items-center gap-1 transition-colors"
                >
                  <span>Instagram</span>
                  <ArrowUpRight className="w-3 h-3" />
                </a>
              </li>
              <li>
                <a 
                  href="https://youtube.com/@thecurlyshrink?si=FaFOOMiMarQnIrOu"
                  target="_blank" 
                  rel="noreferrer"
                  className="hover:text-[#FAF7F0] inline-flex items-center gap-1 transition-colors"
                >
                  <span>YouTube</span>
                  <ArrowUpRight className="w-3 h-3" />
                </a>
              </li>
              <li>
                <a
                  href="mailto:drnivajacob@gmail.com"
                  className="inline-block max-w-full [overflow-wrap:anywhere] hover:text-[#FAF7F0] transition-colors"
                >
                  drnivajacob@gmail.com
                </a>
              </li>
            </ul>
          </div>

          {/* Col 4: Practice details reflected in the booking page */}
          <div className="space-y-3">
            <p className="font-bold uppercase tracking-wider text-[#F1E3A6]">Online practice</p>
            <div className="space-y-2 leading-relaxed">
              <p>Consultation · 20 minutes</p>
              <p>Therapy · 50 or 75 minutes</p>
              <p>Appointment times in IST</p>
            </div>
          </div>

        </div>

        {/* Copyright */}
        <div className="pt-8 border-t border-[#FAF7F0]/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#FAF7F0]/40">
          <p>© {new Date().getFullYear()} Dr. Niva Jacob. All rights reserved.</p>

        </div>

      </div>
    </footer>
  );
};
