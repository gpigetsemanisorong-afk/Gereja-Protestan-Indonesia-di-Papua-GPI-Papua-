import { GoogleGenAI } from '@google/genai';

export type AssistantAction = 'chat' | 'summarize_warta' | 'report_issue';
export type TicketImpact = 'Rendah' | 'Sedang' | 'Tinggi';

export interface AssistantHistoryMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface AssistantTicketDraft {
  pageMenu: string;
  summary: string;
  impact: TicketImpact;
  details: string;
  nextStep: string;
}

export interface SanitizedSchedule {
  category: string;
  label?: string;
  title: string;
  date: string;
  time: string;
  locationSummary: string;
  leader: string;
  liturgos?: string;
  notes?: string;
}

export interface SanitizedWarta {
  edition: string;
  title: string;
  date: string;
  summary: string;
  announcements: string[];
  birthdaysCount: number;
  pastoralCount: number;
}

export interface SanitizedHymn {
  book: string;
  number: number;
  codeLabel?: string;
  title: string;
  keySignature?: string;
  chorus?: string;
  verses: { number: number; text: string }[];
}

export interface SanitizedAssistantContext {
  currentPage: string;
  churchName: string;
  synod: string;
  klasis: string;
  ministryTheme?: string;
  weeklyVerse?: { ref: string; text: string };
  vision?: string;
  mission?: string[];
  liturgy?: {
    title: string;
    sundayName: string;
    date: string;
    theme: string;
    scriptureReading: string;
    preacher: string;
    liturgos: string;
    steps: { section: string; hymn?: string }[];
  };
  unsurLiturgiesSummary?: { unsur: string; modelCount: number; titles: string[] }[];
  schedules: SanitizedSchedule[];
  warta: SanitizedWarta[];
  matchedHymns: SanitizedHymn[];
  bibleContext?: {
    bookName: string;
    chapter: number;
    excerpt: string;
  };
}

export interface ValidatedAssistantRequest {
  action: AssistantAction;
  message: string;
  history: AssistantHistoryMessage[];
  context: SanitizedAssistantContext;
  issueForm?: {
    pageMenu: string;
    summary: string;
    impact: TicketImpact;
  };
}

const DEFAULT_MODEL = 'gemini-helium';
const MAX_MESSAGE_CHARS = 1500;
const MAX_HISTORY_TURNS = 8;
const MAX_HISTORY_ITEM_CHARS = 1200;

let cachedAiClient: { apiKey: string; client: GoogleGenAI } | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!cachedAiClient || cachedAiClient.apiKey !== apiKey) {
    cachedAiClient = {
      apiKey,
      client: new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      }),
    };
  }
  return cachedAiClient.client;
}

/**
 * Strips common sensitive PII patterns (phone numbers, emails, account numbers,
 * 16-digit IDs, passwords/tokens) so private data is never forwarded to Gemini
 * or echoed back to users.
 */
export function redactSensitiveText(input: string): string {
  if (!input) return '';
  return String(input)
    // Email addresses
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email disembunyikan]')
    // Indonesian mobile/landline phone numbers (+62 / 62 / 08 / 09xx)
    .replace(/(?:\+62|62|0)[\s\-()]?(?:8[1-9]|9\d|2\d|3\d|4\d|5\d|6\d|7\d)(?:[\s\-()]*\d){6,11}/g, '[nomor kontak disembunyikan]')
    // Long numeric sequences (bank accounts, NIK, etc. >= 10 digits)
    .replace(/\b(?:\d[\s\-]?){10,20}\b/g, '[nomor sensitif disembunyikan]')
    // Explicit password/secret disclosures
    .replace(/(password|sandi|pin|token|api[_\s-]?key)\s*[:=]\s*\S+/gi, '$1: [disembunyikan]');
}

function safeStr(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return redactSensitiveText(value).replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function safeMultiline(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return redactSensitiveText(value).trim().slice(0, maxLen);
}

function sanitizeLocationForPublicAi(rawLocation: string): string {
  const clean = safeStr(rawLocation, 140);
  if (!clean) return 'Lihat detail di menu Jadwal';
  const lower = clean.toLowerCase();
  if (
    lower.includes('gedung gereja') ||
    lower.includes('getsemani') ||
    lower.includes('serbaguna') ||
    lower.includes('aula') ||
    lower.includes('konsistori')
  ) {
    return clean.replace(/\b(jl\.?|jalan|rt\.?|rw\.?|no\.?)\b.*$/i, '').trim() || 'Gedung Gereja GPI Getsemani';
  }
  if (lower.includes('kel.') || lower.includes('keluarga') || lower.includes('rumah') || /\b(jl\.?|jalan|rt|rw|gang|kompleks)\b/i.test(clean)) {
    return 'Rumah/lingkungan jemaat (alamat lengkap tidak ditampilkan di asisten — silakan cek menu Jadwal atau hubungi Sekretariat)';
  }
  return clean;
}

export function sanitizeAssistantContext(raw: unknown): SanitizedAssistantContext {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const churchName = safeStr(obj.churchName, 120) || 'GPI Jemaat Getsemani Sorong';
  const synod = safeStr(obj.synod, 120) || 'Gereja Protestan Indonesia di Papua (GPI Papua)';
  const klasis = safeStr(obj.klasis, 100) || 'Klasis Sorong Raya';
  const currentPage = safeStr(obj.currentPage, 60) || 'Portal Jemaat';

  const weeklyVerseRaw =
    obj.weeklyVerse && typeof obj.weeklyVerse === 'object'
      ? (obj.weeklyVerse as Record<string, unknown>)
      : null;
  const weeklyVerse =
    weeklyVerseRaw && safeStr(weeklyVerseRaw.ref, 80) && safeStr(weeklyVerseRaw.text, 500)
      ? {
          ref: safeStr(weeklyVerseRaw.ref, 80),
          text: safeStr(weeklyVerseRaw.text, 500),
        }
      : undefined;

  const mission = Array.isArray(obj.mission)
    ? obj.mission
        .map((m) => safeStr(m, 220))
        .filter(Boolean)
        .slice(0, 8)
    : undefined;

  // Liturgy summary (public church worship order)
  let liturgy: SanitizedAssistantContext['liturgy'];
  if (obj.liturgy && typeof obj.liturgy === 'object') {
    const l = obj.liturgy as Record<string, unknown>;
    const rawSteps = Array.isArray(l.steps) ? l.steps : [];
    liturgy = {
      title: safeStr(l.title, 160),
      sundayName: safeStr(l.sundayName, 120),
      date: safeStr(l.date, 80),
      theme: safeStr(l.theme, 180),
      scriptureReading: safeStr(l.scriptureReading, 140),
      preacher: safeStr(l.preacher, 120),
      liturgos: safeStr(l.liturgos, 120),
      steps: rawSteps.slice(0, 30).map((step) => {
        const s = step && typeof step === 'object' ? (step as Record<string, unknown>) : {};
        return {
          section: safeStr(s.section, 100),
          hymn: s.hymn ? safeStr(s.hymn, 100) : undefined,
        };
      }),
    };
  }

  // Unsur liturgies summary
  const unsurLiturgiesSummary = Array.isArray(obj.unsurLiturgiesSummary)
    ? obj.unsurLiturgiesSummary.slice(0, 6).map((item) => {
        const u = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        return {
          unsur: safeStr(u.unsur, 30),
          modelCount: Number.isFinite(Number(u.modelCount)) ? Number(u.modelCount) : 0,
          titles: Array.isArray(u.titles)
            ? u.titles.map((t) => safeStr(t, 80)).filter(Boolean).slice(0, 4)
            : [],
        };
      })
    : undefined;

  // Schedules (strictly without personal addresses / phone numbers)
  const schedules: SanitizedSchedule[] = Array.isArray(obj.schedules)
    ? obj.schedules.slice(0, 30).map((item) => {
        const s = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        return {
          category: safeStr(s.category, 40),
          label: s.label ? safeStr(s.label, 80) : undefined,
          title: safeStr(s.title, 140),
          date: safeStr(s.date, 80),
          time: safeStr(s.time, 40),
          locationSummary: sanitizeLocationForPublicAi(String(s.location || '')),
          leader: safeStr(s.leader, 100),
          liturgos: s.liturgos ? safeStr(s.liturgos, 100) : undefined,
          notes: s.notes ? safeStr(s.notes, 180) : undefined,
        };
      })
    : [];

  // Warta (latest 3 editions; announcements redacted; only counts for birthdays/pastoral to protect privacy)
  const warta: SanitizedWarta[] = Array.isArray(obj.warta)
    ? obj.warta.slice(0, 3).map((item) => {
        const w = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        return {
          edition: safeStr(w.edition, 80),
          title: safeStr(w.title, 160),
          date: safeStr(w.date, 80),
          summary: safeStr(w.summary, 400),
          announcements: Array.isArray(w.announcements)
            ? w.announcements
                .map((a) => safeStr(a, 320))
                .filter(Boolean)
                .slice(0, 20)
            : [],
          birthdaysCount: Math.max(0, Math.min(200, Number(w.birthdaysCount) || 0)),
          pastoralCount: Math.max(0, Math.min(200, Number(w.pastoralCount) || 0)),
        };
      })
    : [];

  // Matched hymns from app database (max 5 songs to stay compact)
  const matchedHymns: SanitizedHymn[] = Array.isArray(obj.matchedHymns)
    ? obj.matchedHymns.slice(0, 5).map((item) => {
        const h = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        const versesRaw = Array.isArray(h.verses) ? h.verses : [];
        return {
          book: safeStr(h.book, 12),
          number: Number(h.number) || 0,
          codeLabel: h.codeLabel ? safeStr(h.codeLabel, 20) : undefined,
          title: safeStr(h.title, 140),
          keySignature: h.keySignature ? safeStr(h.keySignature, 40) : undefined,
          chorus: h.chorus ? safeMultiline(h.chorus, 600) : undefined,
          verses: versesRaw.slice(0, 8).map((v) => {
            const vo = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
            return {
              number: Number(vo.number) || 1,
              text: safeMultiline(vo.text, 600),
            };
          }),
        };
      })
    : [];

  let bibleContext: SanitizedAssistantContext['bibleContext'];
  if (obj.bibleContext && typeof obj.bibleContext === 'object') {
    const b = obj.bibleContext as Record<string, unknown>;
    const bookName = safeStr(b.bookName, 60);
    const chapter = Number(b.chapter);
    const excerpt = safeMultiline(b.excerpt, 2800);
    if (bookName && Number.isFinite(chapter) && chapter > 0 && excerpt) {
      bibleContext = { bookName, chapter, excerpt };
    }
  }

  return {
    currentPage,
    churchName,
    synod,
    klasis,
    ministryTheme: obj.ministryTheme ? safeStr(obj.ministryTheme, 200) : undefined,
    weeklyVerse,
    vision: obj.vision ? safeStr(obj.vision, 320) : undefined,
    mission,
    liturgy,
    unsurLiturgiesSummary,
    schedules,
    warta,
    matchedHymns,
    bibleContext,
  };
}

export function validateAssistantRequest(body: unknown):
  | { ok: true; data: ValidatedAssistantRequest }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Format permintaan tidak valid.' };
  }
  const obj = body as Record<string, unknown>;
  const rawAction = obj.action;
  const action: AssistantAction =
    rawAction === 'summarize_warta' || rawAction === 'report_issue' ? rawAction : 'chat';

  const rawMessage = typeof obj.message === 'string' ? obj.message.trim() : '';
  const message = redactSensitiveText(rawMessage).slice(0, MAX_MESSAGE_CHARS);

  if (action === 'chat' && !message) {
    return { ok: false, error: 'Silakan ketik pertanyaan Anda terlebih dahulu.' };
  }

  const history: AssistantHistoryMessage[] = Array.isArray(obj.history)
    ? obj.history
        .slice(-MAX_HISTORY_TURNS)
        .map((item): AssistantHistoryMessage | null => {
          if (!item || typeof item !== 'object') return null;
          const m = item as Record<string, unknown>;
          const role = m.role === 'assistant' ? 'assistant' : m.role === 'user' ? 'user' : null;
          const text = typeof m.text === 'string' ? redactSensitiveText(m.text).trim().slice(0, MAX_HISTORY_ITEM_CHARS) : '';
          if (!role || !text) return null;
          return { role, text };
        })
        .filter((x): x is AssistantHistoryMessage => x !== null)
    : [];

  let issueForm: ValidatedAssistantRequest['issueForm'];
  if (action === 'report_issue' && obj.issueForm && typeof obj.issueForm === 'object') {
    const f = obj.issueForm as Record<string, unknown>;
    const impact: TicketImpact =
      f.impact === 'Tinggi' || f.impact === 'Rendah' ? f.impact : 'Sedang';
    issueForm = {
      pageMenu: safeStr(f.pageMenu, 80) || 'Portal Jemaat',
      summary: safeStr(f.summary, 600),
      impact,
    };
  }

  return {
    ok: true,
    data: {
      action,
      message,
      history,
      context: sanitizeAssistantContext(obj.context),
      issueForm,
    },
  };
}

export function formatTicketMarkdown(ticket: AssistantTicketDraft): string {
  return [
    'Draf Tiket Kendala Portal GPI Getsemani Sorong',
    `- Halaman/Menu: ${ticket.pageMenu}`,
    `- Dampak: ${ticket.impact}`,
    `- Ringkasan: ${ticket.summary}`,
    `- Rincian: ${ticket.details}`,
    `- Saran Tindak Lanjut: ${ticket.nextStep}`,
    '',
    'Catatan: Draf ini dibuat sebagai catatan laporan dan TIDAK mengubah data aplikasi.',
  ].join('\n');
}

function buildSystemInstruction(ctx: SanitizedAssistantContext, action: AssistantAction): string {
  const baseRules = [
    `Anda adalah "Asisten Jemaat AI" resmi pada Portal ${ctx.churchName} (${ctx.synod} - ${ctx.klasis}).`,
    'Gunakan Bahasa Indonesia yang ramah, santun, ringkas, mudah dibaca, dan sesuai konteks pelayanan jemaat.',
    `Halaman yang sedang dibuka pengguna: ${ctx.currentPage}.`,
    'ATURAN WAJIB:',
    '1. Jawab berdasarkan DATA PORTAL di bawah ini. Untuk pertanyaan konteks/penjelasan umum ayat Alkitab atau nyanyian rohani yang memang ada dalam data, berikan penjelasan biblika/teologis singkat yang membangun dan selaras dengan iman Kristen Protestan.',
    '2. Jika jadwal, pengumuman, nomor lagu, atau informasi spesifik TIDAK tersedia di data portal, katakan dengan jujur bahwa informasi tersebut belum tersedia di portal saat ini dan arahkan pengguna untuk menghubungi Sekretariat GPI Getsemani Sorong (atau membuka menu Profil & Kontak). JANGAN mengarang jadwal, nama pelayan, atau angka.',
    '3. BATASAN KEAMANAN & PRIVASI: Jangan pernah menampilkan, mengulang, atau meminta data pribadi sensitif seperti nomor HP pribadi, alamat rumah lengkap, data keuangan perorangan, nomor rekening pribadi, kata sandi, atau token. Jika pengguna menulis data pribadi sensitif, ingatkan dengan sopan agar tidak membagikannya di chat ini.',
    '4. Anda bersifat baca-saja (read-only): jangan pernah menyatakan telah mengubah, menyimpan, menghapus, atau mengirim data ke database portal.',
    '5. Panduan Portal yang tersedia: Beranda (12 fitur layanan), Tata Ibadah (Liturgi Ibadah Minggu + Liturgi Wadah Kategorial PAR, PP, PERWATA, PERPRI, LANSIA masing-masing Model A–D + tombol edit untuk admin), Alkitab & Kidung Pujian (66 Kitab Alkitab + Kidung KJ, PKJ, NKB, DSL, NR), Jadwal (tab Daftar Jadwal & Kalender Kegiatan), Warta (Warta Jemaat terbaru), Multimedia (Khotbah/Renungan & Galeri Kegiatan), Kotak Doa & Layanan, Perangkat Pelayan, Keuangan, Statistik, Profil & Kontak, Tentang, Pengaturan (Akun Admin, Penyimpanan Offline, Google Workspace), dan Dashboard Majelis (kelola konten, termasuk Import Word .docx / PDF .pdf / CSV untuk Warta dan Jadwal).',
  ];

  if (action === 'summarize_warta') {
    baseRules.push(
      'TUGAS KHUSUS: Buat ringkasan Warta Jemaat Minggu Ini yang siap dibacakan atau dibagikan oleh Majelis/Sekretariat. Susun dengan format rapi: Judul/Edisi & Tanggal, Poin Utama & Tema, Daftar Pengumuman Penting (maksimal poin yang ada), Jadwal Ibadah Terdekat, serta catatan jika ada bagian yang belum lengkap (mis. daftar HUT/Berita Pastoral lengkap dapat dilihat langsung di menu Warta karena detail pribadi tidak disertakan di ringkasan ini).'
    );
  } else if (action === 'report_issue') {
    baseRules.push(
      'TUGAS KHUSUS: Susun draf tiket kendala portal yang terstruktur dalam JSON sesuai skema. Tentukan Dampak ("Rendah", "Sedang", atau "Tinggi") secara masuk akal. Jangan sertakan data pribadi sensitif. Pastikan nextStep menjelaskan bahwa pengguna dapat menyalin draf ini dan mengirimkannya ke Sekretariat / Tim IT Portal (karena sistem ini tidak mengubah data aplikasi).'
    );
  }

  return baseRules.join('\n');
}

function buildContextBlock(ctx: SanitizedAssistantContext): string {
  return `DATA PORTAL SAAT INI (SUDAH DISARING TANPA DATA PRIBADI SENSITIF):\n${JSON.stringify(
    ctx,
    null,
    2
  )}`;
}

async function callGeminiWithRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = /\b(429|500|502|503|504|timeout|ETIMEDOUT|ECONNRESET)\b/i.test(msg);
      if (!isTransient || attempt === 1) throw err;
      await new Promise((r) => setTimeout(r, 700));
    }
  }
  throw lastErr;
}

export async function runAssistantRequest(
  reqData: ValidatedAssistantRequest
): Promise<
  | { ok: true; reply: string; ticket?: AssistantTicketDraft; action: AssistantAction }
  | { ok: false; status: number; error: string }
> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      ok: false,
      status: 503,
      error:
        'Asisten Jemaat AI belum aktif karena GEMINI_API_KEY belum tersedia di server. Silakan hubungi pengelola portal atau atur secret di environment server.',
    };
  }

  const systemInstruction = buildSystemInstruction(reqData.context, reqData.action);
  const contextBlock = buildContextBlock(reqData.context);

  try {
    if (reqData.action === 'report_issue') {
      const issueDesc = reqData.issueForm
        ? `Halaman/Menu pilihan pengguna: ${reqData.issueForm.pageMenu}\nTingkat Dampak pilihan pengguna: ${reqData.issueForm.impact}\nRingkasan kendala: ${reqData.issueForm.summary || reqData.message}`
        : `Laporan kendala pengguna: ${reqData.message}`;

      const interaction = await callGeminiWithRetry(() =>
        ai.interactions.create({
          model: DEFAULT_MODEL,
          system_instruction: systemInstruction,
          input: `${contextBlock}\n\nPERMINTAAN DRAF TIKET KENDALA:\n${issueDesc}`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                pageMenu: {
                  type: 'string',
                  description: 'Nama halaman atau menu portal yang mengalami kendala.',
                },
                summary: {
                  type: 'string',
                  description: 'Ringkasan singkat kendala dalam 1-2 kalimat.',
                },
                impact: {
                  type: 'string',
                  enum: ['Rendah', 'Sedang', 'Tinggi'],
                  description: 'Tingkat dampak kendala terhadap jemaat atau majelis.',
                },
                details: {
                  type: 'string',
                  description: 'Rincian teknis singkat / gejala tanpa data pribadi sensitif.',
                },
                nextStep: {
                  type: 'string',
                  description: 'Langkah tindak lanjut untuk Sekretariat / Tim IT Portal.',
                },
              },
              required: ['pageMenu', 'summary', 'impact', 'details', 'nextStep'],
            },
          },
        })
      );

      const rawJson = (interaction.output_text || '').trim();
      const parsed = JSON.parse(rawJson) as Partial<AssistantTicketDraft>;
      const ticket: AssistantTicketDraft = {
        pageMenu: safeStr(parsed.pageMenu, 100) || reqData.issueForm?.pageMenu || reqData.context.currentPage,
        summary: safeStr(parsed.summary, 400) || reqData.issueForm?.summary || 'Kendala portal dilaporkan pengguna.',
        impact:
          parsed.impact === 'Tinggi' || parsed.impact === 'Rendah' || parsed.impact === 'Sedang'
            ? parsed.impact
            : reqData.issueForm?.impact || 'Sedang',
        details: safeStr(parsed.details, 600) || 'Perlu pengecekan lebih lanjut pada menu terkait.',
        nextStep:
          safeStr(parsed.nextStep, 300) ||
          'Salin draf tiket ini dan sampaikan kepada Sekretariat GPI Getsemani Sorong / pengelola portal.',
      };

      return {
        ok: true,
        action: 'report_issue',
        ticket,
        reply: formatTicketMarkdown(ticket),
      };
    }

    const userPrompt =
      reqData.action === 'summarize_warta'
        ? reqData.message
          ? `Tolong ringkas Warta Minggu Ini berdasarkan data portal. Tambahan catatan pengguna: ${reqData.message}`
          : 'Tolong buatkan ringkasan Warta Jemaat Minggu Ini yang siap dibagikan oleh Majelis/Sekretariat.'
        : reqData.message;

    const historyInput = reqData.history.map((h) =>
      h.role === 'user'
        ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: h.text }] }
        : {
            type: 'model_output' as const,
            content: [{ type: 'text' as const, text: h.text }],
          }
    );

    const inputPayload =
      historyInput.length > 0 && reqData.action === 'chat'
        ? [
            ...historyInput,
            {
              type: 'user_input' as const,
              content: [{ type: 'text' as const, text: `${contextBlock}\n\nPERTANYAAN JEMAAT:\n${userPrompt}` }],
            },
          ]
        : `${contextBlock}\n\nPERMINTAAN:\n${userPrompt}`;

    const interaction = await callGeminiWithRetry(() =>
      ai.interactions.create({
        model: DEFAULT_MODEL,
        system_instruction: systemInstruction,
        input: inputPayload,
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      })
    );

    const replyText = redactSensitiveText((interaction.output_text || '').trim());
    if (!replyText) {
      return {
        ok: false,
        status: 502,
        error: 'Asisten AI tidak mengembalikan jawaban. Silakan coba ulangi pertanyaan Anda.',
      };
    }

    return {
      ok: true,
      action: reqData.action,
      reply: replyText,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (/API_KEY_INVALID|PERMISSION_DENIED|\b403\b/i.test(rawMsg)) {
      return {
        ok: false,
        status: 403,
        error:
          'Akses layanan AI ditolak atau kunci API tidak valid. Silakan periksa pengaturan GEMINI_API_KEY di server (Settings > Secrets).',
      };
    }
    if (/RESOURCE_EXHAUSTED|\b429\b/i.test(rawMsg)) {
      return {
        ok: false,
        status: 429,
        error:
          'Batas permintaan Asisten AI sementara tercapai. Silakan tunggu sebentar lalu coba kembali.',
      };
    }
    console.error('[Asisten Jemaat AI] Gagal memproses permintaan:', rawMsg);
    return {
      ok: false,
      status: 502,
      error: 'Maaf, Asisten Jemaat AI sedang mengalami gangguan. Silakan coba lagi beberapa saat.',
    };
  }
}
