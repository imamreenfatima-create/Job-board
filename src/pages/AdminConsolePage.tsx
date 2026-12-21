import { useEffect, useState } from 'react';
import { Calendar, Download, FileSpreadsheet, Lock, MailCheck, RotateCcw, ShieldCheck } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import {
  callRpc,
  downloadAdminAllDataExcel,
  downloadAdminAuditExcel,
  downloadAdminRawCsv,
  fetchAdminMfaStatus,
  setupAdminMfa,
  type AdminMfaStatus,
} from '../lib/api';
import { RollingNumber, SectionHeader } from '../components/ui/EditorialPrimitives';
import { GoogleSheetsSyncCard } from '../components/GoogleSheetsSyncCard';
import { InterviewMetricsPanel, type InterviewMetricsData } from '../components/InterviewMetricsPanel';
import { AdminMfaGateModal } from '../components/AdminMfaGateModal';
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
  const [tableCounts, setTableCounts] = useState<Record<string, number>>({});
  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});
  const [emailLogsList, setEmailLogsList] = useState<EmailLogEntry[]>([]);
  const [staleCandidates, setStaleCandidates] = useState<any[]>([]);
  const [runningReminders, setRunningReminders] = useState(false);

  // Audit Log date filters
  const [auditFromDate, setAuditFromDate] = useState('');
  const [auditToDate, setAuditToDate] = useState('');
  const [auditDateField, setAuditDateField] = useState<'all' | 'activity' | 'joined' | 'left'>('all');

  // Admin 2-question MFA export gate
  const [mfaStatus, setMfaStatus] = useState<AdminMfaStatus | null>(null);
  const [mfaToken, setMfaToken] = useState<string>('');
  const [mfaModalOpen, setMfaModalOpen] = useState(false);
  const [pendingExport, setPendingExport] = useState<{
    label: string;
    run: (token: string) => Promise<void>;
  } | null>(null);
  const [exporting, setExporting] = useState(false);

  // MFA settings editor state
  const [curMfaA1, setCurMfaA1] = useState('');
  const [curMfaA2, setCurMfaA2] = useState('');
  const [newMfaQ1, setNewMfaQ1] = useState('');
  const [newMfaA1, setNewMfaA1] = useState('');
  const [newMfaQ2, setNewMfaQ2] = useState('');
  const [newMfaA2, setNewMfaA2] = useState('');
  const [savingMfa, setSavingMfa] = useState(false);

  const loadMfaStatus = async () => {
    try {
      const s = await fetchAdminMfaStatus();
      setMfaStatus(s);
      if (s.q1 && !newMfaQ1) setNewMfaQ1(s.q1);
      if (s.q2 && !newMfaQ2) setNewMfaQ2(s.q2);
    } catch {
      // Non-fatal on initial load
    }
  };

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
        const [audRes, usrRes] = await Promise.all([
          callRpc('admin.audit.list'),
          callRpc('admin.users.list'),
        ]);
        setAuditLog(audRes.auditLog);
        setUsers(usrRes.users || []);
        await loadMfaStatus();
      } else if (activeTab === 'settings') {
        const [setRes, logRes] = await Promise.all([
          callRpc('admin.settings.get'),
          callRpc<{ emailLogs: EmailLogEntry[]; staleCandidates: any[] }>('admin.emailLogs.list'),
        ]);
        setSettings(setRes.settings);
        setEmailLogsList(logRes.emailLogs || []);
        setStaleCandidates(logRes.staleCandidates || []);
        await loadMfaStatus();
      } else if (activeTab === 'raw') {
        const res = await callRpc<{ counts?: Record<string, number> }>('admin.data.tables');
        setTableCounts(res.counts || {});
        await loadMfaStatus();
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

  const executeProtectedExport = async (
    label: string,
    run: (token: string) => Promise<void>
  ) => {
    if (mfaToken) {
      setExporting(true);
      try {
        await run(mfaToken);
        pushToast({ title: `${label} downloaded`, variant: 'success' });
        return;
      } catch (err: any) {
        if (err?.status === 403 || err?.status === 401) {
          setMfaToken('');
        } else {
          pushToast({ title: err?.message || 'Export failed', variant: 'error' });
          return;
        }
      } finally {
        setExporting(false);
      }
    }
    await loadMfaStatus();
    setPendingExport({ label, run });
    setMfaModalOpen(true);
  };

  const handleMfaVerified = async (token: string, updatedStatus?: AdminMfaStatus) => {
    setMfaToken(token);
    if (updatedStatus) setMfaStatus(updatedStatus);
    setMfaModalOpen(false);
    if (!pendingExport) return;
    const action = pendingExport;
    setPendingExport(null);
    setExporting(true);
    try {
      await action.run(token);
      pushToast({ title: `${action.label} downloaded`, variant: 'success' });
    } catch (err: any) {
      pushToast({ title: err?.message || 'Export failed', variant: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const filteredAuditRows = (() => {
    const userById = new Map(users.map((u) => [u.id, u]));
    const userByEmail = new Map(users.map((u) => [u.email.toLowerCase(), u]));
    const inRange = (iso?: string) => {
      if (!auditFromDate && !auditToDate) return true;
      if (!iso) return false;
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return false;
      const day = d.toISOString().slice(0, 10);
      if (auditFromDate && day < auditFromDate) return false;
      if (auditToDate && day > auditToDate) return false;
      return true;
    };
    return auditLog.filter((entry) => {
      const actor =
        userById.get(entry.actorId) || userByEmail.get(entry.actorEmail.toLowerCase());
      if (!auditFromDate && !auditToDate) return true;
      if (auditDateField === 'activity') return inRange(entry.createdAt);
      if (auditDateField === 'joined') return inRange(actor?.createdAt);
      if (auditDateField === 'left') return inRange(actor?.leftAt);
      return (
        inRange(entry.createdAt) || inRange(actor?.createdAt) || inRange(actor?.leftAt)
      );
    });
  })();

  const userLookup = new Map<string, User>();
  for (const u of users) {
    userLookup.set(u.id, u);
    userLookup.set(u.email.toLowerCase(), u);
  }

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
                  <th className="py-3 px-4 font-semibold">Joined</th>
                  <th className="py-3 px-4 font-semibold">Left / Exit</th>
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
                    <td className="py-3 px-4 text-xs font-mono-tabular whitespace-nowrap">
                      {u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-IN') : '—'}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono-tabular whitespace-nowrap">
                      {u.leftAt ? (
                        <span className="text-[var(--hg-danger)] font-semibold">
                          {new Date(u.leftAt).toLocaleDateString('en-IN')}
                        </span>
                      ) : (
                        <span className="text-[var(--hg-muted-fg)]">Active</span>
                      )}
                    </td>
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
            title="Audit Log & Excel Tracking"
            subtitle="Track logins, job postings, joins, and deactivated users with date filters."
            action={
              <button
                type="button"
                disabled={exporting}
                onClick={() =>
                  executeProtectedExport('Audit Log Excel (.xlsx)', (token) =>
                    downloadAdminAuditExcel(token, {
                      fromDate: auditFromDate || undefined,
                      toDate: auditToDate || undefined,
                      dateField: auditDateField,
                    })
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[6px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {exporting ? 'Exporting...' : 'Download Excel (.xlsx)'}
              </button>
            }
          />

          <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 flex flex-wrap items-end gap-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--hg-fg)] mr-1 pb-2">
              <Calendar className="w-3.5 h-3.5 text-[var(--hg-accent)]" />
              Date Filter:
            </div>
            <div>
              <label className="block text-[11px] text-[var(--hg-muted-fg)] mb-1">
                Filter By
              </label>
              <select
                value={auditDateField}
                onChange={(e) =>
                  setAuditDateField(e.target.value as 'all' | 'activity' | 'joined' | 'left')
                }
                className="px-3 py-1.5 text-xs rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              >
                <option value="all">All Dates (Activity / Joined / Left)</option>
                <option value="activity">Activity Date</option>
                <option value="joined">Joined Date</option>
                <option value="left">Left / Exit Date</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[var(--hg-muted-fg)] mb-1">
                From Date
              </label>
              <input
                type="date"
                value={auditFromDate}
                onChange={(e) => setAuditFromDate(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--hg-muted-fg)] mb-1">
                To Date
              </label>
              <input
                type="date"
                value={auditToDate}
                onChange={(e) => setAuditToDate(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              />
            </div>
            {(auditFromDate || auditToDate || auditDateField !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setAuditFromDate('');
                  setAuditToDate('');
                  setAuditDateField('all');
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded-[6px] border border-[var(--hg-border)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer"
              >
                Clear Filters
              </button>
            )}
            <span className="ml-auto text-xs font-mono-tabular text-[var(--hg-muted-fg)] pb-2">
              {filteredAuditRows.length} matching entries · MFA protected Excel
            </span>
          </div>

          <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--hg-border)] text-[var(--hg-muted-fg)]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Timestamp</th>
                  <th className="py-3 px-4 font-semibold">Actor</th>
                  <th className="py-3 px-4 font-semibold">Joined</th>
                  <th className="py-3 px-4 font-semibold">Left / Exit</th>
                  <th className="py-3 px-4 font-semibold">Action</th>
                  <th className="py-3 px-4 font-semibold">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hg-border)] font-mono-tabular">
                {filteredAuditRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 px-4 text-center text-[var(--hg-muted-fg)]">
                      No audit entries match the selected date filter.
                    </td>
                  </tr>
                ) : (
                  filteredAuditRows.map((entry) => {
                    const actor =
                      userLookup.get(entry.actorId) ||
                      userLookup.get(entry.actorEmail.toLowerCase());
                    return (
                      <tr key={entry.id}>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {new Date(entry.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4">
                          {entry.actorEmail} ({entry.actorRole})
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {actor?.createdAt
                            ? new Date(actor.createdAt).toLocaleDateString('en-IN')
                            : '—'}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {actor?.leftAt ? (
                            <span className="text-[var(--hg-danger)] font-semibold">
                              {new Date(actor.leftAt).toLocaleDateString('en-IN')}
                            </span>
                          ) : (
                            <span className="text-[var(--hg-muted-fg)]">Active</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-[var(--hg-accent)]">{entry.action}</td>
                        <td className="py-2.5 px-4 font-sans">{entry.detail}</td>
                      </tr>
                    );
                  })
                )}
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

          <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-4 max-w-2xl">
            <div className="flex items-start gap-2.5 border-b border-[var(--hg-border)] pb-3">
              <ShieldCheck className="w-5 h-5 text-[var(--hg-primary)] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-semibold">
                  2-Question Export MFA Security
                </h3>
                <p className="text-xs text-[var(--hg-muted-fg)]">
                  Required before downloading Raw Data CSV, Full Excel workbooks, or Audit Log Excel files.
                  {mfaStatus?.source === 'env'
                    ? ' Currently managed via environment variables.'
                    : mfaStatus?.configured
                    ? ' Status: Configured.'
                    : ' Status: Not set up yet.'}
                </p>
              </div>
            </div>

            {mfaStatus?.source === 'env' ? (
              <p className="text-xs text-[var(--hg-muted-fg)]">
                To change your questions or answers, update <span className="font-semibold">ADMIN_MFA_Q1</span>, <span className="font-semibold">ADMIN_MFA_A1</span>, <span className="font-semibold">ADMIN_MFA_Q2</span>, and <span className="font-semibold">ADMIN_MFA_A2</span> in your server environment settings.
              </p>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSavingMfa(true);
                  try {
                    const res = await setupAdminMfa(
                      {
                        q1: newMfaQ1.trim(),
                        a1: newMfaA1,
                        q2: newMfaQ2.trim(),
                        a2: newMfaA2,
                        currentAnswer1: curMfaA1,
                        currentAnswer2: curMfaA2,
                      },
                      mfaToken || undefined
                    );
                    setMfaToken(res.mfaToken);
                    setMfaStatus({ configured: true, source: 'db', q1: res.q1, q2: res.q2 });
                    setNewMfaA1('');
                    setNewMfaA2('');
                    setCurMfaA1('');
                    setCurMfaA2('');
                    pushToast({ title: 'MFA security questions saved', variant: 'success' });
                  } catch (err: any) {
                    pushToast({ title: err?.message || 'Could not update MFA', variant: 'error' });
                  } finally {
                    setSavingMfa(false);
                  }
                }}
                className="space-y-3"
              >
                {mfaStatus?.configured && !mfaToken && (
                  <div className="p-3 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] space-y-2">
                    <p className="text-[11px] font-semibold text-[var(--hg-fg)]">
                      Verify your current answers to update MFA:
                    </p>
                    <input
                      type="password"
                      required
                      value={curMfaA1}
                      onChange={(e) => setCurMfaA1(e.target.value)}
                      placeholder={`Current Answer 1 (${mfaStatus.q1})`}
                      className="w-full px-3 py-1.5 text-xs rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
                    />
                    <input
                      type="password"
                      required
                      value={curMfaA2}
                      onChange={(e) => setCurMfaA2(e.target.value)}
                      placeholder={`Current Answer 2 (${mfaStatus.q2})`}
                      className="w-full px-3 py-1.5 text-xs rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold">Security Question 1</label>
                    <input
                      type="text"
                      required
                      value={newMfaQ1}
                      onChange={(e) => setNewMfaQ1(e.target.value)}
                      placeholder="e.g. Who is the backbone of Hireginie?"
                      className="w-full px-3 py-1.5 text-xs rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                    />
                    <input
                      type="password"
                      required
                      value={newMfaA1}
                      onChange={(e) => setNewMfaA1(e.target.value)}
                      placeholder="Answer 1"
                      className="w-full px-3 py-1.5 text-xs rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold">Security Question 2</label>
                    <input
                      type="text"
                      required
                      value={newMfaQ2}
                      onChange={(e) => setNewMfaQ2(e.target.value)}
                      placeholder="e.g. What is the CEO's date of birth?"
                      className="w-full px-3 py-1.5 text-xs rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                    />
                    <input
                      type="password"
                      required
                      value={newMfaA2}
                      onChange={(e) => setNewMfaA2(e.target.value)}
                      placeholder="Answer 2"
                      className="w-full px-3 py-1.5 text-xs rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingMfa}
                    className="px-4 py-2 rounded-[6px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {savingMfa ? 'Saving...' : mfaStatus?.configured ? 'Update MFA Questions' : 'Save MFA Questions'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </>
      )}

      {activeTab === 'raw' && (
        <>
          <SectionHeader
            index="07"
            title="Protected Data Exports (CSV & Excel)"
            subtitle="Raw database records are hidden from the screen. Complete 2-question MFA to download files."
            action={
              <button
                type="button"
                disabled={exporting}
                onClick={() =>
                  executeProtectedExport('All Data Excel (.xlsx)', (token) =>
                    downloadAdminAllDataExcel(token)
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[6px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {exporting ? 'Preparing...' : 'Download All Data (.xlsx)'}
              </button>
            }
          />

          <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-[var(--hg-fg)]">
              <Lock className="w-4 h-4 text-[var(--hg-accent)] shrink-0" />
              <span>
                {mfaToken
                  ? 'MFA verified for this session (10-minute unlock active). Raw rows stay hidden on screen.'
                  : 'Raw data is never displayed in the browser. Click any export button to verify both MFA security questions.'}
              </span>
            </div>
            {mfaToken && (
              <button
                type="button"
                onClick={() => {
                  setMfaToken('');
                  pushToast({ title: 'Export session re-locked', variant: 'info' });
                }}
                className="px-3 py-1.5 rounded-[6px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer"
              >
                Lock Now
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Object.entries(tableCounts).map(([name, count]) => (
              <div
                key={name}
                className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-[var(--hg-fg)]">{name}</p>
                  <p className="text-xs font-mono-tabular text-[var(--hg-muted-fg)] mt-0.5">
                    {count} record(s) · hidden on screen
                  </p>
                </div>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() =>
                    executeProtectedExport(`${name}.csv`, (token) =>
                      downloadAdminRawCsv(token, name)
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      <AdminMfaGateModal
        open={mfaModalOpen}
        status={mfaStatus}
        actionLabel={pendingExport?.label || 'data export'}
        onClose={() => {
          setMfaModalOpen(false);
          setPendingExport(null);
        }}
        onVerified={handleMfaVerified}
      />
    </div>
  );
}
