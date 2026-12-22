import type { GradeComponent } from '../types/educore';

export const GRADE_WEIGHTS: Record<GradeComponent, number> = {
  tugas: 0.3,
  uts: 0.3,
  uas: 0.4,
};

export const GRADE_WEIGHTS_FORMULA_LABEL = '0.30 × Tugas + 0.30 × UTS + 0.40 × UAS';

export function computeWeightedFinalScore(components: {
  tugas?: number | null;
  uts?: number | null;
  uas?: number | null;
}): number | null {
  let weightedSum = 0;
  let totalWeight = 0;

  (['tugas', 'uts', 'uas'] as const).forEach((key) => {
    const val = components[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      weightedSum += val * GRADE_WEIGHTS[key];
      totalWeight += GRADE_WEIGHTS[key];
    }
  });

  if (totalWeight === 0) return null;
  if (Math.abs(totalWeight - 1) < 0.0001) {
    return Number(weightedSum.toFixed(2));
  }
  return Number((weightedSum / totalWeight).toFixed(2));
}

export function getPredikat(score: number | null): {
  grade: string;
  label: string;
  colorClass: string;
} {
  if (score === null) {
    return { grade: '-', label: 'Belum Lengkap', colorClass: 'text-slate-400 dark:text-slate-500' };
  }
  if (score >= 85) {
    return { grade: 'A', label: 'Sangat Baik', colorClass: 'text-emerald-700 dark:text-emerald-300' };
  }
  if (score >= 75) {
    return { grade: 'B', label: 'Baik', colorClass: 'text-indigo-700 dark:text-indigo-300' };
  }
  if (score >= 65) {
    return { grade: 'C', label: 'Cukup', colorClass: 'text-amber-700 dark:text-amber-300' };
  }
  return { grade: 'D', label: 'Perlu Pembinaan', colorClass: 'text-red-700 dark:text-red-300' };
}
