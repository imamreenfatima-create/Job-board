import { HIREGINIE_FOOTER_LINE, parseJdForDisplay } from '../lib/jdFormat';

interface JobDescriptionViewProps {
  description: string;
  jobTitle?: string;
  showLetterhead?: boolean;
}

export function JobDescriptionView({
  description,
  jobTitle,
  showLetterhead = true,
}: JobDescriptionViewProps) {
  const blocks = parseJdForDisplay(description, jobTitle);

  if (blocks.length === 0) {
    return (
      <p className="text-sm text-[var(--hg-muted-fg)]">
        No job description provided yet.
      </p>
    );
  }

  return (
    <div className="space-y-3 text-sm leading-relaxed text-[var(--hg-fg)]">
      {showLetterhead && (
        <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-[var(--hg-border)]">
          <span className="text-xs font-semibold tracking-wide text-[var(--hg-fg)]">
            Hireginie Talent Cloud Pvt Ltd
          </span>
          <span className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)]">
            Standard JD Format
          </span>
        </div>
      )}

      <div className="space-y-2">
        {blocks.map((block, idx) => {
          if (block.kind === 'title') {
            return (
              <h4
                key={idx}
                className="font-serif-display text-lg font-semibold text-[var(--hg-fg)] text-center pt-1 pb-1"
              >
                {block.text}
              </h4>
            );
          }

          if (block.kind === 'kv') {
            return (
              <p key={idx} className="text-xs sm:text-sm text-[var(--hg-fg)]">
                <span className="font-semibold">{block.label}:</span>{' '}
                <span className="text-[var(--hg-muted-fg)]">{block.value}</span>
              </p>
            );
          }

          if (block.kind === 'labeledParagraph') {
            return (
              <p key={idx} className="text-xs sm:text-sm text-[var(--hg-fg)] leading-relaxed pt-1">
                <span className="font-semibold">{block.label}:</span>{' '}
                <span className="text-[var(--hg-muted-fg)]">{block.text}</span>
              </p>
            );
          }

          if (block.kind === 'sectionHeading') {
            return (
              <p
                key={idx}
                className="text-xs sm:text-sm font-semibold text-[var(--hg-fg)] pt-2.5"
              >
                {block.text}
              </p>
            );
          }

          if (block.kind === 'bullet') {
            return (
              <div
                key={idx}
                className="flex items-start gap-2.5 pl-2 sm:pl-4 text-xs sm:text-sm text-[var(--hg-muted-fg)] leading-relaxed"
              >
                <span aria-hidden="true" className="text-[var(--hg-fg)] font-bold shrink-0">
                  •
                </span>
                <span>{block.text}</span>
              </div>
            );
          }

          return (
            <p key={idx} className="text-xs sm:text-sm text-[var(--hg-muted-fg)] leading-relaxed">
              {block.text}
            </p>
          );
        })}
      </div>

      {showLetterhead && (
        <div className="pt-3 mt-4 border-t border-[var(--hg-border)] text-center text-[11px] font-mono-tabular text-[var(--hg-muted-fg)] break-words">
          {HIREGINIE_FOOTER_LINE}
        </div>
      )}
    </div>
  );
}
