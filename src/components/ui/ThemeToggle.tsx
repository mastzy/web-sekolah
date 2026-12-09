import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

const LABELS = {
  light: 'Tema Terang',
  dark: 'Tema Gelap',
  system: 'Ikuti Sistem',
} as const;

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { theme, resolvedTheme, cycleTheme } = useTheme();

  const Icon = theme === 'system' ? Monitor : resolvedTheme === 'dark' ? Moon : Sun;

  return (
    <button
      type="button"
      onClick={cycleTheme}
      title={`${LABELS[theme]} (klik untuk ganti)`}
      aria-label={`Ganti tema tampilan: ${LABELS[theme]}`}
      className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-lg border border-border-subtle bg-surface-card text-neutral-600 dark:text-neutral-300 hover:bg-surface-muted hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring-focus whitespace-nowrap shrink-0"
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!compact && (
        <span className="hidden xl:inline text-xs font-medium">{LABELS[theme]}</span>
      )}
    </button>
  );
}
