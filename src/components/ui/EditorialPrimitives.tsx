import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  index?: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="mb-6"
    >
      <div className="pt-1 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-serif-display text-2xl sm:text-[26px] font-semibold leading-tight text-[var(--hg-fg)]">
            {title}
          </h2>
          {subtitle && (
            <p className="text-sm text-[var(--hg-muted-fg)] mt-1 max-w-2xl">{subtitle}</p>
          )}
        </div>
        {action && <div className="max-w-full overflow-x-auto no-scrollbar shrink-0">{action}</div>}
      </div>
    </motion.div>
  );
}

export function RollingNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  className = '',
}: {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (prefersReduced) {
      setDisplay(value);
      return;
    }
    const start = display;
    const end = value;
    if (start === end) return;
    const duration = 360;
    const startTime = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(start + (end - start) * eased);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, prefersReduced]);

  return (
    <span className={`font-mono-tabular tabular-nums ${className}`}>
      {prefix}
      {display.toFixed(decimals)}
      {suffix}
    </span>
  );
}

export function MatchRing({
  percentage,
  size = 54,
  strokeWidth = 4,
  label,
}: {
  percentage: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
}) {
  const prefersReduced = useReducedMotion();
  const clamped = Math.min(100, Math.max(0, Math.round(percentage)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference * (1 - clamped / 100);

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-label={label ? `${label}: ${clamped}%` : `${clamped}%`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--hg-border)"
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--hg-accent)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={prefersReduced ? { strokeDashoffset: targetOffset } : { strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={{ duration: prefersReduced ? 0 : 0.9, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <span className="absolute font-mono-tabular text-xs font-semibold text-[var(--hg-fg)]">
        {clamped}%
      </span>
    </div>
  );
}

export function SuccessCheckmark({ size = 56 }: { size?: number }) {
  const prefersReduced = useReducedMotion();
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" className="mx-auto" aria-hidden="true">
      <motion.circle
        cx="28"
        cy="28"
        r="25"
        fill="var(--hg-success-soft)"
        stroke="var(--hg-success)"
        strokeWidth="2"
        initial={prefersReduced ? { scale: 1 } : { scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.3 }}
      />
      <motion.path
        d="M17 28.5L24.5 36L39 21"
        fill="none"
        stroke="var(--hg-success)"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={prefersReduced ? { pathLength: 1 } : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.45, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
      />
    </svg>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-20 rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 flex items-center justify-between gap-4 animate-pulse"
        >
          <div className="space-y-2 flex-1">
            <div className="h-4 bg-[var(--hg-muted)] rounded w-1/3" />
            <div className="h-3 bg-[var(--hg-muted)] rounded w-1/2" />
          </div>
          <div className="h-8 w-24 bg-[var(--hg-muted)] rounded-[3px]" />
        </div>
      ))}
    </div>
  );
}
