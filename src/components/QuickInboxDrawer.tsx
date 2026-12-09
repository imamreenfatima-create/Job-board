import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Paperclip,
  Search,
  Send,
  UserCheck,
  UserX,
  X,
  ArrowLeft,
} from 'lucide-react';
import { callRpc } from '../lib/api';
import { drawerVariants } from '../lib/motion';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { MicTranscribeButton } from './MicTranscribeButton';
import type { Message, Thread } from '../types';

interface QuickInboxDrawerProps {
  open: boolean;
  onClose: () => void;
  initialThreadId?: string | null;
  onUnreadCountChange: (count: number) => void;
  onNavigate?: (view: string) => void;
}

const RECRUITER_TEMPLATES = [
  'Thanks for reaching out — are you available for a 30-minute intro call this week?',
  'We reviewed your profile and would love to move forward to the technical round.',
  'Could you share your updated notice period and earliest joining availability?',
];

const CANDIDATE_TEMPLATES = [
  'Thank you for the update! I am available for a conversation this week.',
  'Could you share more details on the team structure and interview stages?',
];

export function QuickInboxDrawer({
  open,
  onClose,
  initialThreadId,
  onUnreadCountChange,
  onNavigate,
}: QuickInboxDrawerProps) {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeThread, setActiveThread] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [jobFilter, setJobFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [sending, setSending] = useState(false);
  const [lastSeenUnread, setLastSeenUnread] = useState<number | null>(null);

  const fetchThreads = async (silent = false) => {
    if (!user) return;
    try {
      const res = await callRpc<{ threads: Thread[]; totalUnread: number }>('inbox.quick', {
        unreadOnly: filter === 'unread',
        jobId: jobFilter,
      });
      setThreads(res.threads);
      onUnreadCountChange(res.totalUnread);
      if (silent && lastSeenUnread !== null && res.totalUnread > lastSeenUnread) {
        pushToast({
          title: 'New message arrived',
          description: 'Open Quick Inbox to read and reply.',
          variant: 'info',
        });
      }
      setLastSeenUnread(res.totalUnread);
    } catch {
      // Ignore background poll error
    }
  };

  useEffect(() => {
    if (!user) return;
    fetchThreads(false);
    const interval = window.setInterval(() => fetchThreads(true), 15000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, filter, jobFilter]);

  const openThread = async (threadId: string) => {
    try {
      const res = await callRpc<{ thread: Thread; messages: Message[] }>('messages.list', {
        threadId,
      });
      setActiveThread(res.thread);
      setMessages(res.messages);
      fetchThreads(false);
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    }
  };

  useEffect(() => {
    if (open && initialThreadId) {
      openThread(initialThreadId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialThreadId]);

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeThread || !draftBody.trim() || sending) return;
    setSending(true);
    try {
      const res = await callRpc<{ message: Message; thread: Thread }>('messages.send', {
        threadId: activeThread.id,
        body: draftBody.trim(),
        attachmentName: attachmentName || undefined,
      });
      setMessages((prev) => [...prev, res.message]);
      setActiveThread(res.thread);
      setDraftBody('');
      setAttachmentName('');
      fetchThreads(false);
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setSending(false);
    }
  };

  const handleRecruiterStage = async (stage: 'shortlisted' | 'rejected') => {
    if (!activeThread?.applicationId) return;
    try {
      await callRpc('applications.updateStage', {
        applicationId: activeThread.applicationId,
        stage,
      });
      setActiveThread((prev) => (prev ? { ...prev, applicationStage: stage } : null));
      pushToast({
        title: stage === 'shortlisted' ? 'Candidate shortlisted' : 'Application marked rejected',
        variant: 'success',
      });
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    }
  };

  const uniqueJobs = Array.from(
    new Map(threads.map((t) => [t.jobId, t.jobTitle || 'Role'])).entries()
  );

  const visibleThreads = threads.filter((t) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (t.otherPartyName || '').toLowerCase().includes(q) ||
      (t.jobTitle || '').toLowerCase().includes(q) ||
      t.lastMessage.toLowerCase().includes(q)
    );
  });

  const templates = user?.role === 'recruiter' ? RECRUITER_TEMPLATES : CANDIDATE_TEMPLATES;

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/40"
          />
          <motion.aside
            variants={drawerVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            aria-label="Quick Inbox"
            className="fixed top-0 right-0 bottom-0 z-50 w-full max-w-2xl bg-[var(--hg-bg)] border-l border-[var(--hg-border)] shadow-float flex flex-col"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-[var(--hg-border)] bg-[var(--hg-surface)] flex items-center justify-between gap-4">
              <div>
                <p className="font-mono-tabular text-[11px] uppercase tracking-wider text-[var(--hg-accent)]">
                  Direct Correspondence
                </p>
                <h2 className="font-serif-display text-xl font-semibold text-[var(--hg-fg)]">
                  Quick Inbox
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate('messages');
                    }}
                    className="px-3 py-1.5 text-xs font-medium border border-[var(--hg-border)] rounded-[3px] hover:border-[var(--hg-accent)] cursor-pointer"
                  >
                    Full Page
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Quick Inbox"
                  className="p-2 rounded-[3px] border border-[var(--hg-border)] hover:bg-[var(--hg-muted)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body split */}
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12">
              {/* Left thread list */}
              <div
                className={`md:col-span-5 border-r border-[var(--hg-border)] flex flex-col min-h-0 ${
                  activeThread ? 'hidden md:flex' : 'flex'
                }`}
              >
                <div className="p-3 border-b border-[var(--hg-border)] space-y-2.5 bg-[var(--hg-surface)]">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--hg-muted-fg)]" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search name, role, message..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)]"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex p-0.5 rounded-[3px] bg-[var(--hg-muted)]">
                      <button
                        type="button"
                        onClick={() => setFilter('all')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-[2px] cursor-pointer ${
                          filter === 'all'
                            ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)]'
                            : 'text-[var(--hg-muted-fg)]'
                        }`}
                      >
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => setFilter('unread')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-[2px] cursor-pointer ${
                          filter === 'unread'
                            ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)]'
                            : 'text-[var(--hg-muted-fg)]'
                        }`}
                      >
                        Unread
                      </button>
                    </div>
                    <select
                      aria-label="Filter conversations by job"
                      value={jobFilter}
                      onChange={(e) => setJobFilter(e.target.value)}
                      className="text-xs px-2 py-1 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] max-w-[130px] truncate"
                    >
                      <option value="all">All Jobs</option>
                      {uniqueJobs.map(([id, title]) => (
                        <option key={id} value={id}>
                          {title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-[var(--hg-border)]">
                  {visibleThreads.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[var(--hg-muted-fg)]">
                      No matching conversations.
                    </div>
                  ) : (
                    visibleThreads.map((t) => {
                      const unread =
                        user?.id === t.candidateId ? t.unreadForCandidate : t.unreadForRecruiter;
                      const isSelected = activeThread?.id === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => openThread(t.id)}
                          className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[var(--hg-muted)]'
                              : 'hover:bg-[var(--hg-surface)]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] font-mono-tabular text-xs font-semibold flex items-center justify-center shrink-0">
                                {(t.otherPartyName || 'U').slice(0, 2).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[var(--hg-fg)] truncate">
                                  {t.otherPartyName}
                                </p>
                                <p className="text-[11px] text-[var(--hg-muted-fg)] truncate">
                                  {t.jobTitle} · {t.type === 'enquiry' ? 'Enquiry' : 'Application'}
                                </p>
                              </div>
                            </div>
                            {unread > 0 && (
                              <span className="px-1.5 py-0.5 rounded-[3px] bg-[var(--hg-accent)] text-[var(--hg-on-accent)] font-mono-tabular text-[11px] font-semibold">
                                {unread}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--hg-muted-fg)] mt-2 line-clamp-2">
                            {t.lastMessage}
                          </p>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right inline chat view */}
              <div
                className={`md:col-span-7 flex flex-col min-h-0 bg-[var(--hg-surface)] ${
                  activeThread ? 'flex' : 'hidden md:flex'
                }`}
              >
                {!activeThread ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                    <p className="font-serif-display text-lg text-[var(--hg-fg)]">
                      Select a thread to reply
                    </p>
                    <p className="text-xs text-[var(--hg-muted-fg)] mt-1 max-w-xs">
                      Application threads and pre-application enquiries appear here in real time.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Thread header */}
                    <div className="px-4 py-3 border-b border-[var(--hg-border)] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => setActiveThread(null)}
                          className="md:hidden p-1 text-[var(--hg-muted-fg)]"
                          aria-label="Back to threads"
                        >
                          <ArrowLeft className="w-4 h-4" />
                        </button>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--hg-fg)] truncate">
                            {activeThread.otherPartyName}
                          </p>
                          <p className="text-xs text-[var(--hg-muted-fg)] truncate">
                            {activeThread.jobTitle} · {activeThread.companyName}
                            {activeThread.applicationStage
                              ? ` · Stage: ${activeThread.applicationStage}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      {user?.role === 'recruiter' && activeThread.applicationId && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleRecruiterStage('shortlisted')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] text-xs font-medium border border-[var(--hg-border)] hover:border-[var(--hg-success)] text-[var(--hg-success)] cursor-pointer"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            Shortlist
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRecruiterStage('rejected')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] text-xs font-medium border border-[var(--hg-border)] hover:border-[var(--hg-danger)] text-[var(--hg-danger)] cursor-pointer"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Message stream */}
                    <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[var(--hg-bg)]">
                      {messages.map((m) => {
                        const isMine = m.senderId === user?.id;
                        return (
                          <motion.div
                            key={m.id}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.18 }}
                            className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                          >
                            <div
                              className={`max-w-[85%] px-3.5 py-2.5 rounded-[10px] border text-sm leading-relaxed ${
                                isMine
                                  ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)] border-[var(--hg-primary)]'
                                  : 'bg-[var(--hg-surface)] text-[var(--hg-fg)] border-[var(--hg-border)]'
                              }`}
                            >
                              <p className="whitespace-pre-wrap">{m.body}</p>
                              {m.attachmentName && (
                                <p className="mt-1.5 text-[11px] opacity-80 flex items-center gap-1">
                                  <Paperclip className="w-3 h-3" />
                                  {m.attachmentName}
                                </p>
                              )}
                            </div>
                            <span className="mt-1 text-[11px] text-[var(--hg-muted-fg)]">
                              {m.senderName} ·{' '}
                              {new Date(m.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </motion.div>
                        );
                      })}
                    </div>

                    {/* Quick reply templates */}
                    <div className="px-3 pt-2 pb-1 border-t border-[var(--hg-border)] flex items-center gap-1.5 overflow-x-auto">
                      {templates.map((tpl, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setDraftBody(tpl)}
                          className="px-2.5 py-1 rounded-[3px] bg-[var(--hg-muted)] hover:bg-[var(--hg-border)] text-[11px] text-[var(--hg-fg)] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {tpl.slice(0, 38)}...
                        </button>
                      ))}
                    </div>

                    {/* Reply composer */}
                    <form onSubmit={handleSend} className="p-3 border-t border-[var(--hg-border)] space-y-2">
                      {attachmentName && (
                        <div className="flex items-center justify-between px-2.5 py-1 bg-[var(--hg-muted)] rounded-[3px] text-xs">
                          <span className="flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--hg-success)]" />
                            Attached: {attachmentName}
                          </span>
                          <button
                            type="button"
                            onClick={() => setAttachmentName('')}
                            className="text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]"
                          >
                            Remove
                          </button>
                        </div>
                      )}
                      <div className="flex items-end gap-2">
                        <label
                          title="Attach document name"
                          className="inline-flex items-center justify-center w-9 h-9 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] cursor-pointer shrink-0"
                        >
                          <Paperclip className="w-4 h-4 text-[var(--hg-muted-fg)]" />
                          <input
                            type="file"
                            className="sr-only"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) setAttachmentName(file.name);
                            }}
                          />
                        </label>
                        <MicTranscribeButton
                          disabled={sending}
                          contextHint="Transcribe a recruiter or candidate inbox message."
                          onTranscript={(text) =>
                            setDraftBody((prev) => (prev ? `${prev} ${text}` : text))
                          }
                          className="w-9 h-9 shrink-0"
                        />
                        <textarea
                          rows={2}
                          value={draftBody}
                          onChange={(e) => setDraftBody(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              handleSend();
                            }
                          }}
                          placeholder="Write a reply..."
                          className="flex-1 px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)] resize-none"
                        />
                        <button
                          type="submit"
                          disabled={!draftBody.trim() || sending}
                          className="inline-flex items-center gap-1.5 px-4 h-9 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Send
                        </button>
                      </div>
                    </form>
                  </>
                )}
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
