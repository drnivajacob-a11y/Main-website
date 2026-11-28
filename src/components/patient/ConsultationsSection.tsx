import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { ArrowRight, Video, ArrowUpRight } from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { editorialEase, standardViewport } from '../../utils/motionVariants';
import { SERVICES, THERAPY_INTRO } from '../../data/initialData';

const CONSULTATION = SERVICES.find(service => service.id === 'consultation')!;
const THERAPY_OFFERINGS = SERVICES.filter(service => service.category === 'therapy');

export const ConsultationsSection: React.FC = () => {
  const { openBooking } = useApp();
  const shouldReduceMotion = useReducedMotion();
  const [activeRow, setActiveRow] = useState<number | null>(null);

  return (
    <section 
      id="consultations" 
      className="bg-[#332B27] text-[#FAF7F0] texture-cocoa-grain relative overflow-hidden pt-28 pb-32 md:pt-36 md:pb-44"
    >
      {/* Visual Organic Overlap Transition from previous Ivory section */}
      <div
        className="absolute top-0 inset-x-0 h-16 sm:h-20 bg-[#FAF7F0] pointer-events-none -z-0"
        style={{
          clipPath: 'ellipse(65% 100% at 50% 0%)',
        }}
      />

      <div className="max-w-4xl mx-auto px-6 relative z-10">
        
        {/* Section Header */}
        <motion.div 
          className="text-center max-w-2xl mx-auto mb-16 md:mb-24"
          initial={{ opacity: 0, y: shouldReduceMotion ? 0 : 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={standardViewport}
          transition={{ duration: shouldReduceMotion ? 0.01 : 0.8, ease: editorialEase }}
        >
          <h2 className="font-editorial text-4xl sm:text-5xl md:text-6xl text-[#FAF7F0] font-normal leading-[1.08] tracking-tight">
            BOOK AN APPOINTMENT
          </h2>
        </motion.div>

        {/* 1. LARGE CONSULTATION FEATURE FIRST */}
        <motion.div
          initial={{ opacity: 0, y: shouldReduceMotion ? 0 : 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={standardViewport}
          transition={{ duration: shouldReduceMotion ? 0.01 : 0.85, ease: editorialEase }}
          className="mb-20 sm:mb-24"
        >
          <div
            className="group rounded-3xl bg-[#27201D] border border-[#FAF7F0]/15 shadow-xl hover:border-[#F1E3A6]/60 transition-all duration-300 p-6 sm:p-14 relative overflow-hidden"
          >
            {/* Top highlight bar */}
            <div className="absolute top-0 inset-x-0 h-1 bg-[#F1E3A6] opacity-0 group-hover:opacity-100 transition-opacity" />

            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-4 mb-6">
              <div>
                <h3 className="font-editorial text-3xl sm:text-4xl lg:text-5xl font-normal text-[#FAF7F0] tracking-tight">
                  CONSULTATION
                </h3>
              </div>

              <div className="flex items-baseline gap-4 sm:text-right font-mono-tabular">
                <span className="text-xs sm:text-sm font-medium text-[#FAF7F0]/60 uppercase tracking-wider">
                  {CONSULTATION.durationMin} minutes
                </span>
                <span className="text-3xl sm:text-4xl font-semibold text-[#F1E3A6]">
                  {CONSULTATION.formattedFee}
                </span>
              </div>
            </div>

            <div className="space-y-4 text-sm sm:text-base text-[#FAF7F0]/80 font-sans-clean leading-relaxed max-w-2xl mb-8 font-light">
              {CONSULTATION.description.split('\n\n').map(paragraph => <p key={paragraph}>{paragraph}</p>)}
            </div>

            <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between pt-6 border-t border-[#FAF7F0]/10 text-xs">
              <span className="text-[#FAF7F0]/60 font-sans-clean flex items-center gap-2">
                <Video className="w-4 h-4 text-[#F1E3A6]" />
                <span>Online consultation</span>
              </span>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openBooking({ serviceId: 'consultation' });
                }}
                className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F1E3A6] group-hover:text-white transition-colors cursor-pointer"
              >
                <span>Book a consultation</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </button>
            </div>
          </div>
        </motion.div>


        {/* Therapy options */}
        <div className="space-y-4">
          <div className="pb-7 border-b border-[#FAF7F0]/15">
            <h3 className="font-editorial text-3xl sm:text-4xl font-normal text-[#F1E3A6] mb-5">
              THERAPY
            </h3>
            <div className="space-y-4 max-w-3xl text-sm sm:text-base text-[#FAF7F0]/75 font-sans-clean leading-relaxed font-light">
              {THERAPY_INTRO.split('\n\n').map(paragraph => <p key={paragraph}>{paragraph}</p>)}
            </div>
          </div>

          <div className="divide-y divide-[#FAF7F0]/15 border-b border-[#FAF7F0]/15">
            {THERAPY_OFFERINGS.map((item, idx) => {
              const isOpen = activeRow === idx;

              return (
                <div
                  key={item.id}
                  className="py-6 sm:py-7 group transition-colors duration-200"
                >
                  {/* Row Header */}
                  <div onClick={() => setActiveRow(isOpen ? null : idx)} className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-3 sm:gap-4 cursor-pointer">
                    <div className="flex items-baseline gap-4 sm:gap-6 flex-1 min-w-0">
                      <span className="font-mono-tabular text-xs sm:text-sm font-semibold text-[#F1E3A6]/60">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <h4 id={`therapy-title-${item.id}`} className="font-editorial text-xl sm:text-2xl lg:text-3xl font-medium tracking-wide text-[#FAF7F0] group-hover:text-[#F1E3A6] transition-colors">
                        {item.name}
                      </h4>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 pl-8 sm:pl-0 shrink-0 font-mono-tabular">
                      <span className="text-xs text-[#FAF7F0]/50">
                        {item.durationMin} minutes
                      </span>
                      <span className="text-xl sm:text-2xl font-semibold text-[#FAF7F0]">
                        {item.formattedFee}
                      </span>
                      <button type="button" aria-label={`Details for ${item.name}`} aria-expanded={isOpen} aria-controls={`therapy-details-${item.id}`} onClick={e=>{e.stopPropagation();setActiveRow(isOpen?null:idx);}} className={`w-11 h-11 sm:w-8 sm:h-8 shrink-0 rounded-full border border-[#FAF7F0]/20 flex items-center justify-center transition-all duration-300 ${
                        isOpen ? 'rotate-45 border-[#F1E3A6] text-[#F1E3A6]' : 'text-[#FAF7F0]/50'
                      }`}>
                        <ArrowUpRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Smooth description expansion on hover/tap with zero delay */}
                  <AnimatePresence>
                    {isOpen && (
                      <motion.div
                        key={`therapy-row-${item.id}`}
                        id={`therapy-details-${item.id}`}
                        role="region"
                        aria-labelledby={`therapy-title-${item.id}`}
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ 
                          duration: shouldReduceMotion ? 0.01 : 0.24, 
                          ease: [0.16, 1, 0.3, 1] 
                        }}
                        className="overflow-hidden"
                      >
                        <div className="pt-4 pl-8 sm:pl-12 space-y-5">
                          <div className="space-y-4 text-sm sm:text-base text-[#FAF7F0]/75 font-sans-clean leading-relaxed font-light max-w-3xl">
                            {item.description.split('\n\n').map(paragraph => <p key={paragraph}>{paragraph}</p>)}
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openBooking({ serviceId: item.id });
                            }}
                            className="btn-butter-editorial px-5 py-2.5 text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer max-w-full"
                          >
                            <span>Book this session</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                </div>
              );
            })}
          </div>
          <div className="pt-8">
            <button
              type="button"
              onClick={() => openBooking({ serviceId: THERAPY_OFFERINGS[activeRow ?? 0].id })}
              className="btn-butter-editorial max-w-full px-6 py-3.5 text-xs sm:text-sm font-semibold uppercase tracking-wider inline-flex items-center gap-3 cursor-pointer"
            >
              <span>Explore therapy &amp; book</span>
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>

      </div>
    </section>
  );
};
