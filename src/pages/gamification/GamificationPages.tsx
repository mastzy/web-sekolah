import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Coins,
  Flame,
  Lock,
  Medal,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  Trash2,
  Trophy,
  Zap,
} from 'lucide-react';
import { BadgeCelebrationModal } from '../../components/BadgeCelebrationModal';
import { DashboardLayout } from '../../components/DashboardLayout';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  Input,
  KpiCard,
  Modal,
  PageBody,
  Progress,
  Select,
  Table,
  Tabs,
  Textarea,
} from '../../components/ui';
import { useEduCore } from '../../context/EduCoreContext';
import { formatDateTimeWIB, getErrorMessage } from '../../lib/datetime';
import type {
  GamificationBadge,
  GamificationCriterionType,
  GamificationLeaderboardEntry,
  GamificationQuest,
  PointTransactionRecord,
  StudentBadgeRecord,
  StudentQuestRecord,
} from '../../types/educore';

interface GamificationSummaryResponse {
  myStudentId: string | null;
  childStudents: Array<{ id: string; full_name: string; class_name: string }>;
  badges: GamificationBadge[];
  studentBadges: StudentBadgeRecord[];
  quests: GamificationQuest[];
  studentQuests: StudentQuestRecord[];
  pointTransactions: PointTransactionRecord[];
  leaderboard: GamificationLeaderboardEntry[];
}

const BADGE_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  ShieldCheck,
  Award,
  BookOpen,
  Zap,
  Trophy,
  Medal,
  Star,
  Flame,
  Sparkles,
  Target,
};

const CRITERION_LABELS: Record<GamificationCriterionType, string> = {
  attendance_pct: 'Persentase Kehadiran (%)',
  avg_grade: 'Rata-rata Nilai Akademik',
  books_read: 'Jumlah Peminjaman Buku',
  cbt_completed: 'Jumlah Ujian CBT Selesai',
  submit_assignments: 'Jumlah Tugas Dikumpulkan',
  prestasi_count: 'Jumlah Catatan Prestasi',
};

const PERIOD_LABELS: Record<string, string> = {
  week: '7 Hari',
  month: '30 Hari',
  semester: '1 Semester',
};

function renderBadgeIcon(iconName: string | null | undefined, className = 'h-5 w-5') {
  const Icon = (iconName && BADGE_ICON_MAP[iconName]) || Award;
  return <Icon className={className} />;
}

function formatCriteriaLabel(
  criteria: GamificationBadge['criteria'] | GamificationQuest['criteria']
): string {
  const label = CRITERION_LABELS[criteria.type] || criteria.type;
  const val = criteria.threshold ?? criteria.count ?? 1;
  const period = criteria.period ? PERIOD_LABELS[criteria.period] || criteria.period : '';
  return `${label} >= ${val}${period ? ` (${period})` : ''}`;
}

function useGamificationSummary(selectedStudentId: string | null) {
  const { session, getAuthHeaders, notify } = useEduCore();
  const [data, setData] = useState<GamificationSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(
    async (studentIdOverride?: string | null) => {
      if (!session) return;
      setLoading(true);
      try {
        const sid = studentIdOverride !== undefined ? studentIdOverride : selectedStudentId;
        const qs = sid ? `?student_id=${encodeURIComponent(sid)}` : '';
        const res = await fetch(`/api/gamification/summary${qs}`, {
          headers: getAuthHeaders(),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Gagal memuat data gamifikasi.');
        setData(json.data as GamificationSummaryResponse);
      } catch (err) {
        notify(getErrorMessage(err, 'Gagal memuat ringkasan gamifikasi.'), 'error');
      } finally {
        setLoading(false);
      }
    },
    [session, selectedStudentId, getAuthHeaders, notify]
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, loading, reload };
}

function StudentGamificationView({
  data,
  loading,
  targetStudentId,
  showCelebration,
}: {
  data: GamificationSummaryResponse | null;
  loading: boolean;
  targetStudentId: string | null;
  showCelebration: boolean;
}) {
  const studentBadgesMap = useMemo(() => {
    const map = new Map<string, StudentBadgeRecord>();
    for (const sb of data?.studentBadges || []) {
      if (!targetStudentId || sb.student_id === targetStudentId) {
        map.set(sb.badge_id, sb);
      }
    }
    return map;
  }, [data?.studentBadges, targetStudentId]);

  const studentQuestsMap = useMemo(() => {
    const map = new Map<string, StudentQuestRecord>();
    for (const sq of data?.studentQuests || []) {
      if (!targetStudentId || sq.student_id === targetStudentId) {
        map.set(sq.quest_id, sq);
      }
    }
    return map;
  }, [data?.studentQuests, targetStudentId]);

  const earnedBadges = useMemo(() => {
    return (data?.badges || []).filter((b) => studentBadgesMap.has(b.id));
  }, [data?.badges, studentBadgesMap]);

  const myLeaderboardEntry = useMemo(() => {
    if (!targetStudentId) return null;
    return (data?.leaderboard || []).find((l) => l.student_id === targetStudentId) || null;
  }, [data?.leaderboard, targetStudentId]);

  const myTransactions = useMemo(() => {
    if (!data) return [];
    if (!targetStudentId) return data.pointTransactions;
    return data.pointTransactions.filter((t) => t.student_id === targetStudentId);
  }, [data, targetStudentId]);

  const activeBadges = (data?.badges || []).filter((b) => b.is_active || studentBadgesMap.has(b.id));
  const activeQuests = (data?.quests || []).filter((q) => q.is_active);
  const completedQuestsCount = activeQuests.filter((q) =>
    Boolean(studentQuestsMap.get(q.id)?.completed_at)
  ).length;

  return (
    <PageBody>
      {showCelebration && (
        <BadgeCelebrationModal studentId={targetStudentId} earnedBadges={earnedBadges} />
      )}

      {loading && !data ? (
        <Card>
          <CardBody className="py-12 text-center text-xs text-neutral-500 dark:text-neutral-400">
            Memuat profil gamifikasi, badge, dan quest...
          </CardBody>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              label="Total Poin"
              value={myLeaderboardEntry?.total_points ?? 0}
              subtext="Akumulasi poin badge & quest"
              icon={Coins}
              tone="warning"
            />
            <KpiCard
              label="Peringkat Sekolah"
              value={myLeaderboardEntry ? `#${myLeaderboardEntry.rank}` : '-'}
              subtext={`Dari ${data?.leaderboard.length || 0} siswa aktif`}
              icon={Trophy}
              tone="primary"
            />
            <KpiCard
              label="Badge Terkumpul"
              value={`${earnedBadges.length} / ${activeBadges.length}`}
              subtext="Pencapaian otomatis berbasis aturan"
              icon={Medal}
              tone="success"
            />
            <KpiCard
              label="Quest Selesai"
              value={`${completedQuestsCount} / ${activeQuests.length}`}
              subtext="Misi aktif minggu/bulan berjalan"
              icon={Target}
              tone="info"
            />
          </div>

          {/* Badges Grid */}
          <Card>
            <CardHeader
              title="Koleksi Badge Pencapaian"
              description="Badge yang sudah diraih menyala penuh; badge terkunci menampilkan target yang perlu dicapai."
            />
            <CardBody>
              {activeBadges.length === 0 ? (
                <p className="text-xs text-neutral-500 dark:text-neutral-400 text-center py-6">
                  Belum ada definisi badge aktif.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {activeBadges.map((badge) => {
                    const earned = studentBadgesMap.get(badge.id);
                    return (
                      <div
                        key={badge.id}
                        className={`rounded-xl border p-4 transition-all ${
                          earned
                            ? 'border-amber-300 dark:border-amber-700/70 bg-gradient-to-br from-amber-50/80 via-white to-white dark:from-amber-950/25 dark:via-surface-card dark:to-surface-card shadow-sm'
                            : 'border-border-subtle bg-surface-muted/40 opacity-75'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div
                            className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                              earned
                                ? 'bg-amber-500 text-white shadow'
                                : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400'
                            }`}
                          >
                            {earned ? (
                              renderBadgeIcon(badge.icon, 'h-5 w-5')
                            ) : (
                              <Lock className="h-4 w-4" />
                            )}
                          </div>
                          <Badge variant={earned ? 'warning' : 'neutral'}>
                            +{badge.points} Poin
                          </Badge>
                        </div>
                        <div className="mt-3 space-y-1">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                              {badge.name}
                            </p>
                            {earned && (
                              <CheckCircle2 className="h-3.5 w-3.5 text-success-600 dark:text-success-400 shrink-0" />
                            )}
                          </div>
                          <p className="text-xs text-neutral-600 dark:text-neutral-400">
                            {badge.description || formatCriteriaLabel(badge.criteria)}
                          </p>
                          <p className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 pt-1">
                            {earned
                              ? `Diraih: ${formatDateTimeWIB(earned.awarded_at)}`
                              : `Syarat: ${formatCriteriaLabel(badge.criteria)}`}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardBody>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Active Quests */}
            <Card className="lg:col-span-6">
              <CardHeader
                title="Quest Aktif & Progres"
                description="Selesaikan misi akademik & literasi untuk mendapatkan bonus poin."
              />
              <CardBody className="space-y-3">
                {activeQuests.length === 0 ? (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 text-center py-6">
                    Belum ada quest aktif saat ini.
                  </p>
                ) : (
                  activeQuests.map((quest) => {
                    const sq = studentQuestsMap.get(quest.id);
                    const target = Math.max(
                      1,
                      Number(quest.criteria?.count ?? quest.criteria?.threshold ?? 1)
                    );
                    const current = Math.min(target, Number(sq?.progress ?? 0));
                    const completed = Boolean(sq?.completed_at);
                    return (
                      <div
                        key={quest.id}
                        className="rounded-xl border border-border-subtle bg-surface-subtle p-3.5 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                              {quest.name}
                            </p>
                            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                              {quest.description || formatCriteriaLabel(quest.criteria)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Badge variant={completed ? 'success' : 'primary'}>
                              {completed ? 'Selesai' : `+${quest.reward_points} Poin`}
                            </Badge>
                          </div>
                        </div>
                        <Progress
                          value={current}
                          max={target}
                          label={`Progres: ${current} / ${target}`}
                        />
                      </div>
                    );
                  })
                )}
              </CardBody>
            </Card>

            {/* Point Transactions */}
            <Card className="lg:col-span-6">
              <CardHeader
                title="Riwayat Perolehan Poin"
                description="Catatan transparan setiap tambahan poin dari badge maupun quest."
              />
              <CardBody className="p-0">
                <Table
                  rowKey={(r) => r.id}
                  rows={myTransactions.slice(0, 12)}
                  emptyTitle="Belum ada transaksi poin"
                  emptyDescription="Selesaikan quest atau raih badge untuk mengumpulkan poin."
                  columns={[
                    {
                      key: 'reason',
                      header: 'Aktivitas',
                      render: (r) => (
                        <div>
                          <p className="text-xs font-medium text-neutral-900 dark:text-neutral-100">
                            {r.reason}
                          </p>
                          <p className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                            {formatDateTimeWIB(r.created_at)}
                          </p>
                        </div>
                      ),
                    },
                    {
                      key: 'delta',
                      header: 'Poin',
                      align: 'right',
                      render: (r) => (
                        <Badge variant={r.delta >= 0 ? 'success' : 'danger'}>
                          {r.delta >= 0 ? `+${r.delta}` : r.delta}
                        </Badge>
                      ),
                    },
                  ]}
                />
              </CardBody>
            </Card>
          </div>

          {/* Leaderboard */}
          <Card>
            <CardHeader
              title="Leaderboard Poin Siswa"
              description="Peringkat siswa berdasarkan akumulasi poin badge & quest."
            />
            <CardBody className="p-0">
              <Table
                rowKey={(r) => r.student_id}
                rows={(data?.leaderboard || []).slice(0, 15)}
                emptyTitle="Belum ada data peringkat"
                emptyDescription="Peringkat akan terisi setelah siswa memperoleh poin."
                columns={[
                  {
                    key: 'rank',
                    header: '#',
                    render: (r) => (
                      <span className="font-mono font-bold text-xs text-neutral-700 dark:text-neutral-200">
                        #{r.rank}
                      </span>
                    ),
                  },
                  {
                    key: 'name',
                    header: 'Siswa',
                    render: (r) => (
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-neutral-900 dark:text-neutral-100">
                          {r.student_name}
                        </span>
                        {targetStudentId === r.student_id && (
                          <Badge variant="primary">Anda</Badge>
                        )}
                      </div>
                    ),
                  },
                  {
                    key: 'class',
                    header: 'Kelas',
                    render: (r) => (
                      <span className="text-xs font-mono text-neutral-500 dark:text-neutral-400">{r.class_name}</span>
                    ),
                  },
                  {
                    key: 'badges',
                    header: 'Badge',
                    align: 'right',
                    render: (r) => (
                      <span className="text-xs font-mono tabular-nums">{r.badge_count}</span>
                    ),
                  },
                  {
                    key: 'points',
                    header: 'Total Poin',
                    align: 'right',
                    render: (r) => (
                      <Badge variant="warning">{r.total_points} pts</Badge>
                    ),
                  },
                ]}
              />
            </CardBody>
          </Card>
        </>
      )}
    </PageBody>
  );
}

export function SiswaGamifikasiPage() {
  const { data, loading, reload } = useGamificationSummary(null);
  return (
    <DashboardLayout
      title="Gamifikasi & Koleksi Badge"
      subtitle="Pantau pencapaian badge, progres quest belajar, riwayat poin, dan peringkat sekolah."
      actions={
        <Button
          variant="outline"
          size="sm"
          loading={loading}
          onClick={() => void reload()}
          iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
        >
          Segarkan
        </Button>
      }
    >
      <StudentGamificationView
        data={data}
        loading={loading}
        targetStudentId={data?.myStudentId ?? null}
        showCelebration={true}
      />
    </DashboardLayout>
  );
}

export function WaliGamifikasiPage() {
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null);
  const { data, loading, reload } = useGamificationSummary(selectedChildId);

  const activeChildId = selectedChildId || data?.myStudentId || null;

  return (
    <DashboardLayout
      title="Poin & Badge Anak"
      subtitle="Pantau apresiasi kedisiplinan, literasi, dan pencapaian akademik putra-putri Anda."
      actions={
        <div className="flex items-center gap-2">
          {data && data.childStudents.length > 1 && (
            <Select
              value={activeChildId || ''}
              onChange={(e) => setSelectedChildId(e.target.value)}
            >
              {data.childStudents.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name} ({c.class_name})
                </option>
              ))}
            </Select>
          )}
          <Button
            variant="outline"
            size="sm"
            loading={loading}
            onClick={() => void reload(activeChildId)}
            iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Segarkan
          </Button>
        </div>
      }
    >
      {!loading && data && data.childStudents.length === 0 ? (
        <PageBody>
          <Alert variant="warning" title="Belum ada data anak terhubung">
            Hubungi Super Admin / TU untuk menautkan akun siswa anak Anda.
          </Alert>
        </PageBody>
      ) : (
        <StudentGamificationView
          data={data}
          loading={loading}
          targetStudentId={activeChildId}
          showCelebration={false}
        />
      )}
    </DashboardLayout>
  );
}

export function AdminGamifikasiPage() {
  const { getAuthHeaders, notify } = useEduCore();
  const { data, loading, reload } = useGamificationSummary(null);
  const [activeTab, setActiveTab] = useState<'badges' | 'quests' | 'leaderboard'>('badges');
  const [evaluating, setEvaluating] = useState(false);

  // Badge Modal State
  const [badgeModalOpen, setBadgeModalOpen] = useState(false);
  const [editingBadge, setEditingBadge] = useState<GamificationBadge | null>(null);
  const [badgeName, setBadgeName] = useState('');
  const [badgeDesc, setBadgeDesc] = useState('');
  const [badgeIcon, setBadgeIcon] = useState('Award');
  const [badgeType, setBadgeType] = useState<GamificationCriterionType>('attendance_pct');
  const [badgeThreshold, setBadgeThreshold] = useState('100');
  const [badgePeriod, setBadgePeriod] = useState('month');
  const [badgePoints, setBadgePoints] = useState('30');
  const [savingBadge, setSavingBadge] = useState(false);
  const [deleteBadgeTarget, setDeleteBadgeTarget] = useState<GamificationBadge | null>(null);

  // Quest Modal State
  const [questModalOpen, setQuestModalOpen] = useState(false);
  const [editingQuest, setEditingQuest] = useState<GamificationQuest | null>(null);
  const [questName, setQuestName] = useState('');
  const [questDesc, setQuestDesc] = useState('');
  const [questType, setQuestType] = useState<GamificationCriterionType>('submit_assignments');
  const [questCount, setQuestCount] = useState('3');
  const [questPeriod, setQuestPeriod] = useState('week');
  const [questPoints, setQuestPoints] = useState('25');
  const [savingQuest, setSavingQuest] = useState(false);
  const [deleteQuestTarget, setDeleteQuestTarget] = useState<GamificationQuest | null>(null);

  const openCreateBadge = () => {
    setEditingBadge(null);
    setBadgeName('');
    setBadgeDesc('');
    setBadgeIcon('Award');
    setBadgeType('attendance_pct');
    setBadgeThreshold('100');
    setBadgePeriod('month');
    setBadgePoints('30');
    setBadgeModalOpen(true);
  };

  const openEditBadge = (b: GamificationBadge) => {
    setEditingBadge(b);
    setBadgeName(b.name);
    setBadgeDesc(b.description || '');
    setBadgeIcon(b.icon || 'Award');
    setBadgeType(b.criteria.type);
    setBadgeThreshold(String(b.criteria.threshold ?? b.criteria.count ?? 1));
    setBadgePeriod(b.criteria.period || 'month');
    setBadgePoints(String(b.points));
    setBadgeModalOpen(true);
  };

  const handleSaveBadge = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBadge(true);
    try {
      const payload = {
        name: badgeName.trim(),
        description: badgeDesc.trim() || null,
        icon: badgeIcon,
        criteria: {
          type: badgeType,
          threshold: Number(badgeThreshold || 1),
          period: badgePeriod,
        },
        points: Number(badgePoints || 10),
        is_active: true,
      };
      const url = editingBadge
        ? `/api/gamification/badges/${editingBadge.id}`
        : '/api/gamification/badges';
      const res = await fetch(url, {
        method: editingBadge ? 'PATCH' : 'POST',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan badge.');
      notify(editingBadge ? 'Badge diperbarui.' : 'Badge baru dibuat.', 'success');
      setBadgeModalOpen(false);
      await reload();
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal menyimpan badge.'), 'error');
    } finally {
      setSavingBadge(false);
    }
  };

  const handleDeleteBadge = async () => {
    if (!deleteBadgeTarget) return;
    try {
      const res = await fetch(`/api/gamification/badges/${deleteBadgeTarget.id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        const json = await res.json();
        throw new Error(json.error || 'Gagal menghapus badge.');
      }
      notify('Badge dihapus.', 'success');
      setDeleteBadgeTarget(null);
      await reload();
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal menghapus badge.'), 'error');
    }
  };

  const openCreateQuest = () => {
    setEditingQuest(null);
    setQuestName('');
    setQuestDesc('');
    setQuestType('submit_assignments');
    setQuestCount('3');
    setQuestPeriod('week');
    setQuestPoints('25');
    setQuestModalOpen(true);
  };

  const openEditQuest = (q: GamificationQuest) => {
    setEditingQuest(q);
    setQuestName(q.name);
    setQuestDesc(q.description || '');
    setQuestType(q.criteria.type);
    setQuestCount(String(q.criteria.count ?? q.criteria.threshold ?? 1));
    setQuestPeriod(q.criteria.period || 'week');
    setQuestPoints(String(q.reward_points));
    setQuestModalOpen(true);
  };

  const handleSaveQuest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingQuest(true);
    try {
      const payload = {
        name: questName.trim(),
        description: questDesc.trim() || null,
        criteria: {
          type: questType,
          count: Number(questCount || 1),
          period: questPeriod,
        },
        reward_points: Number(questPoints || 20),
        is_active: true,
      };
      const url = editingQuest
        ? `/api/gamification/quests/${editingQuest.id}`
        : '/api/gamification/quests';
      const res = await fetch(url, {
        method: editingQuest ? 'PATCH' : 'POST',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan quest.');
      notify(editingQuest ? 'Quest diperbarui.' : 'Quest baru dibuat.', 'success');
      setQuestModalOpen(false);
      await reload();
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal menyimpan quest.'), 'error');
    } finally {
      setSavingQuest(false);
    }
  };

  const handleDeleteQuest = async () => {
    if (!deleteQuestTarget) return;
    try {
      const res = await fetch(`/api/gamification/quests/${deleteQuestTarget.id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        const json = await res.json();
        throw new Error(json.error || 'Gagal menghapus quest.');
      }
      notify('Quest dihapus.', 'success');
      setDeleteQuestTarget(null);
      await reload();
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal menghapus quest.'), 'error');
    }
  };

  const handleRunEvaluation = async () => {
    setEvaluating(true);
    try {
      const res = await fetch('/api/gamification/evaluate', {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menjalankan evaluasi gamifikasi.');
      const d = json.data;
      notify(
        `Evaluasi selesai (${d.studentsEvaluated} siswa): ${d.awardedBadgesCount} badge baru, ${d.completedQuestsCount} quest selesai, +${d.totalPointsAwarded} poin.`,
        'success'
      );
      await reload();
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal mengevaluasi aturan gamifikasi.'), 'error');
    } finally {
      setEvaluating(false);
    }
  };

  const badges = data?.badges || [];
  const quests = data?.quests || [];
  const leaderboard = data?.leaderboard || [];
  const totalBadgesAwarded = data?.studentBadges.length || 0;

  return (
    <DashboardLayout
      title="Manajemen Gamifikasi 2.0"
      subtitle="Kelola aturan badge, quest berkala, serta jalankan evaluasi poin otomatis berbasis data akademik & kehadiran."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            loading={evaluating}
            onClick={() => void handleRunEvaluation()}
            iconLeft={<Zap className="h-3.5 w-3.5" />}
          >
            Evaluasi Aturan Sekarang
          </Button>
          <Button
            variant="outline"
            size="sm"
            loading={loading}
            onClick={() => void reload()}
            iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Segarkan
          </Button>
        </div>
      }
    >
      <PageBody>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Total Definisi Badge"
            value={badges.length}
            subtext={`${badges.filter((b) => b.is_active).length} aktif`}
            icon={Medal}
            tone="warning"
          />
          <KpiCard
            label="Quest Terdaftar"
            value={quests.length}
            subtext={`${quests.filter((q) => q.is_active).length} quest aktif`}
            icon={Target}
            tone="primary"
          />
          <KpiCard
            label="Total Badge Diberikan"
            value={totalBadgesAwarded}
            subtext="Deduplikasi otomatis per siswa"
            icon={Award}
            tone="success"
          />
          <KpiCard
            label="Peringkat #1 Saat Ini"
            value={leaderboard[0]?.student_name || '-'}
            subtext={
              leaderboard[0] ? `${leaderboard[0].total_points} poin (${leaderboard[0].class_name})` : 'Belum ada poin'
            }
            icon={Trophy}
            tone="info"
          />
        </div>

        <Tabs
          active={activeTab}
          onChange={(v) => setActiveTab(v as typeof activeTab)}
          items={[
            { value: 'badges', label: `Badges (${badges.length})` },
            { value: 'quests', label: `Quests (${quests.length})` },
            { value: 'leaderboard', label: 'Top Awardees & Leaderboard' },
          ]}
        />

        {activeTab === 'badges' && (
          <Card>
            <CardHeader
              title="Daftar Aturan Badge"
              description="Setiap badge memiliki kriteria rule-based deterministik yang dievaluasi tanpa double-award."
              action={
                <Button
                  variant="primary"
                  size="sm"
                  onClick={openCreateBadge}
                  iconLeft={<Plus className="h-3.5 w-3.5" />}
                >
                  Tambah Badge
                </Button>
              }
            />
            <CardBody className="p-0">
              <Table
                rowKey={(b) => b.id}
                rows={badges}
                emptyTitle="Belum ada badge"
                emptyDescription="Tambahkan badge pertama untuk memotivasi siswa."
                columns={[
                  {
                    key: 'name',
                    header: 'Badge',
                    render: (b) => (
                      <div className="flex items-center gap-2.5">
                        <span className="h-8 w-8 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                          {renderBadgeIcon(b.icon, 'h-4 w-4')}
                        </span>
                        <div>
                          <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                            {b.name}
                          </p>
                          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">{b.description || '-'}</p>
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: 'criteria',
                    header: 'Kriteria Aturan',
                    render: (b) => (
                      <span className="text-xs font-mono text-neutral-700 dark:text-neutral-300">
                        {formatCriteriaLabel(b.criteria)}
                      </span>
                    ),
                  },
                  {
                    key: 'points',
                    header: 'Poin',
                    align: 'right',
                    render: (b) => <Badge variant="warning">+{b.points}</Badge>,
                  },
                  {
                    key: 'actions',
                    header: 'Aksi',
                    align: 'right',
                    render: (b) => (
                      <div className="flex justify-end gap-1.5">
                        <Button variant="outline" size="sm" onClick={() => openEditBadge(b)}>
                          Ubah
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteBadgeTarget(b)}
                          aria-label={`Hapus ${b.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-danger-600 dark:text-danger-400" />
                        </Button>
                      </div>
                    ),
                  },
                ]}
              />
            </CardBody>
          </Card>
        )}

        {activeTab === 'quests' && (
          <Card>
            <CardHeader
              title="Daftar Quest Berkala"
              description="Quest melacak progres bertahap siswa dan memberikan bonus poin saat target tercapai."
              action={
                <Button
                  variant="primary"
                  size="sm"
                  onClick={openCreateQuest}
                  iconLeft={<Plus className="h-3.5 w-3.5" />}
                >
                  Tambah Quest
                </Button>
              }
            />
            <CardBody className="p-0">
              <Table
                rowKey={(q) => q.id}
                rows={quests}
                emptyTitle="Belum ada quest"
                emptyDescription="Buat quest mingguan atau bulanan untuk siswa."
                columns={[
                  {
                    key: 'name',
                    header: 'Quest',
                    render: (q) => (
                      <div>
                        <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                          {q.name}
                        </p>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400">{q.description || '-'}</p>
                      </div>
                    ),
                  },
                  {
                    key: 'criteria',
                    header: 'Target Misi',
                    render: (q) => (
                      <span className="text-xs font-mono text-neutral-700 dark:text-neutral-300">
                        {formatCriteriaLabel(q.criteria)}
                      </span>
                    ),
                  },
                  {
                    key: 'points',
                    header: 'Reward',
                    align: 'right',
                    render: (q) => <Badge variant="primary">+{q.reward_points} pts</Badge>,
                  },
                  {
                    key: 'actions',
                    header: 'Aksi',
                    align: 'right',
                    render: (q) => (
                      <div className="flex justify-end gap-1.5">
                        <Button variant="outline" size="sm" onClick={() => openEditQuest(q)}>
                          Ubah
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteQuestTarget(q)}
                          aria-label={`Hapus ${q.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-danger-600 dark:text-danger-400" />
                        </Button>
                      </div>
                    ),
                  },
                ]}
              />
            </CardBody>
          </Card>
        )}

        {activeTab === 'leaderboard' && (
          <Card>
            <CardHeader
              title="Top Awardees & Peringkat Poin"
              description="Daftar siswa peraih badge terbanyak dan total poin tertinggi."
            />
            <CardBody className="p-0">
              <Table
                rowKey={(r) => r.student_id}
                rows={leaderboard}
                emptyTitle="Belum ada peraih poin"
                emptyDescription="Jalankan evaluasi aturan untuk menghitung poin siswa."
                columns={[
                  {
                    key: 'rank',
                    header: 'Rank',
                    render: (r) => <span className="font-mono font-bold text-xs">#{r.rank}</span>,
                  },
                  {
                    key: 'name',
                    header: 'Nama Siswa',
                    render: (r) => <span className="text-xs font-medium">{r.student_name}</span>,
                  },
                  {
                    key: 'class',
                    header: 'Kelas',
                    render: (r) => <span className="text-xs font-mono">{r.class_name}</span>,
                  },
                  {
                    key: 'badges',
                    header: 'Badge',
                    align: 'right',
                    render: (r) => <span className="text-xs font-mono">{r.badge_count}</span>,
                  },
                  {
                    key: 'quests',
                    header: 'Quest Selesai',
                    align: 'right',
                    render: (r) => (
                      <span className="text-xs font-mono">{r.completed_quests_count}</span>
                    ),
                  },
                  {
                    key: 'points',
                    header: 'Total Poin',
                    align: 'right',
                    render: (r) => <Badge variant="warning">{r.total_points} pts</Badge>,
                  },
                ]}
              />
            </CardBody>
          </Card>
        )}
      </PageBody>

      {/* Badge Modal */}
      <Modal
        open={badgeModalOpen}
        onClose={() => setBadgeModalOpen(false)}
        title={editingBadge ? 'Ubah Definisi Badge' : 'Buat Badge Baru'}
      >
        <form onSubmit={handleSaveBadge} className="space-y-3">
          <Input
            label="Nama Badge"
            required
            value={badgeName}
            onChange={(e) => setBadgeName(e.target.value)}
            placeholder="Contoh: Disiplin Hadir 100%"
          />
          <Textarea
            label="Deskripsi"
            rows={2}
            value={badgeDesc}
            onChange={(e) => setBadgeDesc(e.target.value)}
            placeholder="Jelaskan syarat pencapaian badge ini"
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Ikon"
              value={badgeIcon}
              onChange={(e) => setBadgeIcon(e.target.value)}
            >
              {Object.keys(BADGE_ICON_MAP).map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </Select>
            <Input
              label="Poin Hadiah"
              type="number"
              min={0}
              max={1000}
              required
              value={badgePoints}
              onChange={(e) => setBadgePoints(e.target.value)}
            />
          </div>
          <Select
            label="Tipe Kriteria Rule-Based"
            value={badgeType}
            onChange={(e) => setBadgeType(e.target.value as GamificationCriterionType)}
          >
            {Object.entries(CRITERION_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Ambang Batas (Threshold)"
              type="number"
              min={1}
              required
              value={badgeThreshold}
              onChange={(e) => setBadgeThreshold(e.target.value)}
            />
            <Select
              label="Periode Evaluasi"
              value={badgePeriod}
              onChange={(e) => setBadgePeriod(e.target.value)}
            >
              <option value="week">Mingguan (7 Hari)</option>
              <option value="month">Bulanan (30 Hari)</option>
              <option value="semester">Semester (180 Hari)</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setBadgeModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={savingBadge}>
              Simpan Badge
            </Button>
          </div>
        </form>
      </Modal>

      {/* Quest Modal */}
      <Modal
        open={questModalOpen}
        onClose={() => setQuestModalOpen(false)}
        title={editingQuest ? 'Ubah Quest' : 'Buat Quest Baru'}
      >
        <form onSubmit={handleSaveQuest} className="space-y-3">
          <Input
            label="Nama Quest"
            required
            value={questName}
            onChange={(e) => setQuestName(e.target.value)}
            placeholder="Contoh: Pejuang Tugas Mingguan"
          />
          <Textarea
            label="Deskripsi"
            rows={2}
            value={questDesc}
            onChange={(e) => setQuestDesc(e.target.value)}
            placeholder="Instruksi singkat quest untuk siswa"
          />
          <Select
            label="Tipe Kriteria Quest"
            value={questType}
            onChange={(e) => setQuestType(e.target.value as GamificationCriterionType)}
          >
            {Object.entries(CRITERION_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Target"
              type="number"
              min={1}
              required
              value={questCount}
              onChange={(e) => setQuestCount(e.target.value)}
            />
            <Select
              label="Periode"
              value={questPeriod}
              onChange={(e) => setQuestPeriod(e.target.value)}
            >
              <option value="week">Mingguan</option>
              <option value="month">Bulanan</option>
              <option value="semester">Semester</option>
            </Select>
            <Input
              label="Reward Poin"
              type="number"
              min={0}
              required
              value={questPoints}
              onChange={(e) => setQuestPoints(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setQuestModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={savingQuest}>
              Simpan Quest
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteBadgeTarget)}
        onClose={() => setDeleteBadgeTarget(null)}
        onConfirm={handleDeleteBadge}
        title="Hapus Badge?"
        message={`Apakah Anda yakin ingin menghapus badge "${deleteBadgeTarget?.name}"?`}
        confirmText="Ya, Hapus"
      />

      <ConfirmDialog
        open={Boolean(deleteQuestTarget)}
        onClose={() => setDeleteQuestTarget(null)}
        onConfirm={handleDeleteQuest}
        title="Hapus Quest?"
        message={`Apakah Anda yakin ingin menghapus quest "${deleteQuestTarget?.name}"?`}
        confirmText="Ya, Hapus"
      />
    </DashboardLayout>
  );
}
