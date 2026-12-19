import { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Link2,
  Plus,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  connectGoogleSheetBackend,
  fetchGoogleSheetStatus,
  previewGoogleSheetBackend,
  pullGoogleSheetUpdates,
  pushDatabaseToGoogleSheet,
  type SheetConnectionInfo,
} from '../lib/api';

type ConfirmAction = 'push' | 'pull' | null;

export function GoogleSheetsSyncCard() {
  const { googleAccessToken, connectGoogleSheets, clearGoogleSheetsToken } = useAuth();
  const { pushToast } = useToast();

  const [connection, setConnection] = useState<SheetConnectionInfo | null>(null);
  const [sheetInput, setSheetInput] = useState('');
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [previewData, setPreviewData] = useState<Record<string, string[][]> | null>(null);
  const [activeTab, setActiveTab] = useState<string>('Jobs');

  const loadStatus = async () => {
    setLoadingStatus(true);
    try {
      const res = await fetchGoogleSheetStatus();
      setConnection(res.connection);
    } catch {
      // Ignore transient errors
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const ensureToken = async (): Promise<string> => {
    if (googleAccessToken && googleAccessToken.trim()) return googleAccessToken.trim();
    return await connectGoogleSheets();
  };

  const runWithSheetsToken = async <T,>(fn: (token: string) => Promise<T>): Promise<T> => {
    const token = await ensureToken();
    try {
      return await fn(token);
    } catch (err: any) {
      const msg = String(err?.message || '');
      const needsReauth =
        err?.status === 401 ||
        err?.status === 403 ||
        /permission|expired|insufficient|scope|connect google sheets/i.test(msg);
      if (!needsReauth) throw err;
      clearGoogleSheetsToken();
      const freshToken = await connectGoogleSheets();
      return await fn(freshToken);
    }
  };

  const formatSheetsError = (err: any, fallback: string): string => {
    const code = err?.code;
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return 'Google permission window was closed before completing. Allow pop-ups and sign in with an approved Google Test User account.';
    }
    if (code === 'auth/popup-blocked') {
      return 'Pop-up was blocked by your browser. Allow pop-ups for this preview and click Connect Google Sheets again.';
    }
    return err?.message || fallback;
  };

  const handleConnectNew = async () => {
    setBusy(true);
    try {
      const created = await runWithSheetsToken((token) =>
        connectGoogleSheetBackend(token, {
          title: 'Hireginie Job Board Database',
        })
      );
      setConnection(created);
      pushToast({
        title: 'Google Sheet created. Click "Sync App → Sheet" to populate all tabs.',
        variant: 'success',
      });
    } catch (err: any) {
      pushToast({ title: formatSheetsError(err, 'Could not create Google Sheet.'), variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleLinkExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheetInput.trim()) return;
    setBusy(true);
    try {
      const linked = await runWithSheetsToken((token) =>
        connectGoogleSheetBackend(token, {
          spreadsheetIdOrUrl: sheetInput.trim(),
        })
      );
      setConnection(linked);
      setSheetInput('');
      pushToast({ title: `Connected "${linked.title}"`, variant: 'success' });
    } catch (err: any) {
      pushToast({ title: formatSheetsError(err, 'Could not link that Google Sheet.'), variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    if (!connection) return;
    setBusy(true);
    try {
      const res = await runWithSheetsToken((token) =>
        previewGoogleSheetBackend(token, connection.spreadsheetId)
      );
      setConnection(res.connection);
      setPreviewData(res.sheetsData);
      const tabKeys = Object.keys(res.sheetsData);
      if (tabKeys.length > 0 && !tabKeys.includes(activeTab)) {
        setActiveTab(tabKeys[0]);
      }
    } catch (err: any) {
      pushToast({ title: formatSheetsError(err, 'Could not preview Google Sheet.'), variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmMutation = async () => {
    if (!confirmAction) return;
    const action = confirmAction;
    setConfirmAction(null);
    setBusy(true);
    try {
      if (action === 'push') {
        const res = await runWithSheetsToken((token) =>
          pushDatabaseToGoogleSheet(token, connection?.spreadsheetId)
        );
        setConnection(res.connection);
        pushToast({
          title: `Synced ${res.counts.Jobs} jobs, ${res.counts.Candidates} candidates, ${res.counts.Applications} applications to Google Sheets.`,
          variant: 'success',
        });
        if (previewData) {
          const preview = await runWithSheetsToken((token) =>
            previewGoogleSheetBackend(token, res.connection.spreadsheetId)
          );
          setPreviewData(preview.sheetsData);
        }
      } else {
        const res = await runWithSheetsToken((token) =>
          pullGoogleSheetUpdates(token, connection?.spreadsheetId)
        );
        pushToast({
          title: `Imported ${res.updatedJobs} job(s), ${res.updatedCandidates ?? 0} candidate(s) & ${res.updatedApplications} application(s) from Google Sheets.`,
          variant: 'success',
        });
      }
    } catch (err: any) {
      pushToast({ title: formatSheetsError(err, 'Google Sheets sync failed.'), variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const previewRows = previewData?.[activeTab] || [];

  return (
    <>
      <section className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--hg-border)] pb-3.5">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-[6px] bg-[var(--hg-primary-soft)] text-[var(--hg-primary)] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif-display text-lg font-semibold leading-tight">
                Google Sheets Backend Sync
              </h3>
              <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">
                View, export, and sync live Jobs, Laid-Off MNC Candidates (Notice Period & LWD), Applications, Interviews, Feedback, and Messages with your Google Sheet.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!googleAccessToken ? (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await connectGoogleSheets();
                    pushToast({ title: 'Google Sheets permission connected.', variant: 'success' });
                  } catch (err: any) {
                    pushToast({ title: formatSheetsError(err, 'Connection cancelled.'), variant: 'error' });
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[6px] fancy-gradient-btn text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Connect Google Sheets
              </button>
            ) : (
              <span className="px-2.5 py-1 rounded-[4px] bg-[var(--hg-success-soft)] text-[var(--hg-success)] text-[11px] font-semibold">
                Google Sheets Connected
              </span>
            )}
          </div>
        </div>

        {loadingStatus ? (
          <p className="text-xs text-[var(--hg-muted-fg)]">Checking connected spreadsheet...</p>
        ) : connection ? (
          <div className="space-y-4">
            <div className="rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <p className="text-sm font-semibold truncate">{connection.title}</p>
                <p className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)] truncate">
                  Sheet ID: {connection.spreadsheetId}
                </p>
                <p className="text-[11px] text-[var(--hg-muted-fg)]">
                  Last synced: {new Date(connection.lastSyncedAt).toLocaleString()}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={connection.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[6px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] hover:bg-[var(--hg-primary-hover)] text-xs font-semibold whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Google Sheet
                </a>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmAction('push')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <ArrowUpFromLine className="w-3.5 h-3.5 text-[var(--hg-primary)]" />
                  Sync App → Sheet
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmAction('pull')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <ArrowDownToLine className="w-3.5 h-3.5" />
                  Import Sheet → App
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={handlePreview}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
                  {previewData ? 'Refresh Preview' : 'Preview Inside App'}
                </button>
              </div>
            </div>

            {/* Option to switch to a different Google Sheet */}
            <form onSubmit={handleLinkExisting} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={sheetInput}
                onChange={(e) => setSheetInput(e.target.value)}
                placeholder="Paste a different Google Sheet URL or ID to switch..."
                className="flex-1 px-3 py-2 text-xs rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              />
              <button
                type="submit"
                disabled={busy || !sheetInput.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-[6px] border border-[var(--hg-border)] text-xs font-semibold hover:border-[var(--hg-primary)] cursor-pointer disabled:opacity-45 whitespace-nowrap"
              >
                <Link2 className="w-3.5 h-3.5" />
                Switch Sheet
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConnectNew}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-[6px] border border-[var(--hg-border)] text-xs font-semibold hover:border-[var(--hg-primary)] cursor-pointer disabled:opacity-45 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                New Sheet
              </button>
            </form>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-4 flex flex-col justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">1. Create a New Hireginie Google Sheet</p>
                <p className="text-xs text-[var(--hg-muted-fg)] mt-1">
                  Automatically creates a spreadsheet in your Google account with tabs for Jobs, Candidates, Applications, Interviews, Feedback, and Messages.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleConnectNew}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[6px] fancy-gradient-btn text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                {busy ? 'Creating...' : 'Create Hireginie Google Sheet'}
              </button>
            </div>

            <form
              onSubmit={handleLinkExisting}
              className="rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <p className="text-sm font-semibold">2. Link an Existing Google Sheet</p>
                <p className="text-xs text-[var(--hg-muted-fg)] mt-1">
                  Paste your Google Sheet link or Spreadsheet ID below to connect it as your live sheet backend.
                </p>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={sheetInput}
                  onChange={(e) => setSheetInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="flex-1 px-3 py-2 text-xs rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
                />
                <button
                  type="submit"
                  disabled={busy || !sheetInput.trim()}
                  className="px-3.5 py-2 rounded-[6px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap"
                >
                  Link Sheet
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Live Tab Preview Table */}
        {previewData && (
          <div className="rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1">
                {Object.keys(previewData).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`px-2.5 py-1 rounded-[4px] text-xs font-semibold cursor-pointer ${
                      activeTab === tab
                        ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)]'
                        : 'bg-[var(--hg-surface)] text-[var(--hg-muted-fg)] border border-[var(--hg-border)]'
                    }`}
                  >
                    {tab} ({Math.max(0, (previewData[tab]?.length || 1) - 1)})
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setPreviewData(null)}
                className="text-xs text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer"
              >
                Hide Preview
              </button>
            </div>

            {previewRows.length === 0 ? (
              <p className="text-xs text-[var(--hg-muted-fg)] py-4 text-center">
                This sheet tab is currently empty. Click &quot;Sync App → Sheet&quot; to populate rows.
              </p>
            ) : (
              <div className="overflow-x-auto max-h-[260px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--hg-border)] bg-[var(--hg-surface)]">
                      {previewRows[0].map((h, idx) => (
                        <th key={idx} className="px-2.5 py-1.5 font-semibold whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hg-border)]">
                    {previewRows.slice(1, 15).map((row, rIdx) => (
                      <tr key={rIdx}>
                        {previewRows[0].map((_, cIdx) => (
                          <td
                            key={cIdx}
                            className="px-2.5 py-1.5 text-[var(--hg-muted-fg)] max-w-[220px] truncate"
                          >
                            {row[cIdx] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Mandatory Confirmation Dialog before mutating Google Sheet or DB */}
      {confirmAction && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setConfirmAction(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 shadow-float space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--hg-border)] pb-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 text-[var(--hg-warning)] mt-0.5 shrink-0" />
                <div>
                  <h4 className="font-serif-display text-lg font-semibold">
                    {confirmAction === 'push'
                      ? 'Confirm Google Sheet Update'
                      : 'Confirm Import from Google Sheet'}
                  </h4>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                aria-label="Cancel confirmation"
                className="p-1 rounded-[4px] border border-[var(--hg-border)] text-[var(--hg-muted-fg)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-[var(--hg-muted-fg)] leading-relaxed">
              {confirmAction === 'push'
                ? `This will clear and overwrite the Jobs, Candidates (including Laid-Off MNC & LWD fields), Applications, Interviews, Feedback, and Messages tabs in "${
                    connection?.title || 'your Google Sheet'
                  }" with the latest data from Hireginie Job Board.`
                : `This will read Job status/openings, Candidate notice period / laid-off LWD updates, and Application stage/notes rows from "${
                    connection?.title || 'your Google Sheet'
                  }" and update matching records in Hireginie Job Board.`}
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--hg-border)]">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 rounded-[6px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmMutation}
                className="px-4 py-2 rounded-[6px] fancy-gradient-btn text-xs font-semibold cursor-pointer"
              >
                {confirmAction === 'push' ? 'Confirm & Sync Sheet' : 'Confirm Import'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
