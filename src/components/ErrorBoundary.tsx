import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kesalahan pada tampilan aplikasi.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('[EduCore ErrorBoundary]', error);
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
              <p className="mt-1.5 max-h-40 overflow-auto break-words whitespace-pre-wrap rounded-lg bg-surface-muted p-3 text-left text-xs font-mono text-neutral-700 dark:text-neutral-300">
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
                <span>Muat Ulang Halaman</span>
              </button>
              <a
                href="/login"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2 rounded-lg border border-border-subtle text-sm font-medium text-neutral-700 dark:text-neutral-200 hover:bg-surface-muted"
              >
                Ke Halaman Login
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
