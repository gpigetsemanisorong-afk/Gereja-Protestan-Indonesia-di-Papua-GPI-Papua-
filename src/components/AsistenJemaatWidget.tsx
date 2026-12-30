import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  FileText,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  ASSISTANT_VISIBLE_ROUTES,
  buildSafeAssistantContext,
  getAssistantRouteLabel,
  getSuggestedPromptsForRoute,
} from '../utils/assistantContext';

type TicketImpact = 'Rendah' | 'Sedang' | 'Tinggi';

interface TicketDraft {
  pageMenu: string;
  summary: string;
  impact: TicketImpact;
  details: string;
  nextStep: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  ticket?: TicketDraft;
  isError?: boolean;
}

const PORTAL_MENU_OPTIONS = [
  'Tata Ibadah',
  'Jadwal Ibadah',
  'Warta Jemaat',
  'Alkitab & Kidung Pujian',
  'Nyanyian Rohani',
  'Alkitab',
  'Multimedia',
  'Kotak Doa & Layanan',
  'Perangkat Pelayan',
  'Keuangan',
  'Statistik',
  'Profil & Kontak',
  'Pengaturan',
  'Dashboard Majelis',
];

function renderBoldSegments(line: string, keyPrefix: string): React.ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-bold text-stone-900 dark:text-stone-50">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{part}</React.Fragment>;
  });
}

function renderSafeFormattedText(text: string): React.ReactNode {
  const lines = text.split(/\r\n|\n/);
  return (
    <div className="space-y-1.5 break-words">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) {
          return <div key={`sp-${idx}`} className="h-1" />;
        }
        const bulletMatch = line.match(/^[-•*]\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={`li-${idx}`} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
              <p className="flex-1 leading-relaxed">{renderBoldSegments(bulletMatch[1], `li-${idx}`)}</p>
            </div>
          );
        }
        const numMatch = line.match(/^(\d+[.)])\s+(.+)$/);
        if (numMatch) {
          return (
            <div key={`num-${idx}`} className="flex items-start gap-1.5 pl-0.5">
              <span className="font-bold text-[#7F1D1D] dark:text-amber-400 shrink-0">
                {numMatch[1]}
              </span>
              <p className="flex-1 leading-relaxed">{renderBoldSegments(numMatch[2], `num-${idx}`)}</p>
            </div>
          );
        }
        return (
          <p key={`p-${idx}`} className="leading-relaxed">
            {renderBoldSegments(line, `p-${idx}`)}
          </p>
        );
      })}
    </div>
  );
}

const IMPACT_BADGE: Record<TicketImpact, string> = {
  Rendah: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  Sedang: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300',
  Tinggi: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300',
};

export const AsistenJemaatWidget: React.FC = () => {
  const { data, route } = usePortal();
  const isVisibleOnRoute = ASSISTANT_VISIBLE_ROUTES.has(route);
  const routeLabel = getAssistantRouteLabel(route);

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Structured issue report draft inline form
  const [showIssueForm, setShowIssueForm] = useState(false);
  const [issueMenu, setIssueMenu] = useState(routeLabel);
  const [issueImpact, setIssueImpact] = useState<TicketImpact>('Sedang');
  const [issueSummary, setIssueSummary] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showIssueForm) {
      setIssueMenu(routeLabel);
    }
  }, [routeLabel, showIssueForm]);

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isLoading, open, showIssueForm]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!isVisibleOnRoute) return null;

  const suggestedPrompts = getSuggestedPromptsForRoute(route);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2200);
    } catch {
      // Clipboard unavailable
    }
  };

  const sendRequest = async (opts: {
    action: 'chat' | 'summarize_warta' | 'report_issue';
    displayUserText: string;
    messageText: string;
    issueForm?: { pageMenu: string; summary: string; impact: TicketImpact };
  }) => {
    if (isLoading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: opts.displayUserText,
    };

    const priorHistory = messages
      .filter((m) => !m.isError)
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setIsLoading(true);
    setShowIssueForm(false);

    try {
      const safeContext = await buildSafeAssistantContext(
        data,
        route,
        `${opts.messageText} ${opts.issueForm?.summary || ''}`.trim()
      );

      const response = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: opts.action,
          message: opts.messageText,
          history: opts.action === 'chat' ? priorHistory : [],
          context: safeContext,
          issueForm: opts.issueForm,
        }),
      });

      const payload = (await response.json().catch(() => null)) as
        | { ok?: boolean; reply?: string; ticket?: TicketDraft; error?: string }
        | null;

      if (!response.ok || !payload?.ok || !payload.reply) {
        const errorText =
          payload?.error ||
          'Maaf, layanan Asisten Jemaat AI belum dapat merespons saat ini. Silakan coba lagi nanti.';
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            text: errorText,
            isError: true,
          },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: payload.reply!,
          ticket: payload.ticket,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: 'Tidak dapat terhubung ke server Asisten AI. Periksa koneksi internet Anda lalu coba kembali.',
          isError: true,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmitChat = async (e?: React.FormEvent, overrideText?: string) => {
    e?.preventDefault();
    const text = (overrideText ?? input).trim();
    if (!text || isLoading) return;
    setInput('');
    await sendRequest({
      action: 'chat',
      displayUserText: text,
      messageText: text,
    });
  };

  const handleSummarizeWarta = async () => {
    await sendRequest({
      action: 'summarize_warta',
      displayUserText: 'Ringkas Warta Minggu Ini untuk Majelis/Sekretariat.',
      messageText: '',
    });
  };

  const handleSubmitIssueDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    const summary = issueSummary.trim();
    if (!summary || isLoading) return;
    setIssueSummary('');
    await sendRequest({
      action: 'report_issue',
      displayUserText: `Buat draf tiket kendala (${issueMenu} · Dampak ${issueImpact}): ${summary}`,
      messageText: summary,
      issueForm: {
        pageMenu: issueMenu,
        summary,
        impact: issueImpact,
      },
    });
  };

  return (
    <>
      {/* Floating Launcher Button */}
      <AnimatePresence>
        {!open && (
          <motion.button
            type="button"
            initial={{ opacity: 0, scale: 0.9, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 12 }}
            transition={{ duration: 0.18 }}
            onClick={() => setOpen(true)}
            aria-label="Buka Asisten Jemaat AI"
            className="fixed bottom-5 right-5 z-40 inline-flex min-h-[52px] items-center gap-2 rounded-full bg-[#7F1D1D] px-4 py-3 text-sm font-bold text-white shadow-lg ring-2 ring-amber-400/50 transition-transform hover:scale-105 hover:bg-[#68151B] active:scale-95 cursor-pointer print:hidden"
          >
            <Sparkles className="h-4.5 w-4.5 text-amber-300" />
            <span className="hidden sm:inline">Asisten Jemaat AI</span>
            <span className="sm:hidden">Asisten AI</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Floating Chat Panel / Mobile Sheet */}
      <AnimatePresence>
        {open && (
          <motion.aside
            role="dialog"
            aria-label="Panel Asisten Jemaat AI"
            initial={{ opacity: 0, y: 20, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="fixed bottom-3 right-3 left-3 z-50 flex h-[min(640px,calc(100vh-1.5rem))] flex-col overflow-hidden rounded-[26px] border border-stone-200 bg-white shadow-2xl dark:border-stone-700 dark:bg-[#161A22] sm:left-auto sm:bottom-5 sm:right-5 sm:w-[410px] print:hidden"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-[#7F1D1D] to-[#5C1215] px-4 py-3.5 text-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 ring-1 ring-amber-300/40">
                  <Bot className="h-5 w-5 text-amber-300" />
                </div>
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-bold leading-tight">
                    Asisten Jemaat AI
                  </h2>
                  <p className="truncate text-[11px] text-amber-200/90">
                    Konteks: {routeLabel}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMessages([]);
                      setShowIssueForm(false);
                    }}
                    title="Mulai percakapan baru"
                    className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Tutup Asisten Jemaat AI"
                  className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>
            </div>

            {/* Privacy Banner */}
            <div className="flex items-center gap-2 border-b border-amber-200/70 bg-amber-50 px-3.5 py-2 text-[11px] text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
              <span className="leading-snug">
                Demi privasi, jangan kirim nomor HP pribadi, alamat lengkap, atau data keuangan perorangan.
              </span>
            </div>

            {/* Quick Action Buttons */}
            <div className="flex flex-wrap gap-2 border-b border-stone-100 bg-stone-50/70 px-3.5 py-2.5 dark:border-stone-800 dark:bg-stone-950/40">
              <button
                type="button"
                disabled={isLoading}
                onClick={handleSummarizeWarta}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-stone-950 hover:bg-amber-300 disabled:opacity-60 cursor-pointer shadow-xs"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Ringkas Warta Minggu Ini</span>
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={() => setShowIssueForm((v) => !v)}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold cursor-pointer transition-colors ${
                  showIssueForm
                    ? 'border-[#7F1D1D] bg-[#7F1D1D] text-white'
                    : 'border-stone-300 bg-white text-stone-800 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200'
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Laporkan Kendala Portal</span>
              </button>
            </div>

            {/* Messages Scroll Area */}
            <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3.5 text-xs">
              {messages.length === 0 && !showIssueForm && (
                <div className="space-y-3">
                  <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5 text-stone-700 dark:border-stone-800 dark:bg-stone-900/60 dark:text-stone-300">
                    <p className="font-bold text-stone-900 dark:text-stone-100">
                      Shalom! Ada yang bisa saya bantu?
                    </p>
                    <p className="mt-1 leading-relaxed">
                      Tanyakan seputar jadwal ibadah, warta jemaat, syair kidung pujian (KJ, PKJ, NKB, DSL, NR), ayat/konteks Alkitab, atau panduan penggunaan portal GPI Getsemani Sorong.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                      Contoh pertanyaan cepat:
                    </p>
                    <div className="flex flex-col gap-1.5">
                      {suggestedPrompts.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => void handleSubmitChat(undefined, prompt)}
                          className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-left text-xs font-medium text-stone-800 transition-colors hover:border-amber-400 hover:bg-amber-50/50 dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-200 dark:hover:border-amber-500 cursor-pointer"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {showIssueForm && (
                <form
                  onSubmit={handleSubmitIssueDraft}
                  className="space-y-2.5 rounded-2xl border border-[#7F1D1D]/25 bg-rose-50/50 p-3.5 dark:border-amber-500/30 dark:bg-stone-900"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-[#7F1D1D] dark:text-amber-300">
                      Draf Tiket Kendala Portal
                    </p>
                    <span className="text-[10px] font-semibold text-stone-500 dark:text-stone-400">
                      Tidak mengubah data aplikasi
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[10px] font-bold text-stone-600 dark:text-stone-400">
                        Halaman / Menu
                      </label>
                      <select
                        value={issueMenu}
                        onChange={(e) => setIssueMenu(e.target.value)}
                        className="w-full rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                      >
                        {PORTAL_MENU_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-bold text-stone-600 dark:text-stone-400">
                        Tingkat Dampak
                      </label>
                      <select
                        value={issueImpact}
                        onChange={(e) => setIssueImpact(e.target.value as TicketImpact)}
                        className="w-full rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                      >
                        <option value="Rendah">Rendah</option>
                        <option value="Sedang">Sedang</option>
                        <option value="Tinggi">Tinggi</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[10px] font-bold text-stone-600 dark:text-stone-400">
                      Ringkasan Kendala
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={issueSummary}
                      onChange={(e) => setIssueSummary(e.target.value)}
                      placeholder="Contoh: Tombol unduh PDF warta tidak merespons di browser HP..."
                      className="w-full rounded-xl border border-stone-200 bg-white px-2.5 py-2 text-xs text-stone-900 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowIssueForm(false)}
                      className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={!issueSummary.trim() || isLoading}
                      className="rounded-lg bg-[#7F1D1D] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#68151B] disabled:opacity-50 cursor-pointer"
                    >
                      Susun Draf Tiket
                    </button>
                  </div>
                </form>
              )}

              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 ${
                      msg.role === 'user'
                        ? 'bg-[#7F1D1D] text-white'
                        : msg.isError
                          ? 'border border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300'
                          : 'border border-stone-200 bg-stone-50 text-stone-800 dark:border-stone-700 dark:bg-stone-900/80 dark:text-stone-200'
                    }`}
                  >
                    {msg.ticket ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#7F1D1D] dark:text-amber-300">
                            Draf Tiket Kendala
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              IMPACT_BADGE[msg.ticket.impact]
                            }`}
                          >
                            Dampak: {msg.ticket.impact}
                          </span>
                        </div>
                        <div className="space-y-1 text-[11px] leading-relaxed">
                          <p>
                            <strong>Halaman/Menu:</strong> {msg.ticket.pageMenu}
                          </p>
                          <p>
                            <strong>Ringkasan:</strong> {msg.ticket.summary}
                          </p>
                          <p>
                            <strong>Rincian:</strong> {msg.ticket.details}
                          </p>
                          <p>
                            <strong>Tindak Lanjut:</strong> {msg.ticket.nextStep}
                          </p>
                        </div>
                        <p className="border-t border-stone-200 pt-1.5 text-[10px] italic text-stone-500 dark:border-stone-700 dark:text-stone-400">
                          Read-only: draf ini tidak mengubah data aplikasi.
                        </p>
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.text)}
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200 cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              <span>Tersalin</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Salin Draf Tiket</span>
                            </>
                          )}
                        </button>
                      </div>
                    ) : msg.role === 'assistant' ? (
                      <div className="space-y-2">
                        {renderSafeFormattedText(msg.text)}
                        {!msg.isError && (
                          <div className="flex justify-end pt-1">
                            <button
                              type="button"
                              onClick={() => void handleCopy(msg.id, msg.text)}
                              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-stone-500 hover:bg-stone-200/70 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-stone-800 cursor-pointer"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-600" />
                                  <span>Tersalin</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Salin</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                    )}
                  </div>
                </div>
              ))}

              {isLoading && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2 rounded-2xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-600 dark:border-stone-700 dark:bg-stone-900/80 dark:text-stone-300">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7F1D1D] dark:text-amber-400" />
                    <span>Menyiapkan jawaban...</span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => void handleSubmitChat(e)}
              className="flex items-end gap-2 border-t border-stone-200 bg-white px-3 py-3 dark:border-stone-800 dark:bg-[#161A22]"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={isLoading}
                maxLength={1500}
                placeholder="Tanya jadwal, warta, lagu, atau Alkitab..."
                className="min-h-[42px] flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-900 focus:border-[#7F1D1D] focus:outline-none dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
              />
              <button
                type="submit"
                disabled={!input.trim() || isLoading}
                aria-label="Kirim pertanyaan"
                className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[#7F1D1D] text-white hover:bg-[#68151B] disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
};
