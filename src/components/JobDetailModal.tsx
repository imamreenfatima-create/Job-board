import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bookmark, CheckCircle2, MapPin, MessageSquare, Send, X } from 'lucide-react';
import { callRpc } from '../lib/api';
import { modalVariants } from '../lib/motion';
import { MatchRing } from './ui/EditorialPrimitives';
import { MicTranscribeButton } from './MicTranscribeButton';
import { useToast } from '../context/ToastContext';
import { JobDescriptionView } from './JobDescriptionView';
import type { Job } from '../types';

interface JobDetailModalProps {
  job: Job | null;
  onClose: () => void;
  onApplied: (jobId: string) => void;
  onToggleSave: (jobId: string) => void;
  onOpenThread: (threadId: string) => void;
}

export function JobDetailModal({
  job,
  onClose,
  onApplied,
  onToggleSave,
  onOpenThread,
}: JobDetailModalProps) {
  const { pushToast } = useToast();
  const [coverNote, setCoverNote] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [enquiryText, setEnquiryText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [appliedSuccess, setAppliedSuccess] = useState(false);

  if (!job) return null;

  const salaryLabel =
    job.hideBudget || (job.minSalary === 0 && job.maxSalary === 0)
      ? 'Not Disclosed'
      : `₹${job.minSalary}–${job.maxSalary} LPA`;

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const formattedAnswers = job.screeningQuestions.map((q) => ({
        questionId: q.id,
        answer: answers[q.id] || '',
      }));
      await callRpc('applications.apply', {
        jobId: job.id,
        coverNote,
        answers: formattedAnswers,
      });
      setAppliedSuccess(true);
      onApplied(job.id);
      pushToast({
        title: `Application submitted to ${job.companyName}`,
        description: 'A message thread has been created in your Quick Inbox.',
        variant: 'success',
      });
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEnquiry = async () => {
    if (!enquiryText.trim()) return;
    setSubmitting(true);
    try {
      const res = await callRpc<{ thread: { id: string } }>('threads.startEnquiry', {
        jobId: job.id,
        initialMessage: enquiryText.trim(),
      });
      pushToast({ title: 'Enquiry sent to recruiter', variant: 'success' });
      setEnquiryText('');
      setEnquiryOpen(false);
      onClose();
      onOpenThread(res.thread.id);
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45">
        <motion.div
          variants={modalVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          role="dialog"
          aria-modal="true"
          aria-label={job.title}
          className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] shadow-float"
        >
          {/* Masthead */}
          <div className="p-6 border-b border-[var(--hg-border)] flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs text-[var(--hg-muted-fg)] flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[var(--hg-fg)]">{job.companyName}</span>
                <span aria-hidden="true">·</span>
                <span>{job.designation}</span>
                <span aria-hidden="true">·</span>
                <span>{job.workMode}</span>
                {job.postingType === 'premium' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--hg-accent)] font-semibold">Featured</span>
                  </>
                )}
              </div>
              <h2 className="font-serif-display text-2xl font-semibold text-[var(--hg-fg)] mt-1">
                {job.title}
              </h2>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[var(--hg-muted-fg)]">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  {job.locations.join(' / ')}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  {job.minExp}–{job.maxExp} yrs exp
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular font-semibold text-[var(--hg-fg)]">
                  {salaryLabel}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {typeof job.matchScore === 'number' && (
                <MatchRing percentage={job.matchScore} size={48} label="Match score" />
              )}
              <button
                type="button"
                onClick={() => onToggleSave(job.id)}
                aria-label="Save job"
                className={`p-2 rounded-[3px] border cursor-pointer ${
                  job.isSaved
                    ? 'border-[var(--hg-accent)] text-[var(--hg-accent)] bg-[var(--hg-accent-soft)]'
                    : 'border-[var(--hg-border)] text-[var(--hg-muted-fg)]'
                }`}
              >
                <Bookmark className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-2 rounded-[3px] border border-[var(--hg-border)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-6 space-y-6">
            {/* Skills line */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--hg-muted-fg)] mb-1.5">
                Core Capabilities
              </p>
              <p className="text-sm text-[var(--hg-fg)]">{job.skills.join(' · ')}</p>
            </div>

            {/* Description */}
            <div className="border-t border-[var(--hg-border)] pt-5">
              <JobDescriptionView
                description={job.description}
                jobTitle={job.title}
                showLetterhead
              />
            </div>

            {/* Pre-Application Enquiry */}
            <div className="border-t border-[var(--hg-border)] pt-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[var(--hg-fg)]">
                    Have a question before applying?
                  </p>
                  <p className="text-xs text-[var(--hg-muted-fg)]">
                    Start a pre-application enquiry thread directly with the hiring team.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEnquiryOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer shrink-0"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Message Recruiter
                </button>
              </div>

              {enquiryOpen && (
                <div className="mt-3 p-4 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] space-y-2.5">
                  <textarea
                    rows={3}
                    value={enquiryText}
                    onChange={(e) => setEnquiryText(e.target.value)}
                    placeholder="Ask about team tech stack, hybrid policy, or interview structure..."
                    className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEnquiryOpen(false)}
                      className="px-3 py-1.5 text-xs text-[var(--hg-muted-fg)] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!enquiryText.trim() || submitting}
                      onClick={handleStartEnquiry}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send Enquiry
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Application Form */}
            {appliedSuccess ? (
              <div className="p-5 rounded-[8px] border border-[var(--hg-success)] bg-[var(--hg-success-soft)] flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-[var(--hg-success)] shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-[var(--hg-fg)]">
                    Application submitted
                  </p>
                  <p className="text-xs text-[var(--hg-muted-fg)]">
                    Track stage updates in Applications or reply inside Quick Inbox.
                  </p>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleApply}
                className="border-t border-[var(--hg-border)] pt-5 space-y-4"
              >
                <h3 className="font-serif-display text-lg font-semibold text-[var(--hg-fg)]">
                  Submit Application
                </h3>

                {job.screeningQuestions.length > 0 && (
                  <div className="space-y-3">
                    {job.screeningQuestions.map((q) => (
                      <div key={q.id} className="space-y-1.5">
                        <label className="block text-xs font-semibold text-[var(--hg-fg)]">
                          {q.prompt}
                          {q.mustHave && (
                            <span className="ml-1.5 text-[var(--hg-accent)]">(Must-have)</span>
                          )}
                        </label>
                        {q.type === 'yes_no' ? (
                          <div className="flex gap-2">
                            {['Yes', 'No'].map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => setAnswers((a) => ({ ...a, [q.id]: opt }))}
                                className={`px-3.5 py-1.5 text-xs rounded-[3px] border cursor-pointer ${
                                  answers[q.id] === opt
                                    ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)] border-[var(--hg-primary)]'
                                    : 'border-[var(--hg-border)] bg-[var(--hg-bg)]'
                                }`}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        ) : q.type === 'single_choice' && q.options?.length ? (
                          <select
                            required={q.mustHave}
                            value={answers[q.id] || ''}
                            onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                            className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                          >
                            <option value="">Select an option...</option>
                            {q.options.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : q.type === 'number' ? (
                          <input
                            type="number"
                            required={q.mustHave}
                            value={answers[q.id] || ''}
                            onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                            className="w-40 px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular"
                          />
                        ) : (
                          <input
                            type="text"
                            required={q.mustHave}
                            value={answers[q.id] || ''}
                            onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                            className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-semibold text-[var(--hg-fg)]">
                      Brief Introduction Note
                    </label>
                    <MicTranscribeButton
                      disabled={submitting}
                      label="Voice Dictate"
                      contextHint="Transcribe a concise candidate job application cover note."
                      onTranscript={(text) =>
                        setCoverNote((prev) => (prev ? `${prev}\n${text}` : text))
                      }
                    />
                  </div>
                  <textarea
                    rows={3}
                    value={coverNote}
                    onChange={(e) => setCoverNote(e.target.value)}
                    placeholder="Highlight relevant architecture work or earliest joining availability..."
                    className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                </div>

                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-xs font-medium border border-[var(--hg-border)] rounded-[3px] cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 text-xs font-semibold rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] hover:bg-[var(--hg-primary-hover)] disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? 'Submitting...' : 'Submit Application'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
