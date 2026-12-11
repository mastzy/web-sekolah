import type { GamificationCriterionType } from '../types/educore';

export interface CriterionEvaluationResult {
  target: number;
  progress: number;
  pct: number;
  achieved: boolean;
}

export function evaluateCriterionProgress(params: {
  type: GamificationCriterionType;
  currentValue: number;
  threshold?: number;
  count?: number;
}): CriterionEvaluationResult {
  const defaultTarget =
    params.type === 'attendance_pct' ? 90 : params.type === 'avg_grade' ? 85 : 1;
  const rawTarget = params.threshold ?? params.count ?? defaultTarget;
  const target = Math.max(1, Number.isFinite(rawTarget) ? rawTarget : defaultTarget);
  const progress = Math.max(0, Number.isFinite(params.currentValue) ? params.currentValue : 0);
  const pct = Math.min(100, Math.round((progress / target) * 100));
  return {
    target,
    progress,
    pct,
    achieved: progress >= target,
  };
}

export interface GamificationTier {
  level: number;
  label: string;
  nextTierPoints: number | null;
}

export function computeTierLevel(totalPoints: number): GamificationTier {
  const pts = Math.max(0, Math.floor(totalPoints));
  if (pts >= 500) return { level: 5, label: 'Teladan Utama', nextTierPoints: null };
  if (pts >= 300) return { level: 4, label: 'Cendekia Emas', nextTierPoints: 500 };
  if (pts >= 150) return { level: 3, label: 'Pelajar Aktif', nextTierPoints: 300 };
  if (pts >= 50) return { level: 2, label: 'Perintis Rajin', nextTierPoints: 150 };
  return { level: 1, label: 'Pendatang Baru', nextTierPoints: 50 };
}
