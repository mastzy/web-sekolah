import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Loader2 } from 'lucide-react';

export type BadgeVariant =
  | 'neutral'
  | 'primary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info';

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  neutral:
    'bg-neutral-100 text-neutral-700 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700',
  primary:
    'bg-primary-50 text-primary-700 border-primary-200 dark:bg-primary-950/60 dark:text-primary-300 dark:border-primary-800/70',
  success:
    'bg-success-50 text-success-700 border-success-100 dark:bg-success-700/20 dark:text-success-100 dark:border-success-700/50',
  warning:
    'bg-warning-50 text-warning-700 border-warning-100 dark:bg-warning-700/20 dark:text-warning-100 dark:border-warning-700/50',
  danger:
    'bg-danger-50 text-danger-700 border-danger-100 dark:bg-danger-700/20 dark:text-danger-100 dark:border-danger-700/50',
  info:
    'bg-info-50 text-info-700 border-info-100 dark:bg-info-700/20 dark:text-info-100 dark:border-info-700/50',
};

export function Badge({
  variant = 'neutral',
  tone,
  children,
  className = '',
}: {
  variant?: BadgeVariant;
  tone?: BadgeVariant;
  children: React.ReactNode;
  className?: string;
}) {
  const v = tone || variant;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${BADGE_CLASSES[v]} ${className}`}
    >
      {children}
    </span>
  );
}

const AVATAR_TONES = [
  'bg-primary-600 text-white',
  'bg-accent-600 text-white',
  'bg-info-600 text-white',
  'bg-success-600 text-white',
  'bg-warning-600 text-white',
  'bg-neutral-700 text-white',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getToneClass(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export function Avatar({
  name,
  size = 'md',
  className = '',
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const sizeCls =
    size === 'sm'
      ? 'h-7 w-7 text-[11px]'
      : size === 'lg'
        ? 'h-11 w-11 text-sm'
        : 'h-9 w-9 text-xs';
  return (
    <span
      aria-label={name}
      className={`inline-flex items-center justify-center rounded-full font-semibold select-none shrink-0 ${sizeCls} ${getToneClass(
        name
      )} ${className}`}
    >
      {getInitials(name)}
    </span>
  );
}

export function Alert({
  variant = 'info',
  title,
  children,
  action,
  className = '',
}: {
  variant?: 'info' | 'success' | 'warning' | 'danger';
  title?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  const styles = {
    info: 'border-info-100 bg-info-50 text-info-700 dark:border-info-700/40 dark:bg-info-700/15 dark:text-info-100',
    success:
      'border-success-100 bg-success-50 text-success-700 dark:border-success-700/40 dark:bg-success-700/15 dark:text-success-100',
    warning:
      'border-warning-100 bg-warning-50 text-warning-700 dark:border-warning-700/40 dark:bg-warning-700/15 dark:text-warning-100',
    danger:
      'border-danger-100 bg-danger-50 text-danger-700 dark:border-danger-700/40 dark:bg-danger-700/15 dark:text-danger-100',
  }[variant];

  const Icon =
    variant === 'success'
      ? CheckCircle2
      : variant === 'warning'
        ? AlertTriangle
        : variant === 'danger'
          ? AlertCircle
          : Info;

  return (
    <div
      role="alert"
      className={`rounded-xl border px-4 py-3 text-xs flex flex-wrap items-start justify-between gap-3 ${styles} ${className}`}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <Icon className="h-4 w-4 shrink-0 mt-0.5" />
        <div className="space-y-0.5 min-w-0">
          {title && <p className="font-semibold">{title}</p>}
          <div className="leading-relaxed">{children}</div>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function Spinner({ className = 'h-4 w-4' }: { className?: string }) {
  return <Loader2 className={`animate-spin ${className}`} aria-hidden="true" />;
}

export function Skeleton({ className = 'h-4 w-full' }: { className?: string }) {
  return <div className={`rounded-md skeleton-shimmer ${className}`} aria-hidden="true" />;
}

export function Progress({
  value,
  max = 100,
  variant = 'linear',
  size = 52,
  label,
  className = '',
}: {
  value: number;
  max?: number;
  variant?: 'linear' | 'circular';
  size?: number;
  label?: string;
  className?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;

  if (variant === 'circular') {
    const stroke = 5;
    const radius = (size - stroke) / 2;
    const circ = 2 * Math.PI * radius;
    const offset = circ - (pct / 100) * circ;
    return (
      <div className={`inline-flex items-center gap-2 ${className}`}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="currentColor"
            strokeWidth={stroke}
            fill="none"
            className="text-neutral-200 dark:text-neutral-800"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="currentColor"
            strokeWidth={stroke}
            fill="none"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            strokeLinecap="round"
            className="text-primary-600 dark:text-primary-400 transition-all duration-300"
          />
        </svg>
        {label && <span className="text-xs font-mono tabular-nums">{label}</span>}
      </div>
    );
  }

  return (
    <div className={`w-full space-y-1 ${className}`}>
      {label && (
        <div className="flex justify-between text-xs text-neutral-600 dark:text-neutral-400">
          <span>{label}</span>
          <span className="font-mono tabular-nums">{pct}%</span>
        </div>
      )}
      <div className="h-2 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
        <div
          className="h-full rounded-full bg-primary-600 dark:bg-primary-500 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
