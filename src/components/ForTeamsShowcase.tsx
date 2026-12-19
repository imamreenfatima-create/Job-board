import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Briefcase,
  Check,
  Compass,
  FileCheck2,
  MapPin,
  Mic,
  Users,
} from 'lucide-react';
import type { UserRole } from '../types';

const SEEKER_SLIDES = [
  {
    id: 'commute',
    label: 'Short commute',
    image: '/src/assets/images/for_job_seekers_commute_1797676714568.jpg',
    alt: 'Professional checking neighborhood roles on a laptop near a metro line',
    caption: 'Match jobs 5–40 km away across Walk, Bike, Car & Metro',
    Icon: Compass,
    points: [
      'Compare live travel times before applying',
      'Spot roles right beside your daily metro stop',
    ],
  },
  {
    id: 'profile',
    label: 'Verified profile',
    image: '/src/assets/images/candidate_resume_review_1797676714248.jpg',
    alt: 'Minimal sunlit desk with laptop and notebook for resume preparation',
    caption: 'Auto-fill skills and confirm weekly availability in one click',
    Icon: FileCheck2,
    points: [
      'Upload PDF or Word resumes to sync skills instantly',
      'Raise your Trust Score (0–100) with verified documents',
    ],
  },
] as const;

const TEAM_SLIDES = [
  {
    id: 'interviews',
    label: 'Direct interviews',
    image: '/src/assets/images/for_hiring_teams_collab_1797676715126.jpg',
    alt: 'Startup hiring team conducting a friendly collaborative interview',
    caption: 'Screen ready local candidates and book interviews in one flow',
    Icon: Users,
    points: [
      'Filter nearby profiles by notice period and LWD',
      'Manage Kanban stages, calendar slots & scorecards',
    ],
  },
  {
    id: 'reach',
    label: 'Local reach',
    image: '/src/assets/images/local_neighborhood_office_1797676717501.jpg',
    alt: 'Leafy modern neighborhood office walkway with bicycles and professionals',
    caption: 'Post jobs by voice and attract nearby talent ready to join',
    Icon: MapPin,
    points: [
      'Dictate full neighborhood job posts hands-free',
      'Keep company name or budget private until shortlist',
    ],
  },
] as const;

interface ShowcaseCardProps {
  id: string;
  eyebrow: string;
  title: string;
  slides: ReadonlyArray<{
    id: string;
    label: string;
    image: string;
    alt: string;
    caption: string;
    Icon: typeof Compass;
    points: readonly string[];
  }>;
  ctaLabel: string;
  ctaRole: UserRole;
  CtaIcon: typeof Briefcase;
  onOpenSignIn: (role: UserRole) => void;
  delay?: number;
}

function InteractiveAudienceCard({
  eyebrow,
  title,
  slides,
  ctaLabel,
  ctaRole,
  CtaIcon,
  onOpenSignIn,
  delay = 0,
}: ShowcaseCardProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});
  const current = slides[activeIdx];
  const SlideIcon = current.Icon;

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.35, delay, ease: [0.16, 1, 0.3, 1] }}
      className="group rounded-[16px] border border-[var(--hg-border)] bg-[var(--hg-surface)] overflow-hidden flex flex-col justify-between shadow-sm hover:shadow-float hover:border-[var(--hg-accent)]/45 transition-all duration-200"
    >
      {/* Top interactive visual stage + visible dual photo switcher */}
      <div className="p-4 sm:p-5 pb-0 space-y-3">
        <div className="relative aspect-[16/9] w-full overflow-hidden rounded-[12px] bg-[var(--hg-muted)] border border-[var(--hg-border)]">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={{ opacity: 0, scale: 1.03 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.99 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="w-full h-full relative"
            >
              {!imgFailed[current.id] ? (
                <img
                  src={current.image}
                  alt={current.alt}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setImgFailed((prev) => ({ ...prev, [current.id]: true }))
                  }
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[var(--hg-accent-soft)] to-[var(--hg-muted)] flex flex-col items-center justify-center p-6 text-center">
                  <SlideIcon className="w-9 h-9 text-[var(--hg-accent)] mb-2" />
                  <p className="text-sm font-semibold text-[var(--hg-fg)]">
                    {current.label}
                  </p>
                </div>
              )}

              {/* Subtle contrast scrim for crisp caption legibility */}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-4 py-3 flex items-center gap-2 text-white">
                <SlideIcon className="w-3.5 h-3.5 shrink-0 opacity-90" />
                <p className="text-xs font-medium leading-snug truncate">
                  {current.caption}
                </p>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Interactive 2-photo thumbnail & tab strip (keeps all 4 photos visible and clickable) */}
        <div className="grid grid-cols-2 gap-2.5">
          {slides.map((slide, idx) => {
            const active = idx === activeIdx;
            const ThumbIcon = slide.Icon;
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`flex items-center gap-2.5 p-2 rounded-[10px] border text-left transition-all cursor-pointer ${
                  active
                    ? 'border-[var(--hg-accent)]/50 bg-[var(--hg-accent-soft)] shadow-sm'
                    : 'border-[var(--hg-border)] bg-[var(--hg-bg)]/70 hover:border-[var(--hg-accent)]/35'
                }`}
              >
                <div className="w-12 h-9 rounded-[6px] overflow-hidden shrink-0 bg-[var(--hg-muted)] border border-[var(--hg-border)]">
                  {!imgFailed[slide.id] ? (
                    <img
                      src={slide.image}
                      alt={slide.alt}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setImgFailed((prev) => ({ ...prev, [slide.id]: true }))
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <ThumbIcon className="w-3.5 h-3.5 text-[var(--hg-accent)]" />
                    </div>
                  )}
                </div>
                <span
                  className={`text-xs font-semibold truncate ${
                    active ? 'text-[var(--hg-accent)]' : 'text-[var(--hg-fg)]/80'
                  }`}
                >
                  {slide.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Content + animated highlights + CTA */}
      <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
        <div className="space-y-3">
          <p className="font-mono-tabular text-[11px] uppercase tracking-widest font-semibold text-[var(--hg-accent)]">
            {eyebrow}
          </p>
          <h3 className="font-serif-display text-2xl font-semibold text-[var(--hg-fg)] leading-snug">
            {title}
          </h3>

          <AnimatePresence mode="wait">
            <motion.ul
              key={current.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              className="space-y-2 pt-1 text-xs sm:text-sm text-[var(--hg-muted-fg)]"
            >
              {current.points.map((pt) => (
                <li key={pt} className="flex items-start gap-2.5">
                  <span className="mt-0.5 w-4 h-4 rounded-[5px] bg-[var(--hg-success-soft)] text-[var(--hg-success)] flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3" />
                  </span>
                  <span>{pt}</span>
                </li>
              ))}
            </motion.ul>
          </AnimatePresence>
        </div>

        <button
          type="button"
          onClick={() => onOpenSignIn(ctaRole)}
          className="self-start inline-flex items-center gap-2 px-5 min-h-[44px] rounded-[8px] fancy-gradient-btn text-xs sm:text-sm font-semibold cursor-pointer mt-auto whitespace-nowrap"
        >
          <CtaIcon className="w-4 h-4" />
          <span>{ctaLabel}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </motion.div>
  );
}

export function ForTeamsShowcase({
  onOpenSignIn,
}: {
  onOpenSignIn: (role: UserRole) => void;
}) {
  return (
    <div id="for-teams" className="scroll-mt-20 space-y-6 pt-2">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
        <InteractiveAudienceCard
          id="seekers"
          eyebrow="For Job Seekers"
          title="Keep your commute short and your profile ready"
          slides={SEEKER_SLIDES}
          ctaLabel="Join as Candidate"
          ctaRole="candidate"
          CtaIcon={Briefcase}
          onOpenSignIn={onOpenSignIn}
          delay={0}
        />
        <InteractiveAudienceCard
          id="teams"
          eyebrow="For Hiring Teams"
          title="Reach verified local talent faster"
          slides={TEAM_SLIDES}
          ctaLabel="Hire Local Talent"
          ctaRole="recruiter"
          CtaIcon={Mic}
          onOpenSignIn={onOpenSignIn}
          delay={0.08}
        />
      </div>
    </div>
  );
}
