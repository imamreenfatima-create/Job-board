import { useEffect, useState } from 'react';
import { Download, MailCheck, RotateCcw } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { callRpc } from '../lib/api';
import { RollingNumber, SectionHeader } from '../components/ui/EditorialPrimitives';
import { GoogleSheetsSyncCard } from '../components/GoogleSheetsSyncCard';
import { InterviewMetricsPanel, type InterviewMetricsData } from '../components/InterviewMetricsPanel';
import type {
  AuditLogEntry,
  EmailLogEntry,
  Job,
  SupportQuery,
  SystemSettings,
  User,
} from '../types';

export type AdminTab =
  | 'overview'
  | 'users'
  | 'jobs'
  | 'queries'
  | 'audit'
  | 'settings'
  | 'raw';

export function AdminConsolePage({ activeTab }: { activeTab: AdminTab }) {
  const { pushToast } = useToast();
  const [stats, setStats] = useState<any>(null);
  const [interviewMetrics, setInterviewMetrics] = useState<InterviewMetricsData | null>(null);
  const [jobsFilterOptions, setJobsFilterOptions] = useState<{ id: string; title: string }[]>([]);
  const [metricsJobId, setMetricsJobId] = useState('');
  const [loadingMetricsFilter, setLoadingMetricsFilter] = useState(false);
  const [users, setUsers] = useState<(User & { creditBalance?: number })[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [queries, setQueries] = useState<SupportQuery[]>([]);
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>([]);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [tables, setTables] = useState<Record<string, any[]>>({});
  const [selectedTable, setSelectedTable] = useState('Users');
  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});
  const [emailLogsList, setEmailLogsList] = useState<EmailLogEntry[]>([]);
  const [staleCandidates, setStaleCandidates] = useState<any[]>([]);
  const [runningReminders, setRunningReminders] = useState(false);

  const loadData = async (jobFilterOverride?: string) => {
    try {
      if (activeTab === 'overview') {
        const effectiveJob = jobFilterOverride !== undefined ? jobFilterOverride : metricsJobId;
        const res = await callRpc<{
          stats: any;
          interviewMetrics?: InterviewMetricsData;
          jobsFilterOptions?: { id: string; title: string }[];
        }>('admin.overview', effectiveJob ? { jobId: effectiveJob } : {});
        setStats(res.stats);
        setInterviewMetrics(res.interviewMetrics || null);
        setJobsFilterOptions(res.jobsFilterOptions || []);
      } else if (activeTab === 'users') {
        const res = await callRpc('admin.users.list');
        setUsers(res.users);
      } else if (activeTab === 'jobs') {
        const res = await callRpc('admin.jobs.list');
        setJobs(res.jobs);
      } else if (activeTab === 'queries') {
        const res = await callRpc('queries.list');
        setQueries(res.queries);
      } else if (activeTab === 'audit') {
        const res = await callRpc('admin.audit.list');
        setAuditLog(res.auditLog);
      } else if (activeTab === 'settings') {
        const [setRes, logRes] = await Promise.all([
          callRpc('admin.settings.get'),
          callRpc<{ emailLogs: EmailLogEntry[]; staleCandidates: any[] }>('admin.emailLogs.list'),
        ]);
        setSettings(setRes.settings);
        setEmailLogsList(logRes.emailLogs || []);
        setStaleCandidates(logRes.staleCandidates || []);
      } else if (activeTab === 'raw') {
        const res = await callRpc('admin.data.tables');
        setTables(res.tables);
      }
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    }
  };

  const handleMetricsJobChange = async (jobId: string) => {
    setMetricsJobId(jobId);
    setLoadingMetricsFilter(true);
    try {
      await loadData(jobId);
    } finally {
      setLoadingMetricsFilter(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const exportCsv = (tableName: string, rows: any[]) => {
    if (!rows.length) return;
    const keys = Object.keys(rows[0]);
    const csv = [
      keys.join(','),
      ...rows.map((r) =>
        keys
          .map((k) => {
            const val = typeof r[k] === 'object' ? JSON.stringify(r[k]) : String(r[k] ?? '');
            return `"${val.replace(/"/g, '""')}"`;
          })
          .join(',')
      ),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hireginie-${tableName.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      {activeTab === 'overview' && (
        <>
          <SectionHeader
            index="01"
            title="Admin Overview"
            subtitle="Platform totals, hiring analytics, and Google Sheets database sync."
          />
          {stats && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5">
                <p className="text-xs text-[var(--hg-muted-fg)]">Registered Users</p>
                <RollingNumber value={stats.totalUsers} className="text-3xl font-semibold mt-1 block" />
                <p className="text-xs text-[var(--hg-muted-fg)] mt-1">
                  {stats.candidates} candidates · {stats.recruiters} recruiters
                </p>
              </div>
              <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5">
                <p className="text-xs text-[var(--hg-muted-fg)]">Live Job Postings</p>
                <RollingNumber value={stats.liveJobs} className="text-3xl font-semibold mt-1 block" />
                <p className="text-xs text-[var(--hg-muted-fg)] mt-1">
                  {stats.totalJobs} total records
                </p>
              </div>
              <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5">
                <p className="text-xs text-[var(--hg-muted-fg)]">Applications &amp; Messages</p>
                <RollingNumber value={stats.totalApplications} className="text-3xl font-semibold mt-1 block" />
                <p className="text-xs text-[var(--hg-muted-fg)] mt-1">
                  {stats.totalMessages} messages exchanged
                </p>
              </div>
              <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5">
                <p className="text-xs text-[var(--hg-muted-fg)]">Open Support Queries</p>
                <RollingNumber value={stats.openQueries} className="text-3xl font-semibold mt-1 block" />
                <p className="text-xs text-[var(--hg-accent)] mt-1">Requires admin review</p>
              </div>
            </div>
          )}

          {interviewMetrics && (
            <InterviewMetricsPanel
              metrics={interviewMetrics}
              jobOptions={jobsFilterOptions}
              selectedJobId={metricsJobId}
              loadingFilter={loadingMetricsFilter}
              onSelectJobId={handleMetricsJobChange}
            />
          )}

          <GoogleSheetsSyncCard />
        </>
      )}

      {activeTab === 'users' && (
        <>
          <SectionHeader
            index="02"
            title="User Management & Credits"
            subtitle="Manage user accounts and recruiter credits."
          />
          <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--hg-border)] text-xs text-[var(--hg-muted-fg)]">
                <tr>
                  <th className="py-3 px-4 font-semibold">User</th>
                  <th className="py-3 px-4 font-semibold">Role</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Credits</th>
                  <th className="py-3 px-4 font-semibold text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hg-border)]">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4">
                      <p className="font-semibold">{u.name}</p>
                      <p className="text-xs text-[var(--hg-muted-fg)]">{u.email}</p>
                    </td>
                    <td className="py-3 px-4 text-xs capitalize font-mono-tabular">{u.role}</td>
                    <td className="py-3 px-4 text-xs capitalize font-mono-tabular">{u.status}</td>
                    <td className="py-3 px-4 text-xs font-mono-tabular">
                      {u.role === 'recruiter' ? u.creditBalance ?? 0 : '—'}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      {u.role === 'recruiter' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await callRpc('admin.users.update', { userId: u.id, creditDelta: 2 });
                            pushToast({ title: 'Added +2 credits', variant: 'success' });
                            loadData();
                          }}
                          className="px-2.5 py-1 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer"
                        >
                          +2 Credits
                        </button>
                      )}
                      {u.role !== 'admin' && (
                        <button
                          type="button"
                          onClick={async () => {
                            const nextStatus = u.status === 'suspended' ? 'active' : 'suspended';
                            await callRpc('admin.users.update', { userId: u.id, status: nextStatus });
                            pushToast({ title: `Account ${nextStatus}`, variant: 'success' });
                            loadData();
                          }}
                          className="px-2.5 py-1 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer"
                        >
                          {u.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {activeTab === 'jobs' && (
        <>
          <SectionHeader
            index="03"
            title="Job Moderation"
            subtitle="Review and moderate live, paused, or closed jobs."
          />
          <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--hg-border)] text-xs text-[var(--hg-muted-fg)]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Role & Company</th>
                  <th className="py-3 px-4 font-semibold">Consent</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Moderate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hg-border)]">
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td className="py-3 px-4">
                      <p className="font-semibold">{j.title}</p>
                      <p className="text-xs text-[var(--hg-muted-fg)]">
                        {j.companyName} {j.hideCompany ? '(Confidential)' : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono-tabular">
                      {j.consentAccepted ? `Verified (${j.consentVersion})` : 'Pending'}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono-tabular capitalize">{j.status}</td>
                    <td className="py-3 px-4 text-right space-x-2">
                      {(['live', 'paused', 'closed'] as Job['status'][]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={async () => {
                            await callRpc('admin.jobs.moderate', { jobId: j.id, status: st });
                            pushToast({ title: `Job marked ${st}`, variant: 'success' });
                            loadData();
                          }}
                          className={`px-2.5 py-1 rounded-[3px] border text-xs capitalize cursor-pointer ${
                            j.status === st
                              ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)] border-[var(--hg-primary)]'
                              : 'border-[var(--hg-border)]'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {activeTab === 'queries' && (
        <>
          <SectionHeader
            index="04"
            title="Support Inbox"
            subtitle="Reply to user support tickets."
          />
          <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] divide-y divide-[var(--hg-border)]">
            {queries.map((q) => (
              <div key={q.id} className="p-5 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono-tabular text-[var(--hg-accent)]">
                    {q.userName} ({q.userRole}) · {q.category} · {q.status}
                  </span>
                  <span className="text-[var(--hg-muted-fg)]">
                    {new Date(q.createdAt).toLocaleString()}
                  </span>
                </div>
                <h4 className="font-serif-display text-lg font-semibold">{q.subject}</h4>
                <p className="text-xs text-[var(--hg-muted-fg)]">{q.message}</p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={replyDraft[q.id] ?? q.adminReply ?? ''}
                    onChange={(e) => setReplyDraft((p) => ({ ...p, [q.id]: e.target.value }))}
                    placeholder="Write resolution response..."
                    className="flex-1 px-3 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await callRpc('queries.reply', {
                        id: q.id,
                        adminReply: replyDraft[q.id] || 'Resolved by platform team.',
                        status: 'resolved',
                      });
                      pushToast({ title: 'Ticket resolved', variant: 'success' });
                      loadData();
                    }}
                    className="px-3.5 py-1.5 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer"
                  >
                    Resolve & Reply
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {activeTab === 'audit' && (
        <>
          <SectionHeader
            index="05"
            title="Audit Log"
            subtitle="Recent login, consent, and moderation activity."
          />
          <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--hg-border)] text-[var(--hg-muted-fg)]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Timestamp</th>
                  <th className="py-3 px-4 font-semibold">Actor</th>
                  <th className="py-3 px-4 font-semibold">Action</th>
                  <th className="py-3 px-4 font-semibold">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hg-border)] font-mono-tabular">
                {auditLog.map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {new Date(entry.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4">
                      {entry.actorEmail} ({entry.actorRole})
                    </td>
                    <td className="py-2.5 px-4 text-[var(--hg-accent)]">{entry.action}</td>
                    <td className="py-2.5 px-4 font-sans">{entry.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {activeTab === 'settings' && settings && (
        <>
          <SectionHeader
            index="06"
            title="System Settings"
            subtitle="Configure demo mode, AI tools, and reminder emails."
          />
          <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-5 max-w-2xl">
            <label className="flex items-center justify-between text-sm cursor-pointer">
              <div>
                <p className="font-semibold">Demo Mode Quick Sign-In</p>
                <p className="text-xs text-[var(--hg-muted-fg)]">
                  Allow one-click exploration on the login screen.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.demo_mode}
                onChange={(e) => setSettings({ ...settings, demo_mode: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between text-sm cursor-pointer border-t border-[var(--hg-border)] pt-4">
              <div>
                <p className="font-semibold">AI Features & Floating Assistant</p>
                <p className="text-xs text-[var(--hg-muted-fg)]">
                  Enable server-side Gemini resume parsing, job drafting, and role-scoped assistant.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.assistant_enabled}
                onChange={(e) => setSettings({ ...settings, assistant_enabled: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between text-sm cursor-pointer border-t border-[var(--hg-border)] pt-4">
              <div>
                <p className="font-semibold">Auto-Send Weekly Availability Reminder Emails</p>
                <p className="text-xs text-[var(--hg-muted-fg)]">
                  Automatically email candidates who haven&apos;t confirmed Notice Period &amp; Last
                  Working Day in the past 7 days.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.email_alerts_enabled}
                onChange={(e) =>
                  setSettings({ ...settings, email_alerts_enabled: e.target.checked })
                }
              />
            </label>
            <div className="border-t border-[var(--hg-border)] pt-4">
              <label className="block text-xs font-semibold mb-1">
                Default Premium Credits for New Recruiters
              </label>
              <input
                type="number"
                value={settings.premium_credits_default}
                onChange={(e) =>
                  setSettings({ ...settings, premium_credits_default: Number(e.target.value) })
                }
                className="w-32 px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular"
              />
            </div>
            <div className="border-t border-[var(--hg-border)] pt-4 space-y-1">
              <p className="text-xs font-semibold text-[var(--hg-fg)]">Admin Sign-In Access</p>
              <p className="text-xs text-[var(--hg-muted-fg)]">
                Public login shows Candidate &amp; Recruiter sign-in only. Admin login is available at{' '}
                <span className="font-mono-tabular text-[var(--hg-fg)]">/admin</span> for{' '}
                <span className="font-mono-tabular text-[var(--hg-fg)]">{settings.admin_emails}</span>{' '}
                (or via Google Sign-In with that email).
              </p>
            </div>
            <div className="flex items-center justify-between border-t border-[var(--hg-border)] pt-4">
              <button
                type="button"
                onClick={async () => {
                  await callRpc('admin.reset', { force: true });
                  pushToast({ title: 'Demo dataset restored', variant: 'info' });
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[3px] border border-[var(--hg-danger)] text-[var(--hg-danger)] text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Seed Data
              </button>
              <button
                type="button"
                onClick={async () => {
                  await callRpc('admin.settings.update', settings);
                  pushToast({ title: 'Settings saved', variant: 'success' });
                }}
                className="px-5 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer"
              >
                Save Settings
              </button>
            </div>
          </div>

          <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hg-border)] pb-3">
              <div>
                <h3 className="font-serif-display text-lg font-semibold">
                  Weekly Notice Period &amp; Last Working Day Reminder Mailer
                </h3>
                <p className="text-xs text-[var(--hg-muted-fg)]">
                  {staleCandidates.length} candidate(s) currently pending weekly update (&ge; 7 days
                  since last confirmation).
                </p>
              </div>
              <button
                type="button"
                disabled={runningReminders}
                onClick={async () => {
                  setRunningReminders(true);
                  try {
                    const res = await callRpc<{
                      checkedCount: number;
                      staleCount: number;
                      sentCount: number;
                      skippedCount: number;
                    }>('admin.reminders.run');
                    pushToast({
                      title: `Checked ${res.checkedCount} profiles · Found ${res.staleCount} stale · Dispatched ${res.sentCount} reminder(s)`,
                      variant: 'success',
                    });
                    await loadData();
                  } catch (err: any) {
                    pushToast({ title: err.message, variant: 'error' });
                  } finally {
                    setRunningReminders(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <MailCheck className="w-3.5 h-3.5" />
                {runningReminders ? 'Running Sweep...' : 'Run Weekly Reminder Check Now'}
              </button>
            </div>

            {emailLogsList.length === 0 ? (
              <p className="text-xs text-[var(--hg-muted-fg)]">
                No automated reminder emails dispatched yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--hg-border)] text-[var(--hg-muted-fg)]">
                    <tr>
                      <th className="py-2 pr-4 font-semibold">Sent At</th>
                      <th className="py-2 pr-4 font-semibold">Recipient</th>
                      <th className="py-2 pr-4 font-semibold">Trigger</th>
                      <th className="py-2 pr-4 font-semibold">Status</th>
                      <th className="py-2 font-semibold">Subject</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hg-border)]">
                    {emailLogsList.slice(0, 20).map((log) => (
                      <tr key={log.id}>
                        <td className="py-2 pr-4 font-mono-tabular whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2 pr-4">
                          {log.recipientName} ({log.recipientEmail})
                        </td>
                        <td className="py-2 pr-4 font-mono-tabular">{log.triggerType}</td>
                        <td className="py-2 pr-4 font-mono-tabular text-[var(--hg-accent)]">
                          {log.status} · {log.provider}
                        </td>
                        <td className="py-2">{log.subject}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {activeTab === 'raw' && (
        <>
          <SectionHeader
            index="07"
            title="Database & CSV Export"
            subtitle="Inspect platform tables and export CSV snapshots."
            action={
              <button
                type="button"
                onClick={() => exportCsv(selectedTable, tables[selectedTable] || [])}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export {selectedTable}.csv
              </button>
            }
          />
          <div className="flex flex-wrap gap-1.5">
            {Object.keys(tables).map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setSelectedTable(name)}
                className={`px-3 py-1.5 rounded-[3px] text-xs font-semibold cursor-pointer ${
                  selectedTable === name
                    ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)]'
                    : 'border border-[var(--hg-border)] bg-[var(--hg-surface)]'
                }`}
              >
                {name} ({tables[name]?.length ?? 0})
              </button>
            ))}
          </div>
          <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 overflow-x-auto max-h-[500px]">
            <pre className="font-mono-tabular text-xs">
              {JSON.stringify(tables[selectedTable] || [], null, 2)}
            </pre>
          </div>
        </>
      )}
    </div>
  );
}
