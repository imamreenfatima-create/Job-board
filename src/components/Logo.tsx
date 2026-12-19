import { useState } from 'react';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  onClick?: () => void;
}

export function Logo({ size = 'md', showWordmark = true, onClick }: LogoProps) {
  const [imgError, setImgError] = useState(false);

  const frameSize =
    size === 'sm' ? 'h-8 w-8 p-1' : size === 'lg' ? 'h-12 w-12 p-1.5' : 'h-9 w-9 sm:h-10 sm:w-10 p-1';
  const titleClass =
    size === 'sm'
      ? 'text-[15px] tracking-[-0.015em]'
      : size === 'lg'
      ? 'text-[23px] tracking-[-0.02em]'
      : 'text-[17px] sm:text-[19px] tracking-[-0.015em]';
  const content = (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <span
        className={`inline-flex items-center justify-center rounded-[8px] border border-[var(--hg-border)] bg-white shrink-0 ${frameSize}`}
      >
        {!imgError ? (
          <img
            src="/assets/aistudio/logo_330f25b7.png"
            alt="Hireginie AI mark"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-contain block"
          />
        ) : (
          <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
            <path d="M5 10L13 4V16L5 12V10Z" fill="#D91E2A" />
            <path d="M13 8L20 3V14L13 11V8Z" fill="#E11D2E" />
            <path d="M13 18L20 22V29L13 24V18Z" fill="#D91E2A" />
            <path d="M20 14L27 19V25L20 21V14Z" fill="#E11D2E" />
          </svg>
        )}
      </span>

      {showWordmark && (
        <span
          className={`font-serif-display font-bold text-[var(--hg-fg)] leading-none ${titleClass}`}
        >
          Hireginie AI
        </span>
      )}
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label="Hireginie AI Home"
        className="inline-flex items-center focus-visible:outline-2 focus-visible:outline-offset-2 rounded-[6px] cursor-pointer"
      >
        {content}
      </button>
    );
  }

  return content;
}
