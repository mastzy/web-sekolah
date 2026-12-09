import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'danger'
  | 'success';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-primary-600 text-white hover:bg-primary-700 border border-transparent shadow-soft dark:bg-primary-500 dark:hover:bg-primary-600',
  secondary:
    'bg-surface-muted text-neutral-800 dark:text-neutral-100 hover:bg-neutral-200/80 dark:hover:bg-neutral-700/80 border border-border-subtle',
  outline:
    'bg-surface-card text-neutral-700 dark:text-neutral-200 border border-border-subtle hover:bg-surface-muted hover:text-neutral-900 dark:hover:text-white',
  ghost:
    'bg-transparent text-neutral-600 dark:text-neutral-300 border border-transparent hover:bg-surface-muted hover:text-neutral-900 dark:hover:text-white',
  danger:
    'bg-danger-600 text-white hover:bg-danger-700 border border-transparent shadow-soft',
  success:
    'bg-success-600 text-white hover:bg-success-700 border border-transparent shadow-soft',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-xs sm:text-sm gap-2 rounded-lg',
  lg: 'h-11 px-5 text-sm gap-2 rounded-xl',
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  iconLeft,
  iconRight,
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-medium transition-all duration-150 ease-out active:scale-[0.98] disabled:opacity-55 disabled:pointer-events-none whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring-focus focus-visible:ring-offset-1 dark:focus-visible:ring-offset-neutral-950 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" /> : iconLeft}
      {children}
      {!loading && iconRight}
    </button>
  );
}

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  label: string;
}

export function IconButton({
  variant = 'outline',
  size = 'sm',
  label,
  className = '',
  children,
  type = 'button',
  ...rest
}: IconButtonProps) {
  const dim = size === 'sm' ? 'h-8 w-8 rounded-lg' : 'h-10 w-10 rounded-lg';
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center transition-all duration-150 ease-out active:scale-[0.96] disabled:opacity-50 disabled:pointer-events-none shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring-focus ${VARIANT_CLASSES[variant]} ${dim} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
