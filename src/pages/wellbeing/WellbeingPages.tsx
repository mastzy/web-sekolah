import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Eye,
  EyeOff,
  Flame,
  HeartPulse,
  Lock,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smile,
  Sparkles,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { SvgLineChart } from '../../components/charts/SvgCharts';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Input,
  KpiCard,
  PageBody,
  Select,
  Switch,
  Table,
  Textarea,
} from '../../components/ui';
import { useEduCore } from '../../context/EduCoreContext';
import { formatDateWIB, getErrorMessage } from '../../lib/datetime';
import type {
  WellbeingAnomalyAlert,
  WellbeingCheckin,
  WellbeingClassAggregate,
  WellbeingDailyPoint,
} from '../../types/educore';

const MOOD_OPTIONS = [
  { value: 1, emoji: '😞', label: 'Berat' },
  { value: 2, emoji: '😕', label: 'Kurang' },
  { value: 3, emoji: '😐', label: 'Biasa' },
  { value: 4, emoji: '🙂', label: 'Baik' },
  { value: 5, emoji: '😄', label: 'Hebat' },
] as const;

const STRESS_LABELS: Record<number, string> = {
  1: '1 · Sangat Rileks',
  2: '2 · Ringan',
  3: '3 · Sedang',
  4: '4 · Tinggi',
  5: '5 · Sangat Tertekan',
};

interface MyWellbeingPayload {
  studentId: string;
  today: string;
  todayCheckin: WellbeingCheckin | null;
  streak: number;
  avg30d: {
    count: number;
    avgMood: number;
    avgStress: number;
    avgSleepHours: number;
  };
  checkins: WellbeingCheckin[];
}

export function SiswaWellbeingPage() {
  const { session, getAuthHeaders, notify } = useEduCore();
  const [data, setData] = useState<MyWellbeingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [mood, setMood] = useState<number>(4);
  const [stress, setStress] = useState<number>(2);
  const [sleepHours, setSleepHours] = useState<string>('7.5');
  const [notes, setNotes] = useState<string>('');
  const [shareWithBk, setShareWithBk] = useState<boolean>(false);
  const [consentAccepted, setConsentAccepted] = useState<boolean>(false);
  const [consentCheckedAt, setConsentCheckedAt] = useState<string | null>(null);
  const [consentLoading, setConsentLoading] = useState<boolean>(false);

  const loadMyWellbeing = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const [res, consentRes] = await Promise.all([
        fetch('/api/wellbeing/my', { headers: getAuthHeaders() }),
        fetch('/api/consents', { headers: getAuthHeaders() }),
      ]);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat wellbeing tracker.');
      const payload = json.data as MyWellbeingPayload;
      setData(payload);
      if (payload.todayCheckin) {
        setMood(payload.todayCheckin.mood);
        setStress(payload.todayCheckin.stress);
        setSleepHours(String(payload.todayCheckin.sleep_hours));
        setNotes(payload.todayCheckin.notes || '');
        setShareWithBk(!payload.todayCheckin.is_private);
      } else {
        setShareWithBk(false);
      }

      if (consentRes.ok) {
        const cJson = await consentRes.json();
        const items = (cJson?.data?.items || []) as Array<{
          consent_type: string;
          consented: boolean;
          consented_at?: string;
        }>;
        const wb = items.find((c) => c.consent_type === 'wellbeing_tracker');
        setConsentAccepted(Boolean(wb?.consented));
        setConsentCheckedAt(wb?.consented_at || null);
      }
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal memuat wellbeing Anda.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [session, getAuthHeaders, notify]);

  const handleToggleConsent = async (nextAccepted: boolean) => {
    setConsentLoading(true);
    try {
      const res = await fetch('/api/consents', {
        method: 'POST',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consent_type: 'wellbeing_tracker',
          consented: nextAccepted,
          policy_version: '2026-12-10',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memperbarui persetujuan privasi.');
      setConsentAccepted(Boolean(json.data?.consented));
      setConsentCheckedAt(json.data?.consented_at || null);
      notify(
        nextAccepted
          ? 'Persetujuan privasi Wellbeing Tracker aktif.'
          : 'Persetujuan Wellbeing Tracker dicabut.',
        nextAccepted ? 'success' : 'info'
      );
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal menyimpan persetujuan.'), 'error');
    } finally {
      setConsentLoading(false);
    }
  };

  useEffect(() => {
    void loadMyWellbeing();
  }, [loadMyWellbeing]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const parsedSleep = Number(sleepHours);
      if (!Number.isFinite(parsedSleep) || parsedSleep < 0 || parsedSleep > 24) {
        throw new Error('Durasi tidur harus di antara 0 sampai 24 jam.');
      }
      const res = await fetch('/api/wellbeing/checkin', {
        method: 'POST',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mood,
          stress,
          sleep_hours: parsedSleep,
          notes: notes.trim() || null,
          is_private: !shareWithBk,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan check-in.');
      notify(
        shareWithBk
          ? 'Check-in tersimpan dan dibagikan ke Guru BK.'
          : 'Check-in pribadi tersimpan aman.',
        'success'
      );
      await loadMyWellbeing();
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal menyimpan check-in wellbeing.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleShare = async (item: WellbeingCheckin) => {
    try {
      const res = await fetch(`/api/wellbeing/checkin/${item.id}/share`, {
        method: 'PATCH',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_private: !item.is_private }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengubah privasi.');
      notify(
        item.is_private
          ? 'Catatan sekarang dibagikan kepada Guru BK.'
          : 'Catatan dikembalikan menjadi Pribadi.',
        'success'
      );
      await loadMyWellbeing();
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal mengubah pengaturan privasi.'), 'error');
    }
  };

  const chartPoints = [...(data?.checkins || [])]
    .slice(0, 30)
    .reverse()
    .map((c) => ({
      label: c.checkin_date.slice(5),
      value: c.mood,
      secondaryValue: c.stress,
    }));

  return (
    <DashboardLayout
      title="Wellbeing Tracker Pribadi"
      subtitle="Refleksi harian mood, tingkat stres, dan kualitas tidur untuk menjaga keseimbangan belajar Anda."
      actions={
        <Button
          variant="outline"
          size="sm"
          loading={loading}
          onClick={() => void loadMyWellbeing()}
          iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
        >
          Segarkan
        </Button>
      }
    >
      <PageBody>
        <Alert variant="info" title="Privasi 100% Terjamin">
          Setiap check-in bersifat <strong>PRIBADI</strong> secara default. Catatan harian Anda tidak
          pernah dibagikan secara otomatis dan hanya dapat dibaca Guru BK jika Anda mengaktifkan opsi{' '}
          <em>&quot;Bagikan ke Guru BK&quot;</em> secara eksplisit.
        </Alert>

        <Card>
          <CardBody className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2">
                <ShieldCheck
                  className={`h-4 w-4 ${
                    consentAccepted ? 'text-success-600 dark:text-success-400' : 'text-warning-600 dark:text-warning-400'
                  }`}
                />
                <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  Persetujuan Privasi Wellbeing Tracker
                </span>
                <Badge variant={consentAccepted ? 'success' : 'warning'}>
                  {consentAccepted ? 'Disetujui' : 'Perlu Persetujuan'}
                </Badge>
              </div>
              <p className="text-xs text-neutral-600 dark:text-neutral-300">
                Saya memahami bahwa data check-in mood, stres, dan jam tidur disimpan secara privat dan
                hanya digunakan untuk refleksi pribadi serta agregat anonim sekolah, sesuai{' '}
                <Link to="/privasi" className="text-primary-600 dark:text-primary-400 underline">
                  Kebijakan Privasi SakuSekolah
                </Link>
                .
                {consentCheckedAt ? ` (Tercatat: ${formatDateWIB(consentCheckedAt.slice(0, 10))})` : ''}
              </p>
            </div>
            <Button
              size="sm"
              variant={consentAccepted ? 'outline' : 'primary'}
              loading={consentLoading}
              onClick={() => void handleToggleConsent(!consentAccepted)}
            >
              {consentAccepted ? 'Cabut Persetujuan' : 'Setujui & Aktifkan Check-In'}
            </Button>
          </CardBody>
        </Card>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Streak Check-In"
            value={`${data?.streak ?? 0} Hari`}
            subtext="Konsistensi refleksi berturut-turut"
            icon={Flame}
            tone="warning"
          />
          <KpiCard
            label="Rata-Rata Mood (30h)"
            value={data?.avg30d.count ? `${data.avg30d.avgMood} / 5` : '-'}
            subtext={`Dari ${data?.avg30d.count ?? 0} check-in`}
            icon={Smile}
            tone="success"
          />
          <KpiCard
            label="Rata-Rata Stres (30h)"
            value={data?.avg30d.count ? `${data.avg30d.avgStress} / 5` : '-'}
            subtext="Semakin rendah semakin rileks"
            icon={Activity}
            tone="info"
          />
          <KpiCard
            label="Rata-Rata Tidur (30h)"
            value={data?.avg30d.count ? `${data.avg30d.avgSleepHours} jam` : '-'}
            subtext="Target ideal pelajar: 7–8 jam"
            icon={Moon}
            tone="primary"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Daily Check-in Form */}
          <Card className="lg:col-span-5">
            <CardHeader
              title={
                data?.todayCheckin
                  ? `Perbarui Check-In Hari Ini (${data.today})`
                  : `Check-In Harian (${data?.today || 'Hari Ini'})`
              }
              description="Luangkan 30 detik untuk mencatat kondisi emosional dan istirahat Anda hari ini."
            />
            <CardBody>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Bagaimana perasaan (Mood) Anda hari ini?
                  </label>
                  <div className="grid grid-cols-5 gap-2">
                    {MOOD_OPTIONS.map((opt) => {
                      const active = mood === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setMood(opt.value)}
                          className={`flex flex-col items-center justify-center rounded-xl border py-2.5 px-1 transition-all ${
                            active
                              ? 'border-primary-600 bg-primary-50 dark:bg-primary-950/40 ring-2 ring-primary-500/30'
                              : 'border-border-subtle bg-surface-card hover:bg-surface-muted'
                          }`}
                        >
                          <span className="text-xl leading-none">{opt.emoji}</span>
                          <span className="mt-1 text-[10px] font-medium text-neutral-700 dark:text-neutral-300">
                            {opt.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label
                      htmlFor="stress-range"
                      className="font-medium text-neutral-700 dark:text-neutral-300"
                    >
                      Tingkat Stres Hari Ini
                    </label>
                    <span className="font-mono text-neutral-600 dark:text-neutral-300">
                      {STRESS_LABELS[stress]}
                    </span>
                  </div>
                  <input
                    id="stress-range"
                    type="range"
                    min={1}
                    max={5}
                    step={1}
                    value={stress}
                    onChange={(e) => setStress(Number(e.target.value))}
                    className="w-full accent-primary-600 cursor-pointer"
                  />
                </div>

                <Input
                  label="Durasi Tidur Semalam (Jam)"
                  type="number"
                  step="0.5"
                  min="0"
                  max="24"
                  required
                  value={sleepHours}
                  onChange={(e) => setSleepHours(e.target.value)}
                />

                <Textarea
                  label="Catatan Refleksi Pribadi (Opsional)"
                  rows={3}
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Tuliskan hal yang memengaruhi mood, pelajaran, atau kebutuhan dukungan Anda..."
                />

                <div className="rounded-xl border border-border-subtle bg-surface-subtle p-3 space-y-2">
                  <Switch
                    checked={shareWithBk}
                    onChange={setShareWithBk}
                    label="Bagikan check-in hari ini ke Guru BK (Opsional)"
                  />
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {shareWithBk
                      ? 'Guru BK dapat membaca check-in ini untuk membantu pendampingan konseling.'
                      : 'Tersimpan privat hanya untuk Anda. Admin & Kepala Sekolah tidak pernah melihat catatan pribadi.'}
                  </p>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  loading={saving}
                  disabled={!consentAccepted}
                >
                  {!consentAccepted
                    ? 'Setujui Privasi di Atas Terlebih Dahulu'
                    : data?.todayCheckin
                      ? 'Perbarui Check-In Hari Ini'
                      : 'Simpan Check-In Harian'}
                </Button>
              </form>
            </CardBody>
          </Card>

          {/* 30-day Trend Chart */}
          <Card className="lg:col-span-7">
            <CardHeader
              title="Tren Mood & Stres (30 Hari Terakhir)"
              description="Skala 1–5 membantu Anda melihat pola kenyamanan belajar dari waktu ke waktu."
            />
            <CardBody>
              <SvgLineChart
                data={chartPoints}
                primaryLabel="Mood (1-5)"
                secondaryLabel="Stres (1-5)"
                primaryColor="var(--color-success-600, #16a34a)"
                secondaryColor="var(--color-warning-500, #f59e0b)"
                height={240}
              />
            </CardBody>
          </Card>
        </div>

        {/* History */}
        <Card>
          <CardHeader
            title="Riwayat Check-In Saya"
            description="Anda dapat mengubah status privasi masing-masing catatan kapan saja."
          />
          <CardBody className="p-0">
            <Table
              rowKey={(r) => r.id}
              rows={data?.checkins || []}
              emptyTitle="Belum ada riwayat check-in"
              emptyDescription="Isi check-in pertama Anda pada formulir di atas."
              columns={[
                {
                  key: 'date',
                  header: 'Tanggal',
                  render: (r) => (
                    <span className="text-xs font-mono text-neutral-700 dark:text-neutral-200">
                      {formatDateWIB(r.checkin_date)}
                    </span>
                  ),
                },
                {
                  key: 'mood',
                  header: 'Mood',
                  render: (r) => {
                    const opt = MOOD_OPTIONS.find((m) => m.value === r.mood);
                    return (
                      <span className="text-xs font-medium">
                        {opt?.emoji} {r.mood}/5
                      </span>
                    );
                  },
                },
                {
                  key: 'stress',
                  header: 'Stres',
                  render: (r) => (
                    <Badge variant={r.stress >= 4 ? 'danger' : r.stress === 3 ? 'warning' : 'success'}>
                      {r.stress}/5
                    </Badge>
                  ),
                },
                {
                  key: 'sleep',
                  header: 'Tidur',
                  render: (r) => <span className="text-xs font-mono">{r.sleep_hours} jam</span>,
                },
                {
                  key: 'notes',
                  header: 'Catatan',
                  render: (r) => (
                    <span className="text-xs text-neutral-600 dark:text-neutral-300">
                      {r.notes || '-'}
                    </span>
                  ),
                },
                {
                  key: 'privacy',
                  header: 'Privasi',
                  align: 'right',
                  render: (r) => (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void handleToggleShare(r)}
                      iconLeft={
                        r.is_private ? (
                          <Lock className="h-3 w-3" />
                        ) : (
                          <Eye className="h-3 w-3 text-primary-600 dark:text-primary-400" />
                        )
                      }
                    >
                      {r.is_private ? 'Pribadi' : 'Dibagikan ke BK'}
                    </Button>
                  ),
                },
              ]}
            />
          </CardBody>
        </Card>
      </PageBody>
    </DashboardLayout>
  );
}

interface BkWellbeingPayload {
  days: number;
  filterClassId: string;
  classes: Array<{ id: string; name: string }>;
  overall: {
    totalCheckins: number;
    avgMood: number;
    avgStress: number;
    avgSleepHours: number;
    sharedCount: number;
  };
  classAggregates: WellbeingClassAggregate[];
  dailyTrend: WellbeingDailyPoint[];
  anomalies: WellbeingAnomalyAlert[];
  sharedCheckins: Array<{
    id: string;
    checkin_date: string;
    mood: number;
    stress: number;
    sleep_hours: number;
    notes: string | null;
    student_name: string;
    class_id: string;
    class_name: string;
  }>;
}

export function BkWellbeingPage() {
  const { session, getAuthHeaders, notify } = useEduCore();
  const [days, setDays] = useState<string>('30');
  const [classId, setClassId] = useState<string>('all');
  const [data, setData] = useState<BkWellbeingPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiInsight, setAiInsight] = useState<{
    insight: string;
    ai_fallback_used: boolean;
    remainingDailyQuota: number;
  } | null>(null);

  const loadBkData = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ days, class_id: classId });
      const res = await fetch(`/api/wellbeing/bk?${qs.toString()}`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat pemantauan wellbeing BK.');
      setData(json.data as BkWellbeingPayload);
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal memuat dashboard wellbeing BK.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [session, days, classId, getAuthHeaders, notify]);

  useEffect(() => {
    void loadBkData();
  }, [loadBkData]);

  const handleGenerateInsight = async () => {
    setAiLoading(true);
    try {
      const res = await fetch('/api/wellbeing/bk/ai-insight', {
        method: 'POST',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ days: Number(days) }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyusun insight wellbeing.');
      setAiInsight(json.data);
      notify('Rekomendasi intervensi BK berhasil disusun dari data agregat anonim.', 'success');
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal menghasilkan insight wellbeing.'), 'error');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <DashboardLayout
      title="Pemantauan Wellbeing Siswa (BK)"
      subtitle="Agregat per kelas, deteksi dini proaktif non-AI, serta catatan check-in yang secara sadar dibagikan siswa kepada Guru BK."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Select value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="7">7 Hari Terakhir</option>
            <option value="30">30 Hari Terakhir</option>
            <option value="60">60 Hari Terakhir</option>
          </Select>
          <Select value={classId} onChange={(e) => setClassId(e.target.value)}>
            <option value="all">Semua Kelas</option>
            {(data?.classes || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Button
            variant="primary"
            size="sm"
            loading={aiLoading}
            onClick={() => void handleGenerateInsight()}
            iconLeft={<Sparkles className="h-3.5 w-3.5" />}
          >
            Generate Insight Wellbeing
          </Button>
          <Button
            variant="outline"
            size="sm"
            loading={loading}
            onClick={() => void loadBkData()}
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
            label="Total Check-In Agregat"
            value={data?.overall.totalCheckins ?? 0}
            subtext={`${data?.overall.sharedCount ?? 0} dibagikan sukarela ke BK`}
            icon={HeartPulse}
            tone="primary"
          />
          <KpiCard
            label="Rata-Rata Mood"
            value={data?.overall.totalCheckins ? `${data.overall.avgMood} / 5` : '-'}
            subtext="Agregat tanpa identitas pribadi"
            icon={Smile}
            tone="success"
          />
          <KpiCard
            label="Rata-Rata Stres"
            value={data?.overall.totalCheckins ? `${data.overall.avgStress} / 5` : '-'}
            subtext="Ambang waspada >= 3.8"
            icon={Activity}
            tone={(data?.overall.avgStress ?? 0) >= 3.8 ? 'danger' : 'info'}
          />
          <KpiCard
            label="Kelas Perlu Atensi"
            value={data?.anomalies.length ?? 0}
            subtext="Deteksi rule-based 7 hari terakhir"
            icon={AlertTriangle}
            tone={(data?.anomalies.length ?? 0) > 0 ? 'warning' : 'success'}
          />
        </div>

        {/* Optional AI Aggregate Insight Card */}
        {aiInsight && (
          <Alert
            variant="info"
            title={`Insight Intervensi BK (${aiInsight.ai_fallback_used ? 'Rule-Based Fallback' : 'Gemini AI Agregat Anonim'})`}
          >
            <p className="text-xs leading-relaxed">{aiInsight.insight}</p>
            <p className="mt-1 text-[11px] font-mono opacity-80">
              Sisa kuota harian Anda: {aiInsight.remainingDailyQuota}/10 permintaan
            </p>
          </Alert>
        )}

        {/* Rule-Based Anomaly Alerts */}
        {data && data.anomalies.length > 0 && (
          <Card>
            <CardHeader
              title="Peringatan Dini Proaktif (Rule-Based)"
              description="Terdeteksi otomatis dari tren penurunan mood atau lonjakan stres agregat per kelas tanpa membocorkan check-in privat."
            />
            <CardBody className="space-y-3">
              {data.anomalies.map((anom) => (
                <Alert
                  key={anom.class_id}
                  variant={anom.severity === 'high' ? 'danger' : 'warning'}
                  title={anom.title}
                >
                  <p>{anom.detail}</p>
                  <p className="mt-1 font-medium">Rekomendasi: {anom.recommendation}</p>
                </Alert>
              ))}
            </CardBody>
          </Card>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Trend Chart */}
          <Card className="lg:col-span-6">
            <CardHeader
              title="Tren Wellbeing Harian (Agregat)"
              description="Rata-rata mood dan tingkat stres seluruh check-in pada periode terpilih."
            />
            <CardBody>
              <SvgLineChart
                data={(data?.dailyTrend || []).map((d) => ({
                  label: d.label,
                  value: d.avg_mood,
                  secondaryValue: d.avg_stress,
                }))}
                primaryLabel="Mood (1-5)"
                secondaryLabel="Stres (1-5)"
                primaryColor="var(--color-success-600, #16a34a)"
                secondaryColor="var(--color-danger-500, #ef4444)"
                height={220}
              />
            </CardBody>
          </Card>

          {/* Per-class Anonymous Aggregates */}
          <Card className="lg:col-span-6">
            <CardHeader
              title="Ringkasan Agregat per Kelas (Anonim)"
              description="Data privat tetap terenkapsulasi di tingkat kelas."
            />
            <CardBody className="p-0">
              <Table
                rowKey={(c) => c.class_id}
                rows={data?.classAggregates || []}
                emptyTitle="Belum ada check-in kelas"
                emptyDescription="Statistik per kelas akan muncul setelah siswa mengisi check-in."
                columns={[
                  {
                    key: 'cls',
                    header: 'Kelas',
                    render: (c) => <span className="text-xs font-semibold">{c.class_name}</span>,
                  },
                  {
                    key: 'cnt',
                    header: 'Check-In',
                    align: 'right',
                    render: (c) => <span className="text-xs font-mono">{c.checkin_count}</span>,
                  },
                  {
                    key: 'mood',
                    header: 'Mood',
                    align: 'right',
                    render: (c) => (
                      <Badge variant={c.avg_mood <= 2.7 ? 'danger' : c.avg_mood >= 4 ? 'success' : 'warning'}>
                        {c.avg_mood}/5
                      </Badge>
                    ),
                  },
                  {
                    key: 'stress',
                    header: 'Stres',
                    align: 'right',
                    render: (c) => (
                      <Badge variant={c.avg_stress >= 3.8 ? 'danger' : 'neutral'}>
                        {c.avg_stress}/5
                      </Badge>
                    ),
                  },
                  {
                    key: 'sleep',
                    header: 'Tidur',
                    align: 'right',
                    render: (c) => (
                      <span className="text-xs font-mono">{c.avg_sleep_hours} j</span>
                    ),
                  },
                ]}
              />
            </CardBody>
          </Card>
        </div>

        {/* Shared Check-ins (Explicit Opt-in ONLY) */}
        <Card>
          <CardHeader
            title="Check-In yang Dibagikan Siswa ke Guru BK"
            description="Hanya menampilkan check-in dengan status is_private = false yang secara sadar dibagikan oleh siswa."
          />
          <CardBody className="p-0">
            <Table
              rowKey={(r) => r.id}
              rows={data?.sharedCheckins || []}
              emptyTitle="Belum ada catatan yang dibagikan"
              emptyDescription="Check-in pribadi siswa tidak ditampilkan di sini demi menjaga privasi."
              columns={[
                {
                  key: 'student',
                  header: 'Siswa',
                  render: (r) => (
                    <div>
                      <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                        {r.student_name}
                      </p>
                      <p className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                        {r.class_name} · {formatDateWIB(r.checkin_date)}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'metrics',
                  header: 'Kondisi',
                  render: (r) => (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="info">Mood {r.mood}/5</Badge>
                      <Badge variant={r.stress >= 4 ? 'danger' : 'warning'}>
                        Stres {r.stress}/5
                      </Badge>
                      <Badge variant="neutral">{r.sleep_hours} jam</Badge>
                    </div>
                  ),
                },
                {
                  key: 'notes',
                  header: 'Catatan Siswa',
                  render: (r) => (
                    <span className="text-xs text-neutral-700 dark:text-neutral-200">
                      {r.notes || '(Tanpa catatan tambahan)'}
                    </span>
                  ),
                },
              ]}
            />
          </CardBody>
        </Card>
      </PageBody>
    </DashboardLayout>
  );
}

interface ExecutiveWellbeingPayload {
  days: number;
  overall: {
    totalCheckins: number;
    avgMood: number;
    avgStress: number;
    avgSleepHours: number;
    sharedCount: number;
  };
  classAggregates: WellbeingClassAggregate[];
  dailyTrend: WellbeingDailyPoint[];
  anomalyCount: number;
  anomalies: WellbeingAnomalyAlert[];
}

export function KepsekWellbeingSummaryCard() {
  const { session, getAuthHeaders } = useEduCore();
  const [data, setData] = useState<ExecutiveWellbeingPayload | null>(null);

  useEffect(() => {
    if (!session) return;
    let active = true;
    fetch('/api/wellbeing/executive?days=30', { headers: getAuthHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (active && json?.data) {
          setData(json.data as ExecutiveWellbeingPayload);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session, getAuthHeaders]);

  if (!data) return null;

  return (
    <Card className="mb-6">
      <CardHeader
        title="Indeks Wellbeing Siswa Sekolah (Agregat 30 Hari)"
        description="Metrik anonim tanpa identitas individu atau catatan pribadi siswa."
        action={
          <Link
            to="/dashboard/kepsek/wellbeing"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline"
          >
            <span>Lihat Detail Agregat</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />
      <CardBody>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="rounded-xl border border-border-subtle bg-surface-subtle p-3">
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Rata-Rata Mood</p>
            <p className="mt-1 text-lg font-bold font-mono tabular-nums text-success-600 dark:text-success-400">
              {data.overall.totalCheckins ? `${data.overall.avgMood} / 5` : '-'}
            </p>
          </div>
          <div className="rounded-xl border border-border-subtle bg-surface-subtle p-3">
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Rata-Rata Stres</p>
            <p className="mt-1 text-lg font-bold font-mono tabular-nums text-warning-600 dark:text-warning-400">
              {data.overall.totalCheckins ? `${data.overall.avgStress} / 5` : '-'}
            </p>
          </div>
          <div className="rounded-xl border border-border-subtle bg-surface-subtle p-3">
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Rata-Rata Tidur</p>
            <p className="mt-1 text-lg font-bold font-mono tabular-nums text-primary-600 dark:text-primary-400">
              {data.overall.totalCheckins ? `${data.overall.avgSleepHours} jam` : '-'}
            </p>
          </div>
          <div className="rounded-xl border border-border-subtle bg-surface-subtle p-3">
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Kelas Perlu Atensi BK</p>
            <p className="mt-1 text-lg font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100">
              {data.anomalyCount} kelas
            </p>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}

export function KepsekWellbeingPage() {
  const { session, getAuthHeaders, notify } = useEduCore();
  const [days, setDays] = useState<string>('30');
  const [data, setData] = useState<ExecutiveWellbeingPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const loadExecutive = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/wellbeing/executive?days=${encodeURIComponent(days)}`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat ringkasan wellbeing sekolah.');
      setData(json.data as ExecutiveWellbeingPayload);
    } catch (err) {
      notify(getErrorMessage(err, 'Gagal memuat indeks wellbeing eksekutif.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [session, days, getAuthHeaders, notify]);

  useEffect(() => {
    void loadExecutive();
  }, [loadExecutive]);

  return (
    <DashboardLayout
      title="Indeks Wellbeing Sekolah (Agregat)"
      subtitle="Pemantauan kesejahteraan belajar tingkat sekolah secara anonim untuk dukungan kebijakan tanpa mengakses catatan pribadi siswa."
      actions={
        <div className="flex items-center gap-2">
          <Select value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="7">7 Hari Terakhir</option>
            <option value="30">30 Hari Terakhir</option>
            <option value="60">60 Hari Terakhir</option>
          </Select>
          <Button
            variant="outline"
            size="sm"
            loading={loading}
            onClick={() => void loadExecutive()}
            iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Segarkan
          </Button>
        </div>
      }
    >
      <PageBody>
        <Alert variant="success" title="Kepatuhan Privasi Data Siswa">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 inline" />
            <span>
              Endpoint ini hanya mengembalikan metrik agregat. Identitas siswa maupun catatan pribadi
              tidak pernah diekspos ke Kepala Sekolah atau Super Admin.
            </span>
          </span>
        </Alert>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Partisipasi Check-In"
            value={data?.overall.totalCheckins ?? 0}
            subtext={`Rentang ${days} hari terakhir`}
            icon={HeartPulse}
            tone="primary"
          />
          <KpiCard
            label="Rata-Rata Mood Sekolah"
            value={data?.overall.totalCheckins ? `${data.overall.avgMood} / 5` : '-'}
            subtext="Skala kesejahteraan emosional"
            icon={Smile}
            tone="success"
          />
          <KpiCard
            label="Rata-Rata Stres Sekolah"
            value={data?.overall.totalCheckins ? `${data.overall.avgStress} / 5` : '-'}
            subtext="Indeks tekanan belajar"
            icon={Activity}
            tone={(data?.overall.avgStress ?? 0) >= 3.8 ? 'danger' : 'info'}
          />
          <KpiCard
            label="Rata-Rata Jam Tidur"
            value={data?.overall.totalCheckins ? `${data.overall.avgSleepHours} jam` : '-'}
            subtext={`${data?.anomalyCount ?? 0} kelas terindikasi butuh pendampingan BK`}
            icon={EyeOff}
            tone="warning"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-6">
            <CardHeader
              title="Tren Indeks Wellbeing Sekolah"
              description="Pergerakan rata-rata mood dan stres harian sekolah."
            />
            <CardBody>
              <SvgLineChart
                data={(data?.dailyTrend || []).map((d) => ({
                  label: d.label,
                  value: d.avg_mood,
                  secondaryValue: d.avg_stress,
                }))}
                primaryLabel="Mood (1-5)"
                secondaryLabel="Stres (1-5)"
                primaryColor="var(--color-success-600, #16a34a)"
                secondaryColor="var(--color-warning-500, #f59e0b)"
                height={230}
              />
            </CardBody>
          </Card>

          <Card className="lg:col-span-6">
            <CardHeader
              title="Perbandingan Agregat per Kelas"
              description="Statistik kolektif untuk koordinasi program konseling klasikal bersama Guru BK."
            />
            <CardBody className="p-0">
              <Table
                rowKey={(c) => c.class_id}
                rows={data?.classAggregates || []}
                emptyTitle="Belum ada data agregat"
                emptyDescription="Data akan muncul setelah siswa mengisi check-in."
                columns={[
                  {
                    key: 'cls',
                    header: 'Kelas',
                    render: (c) => <span className="text-xs font-semibold">{c.class_name}</span>,
                  },
                  {
                    key: 'cnt',
                    header: 'Total',
                    align: 'right',
                    render: (c) => <span className="text-xs font-mono">{c.checkin_count}</span>,
                  },
                  {
                    key: 'mood',
                    header: 'Mood',
                    align: 'right',
                    render: (c) => <Badge variant="success">{c.avg_mood}/5</Badge>,
                  },
                  {
                    key: 'stress',
                    header: 'Stres',
                    align: 'right',
                    render: (c) => (
                      <Badge variant={c.avg_stress >= 3.8 ? 'danger' : 'neutral'}>
                        {c.avg_stress}/5
                      </Badge>
                    ),
                  },
                ]}
              />
            </CardBody>
          </Card>
        </div>
      </PageBody>
    </DashboardLayout>
  );
}
