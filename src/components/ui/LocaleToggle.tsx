import { Globe } from 'lucide-react';
import { useEduCore } from '../../context/EduCoreContext';

export function LocaleToggle({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale } = useEduCore();

  const toggleLocale = () => {
    setLocale(locale === 'id' ? 'en' : 'id');
  };

  return (
    <button
      type="button"
      onClick={toggleLocale}
      title={
        locale === 'id'
          ? 'Bahasa Konten: Indonesia (klik untuk ubah ke English)'
          : 'Content Language: English (click to switch to Indonesian)'
      }
      aria-label={`Bahasa konten saat ini: ${locale === 'id' ? 'Indonesia' : 'English'}`}
      className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-lg border border-border-subtle bg-surface-card text-neutral-600 dark:text-neutral-300 hover:bg-surface-muted hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring-focus whitespace-nowrap shrink-0"
    >
      <Globe className="h-3.5 w-3.5 shrink-0 text-primary-600 dark:text-primary-400" />
      <span className="text-[11px] font-mono font-semibold uppercase">
        {compact ? locale.toUpperCase() : locale === 'id' ? 'ID · Bahasa' : 'EN · English'}
      </span>
    </button>
  );
}
