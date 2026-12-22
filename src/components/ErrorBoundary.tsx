import React from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';
import { isChunkLoadError } from '../lib/lazyWithRetry';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isChunkError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', isChunkError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kesalahan pada tampilan aplikasi.',
      isChunkError: isChunkLoadError(error),
    };
  }

  componentDidCatch(error: Error) {
    console.error('[SakuSekolah ErrorBoundary]', error);
    try {
      void fetch('/api/telemetry/client-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: (error?.message || 'Client render error').slice(0, 380),
          route: typeof window !== 'undefined' ? window.location.pathname : undefined,
        }),
      }).catch(() => {});
    } catch {
      // Ignore telemetry failures inside ErrorBoundary
    }
  }

  render() {
    if (this.state.hasError && this.state.isChunkError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-surface-bg">
          <div className="max-w-md w-full p-6 rounded-xl bg-surface-card border border-border-subtle shadow-card text-center space-y-4">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-primary-50 text-primary-600 dark:bg-primary-500/10 dark:text-primary-400">
              <RefreshCw className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-2">
                Versi aplikasi sudah diperbarui
              </h2>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                Ada versi terbaru aplikasi ini. Muat ulang halaman untuk mendapatkan
                pembaruan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Muat Ulang Halaman</span>
            </button>
          </div>
        </div>
      );
    }

    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-surface-bg flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-surface-card border border-border-subtle rounded-xl p-6 text-center space-y-4 shadow-card">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-danger-50 text-danger-600 dark:bg-danger-500/10 dark:text-danger-500">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                Terjadi Gangguan Tampilan
              </h1>
              <p className="mt-1.5 max-h-64 overflow-auto break-words whitespace-pre-wrap rounded-lg bg-surface-muted p-3 text-left text-xs font-mono text-neutral-700 dark:text-neutral-300">
                {this.state.message}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Coba Lagi</span>
              </button>
              <a
                href="/login"
                onClick={() => this.setState({ hasError: false, message: '', isChunkError: false })}
                className="px-4 py-2 rounded-lg border border-border-subtle text-sm font-medium text-neutral-700 dark:text-neutral-200 hover:bg-surface-muted"
              >
                Ke Dashboard
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
