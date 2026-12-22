import { useEffect, useRef, useState } from 'react';
import { Check, ShieldCheck } from 'lucide-react';
import { env } from '../lib/env';

interface TurnstileWidgetProps {
  onVerify: (token: string) => void;
  resetSignal?: number;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          callback: (token: string) => void;
          'expired-callback'?: () => void;
        }
      ) => string;
      reset: (widgetId: string) => void;
    };
  }
}

export function TurnstileWidget({ onVerify, resetSignal = 0 }: TurnstileWidgetProps) {
  const siteKey = env.turnstileSiteKey;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onVerifyRef = useRef(onVerify);
  const [previewChecked, setPreviewChecked] = useState(false);

  useEffect(() => {
    onVerifyRef.current = onVerify;
  }, [onVerify]);

  useEffect(() => {
    setPreviewChecked(false);
    onVerifyRef.current('');
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // Ignore widget reset race
      }
    }
  }, [resetSignal]);

  useEffect(() => {
    if (!siteKey || !containerRef.current) return;

    let cancelled = false;
    const renderWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile) return;
      containerRef.current.innerHTML = '';
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        callback: (token: string) => onVerifyRef.current(token),
        'expired-callback': () => onVerifyRef.current(''),
      });
    };

    if (window.turnstile) {
      renderWidget();
    } else {
      const existing = document.querySelector(
        'script[src*="challenges.cloudflare.com/turnstile"]'
      );
      if (!existing) {
        const script = document.createElement('script');
        script.src =
          'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.onload = renderWidget;
        document.head.appendChild(script);
      } else {
        existing.addEventListener('load', renderWidget);
        return () => {
          cancelled = true;
          existing.removeEventListener('load', renderWidget);
        };
      }
    }

    return () => {
      cancelled = true;
    };
  }, [siteKey]);

  if (siteKey) {
    return (
      <div className="rounded-lg border border-border-subtle bg-surface-muted p-3">
        <div ref={containerRef} />
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border-subtle bg-surface-muted px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            const next = !previewChecked;
            setPreviewChecked(next);
            onVerifyRef.current(next ? 'preview-turnstile-verified' : '');
          }}
          className="flex items-center gap-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded"
        >
          <span
            className={`flex h-5 w-5 items-center justify-center rounded border transition-colors ${
              previewChecked
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-border-strong bg-surface-card text-transparent'
            }`}
          >
            <Check className="h-3.5 w-3.5" />
          </span>
          <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
            Verifikasi bukan robot (Cloudflare Turnstile)
          </span>
        </button>
        <ShieldCheck className="h-4 w-4 text-slate-400 dark:text-slate-500 shrink-0" />
      </div>
      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
        VITE_TURNSTILE_SITE_KEY belum diisi; verifikasi tetap diteruskan ke Siteverify server.
      </p>
    </div>
  );
}
