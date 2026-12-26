import { useState } from 'react';
import { motion } from 'motion/react';
import {
  Bike,
  Briefcase,
  Car,
  Check,
  Footprints,
  Home,
  MapPin,
  TrainFront,
} from 'lucide-react';

type HeroMode = 'walk' | 'bike' | 'car' | 'metro';

interface NearbyNode {
  id: string;
  title: string;
  area: string;
  stop: string;
  km: number;
  workMode: string;
  availability: string;
  x: number;
  y: number;
  curve: string;
}

const MODE_META: Record<
  HeroMode,
  { label: string; factor: number; Icon: typeof TrainFront }
> = {
  walk: { label: 'Walk', factor: 11.5, Icon: Footprints },
  bike: { label: 'Bike', factor: 3.2, Icon: Bike },
  car: { label: 'Car', factor: 2.8, Icon: Car },
  metro: { label: 'Metro', factor: 1.9, Icon: TrainFront },
};

const HUB_X = 50;
const HUB_Y = 50;

const NEARBY_NODES: NearbyNode[] = [
  {
    id: 'fe',
    title: 'Frontend Engineer',
    area: 'Indiranagar',
    stop: 'CMH Rd Metro',
    km: 2.4,
    workMode: 'Hybrid',
    availability: 'Verified',
    x: 20,
    y: 26,
    curve: 'M 200 112 Q 140 72 80 58',
  },
  {
    id: 'pd',
    title: 'Product Designer',
    area: 'MG Road',
    stop: 'MG Rd Station',
    km: 3.8,
    workMode: 'On-site',
    availability: 'Immediate',
    x: 80,
    y: 28,
    curve: 'M 200 112 Q 262 74 320 63',
  },
  {
    id: 'da',
    title: 'Data Analyst',
    area: 'Koramangala',
    stop: 'Sony World',
    km: 4.9,
    workMode: 'Hybrid',
    availability: 'Verified',
    x: 74,
    y: 74,
    curve: 'M 200 112 Q 248 148 296 166',
  },
];

function computeMins(km: number, mode: HeroMode): number {
  return Math.max(5, Math.round(km * MODE_META[mode].factor));
}

export function HeroProductVisual() {
  const [mode, setMode] = useState<HeroMode>('metro');
  const [selectedId, setSelectedId] = useState<string>('fe');

  const selected = NEARBY_NODES.find((n) => n.id === selectedId) ?? NEARBY_NODES[0];
  const selectedMins = computeMins(selected.km, mode);

  return (
    <div className="relative w-full h-full min-h-[300px] sm:min-h-[340px] bg-[var(--hg-bg)] flex flex-col justify-between overflow-hidden select-none">
      {/* Subtle architectural neighborhood grid */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-75 pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(to right, var(--hg-border) 1px, transparent 1px), linear-gradient(to bottom, var(--hg-border) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      {/* Soft brand corner washes */}
      <div
        aria-hidden="true"
        className="absolute -top-16 -right-16 w-60 h-60 rounded-full opacity-55 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, var(--hg-accent-soft) 0%, transparent 70%)',
        }}
      />
      <div
        aria-hidden="true"
        className="absolute -bottom-16 -left-16 w-56 h-56 rounded-full opacity-55 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, var(--hg-primary-soft) 0%, transparent 70%)',
        }}
      />

      {/* Interactive SVG Map Stage */}
      <div className="relative flex-1 w-full min-h-[225px]">
        <svg
          viewBox="0 0 400 225"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          {/* Faint background city avenues */}
          <path
            d="M 0 156 Q 110 132 200 112 T 400 76"
            fill="none"
            stroke="var(--hg-border)"
            strokeWidth="2"
          />
          <path
            d="M 96 0 L 200 112 L 265 225"
            fill="none"
            stroke="var(--hg-border)"
            strokeWidth="1.5"
          />

          {/* Concentric commute rings */}
          <circle
            cx="200"
            cy="112"
            r="46"
            fill="var(--hg-primary)"
            fillOpacity="0.06"
            stroke="var(--hg-primary)"
            strokeOpacity="0.28"
            strokeWidth="1.2"
          />
          <circle
            cx="200"
            cy="112"
            r="90"
            fill="var(--hg-accent)"
            fillOpacity="0.04"
            stroke="var(--hg-accent)"
            strokeOpacity="0.32"
            strokeWidth="1.2"
            strokeDasharray="5 4"
          />
          <circle
            cx="200"
            cy="112"
            r="138"
            fill="none"
            stroke="var(--hg-border)"
            strokeWidth="1.1"
            strokeDasharray="3 5"
          />

          {/* Ring distance labels */}
          <text
            x="200"
            y="61"
            textAnchor="middle"
            fill="var(--hg-muted-fg)"
            fontSize="8.5"
            fontFamily="ui-monospace, SFMono-Regular, monospace"
          >
            5 km
          </text>
          <text
            x="200"
            y="18"
            textAnchor="middle"
            fill="var(--hg-muted-fg)"
            fontSize="8.5"
            fontFamily="ui-monospace, SFMono-Regular, monospace"
          >
            10 km
          </text>

          {/* Route connectors */}
          {NEARBY_NODES.map((node) => {
            const active = node.id === selectedId;
            return (
              <path
                key={node.id}
                d={node.curve}
                fill="none"
                stroke={active ? 'var(--hg-primary)' : 'var(--hg-accent)'}
                strokeOpacity={active ? 0.9 : 0.42}
                strokeWidth={active ? 2.4 : 1.5}
                strokeDasharray={active ? 'none' : '4 4'}
                strokeLinecap="round"
                className="transition-all duration-200"
              />
            );
          })}
        </svg>

        {/* Central "Your Location" Pin */}
        <div
          style={{ left: `${HUB_X}%`, top: `${HUB_Y}%` }}
          className="absolute -translate-x-1/2 -translate-y-1/2 z-10 flex flex-col items-center gap-1 pointer-events-none"
        >
          <div className="w-10 h-10 rounded-full bg-[var(--hg-primary)] text-[var(--hg-on-primary)] flex items-center justify-center shadow-md ring-4 ring-[var(--hg-primary-soft)]">
            <Home className="w-4 h-4" />
          </div>
          <span className="px-2 py-0.5 rounded-[5px] bg-[var(--hg-surface)] border border-[var(--hg-border)] text-[10px] font-semibold text-[var(--hg-fg)] shadow-sm whitespace-nowrap">
            Your area
          </span>
        </div>

        {/* Clickable Nearby Role Nodes */}
        {NEARBY_NODES.map((node) => {
          const active = node.id === selectedId;
          const mins = computeMins(node.km, mode);
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => setSelectedId(node.id)}
              style={{ left: `${node.x}%`, top: `${node.y}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 rounded-[10px] border px-2 sm:px-2.5 py-1.5 sm:py-2 text-left transition-all duration-200 cursor-pointer max-w-[126px] sm:max-w-[178px] ${
                active
                  ? 'bg-[var(--hg-surface)] border-[var(--hg-primary)] shadow-md scale-[1.03]'
                  : 'bg-[var(--hg-surface)]/95 border-[var(--hg-border)] hover:border-[var(--hg-accent)] shadow-sm'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-6 h-6 rounded-[6px] flex items-center justify-center shrink-0 transition-colors ${
                    active
                      ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)]'
                      : 'bg-[var(--hg-accent-soft)] text-[var(--hg-accent)]'
                  }`}
                >
                  <Briefcase className="w-3 h-3" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[var(--hg-fg)] leading-tight truncate">
                    {node.title}
                  </p>
                  <p className="text-[10px] text-[var(--hg-muted-fg)] leading-tight truncate tabular-nums">
                    {node.area} · {mins}m {MODE_META[mode].label.toLowerCase()}
                  </p>
                </div>
              </div>
            </button>
          );
        })}

        {/* Compact Verified Candidate Anchor (bottom-left) */}
        <motion.div
          key={selected.id + mode}
          initial={{ opacity: 0.7, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="hidden sm:flex absolute left-3 bottom-3 z-20 items-center gap-2.5 rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] px-3 py-2 shadow-sm max-w-[232px]"
        >
          <span className="w-7 h-7 rounded-[7px] bg-[var(--hg-accent-soft)] text-[var(--hg-accent)] flex items-center justify-center shrink-0">
            <Check className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[var(--hg-fg)] truncate">
              {selected.title}
            </p>
            <p className="text-[10px] text-[var(--hg-muted-fg)] truncate tabular-nums">
              {selected.km} km · {selected.stop} · {selected.workMode}
            </p>
          </div>
        </motion.div>
      </div>

      {/* Bottom Interactive Mode Toolbar */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-t border-[var(--hg-border)] bg-[var(--hg-surface)]/95">
        <div
          role="group"
          aria-label="Compare commute mode"
          className="inline-flex items-center gap-0.5 p-0.5 rounded-[8px] bg-[var(--hg-muted)]"
        >
          {(['walk', 'bike', 'car', 'metro'] as const).map((m) => {
            const Icon = MODE_META[m].Icon;
            const active = mode === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-[6px] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--hg-surface)] text-[var(--hg-accent)] shadow-sm'
                    : 'text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                }`}
              >
                <Icon className="w-3 h-3 shrink-0" />
                <span>{MODE_META[m].label}</span>
              </button>
            );
          })}
        </div>

        <div className="inline-flex items-center gap-1.5 text-[11px] text-[var(--hg-muted-fg)] tabular-nums">
          <MapPin className="w-3 h-3 text-[var(--hg-primary)] shrink-0" />
          <span className="font-semibold text-[var(--hg-fg)]">
            {selectedMins} min
          </span>
          <span aria-hidden="true">·</span>
          <span>{selected.km} km away</span>
        </div>
      </div>
    </div>
  );
}
