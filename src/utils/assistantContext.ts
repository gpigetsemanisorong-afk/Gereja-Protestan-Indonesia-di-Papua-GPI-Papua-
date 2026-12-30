import { Hymn, HymnBook, PageRoute, PortalDataState } from '../types/church';
import { loadFullKidungCollection } from '../services/kidungDatabase';
import { getActiveBibleContext } from './assistantBibleContext';

export const ASSISTANT_VISIBLE_ROUTES: ReadonlySet<PageRoute> = new Set<PageRoute>([
  'tata-ibadah',
  'liturgi-unsur',
  'jadwal',
  'warta',
  'alkitab-kidung',
  'nyanyian',
  'alkitab',
  'dashboard',
]);

export function getAssistantRouteLabel(route: PageRoute): string {
  switch (route) {
    case 'tata-ibadah':
      return 'Tata Ibadah';
    case 'liturgi-unsur':
      return 'Tata Ibadah (Liturgi Wadah Kategorial)';
    case 'jadwal':
      return 'Jadwal Ibadah';
    case 'warta':
      return 'Warta Jemaat';
    case 'alkitab-kidung':
      return 'Alkitab & Kidung Pujian';
    case 'nyanyian':
      return 'Nyanyian Rohani / Kidung Pujian';
    case 'alkitab':
      return 'Alkitab';
    case 'dashboard':
      return 'Dashboard Majelis';
    default:
      return 'Portal Jemaat';
  }
}

export function getSuggestedPromptsForRoute(route: PageRoute): string[] {
  switch (route) {
    case 'tata-ibadah':
    case 'liturgi-unsur':
      return [
        'Apa tema & bacaan ibadah minggu ini?',
        'Lagu apa saja yang dipakai di Tata Ibadah?',
        'Model liturgi wadah apa saja yang tersedia?',
      ];
    case 'jadwal':
      return [
        'Kapan jadwal ibadah minggu ini?',
        'Ada jadwal ibadah unsur apa saja?',
        'Bagaimana cara membuka Kalender Kegiatan?',
      ];
    case 'warta':
      return [
        'Apa saja pengumuman terbaru di warta?',
        'Kapan edisi warta terbaru diterbitkan?',
      ];
    case 'alkitab-kidung':
    case 'nyanyian':
    case 'alkitab':
      return [
        'Jelaskan konteks singkat ayat minggu ini',
        'Tampilkan syair KJ 1',
        'Cari lagu pujian tentang syukur',
      ];
    case 'dashboard':
      return [
        'Panduan import Word/PDF untuk Warta & Jadwal',
        'Menu apa saja yang bisa dikelola di Dashboard?',
      ];
    default:
      return [
        'Apa jadwal ibadah minggu ini?',
        'Apa tema ayat minggu ini?',
      ];
  }
}

const HYMN_BOOK_RE = /\b(KJ|PKJ|NKB|DSL|NR)\s*(?:no\.?|nomor|#)?\s*(\d{1,3})\s*([a-c])?\b/gi;

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function findRelevantHymnsForQuery(
  query: string,
  portalHymns: Hymn[]
): Promise<Hymn[]> {
  if (!query.trim()) return [];
  let fullCatalog: Hymn[] = [];
  try {
    fullCatalog = await loadFullKidungCollection();
  } catch {
    fullCatalog = [];
  }

  // Merge so admin edits in portalHymns take precedence by ID
  const byId = new Map<string, Hymn>();
  for (const h of fullCatalog) byId.set(h.id, h);
  for (const h of portalHymns) byId.set(h.id, h);
  const allHymns = Array.from(byId.values());

  const matches: Hymn[] = [];
  const addedIds = new Set<string>();
  const addHymn = (h: Hymn) => {
    if (!addedIds.has(h.id) && matches.length < 5) {
      addedIds.add(h.id);
      matches.push(h);
    }
  };

  // 1. Exact book + number matches (e.g., "KJ 1", "PKJ 15", "DSL 114")
  let m: RegExpExecArray | null;
  HYMN_BOOK_RE.lastIndex = 0;
  while ((m = HYMN_BOOK_RE.exec(query)) !== null) {
    const book = m[1].toUpperCase() as HymnBook;
    const num = Number(m[2]);
    const variant = m[3]?.toLowerCase();
    const candidates = allHymns.filter((h) => h.book === book && h.number === num);
    if (variant) {
      const exact = candidates.find(
        (h) => h.id.toLowerCase().endsWith(variant) || h.codeLabel?.toLowerCase().endsWith(variant)
      );
      if (exact) addHymn(exact);
    }
    candidates.forEach(addHymn);
  }

  if (matches.length >= 3) return matches;

  // 2. Keyword / title match
  const normQuery = normalizeText(query);
  const stopWords = new Set([
    'apa', 'ada', 'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'lirik', 'syair', 'lagu',
    'kidung', 'nyanyian', 'pujian', 'tampilkan', 'cari', 'tentang', 'berapa', 'nomor',
    'no', 'tolong', 'dong', 'bisa', 'minta', 'jelaskan', 'makna', 'konteks', 'minggu', 'ini',
  ]);
  const tokens = normQuery
    .split(' ')
    .filter((w) => w.length >= 3 && !stopWords.has(w));

  if (tokens.length > 0) {
    const scored = allHymns
      .map((h) => {
        const titleNorm = normalizeText(h.title);
        const firstVerseNorm = normalizeText(h.verses?.[0]?.text || '');
        let score = 0;
        for (const t of tokens) {
          if (titleNorm.includes(t)) score += 3;
          else if (firstVerseNorm.includes(t)) score += 1;
        }
        return { h, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    scored.forEach((s) => addHymn(s.h));
  }

  return matches;
}

/**
 * Builds a strictly allowlisted, privacy-safe public church snapshot for the AI assistant.
 * Never includes phone numbers, complete personal home addresses, bank account details,
 * individual finances, pastoral prayer details, admin accounts, or credentials.
 */
export async function buildSafeAssistantContext(
  data: PortalDataState,
  route: PageRoute,
  userQuery: string
): Promise<Record<string, unknown>> {
  const unsurCounts = new Map<string, string[]>();
  for (const m of data.unsurLiturgies || []) {
    const list = unsurCounts.get(m.unsur) || [];
    list.push(`${m.modelCode}: ${m.title}`);
    unsurCounts.set(m.unsur, list);
  }

  // Also match hymns mentioned inside current liturgy steps if user asks about worship songs
  const isLiturgySongQuery = /lagu|nyanyian|kidung|kj|pkj|nkb|dsl|nr/i.test(userQuery);
  const queryWithLiturgy =
    isLiturgySongQuery && route.includes('tata-ibadah')
      ? `${userQuery} ${(data.liturgy?.steps || [])
          .map((s) => (s.hymnRef ? `${s.hymnRef.book} ${s.hymnRef.number}` : ''))
          .join(' ')}`
      : userQuery;

  const matchedHymns = await findRelevantHymnsForQuery(queryWithLiturgy, data.hymns || []);

  const bibleContext = getActiveBibleContext();

  return {
    currentPage: getAssistantRouteLabel(route),
    churchName: data.profile.name,
    synod: data.profile.synod,
    klasis: data.profile.klasis,
    ministryTheme: data.profile.ministryTheme,
    weeklyVerse: {
      ref: data.profile.weeklyVerse.ref,
      text: data.profile.weeklyVerse.text,
    },
    vision: data.profile.vision,
    mission: data.profile.mission,
    liturgy: {
      title: data.liturgy.title,
      sundayName: data.liturgy.sundayName,
      date: data.liturgy.date,
      theme: data.liturgy.theme,
      scriptureReading: data.liturgy.scriptureReading,
      preacher: data.liturgy.preacher,
      liturgos: data.liturgy.liturgos,
      steps: (data.liturgy.steps || []).slice(0, 30).map((s) => ({
        section: s.section,
        hymn: s.hymnRef
          ? `${s.hymnRef.book} ${s.hymnRef.number} - ${s.hymnRef.title} (bait ${s.hymnRef.versesToSing})`
          : undefined,
      })),
    },
    unsurLiturgiesSummary: Array.from(unsurCounts.entries()).map(([unsur, titles]) => ({
      unsur,
      modelCount: titles.length,
      titles: titles.slice(0, 4),
    })),
    schedules: (data.schedules || []).slice(0, 30).map((s) => ({
      category: s.category,
      label: [s.unsur, s.sektor, s.unit].filter(Boolean).join(' · ') || undefined,
      title: s.title,
      date: s.date,
      time: s.time,
      location: s.location,
      leader: s.leader,
      liturgos: s.liturgos,
      notes: s.notes,
    })),
    warta: (data.warta || []).slice(0, 3).map((w) => ({
      edition: w.edition,
      title: w.title,
      date: w.date,
      summary: w.summary,
      announcements: (w.announcements || []).slice(0, 20),
      birthdaysCount: (w.birthdays || []).length,
      pastoralCount: (w.pastoralNews || []).length,
    })),
    matchedHymns: matchedHymns.map((h) => ({
      book: h.book,
      number: h.number,
      codeLabel: h.codeLabel,
      title: h.title,
      keySignature: h.keySignature,
      chorus: h.chorus,
      verses: (h.verses || []).slice(0, 8),
    })),
    bibleContext: bibleContext || undefined,
  };
}
