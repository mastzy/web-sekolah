import React from 'react';
import { AlertCircle, Inbox, Loader2, RefreshCw } from 'lucide-react';
import { renderIcon, type IconLike } from './ui/renderIcon';

export function InlineSpinner({ className = 'h-4 w-4' }: { className?: string }) {
  return <Loader2 className={`animate-spin ${className}`} />;
}

export function TableSkeleton({ rows = 4, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="bg-surface-card border border-border-subtle rounded-xl overflow-hidden shadow-soft">
      <div className="h-10 bg-surface-muted border-b border-border-subtle" />
      <div className="divide-y divide-border-subtle">
        {Array.from({ length: rows }).map((_, rIdx) => (
          <div
            key={rIdx}
            className="px-4 py-3.5 grid gap-4"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: cols }).map((__, cIdx) => (
              <div key={cIdx} className="h-4 skeleton-shimmer rounded" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="bg-surface-card border border-border-subtle rounded-xl p-5 space-y-3 shadow-soft"
        >
          <div className="h-3.5 w-24 skeleton-shimmer rounded" />
          <div className="h-7 w-16 skeleton-shimmer rounded" />
          <div className="h-3 w-36 skeleton-shimmer rounded" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  ctaLabel,
  onCta,
  icon = Inbox,
}: {
  title: string;
  description?: string;
  ctaLabel?: string;
  onCta?: () => void;
  icon?: IconLike;
}) {
  const renderedIcon = renderIcon(icon, 'h-5 w-5');
  return (
    <div className="bg-surface-card border border-border-subtle rounded-xl p-10 text-center shadow-soft">
      {renderedIcon && (
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-surface-muted text-neutral-500 dark:text-neutral-400 mb-3">
          {renderedIcon}
        </div>
      )}
      <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{title}</p>
      {description && (
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
          {description}
        </p>
      )}
      {ctaLabel && onCta && (
        <button
          type="button"
          onClick={onCta}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-xs font-medium hover:bg-primary-700 transition-colors"
        >
          <span>{ctaLabel}</span>
        </button>
      )}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-xl border border-danger-100 dark:border-danger-700/50 bg-danger-50 dark:bg-danger-700/15 px-4 py-3 text-xs text-danger-700 dark:text-danger-100 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 text-danger-600 dark:text-danger-500 shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-surface-card border border-danger-200 dark:border-danger-700/50 font-medium text-danger-700 dark:text-danger-100 hover:bg-danger-100/60 whitespace-nowrap"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Coba Lagi</span>
        </button>
      )}
    </div>
  );
}
