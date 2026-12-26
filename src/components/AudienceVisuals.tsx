import { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Bike,
  Calendar,
  Check,
  FileText,
  Footprints,
  Lock,
  MapPin,
  Mic,
  ShieldCheck,
  TrainFront,
  Video,
} from 'lucide-react';

/** 1. For Job Seekers — Short commute interactive visual */
export function CommuteMatchVisual() {
  const [spot, setSpot] = useState<'walk' | 'bike' | 'metro'>('metro');

  const SPOTS = [
    {
      id: 'walk' as const,
      label: 'Walk',
      role: 'UX Researcher',
      area: '1.2 km',
      mins: '14 min',
      x: 24,
      y: 34,
      Icon: Footprints,
    },
    {
      id: 'bike' as const,
      label: 'Bike',
      role: 'Full-Stack Dev',
      area: '2.9 km',
      mins: '9 min',
      x: 75,
      y: 30,
      Icon: Bike,
    },
    {
      id: 'metro' as const,
      label: 'Metro',
      role: 'Product Manager',
      area: '4.6 km',
      mins: '8 min',
      x: 68,
      y: 72,
      Icon: TrainFront,
    },
  ];

  const active = SPOTS.find((s) => s.id === spot) ?? SPOTS[2];

  return (
    <div className="relative w-full h-full bg-[var(--hg-bg)] overflow-hidden flex flex-col justify-between p-4 select-none">
      {/* Subtle coordinate lines */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-65 pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(to right, var(--hg-border) 1px, transparent 1px), linear-gradient(to bottom, var(--hg-border) 1px, transparent 1px)',
          backgroundSize: '34px 34px',
        }}
      />

      <svg
        viewBox="0 0 360 180"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <path
          d="M 0 130 Q 110 104 180 90 T 360 56"
          fill="none"
          stroke="var(--hg-accent)"
          strokeOpacity="0.28"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <circle
          cx="180"
          cy="90"
          r="38"
          fill="var(--hg-primary)"
          fillOpacity="0.06"
          stroke="var(--hg-primary)"
          strokeOpacity="0.3"
          strokeWidth="1.2"
        />
        <circle
          cx="180"
          cy="90"
          r="76"
          fill="none"
          stroke="var(--hg-accent)"
          strokeOpacity="0.32"
          strokeWidth="1.2"
          strokeDasharray="5 4"
        />
        <circle cx="180" cy="90" r="6" fill="var(--hg-primary)" />
        <circle cx="180" cy="90" r="14" fill="var(--hg-primary)" fillOpacity="0.16" />
      </svg>

      {/* Top crisp header line */}
      <div className="relative z-10 flex items-center justify-between text-[11px]">
        <span className="font-semibold text-[var(--hg-fg)]">Nearby radius</span>
        <span className="font-mono-tabular text-[var(--hg-muted-fg)]">
          5–40 km ring
        </span>
      </div>

      {/* Interactive route stops */}
      <div className="relative z-10 flex-1 my-1">
        {SPOTS.map((item) => {
          const isSelected = item.id === spot;
          const Icon = item.Icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSpot(item.id)}
              style={{ left: `${item.x}%`, top: `${item.y}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                isSelected
                  ? 'bg-[var(--hg-accent)] text-[var(--hg-on-accent)] border-[var(--hg-accent)] shadow-md scale-[1.04]'
                  : 'bg-[var(--hg-surface)] text-[var(--hg-fg)] border-[var(--hg-border)] hover:border-[var(--hg-accent)] shadow-sm'
              }`}
            >
              <Icon className="w-3 h-3 shrink-0" />
              <span>{item.label}</span>
              <span className="font-mono-tabular opacity-90">{item.mins}</span>
            </button>
          );
        })}
      </div>

      {/* Grounded detail bar */}
      <motion.div
        key={active.id}
        initial={{ opacity: 0.7, y: 3 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16 }}
        className="relative z-10 flex items-center justify-between gap-2 rounded-[9px] border border-[var(--hg-border)] bg-[var(--hg-surface)] px-3 py-2 text-[11px]"
      >
        <span className="font-semibold text-[var(--hg-fg)] truncate">
          {active.role}
        </span>
        <span className="text-[var(--hg-muted-fg)] tabular-nums whitespace-nowrap shrink-0">
          {active.area} · {active.mins}
        </span>
      </motion.div>
    </div>
  );
}

/** 2. For Job Seekers — Verified profile transformation visual */
export function VerifiedProfileVisual() {
  const circumference = 2 * Math.PI * 19;
  const pct = 0.92;

  return (
    <div className="relative w-full h-full bg-[var(--hg-bg)] overflow-hidden flex items-center justify-center p-4 sm:p-5 select-none">
      <div className="w-full flex items-center gap-2.5 sm:gap-3.5">
        {/* Source Resume Card */}
        <div className="w-[33%] shrink-0 rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-3 space-y-2 shadow-sm">
          <div className="w-7 h-7 rounded-[7px] bg-[var(--hg-primary-soft)] text-[var(--hg-primary)] flex items-center justify-center">
            <FileText className="w-3.5 h-3.5" />
          </div>
          <p className="text-[11px] font-semibold text-[var(--hg-fg)] truncate">
            Resume.pdf
          </p>
          <div className="space-y-1.5" aria-hidden="true">
            <div className="h-1.5 rounded-full bg-[var(--hg-muted)] w-full" />
            <div className="h-1.5 rounded-full bg-[var(--hg-muted)] w-4/5" />
            <div className="h-1.5 rounded-full bg-[var(--hg-muted)] w-3/5" />
          </div>
          <p className="text-[10px] text-[var(--hg-muted-fg)]">Parsed in 2s</p>
        </div>

        {/* Connector */}
        <div className="flex flex-col items-center shrink-0 text-[var(--hg-accent)]">
          <ArrowRight className="w-4 h-4" />
        </div>

        {/* Verified Profile Output Card */}
        <div className="flex-1 min-w-0 rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-3.5 space-y-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="relative w-11 h-11 shrink-0 flex items-center justify-center">
                <svg className="w-11 h-11 -rotate-90" viewBox="0 0 46 46">
                  <circle
                    cx="23"
                    cy="23"
                    r="19"
                    fill="none"
                    stroke="var(--hg-muted)"
                    strokeWidth="4"
                  />
                  <circle
                    cx="23"
                    cy="23"
                    r="19"
                    fill="none"
                    stroke="var(--hg-accent)"
                    strokeWidth="4"
                    strokeDasharray={circumference}
                    strokeDashoffset={circumference * (1 - pct)}
                    strokeLinecap="round"
                  />
                </svg>
                <span className="absolute text-[10px] font-bold text-[var(--hg-fg)] tabular-nums">
                  92
                </span>
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--hg-fg)] truncate">
                  Trust Score
                </p>
                <p className="text-[10px] text-[var(--hg-muted-fg)] truncate">
                  Verified profile
                </p>
              </div>
            </div>
            <ShieldCheck className="w-4 h-4 text-[var(--hg-accent)] shrink-0" />
          </div>

          <div className="space-y-1.5 text-[11px] border-t border-[var(--hg-border)] pt-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--hg-muted-fg)]">Skills</span>
              <span className="font-medium text-[var(--hg-fg)] truncate">
                React · TypeScript
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--hg-muted-fg)]">Availability</span>
              <span className="inline-flex items-center gap-1 font-medium text-[var(--hg-accent)] whitespace-nowrap">
                <Check className="w-3 h-3" />
                <span>Weekly checked</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** 3. For Hiring Teams — Direct interviews pipeline visual */
export function DirectInterviewVisual() {
  const [slot, setSlot] = useState<'thu' | 'fri'>('thu');

  const STAGES = [
    { label: 'Matched', count: 14, tone: 'bg-[var(--hg-muted)] text-[var(--hg-fg)]' },
    { label: 'Shortlist', count: 6, tone: 'bg-[var(--hg-accent-soft)] text-[var(--hg-accent)]' },
    { label: 'Booked', count: 3, tone: 'bg-[var(--hg-primary-soft)] text-[var(--hg-primary)]' },
  ];

  const CANDIDATES = [
    { initials: 'AN', name: 'Ananya N.', note: 'Immediate · 2.4 km', active: true },
    { initials: 'RS', name: 'Rohan S.', note: '15 days · 3.8 km', active: false },
  ];

  return (
    <div className="relative w-full h-full bg-[var(--hg-bg)] overflow-hidden flex flex-col justify-between p-4 gap-3 select-none">
      {/* Compact 3-stage pipeline summary */}
      <div className="grid grid-cols-3 gap-2">
        {STAGES.map((st) => (
          <div
            key={st.label}
            className="rounded-[9px] border border-[var(--hg-border)] bg-[var(--hg-surface)] px-2.5 py-2 flex items-center justify-between gap-1"
          >
            <span className="text-[10px] font-medium text-[var(--hg-muted-fg)] truncate">
              {st.label}
            </span>
            <span
              className={`font-mono-tabular text-[11px] font-bold px-1.5 py-0.5 rounded-[5px] ${st.tone}`}
            >
              {st.count}
            </span>
          </div>
        ))}
      </div>

      {/* Candidate rows */}
      <div className="space-y-1.5">
        {CANDIDATES.map((c) => (
          <div
            key={c.initials}
            className="flex items-center justify-between gap-2.5 rounded-[9px] border border-[var(--hg-border)] bg-[var(--hg-surface)] px-3 py-2"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-full bg-[var(--hg-accent-soft)] text-[var(--hg-accent)] text-[10px] font-bold flex items-center justify-center shrink-0">
                {c.initials}
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[var(--hg-fg)] truncate">
                  {c.name}
                </p>
                <p className="text-[10px] text-[var(--hg-muted-fg)] truncate tabular-nums">
                  {c.note}
                </p>
              </div>
            </div>
            <span className="text-[10px] font-semibold text-[var(--hg-accent)] whitespace-nowrap shrink-0">
              {c.active ? 'Ready now' : 'Notice verified'}
            </span>
          </div>
        ))}
      </div>

      {/* Interactive video interview slot selector */}
      <div className="flex items-center justify-between gap-2 rounded-[9px] border border-[var(--hg-border)] bg-[var(--hg-surface)] px-3 py-2">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--hg-fg)] min-w-0">
          <Video className="w-3.5 h-3.5 text-[var(--hg-primary)] shrink-0" />
          <span className="truncate">Book video slot</span>
        </div>
        <div className="inline-flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setSlot('thu')}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-[6px] text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              slot === 'thu'
                ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)]'
                : 'bg-[var(--hg-muted)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
            }`}
          >
            <Calendar className="w-2.5 h-2.5" />
            <span>Thu 11:00</span>
          </button>
          <button
            type="button"
            onClick={() => setSlot('fri')}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-[6px] text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              slot === 'fri'
                ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)]'
                : 'bg-[var(--hg-muted)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
            }`}
          >
            <span>Fri 15:30</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/** 4. For Hiring Teams — Voice posting & privacy reach visual */
export function VoicePostingVisual() {
  const [hideCompany, setHideCompany] = useState(true);
  const [hideBudget, setHideBudget] = useState(false);

  return (
    <div className="relative w-full h-full bg-[var(--hg-bg)] overflow-hidden flex flex-col justify-between p-4 gap-3 select-none">
      {/* Dictation waveform bar */}
      <div className="flex items-center gap-3 rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] px-3 py-2.5 shadow-sm">
        <span className="w-8 h-8 rounded-[8px] bg-[var(--hg-primary-soft)] text-[var(--hg-primary)] flex items-center justify-center shrink-0">
          <Mic className="w-4 h-4" />
        </span>
        <div className="flex items-end gap-0.5 h-5 shrink-0" aria-hidden="true">
          {[0.45, 0.9, 0.6, 1, 0.5, 0.85, 0.4].map((h, i) => (
            <span
              key={i}
              style={{
                height: `${Math.round(h * 18)}px`,
                animationDelay: `${i * 0.12}s`,
              }}
              className={`w-1 rounded-full mic-wave-bar ${
                i % 2 === 0 ? 'bg-[var(--hg-primary)]' : 'bg-[var(--hg-accent)]'
              }`}
            />
          ))}
        </div>
        <p className="text-[11px] text-[var(--hg-fg)] truncate flex-1">
          “React engineer near metro, hybrid…”
        </p>
      </div>

      {/* Live job preview with interactive confidentiality toggles */}
      <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-3 space-y-2.5 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] text-[var(--hg-muted-fg)] truncate">
              {hideCompany ? 'Confidential Company' : 'Meridian Labs'} · Hybrid
            </p>
            <p className="text-xs font-semibold text-[var(--hg-fg)] truncate">
              Senior React Engineer
            </p>
          </div>
          <span className="font-mono-tabular text-[10px] font-semibold text-[var(--hg-accent)] shrink-0">
            {hideBudget ? 'At shortlist' : '₹24–32 LPA'}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hg-border)] pt-2">
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setHideCompany((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-[6px] border text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                hideCompany
                  ? 'border-[var(--hg-accent)]/50 bg-[var(--hg-accent-soft)] text-[var(--hg-accent)]'
                  : 'border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-muted-fg)]'
              }`}
            >
              <Lock className="w-2.5 h-2.5" />
              <span>Hide name</span>
            </button>
            <button
              type="button"
              onClick={() => setHideBudget((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-[6px] border text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                hideBudget
                  ? 'border-[var(--hg-accent)]/50 bg-[var(--hg-accent-soft)] text-[var(--hg-accent)]'
                  : 'border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-muted-fg)]'
              }`}
            >
              <span>Hide pay</span>
            </button>
          </div>

          <span className="inline-flex items-center gap-1 text-[10px] text-[var(--hg-muted-fg)] tabular-nums whitespace-nowrap">
            <MapPin className="w-3 h-3 text-[var(--hg-primary)] shrink-0" />
            <span>24 nearby</span>
          </span>
        </div>
      </div>
    </div>
  );
}
