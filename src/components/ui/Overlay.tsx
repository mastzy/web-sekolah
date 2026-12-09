import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from './Button';

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidthClass = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const focusTimer = window.setTimeout(() => {
      const firstFocusable = panelRef.current?.querySelector<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      firstFocusable?.focus();
    }, 10);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKey);
      prevFocus?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-950/50 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={`w-full ${maxWidthClass} animate-scale-in rounded-xl border border-border-subtle bg-surface-elevated shadow-pop p-6 space-y-4 text-neutral-900 dark:text-neutral-100`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-base font-semibold">{title}</h3>
            {description && (
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring-focus"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  children,
  side = 'right',
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  children: React.ReactNode;
  side?: 'left' | 'right';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex bg-neutral-950/45"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`relative w-80 max-w-[85vw] h-full bg-surface-elevated border-border-subtle flex flex-col shadow-pop ${
          side === 'right'
            ? 'ml-auto border-l animate-slide-in-right'
            : 'mr-auto border-r animate-in'
        }`}
      >
        <div className="h-16 px-5 border-b border-border-subtle flex items-center justify-between">
          <span className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">
            {title}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel"
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = 'Ya, Lanjutkan',
  confirmPhrase,
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message: React.ReactNode;
  confirmText?: string;
  confirmPhrase?: string;
  loading?: boolean;
}) {
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (!open) setTyped('');
  }, [open]);

  const canConfirm = !confirmPhrase || typed.trim() === confirmPhrase;

  return (
    <Modal open={open} onClose={onClose} title={title} maxWidthClass="max-w-md">
      <div className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
        {message}
      </div>
      {confirmPhrase && (
        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
            Ketik <code className="font-mono font-semibold">{confirmPhrase}</code> untuk konfirmasi
          </label>
          <input
            type="text"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className="w-full rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-danger-500"
          />
        </div>
      )}
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" size="sm" onClick={onClose} disabled={loading}>
          Batal
        </Button>
        <Button
          variant="danger"
          size="sm"
          loading={loading}
          disabled={!canConfirm}
          onClick={onConfirm}
        >
          {confirmText}
        </Button>
      </div>
    </Modal>
  );
}

export function Tooltip({
  content,
  children,
}: {
  content: string;
  children: React.ReactNode;
}) {
  return (
    <span className="group/tip relative inline-flex items-center">
      {children}
      <span
        role="tooltip"
        className="pointer-events-none opacity-0 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100 transition-opacity duration-150 absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-40 whitespace-nowrap rounded-md bg-neutral-900 dark:bg-neutral-800 px-2.5 py-1 text-[11px] font-medium text-white shadow-pop"
      >
        {content}
      </span>
    </span>
  );
}

export function Popover({
  trigger,
  children,
  align = 'right',
}: {
  trigger: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative inline-block">
      <div onClick={() => setOpen((v) => !v)}>{trigger}</div>
      {open && (
        <div
          className={`absolute ${
            align === 'right' ? 'right-0' : 'left-0'
          } mt-2 z-50 min-w-[200px] animate-scale-in rounded-xl border border-border-subtle bg-surface-elevated shadow-pop p-1.5`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export interface DropdownItem {
  label: string;
  icon?: React.ComponentType<{ className?: string }> | React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}

export function Dropdown({
  trigger,
  items,
  header,
}: {
  trigger: React.ReactNode;
  items: DropdownItem[];
  header?: React.ReactNode;
}) {
  return (
    <Popover trigger={trigger} align="right">
      {(close) => (
        <div className="w-52 py-1 space-y-1">
          {header && (
            <div className="px-3 py-2 border-b border-border-subtle">{header}</div>
          )}
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                close();
                item.onClick();
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-left transition-colors ${
                item.danger
                  ? 'text-danger-600 dark:text-danger-500 hover:bg-danger-50 dark:hover:bg-danger-700/20'
                  : 'text-neutral-700 dark:text-neutral-200 hover:bg-surface-muted'
              }`}
            >
              {typeof item.icon === 'function' || (item.icon && typeof item.icon === 'object' && '$$typeof' in item.icon) === false && React.isValidElement(item.icon) === false ? (
                React.createElement(item.icon as React.ComponentType<{ className?: string }>, { className: 'h-4 w-4 shrink-0' })
              ) : (
                item.icon
              )}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}
