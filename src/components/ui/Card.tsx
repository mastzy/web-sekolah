import React from 'react';

export function Surface({
  children,
  className = '',
  elevated = false,
}: {
  children: React.ReactNode;
  className?: string;
  elevated?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border border-border-subtle ${
        elevated ? 'bg-surface-elevated shadow-card' : 'bg-surface-card shadow-soft'
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function Card({
  children,
  className = '',
  interactive = false,
}: {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border border-border-subtle bg-surface-card shadow-soft ${
        interactive
          ? 'transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-primary-300 dark:hover:border-primary-700 hover:shadow-card'
          : ''
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  description,
  action,
  className = '',
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`px-5 py-4 border-b border-border-subtle flex items-start justify-between gap-4 ${className}`}
    >
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-50 truncate">
          {title}
        </h3>
        {description && (
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardBody({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={`p-5 ${className}`}>{children}</div>;
}

export function CardFooter({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`px-5 py-3.5 border-t border-border-subtle bg-surface-muted/50 rounded-b-xl ${className}`}
    >
      {children}
    </div>
  );
}
