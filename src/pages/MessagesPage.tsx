import React, { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { callRpc } from '../lib/api';
import { SectionHeader } from '../components/ui/EditorialPrimitives';
import type { Message, Thread } from '../types';

export function MessagesPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [selected, setSelected] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [body, setBody] = useState('');

  const loadThreads = async () => {
    try {
      const res = await callRpc<{ threads: Thread[] }>('threads.list');
      setThreads(res.threads);
      if (!selected && res.threads.length > 0) {
        openThread(res.threads[0].id);
      }
    } catch {
      // Ignore
    }
  };

  const openThread = async (threadId: string) => {
    try {
      const res = await callRpc<{ thread: Thread; messages: Message[] }>('messages.list', {
        threadId,
      });
      setSelected(res.thread);
      setMessages(res.messages);
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    }
  };

  useEffect(() => {
    loadThreads();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !body.trim()) return;
    try {
      const res = await callRpc<{ message: Message; thread: Thread }>('messages.send', {
        threadId: selected.id,
        body: body.trim(),
      });
      setMessages((p) => [...p, res.message]);
      setSelected(res.thread);
      setBody('');
      loadThreads();
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <SectionHeader
        index="07"
        title="Messages & Enquiries"
        subtitle="Full conversation archive across applications and pre-application enquiries."
      />
      <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] grid grid-cols-1 md:grid-cols-12 min-h-[540px] overflow-hidden">
        <div className="md:col-span-4 border-r border-[var(--hg-border)] divide-y divide-[var(--hg-border)] overflow-y-auto max-h-[600px]">
          {threads.length === 0 ? (
            <p className="p-6 text-xs text-[var(--hg-muted-fg)]">No conversations yet.</p>
          ) : (
            threads.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => openThread(t.id)}
                className={`w-full text-left p-4 cursor-pointer transition-colors ${
                  selected?.id === t.id ? 'bg-[var(--hg-muted)]' : 'hover:bg-[var(--hg-bg)]'
                }`}
              >
                <p className="text-sm font-semibold">{t.otherPartyName}</p>
                <p className="text-xs text-[var(--hg-muted-fg)]">
                  {t.jobTitle} · {t.type}
                </p>
                <p className="text-xs text-[var(--hg-muted-fg)] mt-1.5 line-clamp-1">
                  {t.lastMessage}
                </p>
              </button>
            ))
          )}
        </div>

        <div className="md:col-span-8 flex flex-col">
          {selected ? (
            <>
              <div className="p-4 border-b border-[var(--hg-border)]">
                <p className="text-sm font-semibold">{selected.otherPartyName}</p>
                <p className="text-xs text-[var(--hg-muted-fg)]">
                  {selected.jobTitle} · {selected.companyName}
                </p>
              </div>
              <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[440px] bg-[var(--hg-bg)]">
                {messages.map((m) => {
                  const mine = m.senderId === user?.id;
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[75%] px-4 py-2.5 rounded-[10px] border text-sm ${
                          mine
                            ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)] border-[var(--hg-primary)]'
                            : 'bg-[var(--hg-surface)] border-[var(--hg-border)]'
                        }`}
                      >
                        {m.body}
                      </div>
                      <span className="text-[11px] text-[var(--hg-muted-fg)] mt-1">
                        {m.senderName} · {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  );
                })}
              </div>
              <form
                onSubmit={handleSend}
                className="p-4 border-t border-[var(--hg-border)] flex gap-2"
              >
                <input
                  type="text"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write a message..."
                  className="flex-1 px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                />
                <button
                  type="submit"
                  disabled={!body.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs text-[var(--hg-muted-fg)]">
              Select a thread to view messages.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
