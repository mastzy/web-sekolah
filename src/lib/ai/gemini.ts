import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import { circuitBreakers } from '../resilience';
import { maskPii } from '../security';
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
  'Anda adalah asisten triase layanan sekolah pada platform SakuSekolah (Satu Pintu Informasi & Layanan Sekolah). Klasifikasikan urgensi tiket konseling/sekolah ke normal|penting|darurat dan ringkas secara objektif. Kembalikan JSON { urgency, ai_summary }.';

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

export function redactPiiForAi(input: string): string {
  return maskPii(input);
}

function stripMarkdownJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

async function generateContentWithFallback(
  ai: GoogleGenAI,
  request: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
) {
  return circuitBreakers.execute('gemini', async () => {
    const primary = getSelectedModel();
    try {
      return await ai.models.generateContent({ model: primary, ...request });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isModelUnavailable =
        msg.includes('no longer available') ||
        msg.includes('NOT_FOUND') ||
        msg.includes('"code":404');
      if (isModelUnavailable && primary !== 'gemini-3.5-flash-lite') {
        return await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          ...request,
        });
      }
      throw err;
    }
  });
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
    const safeTitle = redactPiiForAi(params.title);
    const safeDescription = redactPiiForAi(params.description);
    const prompt = `Jenis Tiket: ${params.ticketType}\nJudul: ${safeTitle}\nDeskripsi: ${safeDescription}`;

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Gemini triage timeout')), 10000)
    );

    const apiPromise = generateContentWithFallback(ai, {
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
    const rawText = stripMarkdownJsonFence(response.text ?? '');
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
  cbt_attempts_completed_week?: number;
  cbt_avg_score_week?: number | null;
}

export class GeminiUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeminiUnavailableError';
  }
}

export class GeminiSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeminiSchemaError';
  }
}

export const GeneratedQuestionItemSchema = z.object({
  question_text: z.string().trim().min(5),
  options: z.object({
    A: z.string().trim().min(1),
    B: z.string().trim().min(1),
    C: z.string().trim().min(1),
    D: z.string().trim().min(1),
  }),
  correct_option: z.enum(['A', 'B', 'C', 'D']),
  explanation: z.string().trim().optional().default(''),
});

export const GeneratedQuestionsResponseSchema = z.object({
  questions: z.array(GeneratedQuestionItemSchema).min(1).max(15),
});

export type GeneratedQuestionItem = z.infer<typeof GeneratedQuestionItemSchema>;

export async function generateCbtQuestionsWithGemini(params: {
  subject: string;
  grade_level: string;
  topic: string;
  source_material?: string;
  question_count: number;
  difficulty: 'mudah' | 'sedang' | 'sulit' | 'campuran';
}): Promise<GeneratedQuestionItem[]> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new GeminiUnavailableError(
      'GEMINI_API_KEY belum dikonfigurasi pada server untuk generator soal AI.'
    );
  }

  const safeMaterial = params.source_material?.trim()
    ? redactPiiForAi(params.source_material.trim()).slice(0, 6000)
    : '';

  const prompt = [
    `Buat tepat ${params.question_count} soal pilihan ganda (A, B, C, D) dalam Bahasa Indonesia baku untuk ujian CBT sekolah.`,
    `Mata Pelajaran: ${redactPiiForAi(params.subject)}`,
    `Tingkat/Kelas: ${redactPiiForAi(params.grade_level)}`,
    `Topik Utama: ${redactPiiForAi(params.topic)}`,
    `Tingkat Kesulitan: ${params.difficulty}`,
    safeMaterial ? `Materi Referensi:\n${safeMaterial}` : '',
    'Pastikan setiap soal memiliki 1 kunci jawaban yang benar dan pembahasan singkat.',
  ]
    .filter(Boolean)
    .join('\n\n');

  let rawText = '';
  try {
    const response = await generateContentWithFallback(ai, {
      contents: prompt,
      config: {
        systemInstruction:
          'Anda adalah penyusun soal ujian sekolah profesional (Kurikulum Merdeka) pada platform SakuSekolah (Satu Pintu Informasi & Layanan Sekolah). Hasilkan hanya JSON sesuai skema { questions: [{ question_text, options: { A, B, C, D }, correct_option, explanation }] }.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question_text: { type: Type.STRING },
                  options: {
                    type: Type.OBJECT,
                    properties: {
                      A: { type: Type.STRING },
                      B: { type: Type.STRING },
                      C: { type: Type.STRING },
                      D: { type: Type.STRING },
                    },
                    required: ['A', 'B', 'C', 'D'],
                  },
                  correct_option: {
                    type: Type.STRING,
                    enum: ['A', 'B', 'C', 'D'],
                  },
                  explanation: { type: Type.STRING },
                },
                required: ['question_text', 'options', 'correct_option', 'explanation'],
              },
            },
          },
          required: ['questions'],
        },
      },
    });
    rawText = (response.text ?? '').trim();
  } catch (err) {
    throw new GeminiUnavailableError(
      err instanceof Error
        ? `Layanan Gemini AI gagal merespons: ${err.message}`
        : 'Layanan Gemini AI tidak tersedia.'
    );
  }

  if (!rawText) {
    throw new GeminiSchemaError('Model Gemini tidak mengembalikan payload JSON soal.');
  }

  try {
    const parsedJson = JSON.parse(stripMarkdownJsonFence(rawText));
    const validated = GeneratedQuestionsResponseSchema.parse(parsedJson);
    return validated.questions.slice(0, params.question_count);
  } catch {
    throw new GeminiSchemaError(
      'Format JSON soal dari Gemini tidak sesuai skema yang diharapkan.'
    );
  }
}

export async function generateExecutiveBriefing(
  metrics: BriefingMetricsInput
): Promise<string> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new GeminiUnavailableError(
      'GEMINI_API_KEY belum dikonfigurasi pada server untuk menghasilkan AI Weekly Briefing.'
    );
  }

  const cbtSummary =
    typeof metrics.cbt_attempts_completed_week === 'number'
      ? `\n- CBT Selesai Minggu Ini: ${metrics.cbt_attempts_completed_week} pengerjaan (rata-rata skor: ${
          metrics.cbt_avg_score_week ?? '-'
        })`
      : '';

  const prompt = `Periode: ${metrics.week_start} s.d. ${metrics.week_end}
Data Agregat Sekolah (tanpa data pribadi siswa):
- Tingkat kehadiran minggu ini: ${metrics.attendance_rate_pct}% (${metrics.total_attendance_records} catatan presensi)
- Tagihan SPP Lunas: ${metrics.invoices_paid}, Menunggu Verifikasi: ${metrics.invoices_pending}, Belum Dibayar: ${metrics.invoices_unpaid}
- Tiket Layanan/Konseling Terbuka per Urgensi: Darurat=${metrics.tickets_darurat}, Penting=${metrics.tickets_penting}, Normal=${metrics.tickets_normal}${cbtSummary}

Tuliskan SATU paragraf rekomendasi tindakan eksekutif yang ringkas, objektif, dan dapat langsung ditindaklanjuti Kepala Sekolah dalam Bahasa Indonesia baku.`;

  const response = await generateContentWithFallback(ai, {
    contents: prompt,
    config: {
      systemInstruction:
        'Anda adalah analis operasional sekolah pada platform SakuSekolah (Satu Pintu Informasi & Layanan Sekolah). Tulis tepat SATU paragraf rekomendasi manajerial yang ringkas, faktual, dan fokus pada prioritas tindak lanjut berdasarkan angka agregat tanpa mengarang data tambahan.',
    },
  });

  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('Model Gemini tidak mengembalikan ringkasan briefing.');
  }
  return text;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export async function generateTextEmbedding768(
  rawText: string
): Promise<number[] | null> {
  const ai = getGeminiClient();
  const clean = redactPiiForAi(rawText).trim().slice(0, 4000);
  if (!ai || !clean) {
    return null;
  }

  try {
    const result = await circuitBreakers.execute('gemini', () =>
      ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: clean,
        config: {
          outputDimensionality: 768,
        },
      })
    );
    const values = result.embeddings?.[0]?.values;
    if (Array.isArray(values) && values.length === 768) {
      return values;
    }
    return null;
  } catch {
    return null;
  }
}

export interface WellbeingInsightInput {
  periodDays: number;
  totalCheckins: number;
  avgMood: number;
  avgStress: number;
  avgSleepHours: number;
  anomalyClasses: Array<{
    class_name: string;
    avg_mood: number;
    avg_stress: number;
    reason: string;
  }>;
}

export function ruleBasedWellbeingInsightFallback(input: WellbeingInsightInput): string {
  if (input.totalCheckins === 0) {
    return 'Belum tersedia cukup check-in wellbeing pada rentang waktu ini. Ajak siswa melakukan refleksi harian secara sukarela di menu Wellbeing Tracker.';
  }
  const focus =
    input.anomalyClasses.length > 0
      ? `Prioritaskan sesi pendampingan klasikal dan diskusi manajemen stres pada ${input.anomalyClasses
          .map((a) => `${a.class_name} (mood ${a.avg_mood}/5, stres ${a.avg_stress}/5)`)
          .join(', ')}.`
      : 'Secara umum kondisi emosional siswa terpantau stabil.';
  const sleepNote =
    input.avgSleepHours < 7
      ? `Rata-rata durasi tidur (${input.avgSleepHours} jam) masih di bawah ideal 7–8 jam sehingga perlu edukasi pola istirahat menjelang evaluasi belajar.`
      : `Rata-rata durasi tidur siswa (${input.avgSleepHours} jam) tergolong sehat.`;
  return `Berdasarkan ${input.totalCheckins} check-in agregat selama ${input.periodDays} hari terakhir (tanpa identitas pribadi), rata-rata mood berada di ${input.avgMood}/5 dengan tingkat stres ${input.avgStress}/5. ${focus} ${sleepNote}`;
}

export async function generateWellbeingInsight(
  input: WellbeingInsightInput
): Promise<{ insight: string; ai_fallback_used: boolean }> {
  const ai = getGeminiClient();
  if (!ai || input.totalCheckins === 0) {
    return {
      insight: ruleBasedWellbeingInsightFallback(input),
      ai_fallback_used: true,
    };
  }

  const anomalySummary =
    input.anomalyClasses.length > 0
      ? redactPiiForAi(
          input.anomalyClasses
            .map((a) => `${a.class_name}: mood ${a.avg_mood}/5, stres ${a.avg_stress}/5 (${a.reason})`)
            .join('; ')
        )
      : 'Tidak ada anomali signifikan';

  const prompt = `Data Agregat Wellbeing Sekolah (${input.periodDays} hari terakhir, TANPA identitas siswa/catatan pribadi):
- Total check-in: ${input.totalCheckins}
- Rata-rata Mood (1-5): ${input.avgMood}
- Rata-rata Stres (1-5): ${input.avgStress}
- Rata-rata Jam Tidur: ${input.avgSleepHours} jam
- Kelas dengan indikasi anomali: ${anomalySummary}

Berikan SATU paragraf rekomendasi intervensi Bimbingan Konseling yang empatik, praktis, dan berbasis data agregat dalam Bahasa Indonesia baku.`;

  try {
    const response = await generateContentWithFallback(ai, {
      contents: prompt,
      config: {
        systemInstruction:
          'Anda adalah konselor pendidikan profesional pada platform SakuSekolah (Satu Pintu Informasi & Layanan Sekolah). Berikan tepat SATU paragraf saran intervensi non-klinis berbasis data agregat anonim tanpa menyebut atau mengarang nama siswa.',
      },
    });
    const text = (response.text ?? '').trim();
    if (!text) {
      return {
        insight: ruleBasedWellbeingInsightFallback(input),
        ai_fallback_used: true,
      };
    }
    return { insight: text, ai_fallback_used: false };
  } catch {
    return {
      insight: ruleBasedWellbeingInsightFallback(input),
      ai_fallback_used: true,
    };
  }
}

const TranslationOutputSchema = z.object({
  title: z.string().trim().min(1).max(400),
  content: z.string().trim().min(1).max(8000),
});

export async function translateContentWithGemini(params: {
  title: string;
  content: string;
  targetLocale: 'en' | 'id';
  entityType: string;
}): Promise<{ title: string; content: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new GeminiUnavailableError(
      'GEMINI_API_KEY belum dikonfigurasi pada server. Isi terjemahan secara manual di tab English atau konfigurasi kunci Gemini.'
    );
  }

  const safeTitle = redactPiiForAi(params.title.trim()).slice(0, 400);
  const safeContent = redactPiiForAi(params.content.trim()).slice(0, 6000);
  const targetLangName = params.targetLocale === 'en' ? 'English' : 'Bahasa Indonesia';

  const prompt = `Terjemahkan konten portal sekolah (${params.entityType}) berikut ke ${targetLangName} dengan nada profesional, jelas, dan akurat tanpa menambah fakta baru.

Judul:
${safeTitle}

Isi:
${safeContent}`;

  let rawText = '';
  try {
    const response = await generateContentWithFallback(ai, {
      contents: prompt,
      config: {
        systemInstruction: `You are an official school communications translator for the SakuSekolah platform (Satu Pintu Informasi & Layanan Sekolah). Translate the provided school portal content into natural, accurate ${targetLangName}. Return ONLY JSON matching { title, content }.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            content: { type: Type.STRING },
          },
          required: ['title', 'content'],
        },
      },
    });
    rawText = (response.text ?? '').trim();
  } catch (err) {
    throw new GeminiUnavailableError(
      err instanceof Error
        ? `Layanan terjemahan Gemini AI tidak tersedia: ${err.message}`
        : 'Layanan terjemahan Gemini AI tidak tersedia.'
    );
  }

  if (!rawText) {
    throw new GeminiSchemaError('Gemini tidak mengembalikan hasil terjemahan.');
  }

  try {
    const parsed = JSON.parse(stripMarkdownJsonFence(rawText));
    return TranslationOutputSchema.parse(parsed);
  } catch {
    throw new GeminiSchemaError('Format JSON hasil terjemahan Gemini tidak sesuai skema.');
  }
}



