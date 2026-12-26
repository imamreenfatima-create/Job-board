import { useState, type ComponentType } from 'react';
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

interface SlideItem {
  id: string;
  label: string;
  Visual?: ComponentType;
  image?: string;
  imageAlt?: string;
  caption: string;
  Icon: typeof Compass;
  points: readonly string[];
}

const SEEKER_SLIDES: readonly SlideItem[] = [
  {
    id: 'commute',
    label: 'Short commute',
    image: '/assets/aistudio/image_675736b9.png',
    imageAlt: 'Candidate connected to verified nearby profiles, pipeline stages, video interview calendar, and rating summary',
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
    image: '/assets/aistudio/image_7f38d279.png',
    imageAlt: 'One resume turning into a verified profile with trust score 92, auto-filled skills, weekly availability check, and nearby job matches',
    caption: 'Auto-fill skills and confirm weekly availability in one click',
    Icon: FileCheck2,
    points: [
      'Upload PDF or Word resumes to sync skills instantly',
      'Raise your Trust Score (0–100) with verified documents',
    ],
  },
];

const TEAM_SLIDES: readonly SlideItem[] = [
  {
    id: 'interviews',
    label: 'Direct interviews',
    image: '/assets/aistudio/image_b95a01f5.png',
    imageAlt: 'Candidate filters by distance within 5 km, notice period, and travel mode showing matched nearby candidates',
    caption: 'Screen ready candidates and book interviews in one flow',
    Icon: Users,
    points: [
      'Filter nearby profiles by notice period and LWD',
      'Manage Kanban stages, calendar slots & scorecards',
    ],
  },
  {
    id: 'reach',
    label: 'Voice & reach',
    image: '/assets/aistudio/image_a5d6aaeb.png',
    imageAlt: 'Voice prompt React engineer near metro, hybrid matching three verified nearby candidates with distance and notice period',
    caption: 'Post jobs by voice and attract nearby talent ready to join',
    Icon: MapPin,
    points: [
      'Dictate full job posts hands-free with privacy controls',
      'Keep company name or budget private until shortlist',
    ],
  },
];

interface ShowcaseCardProps {
  id: string;
  eyebrow: string;
  title: string;
  slides: readonly SlideItem[];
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
  const current = slides[activeIdx];
  const SlideIcon = current.Icon;
  const ActiveVisual = current.Visual;

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.35, delay, ease: [0.16, 1, 0.3, 1] }}
      className="group rounded-[16px] border border-[var(--hg-border)] bg-[var(--hg-surface)] overflow-hidden flex flex-col justify-between shadow-sm hover:shadow-float hover:border-[var(--hg-accent)]/45 transition-all duration-200"
    >
      {/* Top interactive visual stage + clean 2-tab switcher */}
      <div className="p-4 sm:p-5 pb-0 space-y-3">
        <div
          role="tablist"
          aria-label={eyebrow}
          className="inline-flex w-full p-1 rounded-[10px] bg-[var(--hg-muted)] gap-1"
        >
          {slides.map((slide, idx) => {
            const active = idx === activeIdx;
            const TabIcon = slide.Icon;
            return (
              <button
                key={slide.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[7px] text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--hg-surface)] text-[var(--hg-accent)] shadow-sm'
                    : 'text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                }`}
              >
                <TabIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{slide.label}</span>
              </button>
            );
          })}
        </div>

        <div className="relative aspect-[16/9] w-full overflow-hidden rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-bg)]">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="w-full h-full"
            >
              {current.image ? (
                <img
                  src={current.image}
                  alt={current.imageAlt ?? current.caption}
                  className="w-full h-full object-cover block"
                />
              ) : ActiveVisual ? (
                <ActiveVisual />
              ) : null}
            </motion.div>
          </AnimatePresence>
        </div>

        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--hg-muted-fg)] px-0.5">
          <SlideIcon className="w-3.5 h-3.5 text-[var(--hg-accent)] shrink-0" />
          <span>{current.caption}</span>
        </p>
      </div>

      {/* Content + animated highlights + CTA */}
      <div className="p-5 sm:p-6 pt-4 flex-1 flex flex-col justify-between gap-5">
        <div className="space-y-3">
          <p className="font-mono-tabular text-[11px] tracking-[0.14em] font-semibold text-[var(--hg-accent)]">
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
          title="Reach verified talent faster"
          slides={TEAM_SLIDES}
          ctaLabel="Hire Talent"
          ctaRole="recruiter"
          CtaIcon={Mic}
          onOpenSignIn={onOpenSignIn}
          delay={0.08}
        />
      </div>
    </div>
  );
}
