import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import type { TicketType, TicketUrgency } from '../../types/educore';

export const TriageOutputSchema = z.object({
  urgency: z.enum(['normal', 'penting', 'darurat']),
  ai_summary: z.string().min(5).max(600),
});

export type TriageOutput = z.infer<typeof TriageOutputSchema>;

export interface TriageResult extends TriageOutput {
  ai_fallback_used: boolean;
}

const SYSTEM_INSTRUCTION_TRIAGE =
  'Klasifikasikan urgensi tiket konseling/sekolah ke normal|penting|darurat dan ringkas secara objektif. Kembalikan JSON { urgency, ai_summary }.';

const DARURAT_KEYWORDS = [
  'bunuh diri',
  'mengakhiri hidup',
  'menyakiti diri',
  'darurat medis',
  'pingsan',
  'kejang',
  'kekerasan fisik',
  'senjata',
  'korsleting',
  'kebakaran',
  'api',
  'asap',
  'kebocoran gas',
  'ancaman nyawa',
  'luka parah',
];

const PENTING_KEYWORDS = [
  'bullying',
  'perundungan',
  'trauma',
  'tidak bisa tidur',
  'depresi',
  'cemas berat',
  'pelecehan',
  'kekerasan',
  'proyektor mati',
  'ac bocor',
  'atap bocor',
  'listrik padam',
  'ujian besok',
  'rusak berat',
  'hilang',
];

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getSelectedModel(): string {
  return process.env.GEMINI_MODEL || 'gemini-2.5-flash';
}

export function ruleBasedTriageFallback(
  title: string,
  description: string,
  ticketType: TicketType
): TriageResult {
  const haystack = `${title} ${description}`.toLowerCase();
  let urgency: TicketUrgency = 'normal';

  if (DARURAT_KEYWORDS.some((kw) => haystack.includes(kw))) {
    urgency = 'darurat';
  } else if (PENTING_KEYWORDS.some((kw) => haystack.includes(kw))) {
    urgency = 'penting';
  }

  const snippet = description.trim().replace(/\s+/g, ' ').slice(0, 140);
  const typeLabel =
    ticketType === 'konseling'
      ? 'Konseling BK'
      : ticketType === 'peminjaman'
        ? 'Peminjaman Sarpras'
        : 'Laporan Sarpras';

  return {
    urgency,
    ai_summary: `${typeLabel}: ${title.trim()}. ${snippet}${description.length > 140 ? '...' : ''}`,
    ai_fallback_used: true,
  };
}

export async function triageTicketWithGemini(params: {
  title: string;
  description: string;
  ticketType: TicketType;
}): Promise<TriageResult> {
  const ai = getGeminiClient();
  if (!ai) {
    return ruleBasedTriageFallback(params.title, params.description, params.ticketType);
  }

  try {
    const prompt = `Jenis Tiket: ${params.ticketType}\nJudul: ${params.title}\nDeskripsi: ${params.description}`;

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Gemini triage timeout')), 10000)
    );

    const apiPromise = ai.models.generateContent({
      model: getSelectedModel(),
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION_TRIAGE,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            urgency: {
              type: Type.STRING,
              description: 'Klasifikasi urgensi: normal, penting, atau darurat.',
            },
            ai_summary: {
              type: Type.STRING,
              description: 'Ringkasan objektif 1-2 kalimat dalam Bahasa Indonesia.',
            },
          },
          required: ['urgency', 'ai_summary'],
        },
      },
    });

    const response = await Promise.race([apiPromise, timeoutPromise]);
    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      return ruleBasedTriageFallback(params.title, params.description, params.ticketType);
    }

    const parsedJson = JSON.parse(rawText);
    const validated = TriageOutputSchema.parse(parsedJson);
    return {
      ...validated,
      ai_fallback_used: false,
    };
  } catch (err) {
    console.warn('[Gemini Triage Fallback]', err instanceof Error ? err.message : err);
    return ruleBasedTriageFallback(params.title, params.description, params.ticketType);
  }
}

export interface BriefingMetricsInput {
  week_start: string;
  week_end: string;
  attendance_rate_pct: number;
  total_attendance_records: number;
  invoices_paid: number;
  invoices_unpaid: number;
  invoices_pending: number;
  tickets_darurat: number;
  tickets_penting: number;
  tickets_normal: number;
}

export async function generateExecutiveBriefing(
  metrics: BriefingMetricsInput
): Promise<string> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      'GEMINI_API_KEY belum dikonfigurasi pada server untuk menghasilkan AI Weekly Briefing.'
    );
  }

  const prompt = `Periode: ${metrics.week_start} s.d. ${metrics.week_end}
Data Agregat Sekolah (tanpa data pribadi siswa):
- Tingkat kehadiran minggu ini: ${metrics.attendance_rate_pct}% (${metrics.total_attendance_records} catatan presensi)
- Tagihan SPP Lunas: ${metrics.invoices_paid}, Menunggu Verifikasi: ${metrics.invoices_pending}, Belum Dibayar: ${metrics.invoices_unpaid}
- Tiket Layanan/Konseling Terbuka per Urgensi: Darurat=${metrics.tickets_darurat}, Penting=${metrics.tickets_penting}, Normal=${metrics.tickets_normal}

Tuliskan SATU paragraf rekomendasi tindakan eksekutif yang ringkas, objektif, dan dapat langsung ditindaklanjuti Kepala Sekolah dalam Bahasa Indonesia baku.`;

  const response = await ai.models.generateContent({
    model: getSelectedModel(),
    contents: prompt,
    config: {
      systemInstruction:
        'Anda adalah analis operasional sekolah. Tulis tepat SATU paragraf rekomendasi manajerial yang ringkas, faktual, dan fokus pada prioritas tindak lanjut berdasarkan angka agregat tanpa mengarang data tambahan.',
    },
  });

  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('Model Gemini tidak mengembalikan ringkasan briefing.');
  }
  return text;
}
