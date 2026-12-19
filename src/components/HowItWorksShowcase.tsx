import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Bike,
  CalendarCheck2,
  Car,
  Check,
  Clock,
  FileText,
  Footprints,
  Keyboard,
  MapPin,
  Mic,
  ShieldCheck,
  TrainFront,
} from 'lucide-react';
import type { UserRole } from '../types';

type TabKey = 'commute' | 'composer' | 'availability' | 'resume';
type CommuteMode = 'walk' | 'bike' | 'car' | 'metro';
type RadiusKm = 5 | 10 | 20;
type NoticeOption = 'now' | '15d' | '30d';

const TABS: Array<{
  id: TabKey;
  title: string;
  desc: string;
  Icon: typeof MapPin;
}> = [
  {
    id: 'commute',
    title: 'Check travel time before you apply',
    desc: 'Compare Walk, Bike, Car, and Metro times inside a 5–40 km ring.',
    Icon: MapPin,
  },
  {
    id: 'composer',
    title: 'Post jobs online and hire nearby',
    desc: 'Type or speak requirements to publish roles in seconds.',
    Icon: Mic,
  },
  {
    id: 'availability',
    title: 'Availability updated every 7 days',
    desc: 'Notice periods stay fresh so local teams reach ready candidates.',
    Icon: CalendarCheck2,
  },
  {
    id: 'resume',
    title: 'Quick resume upload & verification',
    desc: 'Auto-fill skills and history from PDF or Word files effortlessly.',
    Icon: ShieldCheck,
  },
];

const COMMUTE_META: Record<
  CommuteMode,
  { label: string; factor: number; Icon: typeof Footprints }
> = {
  walk: { label: 'Walk', factor: 11, Icon: Footprints },
  bike: { label: 'Bike', factor: 3.1, Icon: Bike },
  car: { label: 'Car', factor: 2.6, Icon: Car },
  metro: { label: 'Metro', factor: 1.8, Icon: TrainFront },
};

const MAP_SPOTS = [
  { id: 'indiranagar', name: 'Indiranagar', role: 'Frontend Engineer', km: 2.4, stop: 'Indiranagar Metro', x: 56, y: 42 },
  { id: 'koramangala', name: 'Koramangala', role: 'Product Designer', km: 4.8, stop: 'Sony World Jct', x: 74, y: 66 },
  { id: 'mgroad', name: 'MG Road', role: 'Backend Engineer', km: 3.6, stop: 'MG Road Metro', x: 30, y: 58 },
] as const;

const ROLE_PRESETS = [
  {
    id: 'fe',
    label: 'React Engineer',
    prompt: '“Need a React engineer near Indiranagar Metro, hybrid, 3 to 5 years experience.”',
    title: 'Senior React Engineer',
    area: 'Indiranagar, Bengaluru',
    mode: 'Hybrid',
    exp: '3–5 yrs',
    openings: '2 openings',
    skills: ['React', 'TypeScript', 'Tailwind'],
  },
  {
    id: 'pd',
    label: 'Product Designer',
    prompt: '“Hiring a product designer in Koramangala for 2 openings, on-site team.”',
    title: 'Product Designer',
    area: 'Koramangala, Bengaluru',
    mode: 'On-site',
    exp: '2–4 yrs',
    openings: '2 openings',
    skills: ['Figma', 'UI Systems', 'Prototyping'],
  },
  {
    id: 'da',
    label: 'Data Analyst',
    prompt: '“Looking for a SQL & Python analyst around Whitefield, hybrid schedule.”',
    title: 'Data Analyst',
    area: 'Whitefield, Bengaluru',
    mode: 'Hybrid',
    exp: '1–3 yrs',
    openings: '1 opening',
    skills: ['SQL', 'Python', 'Looker'],
  },
] as const;

const NOTICE_META: Record<
  NoticeOption,
  { label: string; badge: string; detail: string; filledDays: number }
> = {
  now: {
    label: 'Immediate',
    badge: 'Available now · 0d',
    detail: 'Ready to interview this week',
    filledDays: 7,
  },
  '15d': {
    label: '15 days',
    badge: 'Serving notice · 15d',
    detail: 'Last working day verified',
    filledDays: 5,
  },
  '30d': {
    label: '30 days',
    badge: 'Notice period · 30d',
    detail: 'Auto-reminder scheduled in 7 days',
    filledDays: 3,
  },
};

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function HowItWorksShowcase({
  onOpenSignIn,
}: {
  onOpenSignIn: (role: UserRole) => void;
}) {
  const [activeTab, setActiveTab] = useState<TabKey>('commute');
  const [commuteMode, setCommuteMode] = useState<CommuteMode>('metro');
  const [radiusKm, setRadiusKm] = useState<RadiusKm>(10);
  const [selectedSpotId, setSelectedSpotId] = useState<(typeof MAP_SPOTS)[number]['id']>('indiranagar');
  const [composerInput, setComposerInput] = useState<'voice' | 'type'>('voice');
  const [presetIdx, setPresetIdx] = useState<number>(0);
  const [notice, setNotice] = useState<NoticeOption>('now');
  const [confirmedToday, setConfirmedToday] = useState<boolean>(true);
  const [resumeView, setResumeView] = useState<'raw' | 'verified'>('verified');

  const activeSpot = MAP_SPOTS.find((s) => s.id === selectedSpotId) ?? MAP_SPOTS[0];
  const travelMins = Math.max(6, Math.round(activeSpot.km * COMMUTE_META[commuteMode].factor));
  const ringRadiusPx = radiusKm === 5 ? 64 : radiusKm === 10 ? 94 : 126;
  const preset = ROLE_PRESETS[presetIdx];
  const noticeInfo = NOTICE_META[notice];

  return (
    <section
      id="how-it-works"
      className="scroll-mt-20 border-y border-[var(--hg-border)] bg-[var(--hg-surface)] py-12 sm:py-16"
    >
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="max-w-2xl space-y-2">
          <p className="font-mono-tabular text-[11px] uppercase tracking-[0.18em] font-semibold text-[var(--hg-accent)]">
            How It Works
          </p>
          <h2 className="font-serif-display text-2xl sm:text-4xl font-semibold text-[var(--hg-fg)] tracking-tight [text-wrap:balance]">
            Interactive tools built for shorter commutes
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch">
          {/* Left: 4 crisp interactive feature selectors */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-2.5">
            {TABS.map((tab) => {
              const Icon = tab.Icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full text-left rounded-[12px] p-4 sm:p-5 border transition-all cursor-pointer flex items-start gap-3.5 ${
                    isActive
                      ? 'bg-[var(--hg-accent-soft)]/70 border-[var(--hg-accent)]/35 shadow-sm'
                      : 'bg-transparent border-transparent hover:bg-[var(--hg-bg)]/80'
                  }`}
                >
                  <span
                    className={`w-9 h-9 rounded-[8px] flex items-center justify-center shrink-0 transition-colors ${
                      isActive
                        ? 'bg-[var(--hg-accent)] text-[var(--hg-on-accent)]'
                        : 'bg-[var(--hg-muted)] text-[var(--hg-muted-fg)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <p
                      className={`text-sm sm:text-[15px] font-semibold leading-snug ${
                        isActive ? 'text-[var(--hg-fg)]' : 'text-[var(--hg-fg)]/80'
                      }`}
                    >
                      {tab.title}
                    </p>
                    <p className="text-xs sm:text-[13px] text-[var(--hg-muted-fg)] leading-relaxed">
                      {tab.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Spacious interactive live product stage */}
          <div className="lg:col-span-7 flex">
            <div className="w-full rounded-[16px] overflow-hidden border border-[var(--hg-border)] bg-[var(--hg-bg)] shadow-float flex flex-col min-h-[380px] sm:min-h-[420px]">
              {/* Soft blue browser chrome header */}
              <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 bg-[var(--hg-band)] text-[var(--hg-band-fg)] border-b border-[var(--hg-band-border)]">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="w-2.5 h-2.5 rounded-full bg-[var(--hg-band-muted)]/45" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[var(--hg-band-muted)]/45" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[var(--hg-band-muted)]/45" />
                </div>
                <span className="font-mono-tabular text-[11px] text-[var(--hg-band-muted)] truncate">
                  {activeTab === 'commute' && 'hireginie.ai/commute-map'}
                  {activeTab === 'composer' && 'hireginie.ai/post-job'}
                  {activeTab === 'availability' && 'hireginie.ai/availability'}
                  {activeTab === 'resume' && 'hireginie.ai/profile-verify'}
                </span>
                <span className="text-[11px] font-medium text-[var(--hg-band-muted)] hidden sm:inline">
                  Interactive demo
                </span>
              </div>

              <div className="flex-1 p-4 sm:p-6 flex flex-col justify-between">
                <AnimatePresence mode="wait">
                  {/* TAB 1: Interactive Commute Map */}
                  {activeTab === 'commute' && (
                    <motion.div
                      key="commute"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18 }}
                      className="flex-1 flex flex-col justify-between gap-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-1">
                          {(['walk', 'bike', 'car', 'metro'] as const).map((m) => {
                            const Icon = COMMUTE_META[m].Icon;
                            const active = commuteMode === m;
                            return (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setCommuteMode(m)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                  active
                                    ? 'bg-[var(--hg-accent)] text-[var(--hg-on-accent)]'
                                    : 'text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">{COMMUTE_META[m].label}</span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-1">
                          {([5, 10, 20] as const).map((km) => (
                            <button
                              key={km}
                              type="button"
                              onClick={() => setRadiusKm(km)}
                              className={`px-2.5 py-1.5 rounded-[6px] font-mono-tabular text-xs font-semibold transition-colors cursor-pointer ${
                                radiusKm === km
                                  ? 'bg-[var(--hg-primary-soft)] text-[var(--hg-primary)]'
                                  : 'text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                              }`}
                            >
                              {km} km
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Stylized Interactive Grid Map */}
                      <div className="relative h-[196px] sm:h-[214px] w-full rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] overflow-hidden">
                        <div
                          className="absolute inset-0 opacity-60"
                          style={{
                            backgroundImage:
                              'linear-gradient(to right, var(--hg-border) 1px, transparent 1px), linear-gradient(to bottom, var(--hg-border) 1px, transparent 1px)',
                            backgroundSize: '36px 36px',
                          }}
                        />
                        <svg
                          viewBox="0 0 400 220"
                          className="absolute inset-0 w-full h-full pointer-events-none"
                          aria-hidden="true"
                        >
                          {/* Subtle neighborhood transit lines */}
                          <path
                            d="M 18 158 Q 112 128 188 112 T 378 82"
                            fill="none"
                            stroke="var(--hg-accent)"
                            strokeOpacity="0.26"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                          />
                          <path
                            d="M 120 18 L 188 112 L 296 146 L 348 208"
                            fill="none"
                            stroke="var(--hg-accent)"
                            strokeOpacity="0.16"
                            strokeWidth="2"
                            strokeLinecap="round"
                          />
                          <circle
                            cx="188"
                            cy="112"
                            r={ringRadiusPx}
                            fill="var(--hg-accent)"
                            fillOpacity="0.08"
                            stroke="var(--hg-accent)"
                            strokeOpacity="0.45"
                            strokeWidth="1.5"
                            strokeDasharray="6 4"
                            className="transition-all duration-300"
                          />
                          <circle cx="188" cy="112" r="6" fill="var(--hg-primary)" />
                          <circle cx="188" cy="112" r="15" fill="var(--hg-primary)" fillOpacity="0.16" />
                        </svg>

                        {MAP_SPOTS.map((spot) => {
                          const isSelected = spot.id === selectedSpotId;
                          const mins = Math.max(6, Math.round(spot.km * COMMUTE_META[commuteMode].factor));
                          return (
                            <button
                              key={spot.id}
                              type="button"
                              onClick={() => setSelectedSpotId(spot.id)}
                              style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
                              className={`absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border text-[11px] font-semibold shadow-sm transition-all cursor-pointer whitespace-nowrap ${
                                isSelected
                                  ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)] border-[var(--hg-primary)] scale-105 z-10'
                                  : 'bg-[var(--hg-surface)] text-[var(--hg-fg)] border-[var(--hg-border)] hover:border-[var(--hg-accent)]'
                              }`}
                            >
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span>{spot.name}</span>
                              <span className="font-mono-tabular opacity-85">{mins}m</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] px-4 py-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--hg-fg)] truncate">
                            {activeSpot.role} · {activeSpot.name}
                          </p>
                          <p className="text-xs text-[var(--hg-muted-fg)]">
                            {activeSpot.km} km via {COMMUTE_META[commuteMode].label} · Near {activeSpot.stop}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono-tabular text-sm font-semibold text-[var(--hg-primary)]">
                            {travelMins} min
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenSignIn('candidate')}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--hg-accent)] hover:text-[var(--hg-primary)] cursor-pointer"
                          >
                            <span>Try live map</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {/* TAB 2: Interactive Smart Job Composer */}
                  {activeTab === 'composer' && (
                    <motion.div
                      key="composer"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18 }}
                      className="flex-1 flex flex-col justify-between gap-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-1">
                          <button
                            type="button"
                            onClick={() => setComposerInput('voice')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs font-semibold transition-colors cursor-pointer ${
                              composerInput === 'voice'
                                ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)]'
                                : 'text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                            }`}
                          >
                            <Mic className="w-3.5 h-3.5" />
                            <span>Voice</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setComposerInput('type')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs font-semibold transition-colors cursor-pointer ${
                              composerInput === 'type'
                                ? 'bg-[var(--hg-accent)] text-[var(--hg-on-accent)]'
                                : 'text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                            }`}
                          >
                            <Keyboard className="w-3.5 h-3.5" />
                            <span>Type</span>
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {ROLE_PRESETS.map((item, idx) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setPresetIdx(idx)}
                              className={`px-2.5 py-1.5 rounded-[6px] border text-[11px] font-semibold transition-colors cursor-pointer ${
                                presetIdx === idx
                                  ? 'border-[var(--hg-accent)] bg-[var(--hg-accent-soft)] text-[var(--hg-fg)]'
                                  : 'border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                              }`}
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 sm:p-5 space-y-4">
                        {composerInput === 'voice' ? (
                          <div className="flex items-center gap-3 pb-3 border-b border-[var(--hg-border)]">
                            <div className="flex items-end gap-1 h-6 shrink-0" aria-hidden="true">
                              {[0.4, 0.9, 0.65, 1, 0.5, 0.8].map((h, i) => (
                                <span
                                  key={i}
                                  style={{ height: `${h * 20}px`, animationDelay: `${i * 0.1}s` }}
                                  className="w-1 rounded-full bg-[var(--hg-primary)] mic-wave-bar"
                                />
                              ))}
                            </div>
                            <p className="text-xs sm:text-sm text-[var(--hg-fg)] leading-relaxed">
                              {preset.prompt}
                            </p>
                          </div>
                        ) : (
                          <div className="pb-3 border-b border-[var(--hg-border)]">
                            <p className="text-[11px] text-[var(--hg-muted-fg)]">Quick role title</p>
                            <p className="text-sm font-semibold text-[var(--hg-fg)] mt-0.5">
                              {preset.title}
                            </p>
                          </div>
                        )}

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div className="rounded-[8px] bg-[var(--hg-bg)] p-3">
                            <p className="text-[10px] text-[var(--hg-muted-fg)]">Area</p>
                            <p className="text-xs font-semibold text-[var(--hg-fg)] mt-0.5 truncate">
                              {preset.area.split(',')[0]}
                            </p>
                          </div>
                          <div className="rounded-[8px] bg-[var(--hg-bg)] p-3">
                            <p className="text-[10px] text-[var(--hg-muted-fg)]">Mode</p>
                            <p className="text-xs font-semibold text-[var(--hg-fg)] mt-0.5">
                              {preset.mode}
                            </p>
                          </div>
                          <div className="rounded-[8px] bg-[var(--hg-bg)] p-3">
                            <p className="text-[10px] text-[var(--hg-muted-fg)]">Experience</p>
                            <p className="font-mono-tabular text-xs font-semibold text-[var(--hg-fg)] mt-0.5">
                              {preset.exp}
                            </p>
                          </div>
                          <div className="rounded-[8px] bg-[var(--hg-bg)] p-3">
                            <p className="text-[10px] text-[var(--hg-muted-fg)]">Openings</p>
                            <p className="font-mono-tabular text-xs font-semibold text-[var(--hg-fg)] mt-0.5">
                              {preset.openings}
                            </p>
                          </div>
                        </div>

                        <p className="font-mono-tabular text-[11px] text-[var(--hg-muted-fg)]">
                          Skills auto-detected: <span className="text-[var(--hg-fg)] font-medium">{preset.skills.join(' · ')}</span>
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs text-[var(--hg-muted-fg)]">
                          Ready to publish to nearby candidates
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenSignIn('recruiter')}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--hg-primary)] hover:underline cursor-pointer"
                        >
                          <span>Post a role</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {/* TAB 3: Interactive 7-Day Availability */}
                  {activeTab === 'availability' && (
                    <motion.div
                      key="availability"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18 }}
                      className="flex-1 flex flex-col justify-between gap-4"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {(['now', '15d', '30d'] as const).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => {
                              setNotice(opt);
                              setConfirmedToday(true);
                            }}
                            className={`px-3.5 py-2 rounded-[8px] border text-xs font-semibold transition-colors cursor-pointer ${
                              notice === opt
                                ? 'bg-[var(--hg-accent)] text-[var(--hg-on-accent)] border-[var(--hg-accent)]'
                                : 'bg-[var(--hg-surface)] text-[var(--hg-muted-fg)] border-[var(--hg-border)] hover:text-[var(--hg-fg)]'
                            }`}
                          >
                            {NOTICE_META[opt].label}
                          </button>
                        ))}
                      </div>

                      <div className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <p className="text-base font-semibold text-[var(--hg-fg)]">
                              {noticeInfo.badge}
                            </p>
                            <p className="text-xs text-[var(--hg-muted-fg)]">{noticeInfo.detail}</p>
                          </div>
                          <span className="inline-flex items-center gap-1.5 font-mono-tabular text-xs font-semibold text-[var(--hg-success)]">
                            <Clock className="w-3.5 h-3.5" />
                            <span>{confirmedToday ? 'Confirmed' : 'Pending'}</span>
                          </span>
                        </div>

                        <div className="grid grid-cols-7 gap-2">
                          {DAYS.map((day, idx) => {
                            const active = idx < (confirmedToday ? noticeInfo.filledDays : Math.max(1, noticeInfo.filledDays - 2));
                            return (
                              <div
                                key={day}
                                className={`rounded-[8px] py-3 flex flex-col items-center justify-center gap-1 border transition-colors ${
                                  active
                                    ? 'bg-[var(--hg-primary-soft)] border-[var(--hg-primary)]/35 text-[var(--hg-primary)]'
                                    : 'bg-[var(--hg-bg)] border-[var(--hg-border)] text-[var(--hg-muted-fg)]'
                                }`}
                              >
                                <span className="font-mono-tabular text-[10px] font-semibold">{day}</span>
                                <Check className={`w-3.5 h-3.5 ${active ? 'opacity-100' : 'opacity-20'}`} />
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs text-[var(--hg-muted-fg)]">
                          Weekly one-click check keeps hiring pipelines accurate
                        </span>
                        <button
                          type="button"
                          onClick={() => setConfirmedToday((v) => !v)}
                          className="px-3.5 py-2 rounded-[6px] fancy-gradient-btn text-xs font-semibold cursor-pointer"
                        >
                          {confirmedToday ? 'Availability Confirmed' : 'Confirm for this week'}
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {/* TAB 4: Interactive Resume Scan & Profile Verification */}
                  {activeTab === 'resume' && (
                    <motion.div
                      key="resume"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18 }}
                      className="flex-1 flex flex-col justify-between gap-4"
                    >
                      <div className="inline-flex self-start items-center rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-1">
                        <button
                          type="button"
                          onClick={() => setResumeView('raw')}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs font-semibold transition-colors cursor-pointer ${
                            resumeView === 'raw'
                              ? 'bg-[var(--hg-accent)] text-[var(--hg-on-accent)]'
                              : 'text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                          }`}
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Resume file</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setResumeView('verified')}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs font-semibold transition-colors cursor-pointer ${
                            resumeView === 'verified'
                              ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)]'
                              : 'text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                          }`}
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Verified profile</span>
                        </button>
                      </div>

                      <div className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-4">
                        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--hg-border)]">
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-10 h-10 rounded-[10px] bg-[var(--hg-accent-soft)] text-[var(--hg-fg)] font-mono-tabular text-xs font-bold flex items-center justify-center shrink-0">
                              PR
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[var(--hg-fg)] truncate">
                                {resumeView === 'raw' ? 'priya_resume_2026.pdf' : 'Priya Nair · Product Engineer'}
                              </p>
                              <p className="text-xs text-[var(--hg-muted-fg)] truncate">
                                {resumeView === 'raw'
                                  ? 'Parsing experience, notice period & core skills'
                                  : 'Indiranagar, Bengaluru · 4 yrs experience'}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono-tabular text-sm font-semibold text-[var(--hg-primary)] shrink-0">
                            {resumeView === 'raw' ? 'Scanning…' : '92 / 100'}
                          </span>
                        </div>

                        <div className="space-y-2.5">
                          {[
                            { label: 'Core skills', value: 'React · TypeScript · Node.js' },
                            { label: 'Notice period', value: 'Immediate (confirmed)' },
                            { label: 'Profile check', value: resumeView === 'raw' ? 'Pending verification' : 'Documents verified' },
                          ].map((row) => (
                            <div
                              key={row.label}
                              className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-[var(--hg-border)]/60 last:border-b-0"
                            >
                              <span className="text-[var(--hg-muted-fg)]">{row.label}</span>
                              <span className="font-medium text-[var(--hg-fg)] inline-flex items-center gap-1.5">
                                {resumeView === 'verified' && (
                                  <Check className="w-3.5 h-3.5 text-[var(--hg-success)]" />
                                )}
                                <span>{row.value}</span>
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs text-[var(--hg-muted-fg)]">
                          PDF, Word, or image resumes parsed in seconds
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenSignIn('candidate')}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--hg-primary)] hover:underline cursor-pointer"
                        >
                          <span>Upload your resume</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
