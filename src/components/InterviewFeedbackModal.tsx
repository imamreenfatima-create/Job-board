import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  MessageSquareText,
  Star,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { callRpc } from '../lib/api';
import { formatSlotDisplay } from './InterviewScheduleModule';
import type {
  ApplicationStage,
  Interview,
  InterviewFeedback,
  InterviewRecommendation,
} from '../types';

export const FEEDBACK_RECOMMENDATION_META: Record<
  InterviewRecommendation,
  { label: string; shortLabel: string; cls: string }
> = {
  strong_hire: {
    label: 'Strong Hire',
    shortLabel: 'Strong Hire',
    cls: 'border-[var(--hg-success)] bg-[var(--hg-success-soft)] text-[var(--hg-success)]',
  },
  hire: {
    label: 'Hire',
    shortLabel: 'Hire',
    cls: 'border-[var(--hg-accent)] bg-[var(--hg-accent-soft)] text-[var(--hg-accent)]',
  },
  leaning_no: {
    label: 'Leaning No',
    shortLabel: 'Leaning No',
    cls: 'border-[var(--hg-warning)] bg-[var(--hg-warning-soft)] text-[var(--hg-warning)]',
  },
  no_hire: {
    label: 'No Hire',
    shortLabel: 'No Hire',
    cls: 'border-[var(--hg-danger)] bg-[var(--hg-danger-soft)]/50 text-[var(--hg-danger)]',
  },
};

const RATING_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Below Bar',
  3: 'Solid',
  4: 'Strong',
  5: 'Exceptional',
};

const RUBRIC_CRITERIA: {
  key:
    | 'overallRating'
    | 'technicalRating'
    | 'problemSolvingRating'
    | 'communicationRating'
    | 'cultureFitRating';
  label: string;
  helper: string;
}[] = [
  {
    key: 'overallRating',
    label: 'Overall Performance',
    helper: 'Holistic bar calibrated against role seniority & scope',
  },
  {
    key: 'technicalRating',
    label: 'Technical / Role Depth',
    helper: 'Architecture rigor, core stack mastery, and domain fluency',
  },
  {
    key: 'problemSolvingRating',
    label: 'Problem Solving & Judgment',
    helper: 'Trade-off reasoning, debugging approach, and edge-case thinking',
  },
  {
    key: 'communicationRating',
    label: 'Communication Clarity',
    helper: 'Structured articulation, active listening, and stakeholder polish',
  },
  {
    key: 'cultureFitRating',
    label: 'Ownership & Collaboration',
    helper: 'Team mindset, adaptability, and product accountability',
  },
];

export function InterviewFeedbackSummaryCard({
  feedback,
  compact = false,
  onEdit,
}: {
  feedback: InterviewFeedback;
  compact?: boolean;
  onEdit?: () => void;
}) {
  const recMeta =
    FEEDBACK_RECOMMENDATION_META[feedback.recommendation] || FEEDBACK_RECOMMENDATION_META.hire;

  return (
    <div className="rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-3 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] border text-[11px] font-semibold whitespace-nowrap ${recMeta.cls}`}
          >
            {feedback.recommendation === 'strong_hire' || feedback.recommendation === 'hire' ? (
              <ThumbsUp className="w-3 h-3 shrink-0" />
            ) : (
              <ThumbsDown className="w-3 h-3 shrink-0" />
            )}
            {recMeta.label}
          </span>
          <span className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-[var(--hg-fg)]">
            <Star className="w-3.5 h-3.5 text-[var(--hg-accent)] fill-[var(--hg-accent)]" />
            {feedback.overallRating}/5 Overall
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[var(--hg-muted-fg)] font-mono-tabular">
            By {feedback.submittedBy} · {new Date(feedback.submittedAt).toLocaleDateString('en-IN')}
          </span>
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              className="px-2 py-0.5 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] bg-[var(--hg-surface)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
            >
              Edit Feedback
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono-tabular pt-1 border-t border-[var(--hg-border)]/70">
        <div>
          <span className="text-[var(--hg-muted-fg)]">Technical: </span>
          <strong className="text-[var(--hg-fg)]">{feedback.technicalRating}/5</strong>
        </div>
        <div>
          <span className="text-[var(--hg-muted-fg)]">Problem Solving: </span>
          <strong className="text-[var(--hg-fg)]">{feedback.problemSolvingRating}/5</strong>
        </div>
        <div>
          <span className="text-[var(--hg-muted-fg)]">Comms: </span>
          <strong className="text-[var(--hg-fg)]">{feedback.communicationRating}/5</strong>
        </div>
        <div>
          <span className="text-[var(--hg-muted-fg)]">Culture Fit: </span>
          <strong className="text-[var(--hg-fg)]">{feedback.cultureFitRating}/5</strong>
        </div>
      </div>

      {!compact && (feedback.strengths || feedback.concerns || feedback.structuredNotes) && (
        <div className="space-y-1.5 pt-1 border-t border-[var(--hg-border)]/70 text-[11px]">
          {feedback.strengths && (
            <p className="text-[var(--hg-fg)]">
              <span className="font-semibold text-[var(--hg-success)]">Strengths: </span>
              {feedback.strengths}
            </p>
          )}
          {feedback.concerns && (
            <p className="text-[var(--hg-fg)]">
              <span className="font-semibold text-[var(--hg-warning)]">Concerns: </span>
              {feedback.concerns}
            </p>
          )}
          {feedback.structuredNotes && (
            <p className="text-[var(--hg-muted-fg)]">
              <span className="font-semibold text-[var(--hg-fg)]">Notes: </span>
              {feedback.structuredNotes}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function InterviewFeedbackModal({
  open,
  onClose,
  interview,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  interview: Interview | null;
  onSaved: () => Promise<void> | void;
}) {
  const { pushToast } = useToast();
  const [overallRating, setOverallRating] = useState(4);
  const [technicalRating, setTechnicalRating] = useState(4);
  const [problemSolvingRating, setProblemSolvingRating] = useState(4);
  const [communicationRating, setCommunicationRating] = useState(4);
  const [cultureFitRating, setCultureFitRating] = useState(4);
  const [recommendation, setRecommendation] = useState<InterviewRecommendation>('hire');
  const [strengths, setStrengths] = useState('');
  const [concerns, setConcerns] = useState('');
  const [structuredNotes, setStructuredNotes] = useState('');
  const [markCompleted, setMarkCompleted] = useState(true);
  const [nextStage, setNextStage] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !interview) return;
    const existing = interview.feedback;
    setOverallRating(existing?.overallRating ?? 4);
    setTechnicalRating(existing?.technicalRating ?? 4);
    setProblemSolvingRating(existing?.problemSolvingRating ?? 4);
    setCommunicationRating(existing?.communicationRating ?? 4);
    setCultureFitRating(existing?.cultureFitRating ?? 4);
    setRecommendation(existing?.recommendation ?? 'hire');
    setStrengths(existing?.strengths ?? '');
    setConcerns(existing?.concerns ?? '');
    setStructuredNotes(existing?.structuredNotes ?? '');
    setMarkCompleted(true);
    setNextStage('');
  }, [open, interview]);

  if (!open || !interview) return null;

  const ratingValues = {
    overallRating,
    technicalRating,
    problemSolvingRating,
    communicationRating,
    cultureFitRating,
  };

  const setRatingByKey = (
    key: keyof typeof ratingValues,
    value: number
  ) => {
    if (key === 'overallRating') setOverallRating(value);
    else if (key === 'technicalRating') setTechnicalRating(value);
    else if (key === 'problemSolvingRating') setProblemSolvingRating(value);
    else if (key === 'communicationRating') setCommunicationRating(value);
    else setCultureFitRating(value);
  };

  const avgComposite = (
    (overallRating +
      technicalRating +
      problemSolvingRating +
      communicationRating +
      cultureFitRating) /
    5
  ).toFixed(1);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!strengths.trim() && !structuredNotes.trim()) {
      pushToast({
        title: 'Add key strengths or structured interview notes before saving.',
        variant: 'error',
      });
      return;
    }

    setSubmitting(true);
    try {
      await callRpc('interviews.submitFeedback', {
        interviewId: interview.id,
        overallRating,
        technicalRating,
        problemSolvingRating,
        communicationRating,
        cultureFitRating,
        recommendation,
        strengths: strengths.trim(),
        concerns: concerns.trim(),
        structuredNotes: structuredNotes.trim(),
        markCompleted,
        nextStage: nextStage || undefined,
      });
      pushToast({
        title: `Interview feedback saved (${overallRating}/5 · ${FEEDBACK_RECOMMENDATION_META[recommendation].label}) & metrics synced`,
        variant: 'success',
      });
      await onSaved();
      onClose();
    } catch (err: any) {
      pushToast({ title: err.message || 'Could not submit feedback', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-5 shadow-float">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--hg-border)] pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--hg-accent)] flex items-center gap-1.5">
              <ClipboardCheck className="w-3.5 h-3.5" />
              {interview.feedback ? 'Update Standardized Interview Feedback' : 'Standardized Interview Feedback'}
            </p>
            <h3 className="font-serif-display text-2xl font-semibold mt-0.5">
              {interview.candidateName || 'Candidate'}
            </h3>
            <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">
              {interview.roundTitle} · {interview.jobTitle || 'Role'}
              {interview.confirmedSlot
                ? ` · ${formatSlotDisplay(interview.confirmedSlot).dateStr}`
                : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="px-2.5 py-1 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-right font-mono-tabular">
              <span className="text-[10px] uppercase tracking-wider text-[var(--hg-muted-fg)] block">
                Composite
              </span>
              <span className="text-xs font-semibold text-[var(--hg-accent)]">
                {avgComposite} / 5.0
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-[3px] border border-[var(--hg-border)] text-xs cursor-pointer whitespace-nowrap"
            >
              Close
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Standardized 1-5 Rubric Matrix */}
          <div className="rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--hg-muted-fg)]">
                Structured Performance Rubric (1–5 Scale)
              </p>
              <span className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)]">
                1 Poor · 3 Solid · 5 Exceptional
              </span>
            </div>

            <div className="divide-y divide-[var(--hg-border)]">
              {RUBRIC_CRITERIA.map((criterion) => {
                const currentVal = ratingValues[criterion.key];
                return (
                  <div
                    key={criterion.key}
                    className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--hg-fg)]">
                        {criterion.label}
                      </p>
                      <p className="text-[11px] text-[var(--hg-muted-fg)]">{criterion.helper}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {[1, 2, 3, 4, 5].map((num) => {
                        const active = currentVal === num;
                        return (
                          <button
                            key={num}
                            type="button"
                            onClick={() => setRatingByKey(criterion.key, num)}
                            title={`${criterion.label}: ${num} (${RATING_LABELS[num]})`}
                            className={`w-8 h-8 rounded-[3px] border font-mono-tabular text-xs font-semibold cursor-pointer transition-colors ${
                              active
                                ? 'border-[var(--hg-primary)] bg-[var(--hg-primary)] text-[var(--hg-on-primary)]'
                                : 'border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-muted-fg)] hover:border-[var(--hg-accent)] hover:text-[var(--hg-fg)]'
                            }`}
                          >
                            {num}
                          </button>
                        );
                      })}
                      <span className="ml-2 w-20 text-[11px] font-medium text-[var(--hg-muted-fg)] text-right">
                        {RATING_LABELS[currentVal]}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Hiring Decision / Signal */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold">Hiring Recommendation</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                ['strong_hire', 'hire', 'leaning_no', 'no_hire'] as InterviewRecommendation[]
              ).map((recKey) => {
                const meta = FEEDBACK_RECOMMENDATION_META[recKey];
                const active = recommendation === recKey;
                return (
                  <button
                    key={recKey}
                    type="button"
                    onClick={() => setRecommendation(recKey)}
                    className={`px-3 py-2 rounded-[3px] border text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                      active
                        ? meta.cls
                        : 'border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-muted-fg)] hover:border-[var(--hg-accent)]'
                    }`}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Structured Notes Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Key Strengths</label>
              <textarea
                rows={3}
                value={strengths}
                onChange={(e) => setStrengths(e.target.value)}
                placeholder="Concrete evidence, architecture wins, clarity..."
                className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Risks / Concerns</label>
              <textarea
                rows={3}
                value={concerns}
                onChange={(e) => setConcerns(e.target.value)}
                placeholder="Gaps to probe in next round, ramp risks..."
                className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1 flex items-center gap-1.5">
              <MessageSquareText className="w-3.5 h-3.5 text-[var(--hg-accent)]" />
              Structured Interview Notes & Calibration Summary
            </label>
            <textarea
              rows={3}
              value={structuredNotes}
              onChange={(e) => setStructuredNotes(e.target.value)}
              placeholder="Summary of questions asked, candidate walkthroughs, and calibration context for hiring managers..."
              className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
            />
          </div>

          {/* Pipeline & Metrics Sync Controls */}
          <div className="rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={markCompleted}
                  onChange={(e) => setMarkCompleted(e.target.checked)}
                />
                <span>Mark this interview round as Completed</span>
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-[var(--hg-muted-fg)]">
                  Pipeline stage sync:
                </span>
                <select
                  aria-label="Sync application pipeline stage"
                  value={nextStage}
                  onChange={(e) => setNextStage(e.target.value)}
                  className="px-2.5 py-1 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)] capitalize"
                >
                  <option value="">
                    Keep current ({interview.applicationStage || 'interview'})
                  </option>
                  {(
                    [
                      'shortlisted',
                      'interview',
                      'offer',
                      'hired',
                      'rejected',
                    ] as ApplicationStage[]
                  ).map((st) => (
                    <option key={st} value={st}>
                      Move to {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Saving & Syncing...' : 'Save Feedback & Sync Metrics'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
