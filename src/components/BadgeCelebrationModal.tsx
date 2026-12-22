import React, { useEffect, useState } from 'react';
import { Award, Sparkles, Star, Trophy } from 'lucide-react';
import { Badge, Button, Modal } from './ui';
import type { GamificationBadge } from '../types/educore';

const CELEBRATED_PREFIX = 'educore_celebrated_badges_';

function readCelebratedIds(studentId: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(`${CELEBRATED_PREFIX}${studentId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function writeCelebratedIds(studentId: string, ids: Set<string>) {
  try {
    window.localStorage.setItem(
      `${CELEBRATED_PREFIX}${studentId}`,
      JSON.stringify(Array.from(ids))
    );
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function BadgeCelebrationModal({
  studentId,
  earnedBadges,
}: {
  studentId: string | null;
  earnedBadges: GamificationBadge[];
}) {
  const [unseenBadges, setUnseenBadges] = useState<GamificationBadge[]>([]);

  useEffect(() => {
    if (!studentId || earnedBadges.length === 0) return;
    const seen = readCelebratedIds(studentId);
    const fresh = earnedBadges.filter((b) => !seen.has(b.id));
    if (fresh.length > 0) {
      setUnseenBadges(fresh);
    }
  }, [studentId, earnedBadges]);

  const handleAcknowledge = () => {
    if (studentId && unseenBadges.length > 0) {
      const seen = readCelebratedIds(studentId);
      for (const b of unseenBadges) seen.add(b.id);
      writeCelebratedIds(studentId, seen);
    }
    setUnseenBadges([]);
  };

  if (unseenBadges.length === 0) return null;

  const totalBonus = unseenBadges.reduce((s, b) => s + Number(b.points || 0), 0);

  return (
    <Modal
      open={unseenBadges.length > 0}
      onClose={handleAcknowledge}
      maxWidthClass="max-w-md"
      title={
        <span className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
          <Trophy className="h-5 w-5" />
          <span>Selamat! Badge Baru Diraih</span>
        </span>
      }
      description="Pencapaian Anda tercatat otomatis dari aktivitas belajar & kedisiplinan di SakuSekolah."
    >
      <div className="relative overflow-hidden rounded-xl border border-amber-200 dark:border-amber-800/60 bg-gradient-to-br from-amber-50 via-white to-primary-50 dark:from-amber-950/30 dark:via-surface-card dark:to-primary-950/30 p-5 text-center space-y-4">
        {/* Decorative Confetti Sparks */}
        <div className="flex items-center justify-center gap-3 text-amber-500 dark:text-amber-400">
          <Star className="h-4 w-4 animate-pulse" />
          <div className="h-14 w-14 rounded-2xl bg-amber-500 text-white shadow-lg flex items-center justify-center">
            <Award className="h-8 w-8" />
          </div>
          <Sparkles className="h-4 w-4 animate-pulse text-primary-500" />
        </div>

        <div className="space-y-2">
          {unseenBadges.map((b) => (
            <div
              key={b.id}
              className="rounded-lg border border-amber-200/80 dark:border-amber-800/50 bg-white/80 dark:bg-surface-elevated/80 px-3.5 py-2.5 text-left flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                  {b.name}
                </p>
                {b.description && (
                  <p className="text-[11px] text-neutral-600 dark:text-neutral-400">
                    {b.description}
                  </p>
                )}
              </div>
              <Badge variant="warning">+{b.points} poin</Badge>
            </div>
          ))}
        </div>

        <p className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
          Total tambahan poin baru:{' '}
          <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
            +{totalBonus} Poin
          </span>
        </p>
      </div>

      <div className="flex justify-end pt-1">
        <Button variant="primary" size="sm" onClick={handleAcknowledge}>
          Keren, Lanjutkan!
        </Button>
      </div>
    </Modal>
  );
}
