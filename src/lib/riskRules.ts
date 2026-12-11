import type { RiskSeverity, RiskType } from '../types/educore';

export interface RiskEvaluationInput {
  todayIso: string;
  sevenDaysAgoIso: string;
  threeDaysAgoIso: string;
  students: Array<{ id: string; is_active?: boolean }>;
  attendances: Array<{ student_id: string; date: string; status: string }>;
  gradeEntries: Array<{
    student_id: string;
    subject: string;
    score: number;
    created_at: string;
  }>;
  invoices: Array<{
    student_id: string;
    status: string;
    period_month: number;
    period_year: number;
  }>;
  studentRecords: Array<{
    student_id: string;
    record_type: string;
    points: number;
  }>;
  wellbeingCheckins: Array<{
    student_id: string;
    checkin_date: string;
    mood: number;
    stress: number;
    is_private: boolean;
  }>;
}

export interface RiskAlertCandidate {
  student_id: string;
  risk_type: RiskType;
  severity: RiskSeverity;
  reason: string;
  indicators: Record<string, unknown>;
}

export function evaluateStudentRiskCandidates(
  input: RiskEvaluationInput
): RiskAlertCandidate[] {
  const [curYearStr, curMonthStr] = input.todayIso.split('-');
  const currentYearMonth = Number(curYearStr) * 12 + Number(curMonthStr);
  const candidates: RiskAlertCandidate[] = [];

  for (const stu of input.students) {
    if (stu.is_active === false) continue;

    // 1. Attendance rule: >= 3 alpha in last 7 days
    const alpha7d = input.attendances.filter(
      (a) =>
        a.student_id === stu.id &&
        a.status === 'alpha' &&
        a.date >= input.sevenDaysAgoIso &&
        a.date <= input.todayIso
    );
    if (alpha7d.length >= 3) {
      candidates.push({
        student_id: stu.id,
        risk_type: 'attendance',
        severity: alpha7d.length >= 5 ? 'high' : 'medium',
        reason: `Tercatat ${alpha7d.length} kali Alpha dalam 7 hari terakhir (ambang batas: 3 hari).`,
        indicators: {
          alpha_7d: alpha7d.length,
          dates: alpha7d.map((a) => a.date),
        },
      });
    }

    // 2. Academic rule: >= 2 subjects < 60 OR average < 65
    const stuGrades = input.gradeEntries.filter((g) => g.student_id === stu.id);
    if (stuGrades.length > 0) {
      const subjectSums = new Map<string, { sum: number; count: number }>();
      let totalSum = 0;
      for (const g of stuGrades) {
        const score = Number(g.score || 0);
        totalSum += score;
        const curr = subjectSums.get(g.subject) || { sum: 0, count: 0 };
        curr.sum += score;
        curr.count += 1;
        subjectSums.set(g.subject, curr);
      }
      const avgOverall = Math.round((totalSum / stuGrades.length) * 10) / 10;
      const below60Subjects = Array.from(subjectSums.entries())
        .filter(([, v]) => v.sum / v.count < 60)
        .map(([subj, v]) => ({
          subject: subj,
          avg: Math.round((v.sum / v.count) * 10) / 10,
        }));

      if (below60Subjects.length >= 2 || avgOverall < 65) {
        candidates.push({
          student_id: stu.id,
          risk_type: 'academic',
          severity: avgOverall < 55 || below60Subjects.length >= 3 ? 'high' : 'medium',
          reason:
            below60Subjects.length >= 2
              ? `${below60Subjects.length} mata pelajaran bernilai rata-rata di bawah 60 (rata-rata total ${avgOverall}).`
              : `Rata-rata nilai akademik (${avgOverall}) berada di bawah ambang minimal 65.`,
          indicators: {
            avg_grade: avgOverall,
            below_60_subjects: below60Subjects,
          },
        });
      }
    }

    // 3. Financial rule: >= 2 overdue/unpaid prior-month invoices
    const overdueInvoices = input.invoices.filter((inv) => {
      if (inv.student_id !== stu.id) return false;
      if (inv.status !== 'unpaid' && inv.status !== 'rejected') return false;
      const invYm = Number(inv.period_year) * 12 + Number(inv.period_month);
      return invYm < currentYearMonth;
    });
    if (overdueInvoices.length >= 2) {
      candidates.push({
        student_id: stu.id,
        risk_type: 'financial',
        severity: overdueInvoices.length >= 3 ? 'high' : 'medium',
        reason: `Memiliki ${overdueInvoices.length} tagihan SPP bulan sebelumnya yang belum terbayar.`,
        indicators: {
          overdue_months_count: overdueInvoices.length,
          periods: overdueInvoices.map((i) => `${i.period_month}/${i.period_year}`),
        },
      });
    }

    // 4. Wellbeing rule: ONLY non-private shared check-ins with mood <= 2 & stress >= 4 for 3 consecutive days
    const recentShared = input.wellbeingCheckins.filter(
      (w) =>
        w.student_id === stu.id &&
        !w.is_private &&
        w.checkin_date >= input.threeDaysAgoIso &&
        w.checkin_date <= input.todayIso &&
        w.mood <= 2 &&
        w.stress >= 4
    );
    const distinctLowDays = new Set(recentShared.map((w) => w.checkin_date));
    if (distinctLowDays.size >= 3) {
      candidates.push({
        student_id: stu.id,
        risk_type: 'wellbeing',
        severity: 'high',
        reason:
          'Check-in wellbeing yang dibagikan ke Guru BK menunjukkan mood rendah (<=2) dan stres tinggi (>=4) selama 3 hari berturut-turut.',
        indicators: {
          shared_low_days: distinctLowDays.size,
          dates: Array.from(distinctLowDays).sort(),
        },
      });
    }

    // 5. Discipline rule: net discipline penalty >= 20 points
    const penaltyPts = input.studentRecords
      .filter((r) => r.student_id === stu.id && r.record_type === 'pelanggaran')
      .reduce((s, r) => s + Math.abs(Number(r.points || 0)), 0);
    if (penaltyPts >= 20) {
      candidates.push({
        student_id: stu.id,
        risk_type: 'discipline',
        severity: penaltyPts >= 50 ? 'high' : 'medium',
        reason: `Akumulasi poin pelanggaran disiplin mencapai ${penaltyPts} poin (ambang batas: 20 poin).`,
        indicators: {
          penalty_points: penaltyPts,
        },
      });
    }
  }

  return candidates;
}
