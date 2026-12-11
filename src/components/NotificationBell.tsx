import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  Bell,
  BookOpen,
  FileCheck2,
  RefreshCw,
  Sparkles,
  Ticket,
  Wallet,
} from 'lucide-react';
import { useEduCore } from '../context/EduCoreContext';

interface DerivedNotification {
  id: string;
  title: string;
  detail: string;
  to: string;
  urgent?: boolean;
  icon: 'wallet' | 'ticket' | 'cbt' | 'grade' | 'alert' | 'sparkle' | 'assignment';
}

export function NotificationBell() {
  const {
    session,
    students,
    profiles,
    invoices,
    tickets,
    ticketReplies,
    cbtExams,
    cbtAttempts,
    gradeEntries,
    briefings,
    assignments,
    assignmentSubmissions,
    attendances,
    refreshLiveData,
    getAuthHeaders,
    dataLoading,
  } = useEduCore();

  const [open, setOpen] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(() => new Date());
  const [earnedBadgeNotifs, setEarnedBadgeNotifs] = useState<
    Array<{ id: string; badgeName: string; points: number }>
  >([]);
  const [riskNotifs, setRiskNotifs] = useState<
    Array<{ id: string; studentName: string; riskType: string; severity: string }>
  >([]);
  const [certExpiryNotifs, setCertExpiryNotifs] = useState<
    Array<{
      id: string;
      name: string;
      teacherName: string;
      isExpired: boolean;
      daysLeft: number | null;
    }>
  >([]);
  const [webhookAlert, setWebhookAlert] = useState<{
    total: number;
    failed: number;
    successRatePct: number;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close popover on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Optional 60s background refresh on live mode
  useEffect(() => {
    if (!session || session.isDemo) return;
    const timer = window.setInterval(() => {
      void refreshLiveData().then(() => setLastRefreshed(new Date()));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [session, refreshLiveData]);

  useEffect(() => {
    if (!session || session.role !== 'super_admin') {
      setWebhookAlert(null);
      return;
    }
    let active = true;
    fetch('/api/admin/webhooks', { headers: getAuthHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !json?.data) return;
        if (json.data.lowSuccessAlert && json.data.stats24h) {
          setWebhookAlert(json.data.stats24h);
        } else {
          setWebhookAlert(null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session, getAuthHeaders]);

  useEffect(() => {
    if (!session || session.role !== 'siswa') {
      setEarnedBadgeNotifs([]);
      return;
    }
    let active = true;
    fetch('/api/gamification/summary', { headers: getAuthHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !json?.data) return;
        const myId = json.data.myStudentId as string | null;
        const badges = (json.data.badges || []) as Array<{
          id: string;
          name: string;
          points: number;
        }>;
        const studentBadges = (json.data.studentBadges || []) as Array<{
          id: string;
          student_id: string;
          badge_id: string;
        }>;
        const badgeById = new Map(badges.map((b) => [b.id, b]));
        const seenBadgeIds = new Set<string>();
        const list: Array<{ id: string; badgeName: string; points: number }> = [];
        for (const sb of studentBadges) {
          if (myId && sb.student_id !== myId) continue;
          if (seenBadgeIds.has(sb.badge_id)) continue;
          seenBadgeIds.add(sb.badge_id);
          const badge = badgeById.get(sb.badge_id);
          if (badge) {
            list.push({ id: sb.badge_id, badgeName: badge.name, points: badge.points });
          }
        }
        setEarnedBadgeNotifs(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session, getAuthHeaders]);

  useEffect(() => {
    if (!session || session.role !== 'guru_bk') {
      setRiskNotifs([]);
      return;
    }
    let active = true;
    fetch('/api/risk-alerts?status=open&severity=high', { headers: getAuthHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !json?.data?.items) return;
        const rows = (json.data.items as Array<{
          id: string;
          student_name?: string;
          risk_type: string;
          severity: string;
        }>).slice(0, 5);
        setRiskNotifs(
          rows.map((r) => ({
            id: r.id,
            studentName: r.student_name || 'Siswa',
            riskType: r.risk_type,
            severity: r.severity,
          }))
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session, getAuthHeaders]);

  useEffect(() => {
    if (
      !session ||
      (session.role !== 'super_admin' &&
        session.role !== 'guru' &&
        session.role !== 'guru_bk')
    ) {
      setCertExpiryNotifs([]);
      return;
    }
    let active = true;
    fetch('/api/certifications/overview', { headers: getAuthHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !json?.data?.certifications) return;
        const rows = (json.data.certifications as Array<{
          id: string;
          name: string;
          teacher_name?: string;
          effective_status: string;
          is_expiring_soon: boolean;
          days_until_expiry: number | null;
        }>)
          .filter((c) => c.effective_status === 'expired' || c.is_expiring_soon)
          .slice(0, 5);
        setCertExpiryNotifs(
          rows.map((c) => ({
            id: c.id,
            name: c.name,
            teacherName: c.teacher_name || 'Guru',
            isExpired: c.effective_status === 'expired',
            daysLeft: c.days_until_expiry,
          }))
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session, getAuthHeaders]);

  const notifications = useMemo<DerivedNotification[]>(() => {
    if (!session) return [];
    const items: DerivedNotification[] = [];

    if (session.role === 'super_admin') {
      if (webhookAlert) {
        items.push({
          id: 'webhook-low-success',
          title: `Success Rate Webhook Rendah (${webhookAlert.successRatePct}%)`,
          detail: `${webhookAlert.failed} dari ${webhookAlert.total} pengiriman 24 jam gagal.`,
          to: '/dashboard/admin/webhooks',
          urgent: true,
          icon: 'alert',
        });
      }
      for (const inv of invoices) {
        if (inv.status === 'pending_verification') {
          const stu = students.find((s) => s.id === inv.student_id);
          const prof = profiles.find((p) => p.id === stu?.profile_id);
          items.push({
            id: `inv-${inv.id}`,
            title: 'Verifikasi Bukti SPP',
            detail: `${prof?.full_name || 'Siswa'} · Periode ${inv.period_month}/${inv.period_year}`,
            to: `/dashboard/admin/keuangan/${inv.id}`,
            icon: 'wallet',
          });
        }
      }
      for (const t of tickets) {
        if (
          (t.ticket_type === 'sarpras' || t.ticket_type === 'peminjaman') &&
          (t.status === 'open' || t.status === 'in_progress')
        ) {
          items.push({
            id: `tkt-${t.id}`,
            title:
              t.urgency === 'darurat'
                ? 'Tiket Sarpras Darurat'
                : 'Tiket Sarpras / Peminjaman',
            detail: t.title,
            to: '/dashboard/admin/tiket-sarpras',
            urgent: t.urgency === 'darurat',
            icon: t.urgency === 'darurat' ? 'alert' : 'ticket',
          });
        }
      }
      for (const c of certExpiryNotifs) {
        items.push({
          id: `cert-${c.id}`,
          title: c.isExpired
            ? 'Sertifikasi Guru Kedaluwarsa'
            : `Sertifikasi Berakhir ${c.daysLeft ?? '<= 30'} Hari Lagi`,
          detail: `${c.teacherName} · ${c.name}`,
          to: '/dashboard/admin/certifications',
          urgent: c.isExpired,
          icon: 'alert',
        });
      }
    } else if (session.role === 'guru') {
      const myExams = cbtExams.filter((e) => e.created_by === session.id);
      const myExamIds = new Set(myExams.map((e) => e.id));

      for (const att of cbtAttempts) {
        if (!myExamIds.has(att.exam_id)) continue;
        if (att.is_terminated || !att.submitted_at) {
          const exam = myExams.find((e) => e.id === att.exam_id);
          items.push({
            id: `att-${att.id}`,
            title: att.is_terminated ? 'Ujian Terhenti (Tab Switch)' : 'Peserta Sedang Mengerjakan CBT',
            detail: exam?.title || 'Ujian CBT',
            to: `/dashboard/guru/cbt/${att.exam_id}/hasil`,
            urgent: att.is_terminated,
            icon: att.is_terminated ? 'alert' : 'cbt',
          });
        }
      }

      for (const exam of myExams) {
        if (!exam.is_published) {
          items.push({
            id: `draft-${exam.id}`,
            title: 'Draft CBT Belum Dipublikasi',
            detail: exam.title,
            to: '/dashboard/guru/cbt',
            icon: 'cbt',
          });
        }
      }

      for (const t of tickets) {
        if (t.submitted_by === session.id && !t.is_anonymous) {
          const replyCount = ticketReplies.filter(
            (r) => r.ticket_id === t.id && !r.is_internal
          ).length;
          if (replyCount > 0 || t.status !== 'open') {
            items.push({
              id: `mytkt-${t.id}`,
              title: `Tiket: ${t.status.replace('_', ' ')}`,
              detail: t.title,
              to: '/dashboard/guru/tiket',
              icon: 'ticket',
            });
          }
        }
      }
      for (const c of certExpiryNotifs) {
        items.push({
          id: `gcert-${c.id}`,
          title: c.isExpired
            ? 'Sertifikasi Anda Kedaluwarsa'
            : `Sertifikasi Berakhir ${c.daysLeft ?? '<= 30'} Hari Lagi`,
          detail: c.name,
          to: '/dashboard/guru/pd',
          urgent: c.isExpired,
          icon: 'alert',
        });
      }
    } else if (session.role === 'guru_bk') {
      for (const r of riskNotifs) {
        items.push({
          id: `risk-${r.id}`,
          title: `Risiko Tinggi Terdeteksi (${r.riskType})`,
          detail: `${r.studentName} · Segera tindak lanjuti di Predictive Risk Alerts.`,
          to: '/dashboard/bk/risk',
          urgent: true,
          icon: 'alert',
        });
      }
      for (const c of certExpiryNotifs) {
        items.push({
          id: `bkcert-${c.id}`,
          title: c.isExpired
            ? 'Sertifikasi Anda Kedaluwarsa'
            : `Sertifikasi Berakhir ${c.daysLeft ?? '<= 30'} Hari Lagi`,
          detail: c.name,
          to: '/dashboard/bk/pd',
          urgent: c.isExpired,
          icon: 'alert',
        });
      }
      const bkTickets = [...tickets]
        .filter(
          (t) =>
            t.ticket_type === 'konseling' &&
            (t.status === 'open' || t.status === 'in_progress')
        )
        .sort((a, b) => {
          const rank = { darurat: 0, penting: 1, normal: 2 };
          return rank[a.urgency] - rank[b.urgency];
        });
      for (const t of bkTickets) {
        items.push({
          id: `bk-${t.id}`,
          title: `Konseling [${t.urgency.toUpperCase()}]`,
          detail: t.title,
          to: '/dashboard/bk/tiket',
          urgent: t.urgency === 'darurat',
          icon: t.urgency === 'darurat' ? 'alert' : 'ticket',
        });
      }
    } else if (session.role === 'siswa') {
      const myStudent = students.find((s) => s.profile_id === session.id);
      if (myStudent) {
        const activeExams = cbtExams.filter(
          (e) => e.is_published && e.class_id === myStudent.class_id
        );
        for (const exam of activeExams) {
          const done = cbtAttempts.some(
            (a) =>
              a.exam_id === exam.id &&
              a.student_id === myStudent.id &&
              Boolean(a.submitted_at)
          );
          if (!done) {
            items.push({
              id: `cbt-${exam.id}`,
              title: 'Ujian CBT Tersedia',
              detail: `${exam.title} · ${exam.duration_minutes} menit`,
              to: '/dashboard/siswa/cbt',
              icon: 'cbt',
            });
          }
        }

        const myGradesCount = gradeEntries.filter(
          (g) => g.student_id === myStudent.id
        ).length;
        if (myGradesCount > 0) {
          items.push({
            id: `grades-${myStudent.id}`,
            title: 'Pembaruan Nilai Rapor',
            detail: `${myGradesCount} komponen nilai tersedia di Rapor Sementara.`,
            to: '/dashboard/siswa/rapor',
            icon: 'grade',
          });
        }

        const pendingAssignments = assignments.filter((asg) => {
          if (asg.class_id !== myStudent.class_id) return false;
          const submitted = assignmentSubmissions.some(
            (sub) =>
              sub.assignment_id === asg.id &&
              sub.student_id === myStudent.id &&
              sub.status === 'submitted'
          );
          return !submitted;
        });
        for (const asg of pendingAssignments) {
          const isOverdue = Boolean(
            asg.due_date && new Date(asg.due_date).getTime() < Date.now()
          );
          items.push({
            id: `asg-${asg.id}`,
            title: isOverdue
              ? 'Tugas Terlambat Belum Dikumpulkan'
              : 'Tugas Kelas Belum Dikumpulkan',
            detail: `${asg.subject} · ${asg.title}`,
            to: '/dashboard/siswa/materi',
            urgent: isOverdue,
            icon: isOverdue ? 'alert' : 'assignment',
          });
        }
      }

      for (const t of tickets) {
        if (t.submitted_by === session.id && !t.is_anonymous) {
          const replies = ticketReplies.filter(
            (r) => r.ticket_id === t.id && !r.is_internal
          );
          if (replies.length > 0 || t.status !== 'open') {
            items.push({
              id: `stkt-${t.id}`,
              title: `Pembaruan Tiket (${t.status.replace('_', ' ')})`,
              detail: t.title,
              to: '/dashboard/siswa/tiket',
              icon: 'ticket',
            });
          }
        }
      }

      for (const b of earnedBadgeNotifs) {
        items.push({
          id: `badge-${b.id}`,
          title: `Badge Diraih: ${b.badgeName}`,
          detail: `+${b.points} poin pencapaian telah ditambahkan ke profil Anda.`,
          to: '/dashboard/siswa/gamifikasi',
          icon: 'grade',
        });
      }
    } else if (session.role === 'wali_murid') {
      const children = students.filter((s) => s.guardian_id === session.id);
      const childIds = new Set(children.map((c) => c.id));
      for (const inv of invoices) {
        if (!childIds.has(inv.student_id)) continue;
        if (inv.status === 'unpaid' || inv.status === 'rejected') {
          const stu = children.find((c) => c.id === inv.student_id);
          const prof = profiles.find((p) => p.id === stu?.profile_id);
          items.push({
            id: `winv-${inv.id}`,
            title:
              inv.status === 'rejected'
                ? 'Bukti SPP Ditolak — Unggah Ulang'
                : 'Tagihan SPP Belum Dibayar',
            detail: `${prof?.full_name || 'Anak'} · Periode ${inv.period_month}/${inv.period_year}`,
            to: '/dashboard/wali/tagihan',
            urgent: inv.status === 'rejected',
            icon: 'wallet',
          });
        }
      }

      const childGradesCount = gradeEntries.filter((g) =>
        childIds.has(g.student_id)
      ).length;
      if (childGradesCount > 0) {
        items.push({
          id: `wgrade-${session.id}`,
          title: 'Rapor Nilai Anak Tersedia',
          detail: `${childGradesCount} catatan nilai tersedia untuk dipantau/dicetak.`,
          to: '/dashboard/wali/rapor',
          icon: 'grade',
        });
      }

      const sevenDaysAgoMs = Date.now() - 7 * 86_400_000;
      const recentAlpha = attendances.filter(
        (att) =>
          childIds.has(att.student_id) &&
          att.status === 'alpha' &&
          new Date(att.date).getTime() >= sevenDaysAgoMs
      );
      if (recentAlpha.length > 0) {
        items.push({
          id: `walpha-${session.id}`,
          title: `Peringatan Presensi: ${recentAlpha.length} Alpha (7 Hari Terakhir)`,
          detail: 'Anak tercatat tanpa keterangan dalam 7 hari terakhir. Periksa detail presensi.',
          to: '/dashboard/wali/presensi',
          urgent: true,
          icon: 'alert',
        });
      }
    } else if (session.role === 'kepala_sekolah') {
      const daruratTickets = tickets.filter(
        (t) =>
          t.urgency === 'darurat' &&
          (t.status === 'open' || t.status === 'in_progress')
      );
      if (daruratTickets.length > 0) {
        items.push({
          id: 'k-darurat',
          title: `${daruratTickets.length} Tiket Darurat Aktif`,
          detail: 'Perlu atensi prioritas pimpinan dan penanggung jawab terkait.',
          to: '/dashboard/kepsek',
          urgent: true,
          icon: 'alert',
        });
      }
      const latestBriefing = briefings[0];
      const briefingAgeMs = latestBriefing
        ? Date.now() - new Date(latestBriefing.created_at).getTime()
        : Infinity;
      if (!latestBriefing || briefingAgeMs > 7 * 86_400_000) {
        items.push({
          id: 'k-briefing-reminder',
          title: 'Pengingat AI Weekly Briefing',
          detail: latestBriefing
            ? 'Briefing terakhir berusia lebih dari 7 hari. Buat ringkasan mingguan terbaru.'
            : 'Belum ada AI Weekly Briefing minggu ini. Buat ringkasan eksekutif sekarang.',
          to: '/dashboard/kepsek/briefing',
          icon: 'sparkle',
        });
      } else {
        items.push({
          id: `k-brf-${latestBriefing.id}`,
          title: 'AI Weekly Briefing Terbaru',
          detail: `Periode ${latestBriefing.week_start} s.d. ${latestBriefing.week_end}`,
          to: '/dashboard/kepsek',
          icon: 'sparkle',
        });
      }
    }

    return items.slice(0, 10);
  }, [
    session,
    students,
    profiles,
    invoices,
    tickets,
    ticketReplies,
    cbtExams,
    cbtAttempts,
    gradeEntries,
    briefings,
    assignments,
    assignmentSubmissions,
    attendances,
    earnedBadgeNotifs,
    riskNotifs,
    certExpiryNotifs,
  ]);

  const urgentCount = notifications.filter((n) => n.urgent).length;

  const handleRefresh = async () => {
    if (session && !session.isDemo) {
      await refreshLiveData();
    }
    setLastRefreshed(new Date());
  };

  const renderIcon = (kind: DerivedNotification['icon'], urgent?: boolean) => {
    const cls = `h-4 w-4 shrink-0 ${
      urgent
        ? 'text-danger-600 dark:text-danger-500'
        : 'text-primary-600 dark:text-primary-400'
    }`;
    switch (kind) {
      case 'wallet':
        return <Wallet className={cls} />;
      case 'ticket':
        return <Ticket className={cls} />;
      case 'cbt':
        return <FileCheck2 className={cls} />;
      case 'grade':
        return <Award className={cls} />;
      case 'alert':
        return <AlertTriangle className="h-4 w-4 shrink-0 text-danger-600 dark:text-danger-500" />;
      case 'sparkle':
        return <Sparkles className={cls} />;
      case 'assignment':
        return <BookOpen className={cls} />;
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex items-center justify-center h-9 w-9 rounded-lg border border-border-subtle bg-surface-card text-neutral-600 dark:text-neutral-300 hover:bg-surface-muted hover:text-neutral-900 dark:hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring-focus"
        aria-label={`Notifikasi (${notifications.length})`}
      >
        <Bell className="h-4 w-4" />
        {notifications.length > 0 && (
          <span
            className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-mono font-bold text-white flex items-center justify-center ${
              urgentCount > 0 ? 'bg-danger-600' : 'bg-primary-600'
            }`}
          >
            {notifications.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 animate-scale-in rounded-xl border border-border-subtle bg-surface-elevated shadow-pop z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-border-subtle flex items-center justify-between gap-2 bg-surface-muted/70">
            <div>
              <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                Pusat Notifikasi ({notifications.length})
              </p>
              <p className="text-[10px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                Diperbarui {lastRefreshed.toLocaleTimeString('id-ID')}
              </p>
            </div>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={dataLoading}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border-subtle bg-surface-card text-[11px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-surface-muted disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${dataLoading ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>
          </div>

          {notifications.length === 0 ? (
            <div className="p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
              Tidak ada pemberitahuan mendesak saat ini.
            </div>
          ) : (
            <div className="max-h-80 overflow-y-auto divide-y divide-border-subtle">
              {notifications.map((item) => (
                <Link
                  key={item.id}
                  to={item.to}
                  onClick={() => setOpen(false)}
                  className="flex items-start gap-3 px-4 py-3 hover:bg-surface-muted/60 transition-colors"
                >
                  <div className="mt-0.5">{renderIcon(item.icon, item.urgent)}</div>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-xs font-medium ${
                        item.urgent
                          ? 'text-danger-700 dark:text-danger-400'
                          : 'text-neutral-900 dark:text-neutral-100'
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                      {item.detail}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
