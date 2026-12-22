import React, { useEffect, useId, useState } from 'react';
import { FileUp, Search, X } from 'lucide-react';

const CONTROL_BASE =
  'w-full rounded-lg border border-border-subtle bg-surface-card text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-ring-focus focus:border-transparent disabled:opacity-60';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  iconLeft?: React.ReactNode;
}

export function Input({
  label,
  hint,
  error,
  iconLeft,
  className = '',
  id,
  ...rest
}: InputProps) {
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <div className="space-y-1">
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
        >
          {label}
        </label>
      )}
      <div className="relative">
        {iconLeft && (
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none">
            {iconLeft}
          </div>
        )}
        <input
          id={fieldId}
          className={`${CONTROL_BASE} py-2 ${iconLeft ? 'pl-9 pr-3' : 'px-3'} ${
            error ? 'border-danger-500 focus:ring-danger-500' : ''
          } ${className}`}
          {...rest}
        />
      </div>
      {error ? (
        <p className="text-[11px] text-danger-600 dark:text-danger-500">{error}</p>
      ) : hint ? (
        <p className="text-[11px] text-neutral-500 dark:text-neutral-400">{hint}</p>
      ) : null}
    </div>
  );
}

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export function Textarea({
  label,
  error,
  className = '',
  id,
  ...rest
}: TextareaProps) {
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <div className="space-y-1">
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
        >
          {label}
        </label>
      )}
      <textarea
        id={fieldId}
        className={`${CONTROL_BASE} px-3 py-2 ${
          error ? 'border-danger-500 focus:ring-danger-500' : ''
        } ${className}`}
        {...rest}
      />
      {error && <p className="text-[11px] text-danger-600 dark:text-danger-500">{error}</p>}
    </div>
  );
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

export function Select({
  label,
  error,
  className = '',
  id,
  children,
  ...rest
}: SelectProps) {
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <div className="space-y-1">
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
        >
          {label}
        </label>
      )}
      <select
        id={fieldId}
        className={`${CONTROL_BASE} px-3 py-2 ${
          error ? 'border-danger-500 focus:ring-danger-500' : ''
        } ${className}`}
        {...rest}
      >
        {children}
      </select>
      {error && <p className="text-[11px] text-danger-600 dark:text-danger-500">{error}</p>}
    </div>
  );
}

export function Checkbox({
  label,
  className = '',
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  const autoId = useId();
  const fieldId = rest.id || autoId;
  return (
    <label
      htmlFor={fieldId}
      className={`inline-flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer select-none ${className}`}
    >
      <input
        id={fieldId}
        type="checkbox"
        className="h-4 w-4 rounded border-border-strong text-primary-600 dark:text-primary-400 focus:ring-ring-focus bg-surface-card"
        {...rest}
      />
      {label && <span>{label}</span>}
    </label>
  );
}

export function Radio({
  label,
  className = '',
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  const autoId = useId();
  const fieldId = rest.id || autoId;
  return (
    <label
      htmlFor={fieldId}
      className={`inline-flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer select-none ${className}`}
    >
      <input
        id={fieldId}
        type="radio"
        className="h-4 w-4 border-border-strong text-primary-600 dark:text-primary-400 focus:ring-ring-focus bg-surface-card"
        {...rest}
      />
      {label && <span>{label}</span>}
    </label>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-2.5 text-xs text-neutral-700 dark:text-neutral-300 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring-focus rounded-lg"
    >
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors duration-150 ${
          checked ? 'bg-primary-600' : 'bg-neutral-300 dark:bg-neutral-700'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-150 mt-0.5 ${
            checked ? 'translate-x-4.5 ml-0' : 'translate-x-0.5'
          }`}
        />
      </span>
      {label && <span>{label}</span>}
    </button>
  );
}

export function DatePicker(props: InputProps) {
  return <Input type="date" {...props} />;
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Cari...',
  debounceMs = 250,
  className = '',
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  debounceMs?: number;
  className?: string;
}) {
  const [inner, setInner] = useState(value);

  useEffect(() => {
    setInner(value);
  }, [value]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (inner !== value) onChange(inner);
    }, debounceMs);
    return () => window.clearTimeout(timer);
  }, [inner, debounceMs, onChange, value]);

  return (
    <div className={`relative ${className}`}>
      <Search className="h-4 w-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={inner}
        onChange={(e) => setInner(e.target.value)}
        placeholder={placeholder}
        className={`${CONTROL_BASE} pl-9 pr-8 py-2 text-xs`}
      />
      {inner && (
        <button
          type="button"
          onClick={() => {
            setInner('');
            onChange('');
          }}
          aria-label="Bersihkan pencarian"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

export function FileUpload({
  accept = 'image/jpeg,image/png,image/webp',
  label = 'Seret berkas ke sini atau klik untuk memilih',
  hint = 'Maksimal 2 MB',
  file,
  onFileSelect,
}: {
  accept?: string;
  label?: string;
  hint?: string;
  file: File | null;
  onFileSelect: (f: File | null) => void;
}) {
  const [dragging, setDragging] = useState(false);

  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files?.[0] || null;
        if (f) onFileSelect(f);
      }}
      className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-5 text-center cursor-pointer transition-colors ${
        dragging
          ? 'border-primary-500 bg-primary-50/70 dark:bg-primary-950/40'
          : 'border-border-strong bg-surface-muted/60 hover:bg-surface-muted'
      }`}
    >
      <FileUp className="h-5 w-5 text-primary-600 dark:text-primary-400" />
      <span className="text-xs font-medium text-neutral-700 dark:text-neutral-200">
        {file ? file.name : label}
      </span>
      <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
        {file ? `${(file.size / 1024).toFixed(0)} KB` : hint}
      </span>
      <input
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          onFileSelect(e.target.files?.[0] || null);
          e.target.value = '';
        }}
      />
    </label>
  );
}
