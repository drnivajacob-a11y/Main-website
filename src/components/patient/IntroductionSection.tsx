import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { editorialEase, standardViewport } from '../../utils/motionVariants';
import { HandDrawnCurl, OrganicShape } from '../common/OrganicMotifs';
import doctorPortrait from '../../assets/images/dr-niva-about.webp';
import doctorPortraitSmall from '../../assets/images/dr-niva-about-small.webp';

export const IntroductionSection: React.FC = () => {
  const shouldReduceMotion = useReducedMotion();

  return (
    <section id="introduction" className="py-16 md:py-24 bg-[#FAF7F0] texture-paper relative overflow-hidden">
      <div className="max-w-6xl mx-auto px-6 relative z-10">
        
        {/* Asymmetric Editorial Composition (45% Photo Left, 55% Content Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          
          {/* ================= LEFT: LARGE CANDID PHOTOGRAPH WITH UNUSUAL EDITORIAL CROP ================= */}
          <div className="lg:col-span-5 relative flex justify-center">
            
            {/* Soft Sage / Yellow Organic Shape behind one edge */}
            <div className="absolute -top-6 -left-6 sm:-top-8 sm:-left-8 w-48 h-48 sm:w-64 sm:h-64 pointer-events-none -z-10">
              <OrganicShape variant="sage" opacity={0.7} className="w-full h-full" />
            </div>

            <div className="absolute -bottom-6 -right-6 w-40 h-40 pointer-events-none -z-10">
              <OrganicShape variant="candid" opacity={0.4} className="w-full h-full" />
            </div>

            {/* Keep the portrait visible before hydration and while scrolling. A fully
                clipped reveal can prevent its own intersection observer from firing. */}
            <div
              className="relative w-full max-w-md overflow-hidden shadow-lg border border-[#332B27]/10"
              style={{
                borderRadius: '2px 42px 2px 32px',
              }}
            >
              <motion.img
                src={doctorPortrait}
                srcSet={`${doctorPortraitSmall} 480w, ${doctorPortrait} 960w`}
                sizes="(max-width: 495px) calc(100vw - 48px), 448px"
                alt="Dr. Niva Jacob in a white coat"
                loading="lazy"
                className="w-full h-auto aspect-[4/5] object-cover object-[center_85%]"
                initial={{ scale: shouldReduceMotion ? 1 : 1.05 }}
                whileInView={{ scale: 1 }}
                viewport={standardViewport}
                transition={{ duration: shouldReduceMotion ? 0.01 : 1.3, ease: editorialEase }}
              />

              {/* Discreet editorial attribution caption */}
              <div className="absolute bottom-3 left-4 text-[10px] uppercase font-mono-tabular tracking-widest text-[#FAF7F0]/90 bg-[#332B27]/40 backdrop-blur-xs px-2.5 py-1 rounded-sm">
                <span className="normal-case">Dr.</span> Niva Jacob
              </div>
            </div>

          </div>

          {/* ================= RIGHT: EDITORIAL HEADLINE & STORY ================= */}
          <motion.div
            className="lg:col-span-7 min-w-0 flex flex-col justify-center space-y-4"
            initial={{ opacity: 0, y: shouldReduceMotion ? 0 : 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={standardViewport}
            transition={{ duration: shouldReduceMotion ? 0.01 : 0.85, delay: 0.25, ease: editorialEase }}
          >
            {/* Small Eyebrow: ABOUT Dr. NIVA + Handwritten Curl Motif */}
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-bold tracking-widest uppercase text-[#B89552] font-sans-clean">
                ABOUT <span className="normal-case">Dr.</span> NIVA
              </span>
              <HandDrawnCurl width={46} color="#B89552" delay={0.4} />
              <span className="text-[11px] font-sans-clean font-medium tracking-wider text-[#332B27]/50 uppercase">
                Compassion • Care • Healing
              </span>
            </div>

            {/* Large Cormorant Heading */}
            <h2 className="font-editorial text-3xl sm:text-4xl text-[#332B27] font-normal leading-[1.12] tracking-tight">
              A space where you can be heard, understood and cared for without judgment.
            </h2>

            {/* Body Copy */}
            <div className="space-y-3 text-[#332B27]/80 font-sans-clean leading-[1.7] font-light text-sm sm:text-[15px]">
              <p>
                I believe mental health is about much more than symptoms, diagnoses or prescriptions. It is about understanding the person behind them, their experiences, relationships, emotional world and the patterns that shape how they navigate life.
              </p>
              <p>
                As a Psychiatrist, Sexologist and Therapist, I offer an integrated approach to mental healthcare, combining comprehensive psychiatric assessment, evidence-based treatment, medication when clinically indicated, and psychotherapy. I also explore the interconnected aspects of relationships, intimacy and sexual health as part of an individual's overall well-being.
              </p>
              <p>
                Whether you are navigating anxiety, depression, childhood experiences, attachment difficulties, relationship concerns or challenges around intimacy and sexuality, my approach is rooted in empathy, curiosity and scientific understanding.
              </p>
              <p>
                I believe good mental healthcare involves both understanding and intervention, creating space to feel heard and validated, while identifying patterns, exploring underlying concerns and working towards meaningful change.
              </p>
              <p>
                Every person has a different story, and care should reflect that. My aim is to offer a space where you can be yourself, without judgment, assumptions or one-size-fits-all solutions.
              </p>
              <p>
                <strong className="font-semibold text-[#332B27]">You don't have to have everything figured out before you begin. You just have to start</strong>
              </p>
            </div>

            <section aria-labelledby="doctor-credentials-heading" className="mt-2 border-t border-[#332B27]/12 pt-5">
              <h3 id="doctor-credentials-heading" className="mb-4 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9B7B3F] font-sans-clean after:h-px after:w-8 after:bg-[#B89552]/45">
                Qualifications &amp; Credentials
              </h3>
              <ul className="grid gap-2.5 sm:grid-cols-2 text-sm leading-relaxed text-[#332B27]/80 font-sans-clean">
                <li className="group relative rounded-md border border-[#332B27]/[0.08] bg-white/45 px-4 py-3 transition-colors duration-300 hover:border-[#B89552]/35">
                  <span aria-hidden="true" className="absolute left-4 top-[19px] h-1.5 w-1.5 rounded-full bg-[#B89552]/65" />
                  <span className="block pl-4 font-medium text-[#332B27]">MBBS</span>
                  <span className="block pl-4 text-[#332B27]/60">Government Medical College, Kottayam</span>
                </li>
                <li className="group relative rounded-md border border-[#332B27]/[0.08] bg-white/45 px-4 py-3 transition-colors duration-300 hover:border-[#B89552]/35">
                  <span aria-hidden="true" className="absolute left-4 top-[19px] h-1.5 w-1.5 rounded-full bg-[#B89552]/65" />
                  <span className="block pl-4 font-medium text-[#332B27]">DNB Psychiatry</span>
                  <span className="block pl-4 text-[#332B27]/60">Spandana Nursing Home, Bangalore</span>
                </li>
                <li className="group relative rounded-md border border-[#332B27]/[0.08] bg-white/45 px-4 py-3 transition-colors duration-300 hover:border-[#B89552]/35">
                  <span aria-hidden="true" className="absolute left-4 top-[19px] h-1.5 w-1.5 rounded-full bg-[#B89552]/65" />
                  <span className="block pl-4 font-medium text-[#332B27]">Certification in Clinical Psychology</span>
                  <span className="block pl-4 text-[#332B27]/60">Medvarsity</span>
                </li>
                <li className="group relative rounded-md border border-[#B89552]/20 bg-[#B89552]/[0.045] px-4 py-3 transition-colors duration-300 hover:border-[#B89552]/40">
                  <span aria-hidden="true" className="absolute left-4 top-[19px] h-1.5 w-1.5 rounded-full bg-[#B89552]/65" />
                  <span className="block pl-4 font-medium text-[#332B27]">Medical Registration Number</span>
                  <span className="block pl-4 font-mono-tabular tracking-wide text-[#332B27]/60">KRL 2019 0001135 KTK</span>
                </li>
              </ul>
            </section>

          </motion.div>

        </div>

      </div>
    </section>
  );
};
