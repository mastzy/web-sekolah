import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Inbox,
} from 'lucide-react';
import { BackButton } from './BackButton';
import { Button } from './Button';
import { renderIcon, type IconLike } from './renderIcon';

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
  className?: string;
}

export function Table<T>({
  columns,
  rows,
  rowKey,
  emptyTitle = 'Belum ada data',
  emptyDescription,
  stickyHeader = false,
  zebra = false,
}: {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  emptyTitle?: string;
  emptyDescription?: string;
  stickyHeader?: boolean;
  zebra?: boolean;
}) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const activeCol = columns.find((c) => c.key === sortKey);
  const sortedRows =
    activeCol && activeCol.sortValue
      ? [...rows].sort((a, b) => {
          const av = activeCol.sortValue!(a);
          const bv = activeCol.sortValue!(b);
          const cmp =
            typeof av === 'number' && typeof bv === 'number'
              ? av - bv
              : String(av).localeCompare(String(bv));
          return sortDir === 'asc' ? cmp : -cmp;
        })
      : rows;

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-border-subtle bg-surface-card p-8 text-center">
        <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
          {emptyTitle}
        </p>
        {emptyDescription && (
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            {emptyDescription}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border-subtle bg-surface-card overflow-hidden shadow-soft">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead
            className={
              stickyHeader ? 'sticky top-0 z-10 bg-surface-muted' : 'bg-surface-muted/70'
            }
          >
            <tr className="border-b border-border-subtle text-xs font-medium text-neutral-500 dark:text-neutral-400">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`py-3 px-4 whitespace-nowrap ${
                    col.align === 'right'
                      ? 'text-right'
                      : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                  }`}
                >
                  {col.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className="inline-flex items-center gap-1 hover:text-neutral-900 dark:hover:text-neutral-100"
                    >
                      <span>{col.header}</span>
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle text-sm">
            {sortedRows.map((row, idx) => (
              <tr
                key={rowKey(row)}
                className={`transition-colors hover:bg-surface-muted/50 ${
                  zebra && idx % 2 === 1 ? 'bg-surface-muted/25' : ''
                }`}
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`py-3 px-4 text-neutral-800 dark:text-neutral-200 ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                          ? 'text-center'
                          : 'text-left'
                    } ${col.className || ''}`}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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
      <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
        {title}
      </p>
      {description && (
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
          {description}
        </p>
      )}
      {ctaLabel && onCta && (
        <div className="mt-4">
          <Button size="sm" onClick={onCta}>
            {ctaLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

export function Tabs<T extends string>({
  items,
  active,
  onChange,
}: {
  items: Array<{ value: T; label: string; count?: number }>;
  active: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="tablist"
      className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-surface-muted border border-border-subtle"
    >
      {items.map((item) => {
        const isActive = item.value === active;
        return (
          <button
            key={item.value}
            role="tab"
            type="button"
            aria-selected={isActive}
            onClick={() => onChange(item.value)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
              isActive
                ? 'bg-surface-card text-neutral-900 dark:text-white shadow-soft'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
            }`}
          >
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span className="ml-1.5 font-mono tabular-nums text-[11px] opacity-75">
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Accordion({
  items,
}: {
  items: Array<{ id: string; title: string; content: React.ReactNode }>;
}) {
  const [openId, setOpenId] = useState<string | null>(items[0]?.id || null);

  return (
    <div className="rounded-xl border border-border-subtle bg-surface-card divide-y divide-border-subtle overflow-hidden">
      {items.map((item) => {
        const isOpen = openId === item.id;
        return (
          <div key={item.id}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenId(isOpen ? null : item.id)}
              className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left text-sm font-medium text-neutral-900 dark:text-neutral-100 hover:bg-surface-muted/50"
            >
              <span>{item.title}</span>
              <ChevronDown
                className={`h-4 w-4 text-neutral-400 dark:text-neutral-500 transition-transform duration-150 ${
                  isOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
            {isOpen && (
              <div className="px-5 pb-4 text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                {item.content}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function Breadcrumbs({
  items,
}: {
  items: Array<{ label: string; to?: string }>;
}) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
      {items.map((item, idx) => (
        <React.Fragment key={`${item.label}-${idx}`}>
          {idx > 0 && (
            <span className="text-neutral-300 dark:text-neutral-600" aria-hidden="true">
              /
            </span>
          )}
          {item.to && idx < items.length - 1 ? (
            <Link
              to={item.to}
              className="text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 whitespace-nowrap truncate"
            >
              {item.label}
            </Link>
          ) : (
            <span className="font-medium text-neutral-700 dark:text-neutral-200 whitespace-nowrap truncate">
              {item.label}
            </span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}

export function Pagination({
  page,
  totalItems,
  pageSize = 20,
  onPageChange,
}: {
  page: number;
  totalItems: number;
  pageSize?: number;
  onPageChange: (next: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;

  return (
    <div className="px-4 py-3 border-t border-border-subtle bg-surface-muted/40 flex items-center justify-between gap-3 text-xs text-neutral-600 dark:text-neutral-400">
      <span className="font-mono tabular-nums">
        Halaman {page} dari {totalPages} · {totalItems} entri
      </span>
      <div className="flex items-center gap-1.5">
        <Button
          size="sm"
          variant="outline"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          iconLeft={<ChevronLeft className="h-3.5 w-3.5" />}
        >
          Prev
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          iconRight={<ChevronRight className="h-3.5 w-3.5" />}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  backTo,
  backLabel,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  backTo?: string;
  backLabel?: string;
}) {
  return (
    <div className="mb-6">
      {backTo && (
        <div className="mb-2">
          <BackButton to={backTo} label={backLabel} />
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50 text-balance">
            {title}
          </h2>
          {description && (
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400 max-w-2xl">
              {description}
            </p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
      </div>
    </div>
  );
}

export function PageBody({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={`space-y-6 animate-in ${className}`}>{children}</div>;
}
