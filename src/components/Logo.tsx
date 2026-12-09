import { useState } from 'react';
import { useTheme } from '../context/ThemeContext';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  onClick?: () => void;
}

export function Logo({ size = 'md', showWordmark = true, onClick }: LogoProps) {
  const [imgError, setImgError] = useState(false);
  const { theme } = useTheme();

  const iconHeight =
    size === 'sm' ? 'h-8 sm:h-9' : size === 'lg' ? 'h-12 sm:h-14' : 'h-9 sm:h-11';
  const titleClass =
    size === 'sm'
      ? 'text-[16px] tracking-[-0.01em]'
      : size === 'lg'
      ? 'text-[24px] tracking-[-0.01em]'
      : 'text-[19px] sm:text-[21px] tracking-[-0.01em]';
  const subtitleClass =
    size === 'sm'
      ? 'text-[8.5px] tracking-[0.06em]'
      : size === 'lg'
      ? 'text-[11px] tracking-[0.08em]'
      : 'text-[9.5px] sm:text-[10.5px] tracking-[0.07em]';

  const markSrc =
    theme === 'dark'
      ? '/assets/aistudio/hirexo_mark_dark.png'
      : '/assets/aistudio/hirexo_mark_light.png';

  const content = (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 select-none">
      {!imgError ? (
        <img
          src={markSrc}
          alt="Hirexo mark"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`${iconHeight} w-auto object-contain shrink-0`}
        />
      ) : (
        <svg viewBox="0 0 32 32" className={`${iconHeight} w-auto shrink-0`} aria-hidden="true">
          <path
            d="M4 9V4H9M23 4H28V9M28 23V28H23M9 28H4V23"
            stroke="#0284C7"
            strokeWidth="2.4"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M10 10L22 22M22 10L10 22"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <line
            x1="3"
            y1="16"
            x2="29"
            y2="16"
            stroke="#22D3EE"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      )}
      {showWordmark && (
        <span className="inline-flex flex-col items-start justify-center leading-none">
          <span className={`font-mono-tabular font-bold text-[var(--hg-fg)] leading-none ${titleClass}`}>
            HIREXO
          </span>
          <span
            className={`font-mono-tabular font-bold uppercase leading-none mt-1 ${subtitleClass} ${
              theme === 'dark' ? 'text-[#60A5FA]' : 'text-[#0F52BA]'
            }`}
          >
            AI TALENT MATCH
          </span>
        </span>
      )}
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label="Hirexo Home"
        className="inline-flex items-center focus-visible:outline-2 focus-visible:outline-offset-2 rounded-[4px] cursor-pointer"
      >
        {content}
      </button>
    );
  }

  return content;
}
