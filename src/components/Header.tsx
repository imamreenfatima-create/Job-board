import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Bell, LogOut, Mail, Moon, Sun } from 'lucide-react';
import { Logo } from './Logo';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { callRpc } from '../lib/api';
import type { AppNotification, UserRole } from '../types';

export interface NavItem {
  id: string;
  label: string;
}

interface HeaderProps {
  navItems: NavItem[];
  activeView: string;
  onNavigate: (viewId: string) => void;
  unreadInboxCount: number;
  onOpenInbox: () => void;
  primaryAction?: { label: string; onClick: () => void };
  lwdReminderDue?: { daysSinceUpdate: number; onOpenLwdModal: () => void } | null;
}

export function Header({
  navItems,
  activeView,
  onNavigate,
  unreadInboxCount,
  onOpenInbox,
  primaryAction,
  lwdReminderDue,
}: HeaderProps) {
  const { user, demoMode, switchWorkspaceRole, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { pushToast } = useToast();
  const [notifOpen, setNotifOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadNotifs, setUnreadNotifs] = useState(0);

  const totalNotifBadge = unreadNotifs + (lwdReminderDue ? 1 : 0);

  const loadNotifications = async () => {
    if (!user) return;
    try {
      const res = await callRpc<{ notifications: AppNotification[]; unreadCount: number }>(
        'notifications.list'
      );
      setNotifications(res.notifications);
      setUnreadNotifs(res.unreadCount);
    } catch {
      // Ignore transient polling errors
    }
  };

  useEffect(() => {
    loadNotifications();
    const timer = window.setInterval(loadNotifications, 20000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleMarkAllRead = async () => {
    try {
      await callRpc('notifications.markRead');
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadNotifs(0);
    } catch {
      // Ignore
    }
  };

  const handleRoleSwitch = async (nextRole: UserRole) => {
    if (!user || nextRole === user.role || switchingRole) return;
    setSwitchingRole(true);
    try {
      await switchWorkspaceRole(nextRole);
      pushToast({
        title: `Switched to ${nextRole} workspace`,
        variant: 'success',
      });
    } catch (err: any) {
      pushToast({ title: err.message || 'Could not switch role', variant: 'error' });
    } finally {
      setSwitchingRole(false);
    }
  };

  const showAdminSwitch =
    user?.role === 'admin' || user?.email?.toLowerCase() === 'amreen.fatima@hireginie.com';

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--hg-border)] bg-[var(--hg-surface)]/88 backdrop-blur-md">
      {/* Main Bar */}
      <div className="max-w-[1360px] mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4 min-w-0">
        <div className="shrink-0 min-w-0">
          <Logo onClick={() => onNavigate(navItems[0]?.id || 'discover')} />
        </div>

        {/* Desktop / Laptop Navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-6 shrink-0"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-[var(--hg-fg)] font-semibold'
                    : 'text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                }`}
              >
                {item.label}
                {isActive && (
                  <motion.span
                    layoutId="hg-nav-underline"
                    className="absolute left-0 right-0 bottom-0 h-[2px] bg-[var(--hg-primary)]"
                    transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {demoMode && user && (
            <div
              className="hidden sm:inline-flex items-center p-0.5 rounded-[4px] border border-[var(--hg-border)] bg-[var(--hg-surface)] shrink-0"
              role="group"
              aria-label="Workspace role switcher"
            >
              {(['candidate', 'recruiter', ...(showAdminSwitch ? ['admin'] : [])] as UserRole[]).map(
                (r) => (
                  <button
                    key={r}
                    type="button"
                    disabled={switchingRole}
                    onClick={() => handleRoleSwitch(r)}
                    className={`px-2.5 py-1 text-[11px] font-semibold capitalize rounded-[5px] transition-all cursor-pointer whitespace-nowrap ${
                      user.role === r
                        ? 'fancy-gradient-btn'
                        : 'text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] hover:bg-[var(--hg-accent-soft)]/70'
                    }`}
                  >
                    {r}
                  </button>
                )
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenInbox}
            aria-label="Open Quick Inbox"
            className="relative inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-fg)] hover:border-[var(--hg-accent)] hover:bg-[var(--hg-accent-soft)]/60 transition-colors cursor-pointer shrink-0"
          >
            <Mail className="w-4 h-4" />
            {unreadInboxCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[17px] h-[17px] px-1 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] font-mono-tabular text-[10px] font-semibold flex items-center justify-center">
                {unreadInboxCount}
              </span>
            )}
          </button>

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setNotifOpen((o) => !o);
                if (!notifOpen) loadNotifications();
              }}
              aria-label="Notifications"
              className="relative inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-fg)] hover:border-[var(--hg-accent)] hover:bg-[var(--hg-accent-soft)]/60 transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {totalNotifBadge > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[17px] h-[17px] px-1 rounded-[3px] bg-[var(--hg-accent)] text-[var(--hg-on-accent)] font-mono-tabular text-[10px] font-semibold flex items-center justify-center">
                  {totalNotifBadge}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="fixed sm:absolute right-3 sm:right-0 top-14 sm:top-auto sm:mt-2 w-[calc(100vw-24px)] sm:w-80 rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] shadow-float z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--hg-border)] flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-wide uppercase text-[var(--hg-muted-fg)]">
                    Notifications
                  </span>
                  {unreadNotifs > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="text-xs text-[var(--hg-primary)] hover:underline cursor-pointer"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-[var(--hg-border)]">
                  {lwdReminderDue && (
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        lwdReminderDue.onOpenLwdModal();
                      }}
                      className="w-full text-left px-4 py-3 bg-[var(--hg-warning-soft)]/50 hover:bg-[var(--hg-warning-soft)] transition-colors cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-[var(--hg-fg)]">
                        7-Day Check-In: Update Last Working Day
                      </p>
                      <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">
                        Last verified {lwdReminderDue.daysSinceUpdate} day(s) ago. Click to confirm
                        your LWD &amp; notice period for recruiters.
                      </p>
                    </button>
                  )}
                  {notifications.length === 0 && !lwdReminderDue ? (
                    <p className="p-4 text-xs text-[var(--hg-muted-fg)]">No notifications yet.</p>
                  ) : (
                    notifications.slice(0, 8).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          if (n.linkView === 'inbox') onOpenInbox();
                          else if (n.linkView) onNavigate(n.linkView);
                        }}
                        className={`w-full text-left px-4 py-3 hover:bg-[var(--hg-muted)] transition-colors cursor-pointer ${
                          !n.read ? 'bg-[var(--hg-primary-soft)]/40' : ''
                        }`}
                      >
                        <p className="text-xs font-semibold text-[var(--hg-fg)]">{n.title}</p>
                        <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5 line-clamp-2">
                          {n.body}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-fg)] hover:border-[var(--hg-accent)] hover:bg-[var(--hg-accent-soft)]/60 transition-colors cursor-pointer shrink-0"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {primaryAction && (
            <button
              type="button"
              onClick={primaryAction.onClick}
              className="hidden sm:inline-flex items-center px-3 sm:px-4 py-1.5 sm:py-2 rounded-[8px] fancy-gradient-btn text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              {primaryAction.label}
            </button>
          )}

          <button
            type="button"
            onClick={logout}
            title={`Sign out (${user?.name})`}
            aria-label="Sign out"
            className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 h-8 sm:h-9 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-xs font-medium text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] hover:border-[var(--hg-accent)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Sign out</span>
          </button>
        </div>
      </div>

      {/* Mobile & Tablet Clean Tab Bar (always visible, zero horizontal clipping) */}
      <div className="lg:hidden border-t border-[var(--hg-border)] bg-[var(--hg-surface)]/95 px-2 sm:px-6">
        <div className="max-w-[1360px] mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 py-1.5">
          <nav
            aria-label="Mobile & tablet navigation"
            className="flex items-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0"
          >
            {navItems.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`relative px-2.5 py-1.5 text-xs sm:text-[13px] font-medium whitespace-nowrap rounded-[6px] transition-colors cursor-pointer shrink-0 ${
                    isActive
                      ? 'text-[var(--hg-primary)] bg-[var(--hg-primary-soft)] font-semibold'
                      : 'text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {(primaryAction || (demoMode && user)) && (
            <div className="sm:hidden flex items-center justify-between gap-2 pt-1 border-t border-[var(--hg-border)]/70">
              {demoMode && user && (
                <div className="inline-flex items-center p-0.5 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] shrink-0">
                  {(['candidate', 'recruiter', ...(showAdminSwitch ? ['admin'] : [])] as UserRole[]).map(
                    (r) => (
                      <button
                        key={r}
                        type="button"
                        disabled={switchingRole}
                        onClick={() => handleRoleSwitch(r)}
                        className={`px-2 py-0.5 text-[10px] font-semibold capitalize rounded-[4px] cursor-pointer ${
                          user.role === r
                            ? 'fancy-gradient-btn'
                            : 'text-[var(--hg-muted-fg)]'
                        }`}
                      >
                        {r}
                      </button>
                    )
                  )}
                </div>
              )}
              {primaryAction && (
                <button
                  type="button"
                  onClick={primaryAction.onClick}
                  className="inline-flex items-center px-3 py-1 rounded-[6px] fancy-gradient-btn text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ml-auto"
                >
                  {primaryAction.label}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
