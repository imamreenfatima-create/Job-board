import React, { createContext, useCallback, useContext, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant?: 'info' | 'success' | 'warning' | 'error';
  durationMs?: number;
  action?: {
    label: string;
    onClick: () => void;
  };
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, 'id'>) => string;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      const duration = toast.durationMs ?? (toast.action ? 9000 : 4500);
      if (duration > 0) {
        window.setTimeout(() => dismissToast(id), duration);
      }
      return id;
    },
    [dismissToast]
  );

  return (
    <ToastContext.Provider value={{ pushToast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-5 left-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
      >
        <AnimatePresence>
          {toasts.map((t) => {
            const Icon =
              t.variant === 'success'
                ? CheckCircle2
                : t.variant === 'warning' || t.variant === 'error'
                ? AlertTriangle
                : Info;
            return (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.2 }}
                className="pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-fg)] shadow-float"
              >
                <Icon
                  className="w-4 h-4 mt-0.5 shrink-0"
                  style={{
                    color:
                      t.variant === 'success'
                        ? 'var(--hg-success)'
                        : t.variant === 'error'
                        ? 'var(--hg-danger)'
                        : t.variant === 'warning'
                        ? 'var(--hg-warning)'
                        : 'var(--hg-accent)',
                  }}
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium leading-snug">{t.title}</p>
                  {t.description && (
                    <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">{t.description}</p>
                  )}
                  {t.action && (
                    <button
                      type="button"
                      onClick={() => {
                        t.action?.onClick();
                        dismissToast(t.id);
                      }}
                      className="mt-2 inline-flex items-center px-2.5 py-1 rounded-[4px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold hover:bg-[var(--hg-primary-hover)] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {t.action.label}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  className="text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] p-0.5 cursor-pointer"
                  aria-label="Dismiss notification"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
