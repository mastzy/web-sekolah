import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: string;
  tone: ToastTone;
  message: string;
}

export interface ToastOptions {
  duration?: number;
}

interface ToastApi {
  success: (message: string, opts?: ToastOptions) => void;
  error: (message: string, opts?: ToastOptions) => void;
  info: (message: string, opts?: ToastOptions) => void;
  warning: (message: string, opts?: ToastOptions) => void;
  push: (message: string, tone?: ToastTone, opts?: ToastOptions) => void;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (message: string, tone: ToastTone = 'info', opts?: ToastOptions) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const duration = opts?.duration ?? 4000;
      setToasts((prev) => [...prev.slice(-4), { id, tone, message }]);
      if (duration > 0) {
        window.setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, duration);
      }
    },
    []
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (m, o) => push(m, 'success', o),
      error: (m, o) => push(m, 'error', o),
      info: (m, o) => push(m, 'info', o),
      warning: (m, o) => push(m, 'warning', o),
      push,
      dismiss,
    }),
    [push, dismiss]
  );

  const renderIcon = (tone: ToastTone) => {
    switch (tone) {
      case 'success':
        return <CheckCircle2 className="h-4 w-4 text-success-600 dark:text-success-500 shrink-0" />;
      case 'error':
        return <AlertCircle className="h-4 w-4 text-danger-600 dark:text-danger-500 shrink-0" />;
      case 'warning':
        return <AlertTriangle className="h-4 w-4 text-warning-600 dark:text-warning-500 shrink-0" />;
      default:
        return <Info className="h-4 w-4 text-info-600 dark:text-info-500 shrink-0" />;
    }
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toasts.length > 0 && (
        <div
          role="region"
          aria-label="Notifikasi sistem"
          className="no-print fixed bottom-4 right-4 sm:bottom-auto sm:top-20 sm:right-6 z-[70] flex flex-col gap-2 w-[calc(100vw-2rem)] sm:w-96 pointer-events-none"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              role="status"
              className={`pointer-events-auto animate-slide-in-right flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-pop bg-surface-elevated text-neutral-900 dark:text-neutral-100 ${
                t.tone === 'error'
                  ? 'border-danger-200 dark:border-danger-700/60'
                  : t.tone === 'success'
                    ? 'border-success-200 dark:border-success-700/60'
                    : t.tone === 'warning'
                      ? 'border-warning-200 dark:border-warning-700/60'
                      : 'border-border-subtle'
              }`}
            >
              <div className="mt-0.5">{renderIcon(t.tone)}</div>
              <p className="flex-1 text-xs font-medium leading-relaxed">{t.message}</p>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="p-0.5 rounded text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring-focus"
                aria-label="Tutup notifikasi"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast harus digunakan di dalam ToastProvider');
  }
  return ctx;
}
