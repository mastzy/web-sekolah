import React, { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Tooltip } from './Overlay';
import { renderIcon, type IconLike } from './renderIcon';

export type KpiTone = 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';

interface KpiCardProps {
  label: string;
  value: number | string;
  prefix?: string;
  suffix?: string;
  subtext?: string;
  delta?: {
    label: string;
    positive?: boolean;
  };
  tooltip?: string;
  icon: IconLike;
  tone?: KpiTone;
  animateCount?: boolean;
}

const TONE_MAP: Record<KpiTone, { iconBox: string; grad: string; valueText: string }> = {
  primary: {
    iconBox: 'bg-primary-50 text-primary-600 dark:bg-primary-500/15 dark:text-primary-400',
    grad: 'from-primary-500/[0.04] to-transparent',
    valueText: 'text-neutral-900 dark:text-neutral-50',
  },
  success: {
    iconBox: 'bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-500',
    grad: 'from-success-500/[0.04] to-transparent',
    valueText: 'text-success-700 dark:text-success-500',
  },
  warning: {
    iconBox: 'bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-500',
    grad: 'from-warning-500/[0.04] to-transparent',
    valueText: 'text-warning-700 dark:text-warning-500',
  },
  danger: {
    iconBox: 'bg-danger-50 text-danger-700 dark:bg-danger-500/15 dark:text-danger-500',
    grad: 'from-danger-500/[0.04] to-transparent',
    valueText: 'text-danger-700 dark:text-danger-500',
  },
  info: {
    iconBox: 'bg-info-50 text-info-700 dark:bg-info-500/15 dark:text-info-500',
    grad: 'from-info-500/[0.04] to-transparent',
    valueText: 'text-neutral-900 dark:text-neutral-50',
  },
  neutral: {
    iconBox: 'bg-surface-subtle text-neutral-600 dark:text-neutral-300',
    grad: 'from-neutral-500/[0.03] to-transparent',
    valueText: 'text-neutral-900 dark:text-neutral-50',
  },
};

export function KpiCard({
  label,
  value,
  prefix = '',
  suffix = '',
  subtext,
  delta,
  tooltip,
  icon,
  tone = 'primary',
  animateCount = true,
}: KpiCardProps) {
  const numericTarget = typeof value === 'number' ? value : null;
  const [displayNum, setDisplayNum] = useState<number>(numericTarget ?? 0);

  useEffect(() => {
    if (numericTarget === null) return;
    if (
      !animateCount ||
      typeof window === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setDisplayNum(numericTarget);
      return;
    }

    let rafId = 0;
    const duration = 380;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayNum(Math.round(numericTarget * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setDisplayNum(numericTarget);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [numericTarget, animateCount]);

  const style = TONE_MAP[tone];
  const formattedValue =
    numericTarget !== null
      ? `${prefix}${displayNum.toLocaleString('id-ID')}${suffix}`
      : `${prefix}${value}${suffix}`;

  const cardInner = (
    <div
      className={`rounded-2xl border border-border-subtle bg-surface-card bg-gradient-to-br ${style.grad} p-5 shadow-card transition-all duration-150 hover:border-border-strong`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
            {label}
          </p>
          <p
            className={`mt-2 text-2xl sm:text-[28px] leading-tight font-bold font-mono tabular-nums tracking-tight ${style.valueText}`}
          >
            {formattedValue}
          </p>
        </div>
        <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${style.iconBox}`}>
          {renderIcon(icon, 'h-5 w-5')}
        </div>
      </div>

      {(subtext || delta) && (
        <div className="mt-3 flex items-center justify-between gap-2 text-xs">
          {subtext ? (
            <span className="text-neutral-500 dark:text-neutral-400 truncate">{subtext}</span>
          ) : (
            <span />
          )}
          {delta && (
            <span
              className={`inline-flex items-center gap-0.5 font-mono tabular-nums font-semibold shrink-0 ${
                delta.positive === false
                  ? 'text-danger-600 dark:text-danger-500'
                  : 'text-success-600 dark:text-success-500'
              }`}
            >
              {delta.positive === false ? (
                <ArrowDownRight className="h-3.5 w-3.5" />
              ) : (
                <ArrowUpRight className="h-3.5 w-3.5" />
              )}
              <span>{delta.label}</span>
            </span>
          )}
        </div>
      )}
    </div>
  );

  return tooltip ? <Tooltip content={tooltip}>{cardInner}</Tooltip> : cardInner;
}
