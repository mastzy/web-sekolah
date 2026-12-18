import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export interface BackButtonProps {
  to?: string;
  label?: string;
}

export function BackButton({ to, label = 'Kembali ke Dashboard' }: BackButtonProps) {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => (to ? navigate(to) : navigate(-1))}
      className="no-print mb-2 inline-flex items-center gap-1.5 text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
