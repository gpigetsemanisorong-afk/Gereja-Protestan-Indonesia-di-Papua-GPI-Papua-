import {
  SektorName,
  ServiceSchedule,
  UnitName,
  UnsurName,
  WartaBirthday,
  WartaItem,
  WartaPastoralNews,
} from '../types/church';

export interface ExtractedDocument {
  fileName: string;
  fileType: 'docx' | 'pdf';
  text: string;
  lines: string[];
  tables: string[][][];
}

const MONTH_PATTERN =
  '(?:Januari|Februari|Pebruari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Nopember|Desember|Jan|Feb|Mar|Apr|Jun|Jul|Agu|Agt|Sep|Sept|Okt|Nov|Des)';
const DAY_PATTERN = '(?:Minggu|Senin|Selasa|Rabu|Kamis|Jumat|Jum\'at|Sabtu)';

const INDONESIAN_DATE_RE = new RegExp(
  `(?:${DAY_PATTERN}\\s*,?\\s*)?\\d{1,2}\\s+${MONTH_PATTERN}\\s+\\d{4}`,
  'i'
);
const SHORT_DATE_RE = new RegExp(
  `(?:${DAY_PATTERN}\\s*,?\\s*)?\\d{1,2}\\s+${MONTH_PATTERN}(?:\\s+\\d{4})?`,
  'i'
);
const NUMERIC_DATE_RE = /\b\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}\b/;
const TIME_RE = /\b(?:pukul\s*|pkl\.?\s*|jam\s*)?([01]?\d|2[0-3])[.:]([0-5]\d)\s*(WIT|WITA|WIB)?\b/i;

function normalizeWhitespace(value: string): string {
  return value.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function stripBulletPrefix(line: string): string {
  return line
    .replace(/^[\s•●▪◦\-*–—►]+/, '')
    .replace(/^\d+[.)]\s+/, '')
    .replace(/^[a-zA-Z][.)]\s+/, '')
    .trim();
}

function cleanFileTitle(fileName: string): string {
  return fileName
    .replace(/\.(docx|pdf|doc)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectDateInText(text: string): string | null {
  const fullMatch = text.match(INDONESIAN_DATE_RE);
  if (fullMatch) return normalizeWhitespace(fullMatch[0]);
  const numMatch = text.match(NUMERIC_DATE_RE);
  if (numMatch) return normalizeWhitespace(numMatch[0]);
  return null;
}

function normalizeTime(raw: string): string {
  const m = raw.match(TIME_RE);
  if (!m) return normalizeWhitespace(raw);
  const hh = m[1].padStart(2, '0');
  const mm = m[2];
  const tz = (m[3] || 'WIT').toUpperCase();
  return `${hh}.${mm} ${tz}`;
}

export function inferUnsur(text: string): UnsurName | undefined {
  const upper = text.toUpperCase();
  if (/\bPERWATA\b/.test(upper) || /\bWANITA\b/.test(upper)) return 'PERWATA';
  if (/\bPERPRI\b/.test(upper) || /\bPRIA\b/.test(upper) || /\bPKB\b/.test(upper)) return 'PERPRI';
  if (/\bLANSIA\b/.test(upper) || /LANJUT USIA/.test(upper)) return 'LANSIA';
  if (/\bPAR\b/.test(upper) || /ANAK\s*(?:&|DAN)?\s*REMAJA/.test(upper)) return 'PAR';
  if (/\bPP\b/.test(upper) || /\bPEMUDA\b/.test(upper)) return 'PP';
  return undefined;
}

export function inferSektor(text: string): SektorName | undefined {
  const lower = text.toLowerCase();
  if (lower.includes('filadelfia') || lower.includes('philadelfia')) return 'Sektor Filadelfia';
  if (lower.includes('petra')) return 'Sektor Petra';
  return undefined;
}

export function inferUnit(text: string): UnitName | undefined {
  const lower = text.toLowerCase();
  if (lower.includes('siloam')) return 'Unit Siloam';
  if (lower.includes('rehoboth') || lower.includes('rehobot')) return 'Unit Rehoboth';
  if (lower.includes('pniel') || lower.includes('peniel')) return 'Unit Pniel';
  if (lower.includes('silo')) return 'Unit Silo';
  return undefined;
}

function inferCategory(
  rawText: string,
  fallback: ServiceSchedule['category']
): ServiceSchedule['category'] {
  const lower = rawText.toLowerCase();
  if (inferUnsur(rawText) || /\bunsur\b|\bwadah\b|\bkategorial\b/.test(lower)) return 'Unsur';
  if (
    inferSektor(rawText) ||
    inferUnit(rawText) ||
    /\bsektor\b|\bunit\b|\bkeluarga\b|\bkel\.\b|\brumah tangga\b/.test(lower)
  ) {
    return 'Sektor/Unit';
  }
  if (/ibadah minggu|minggu pagi|minggu sore|ibadah raya|minggu sengsara|paskah|natal/.test(lower)) {
    return 'Ibadah Minggu';
  }
  return fallback;
}

function isLikelyHeading(line: string): boolean {
  const clean = normalizeWhitespace(line);
  if (!clean || clean.length > 90) return false;
  return /^[A-Z0-9\s.&,:/\-()]+$/.test(clean) && /[A-Z]{3,}/.test(clean);
}

type WartaSection = 'header' | 'announcements' | 'birthdays' | 'pastoral';

function detectWartaSection(line: string): WartaSection | null {
  const clean = stripBulletPrefix(line).replace(/[:\-–—]+$/, '').trim();
  const lower = clean.toLowerCase();
  if (clean.length > 85) return null;

  if (
    /^(hari\s+ulang\s+tahun|ulang\s+tahun|hut\b|daftar\s+hut|warga\s+berhari\s+ulang|berbahagia\s+hut)/.test(
      lower
    ) ||
    (/\bhut\b/.test(lower) && /jemaat|kelahiran|pernikahan|warga|pekan|minggu/.test(lower))
  ) {
    return 'birthdays';
  }

  if (
    /^(berita\s+pastoral|pastoral|pokok\s+doa|jemaat\s+sakit|warga\s+sakit|daftar\s+sakit|berita\s+duka|duka\s+cita|berita\s+sukacita|pergumulan\s+jemaat)/.test(
      lower
    )
  ) {
    return 'pastoral';
  }

  if (
    /^(pengumuman|informasi|warta\s+pelayanan|agenda|kegiatan|berita\s+jemaat|himbauan|pemberitahuan|jadwal\s+kegiatan|lain[\s\-]?lain)/.test(
      lower
    )
  ) {
    return 'announcements';
  }

  return null;
}

function inferPastoralType(text: string): WartaPastoralNews['type'] {
  const lower = text.toLowerCase();
  if (/duka|meninggal|tutup usia|berpulang|pemakaman|melayat/.test(lower)) return 'Duka';
  if (/sukacita|kelahiran|lahir|menikah|nikah|pernikahan|syukur|baptis|sidi|wisuda|lulus/.test(lower)) {
    return 'Sukacita';
  }
  return 'Sakit';
}

function parseBirthdayLine(raw: string): WartaBirthday | null {
  const clean = stripBulletPrefix(raw);
  if (clean.length < 3) return null;
  if (/^(no\.?|nama|tanggal|tgl|unit|sektor)\b/i.test(clean) && clean.includes('|')) {
    return null;
  }

  // Table/pipe/tab format
  if (clean.includes('|') || clean.includes('\t')) {
    const parts = clean
      .split(/[|\t]+/)
      .map((p) => normalizeWhitespace(p))
      .filter(Boolean);
    // Drop leading row number like "1"
    const cols = parts.length >= 3 && /^\d+\.?$/.test(parts[0]) ? parts.slice(1) : parts;
    if (cols.length >= 2) {
      const name = cols[0];
      const dateCol = cols.find((c, idx) => idx > 0 && (SHORT_DATE_RE.test(c) || NUMERIC_DATE_RE.test(c))) || cols[1];
      const unitCol =
        cols.find((c, idx) => idx > 0 && c !== dateCol) || inferUnit(clean) || inferSektor(clean) || '-';
      if (name.length >= 2) {
        return { name, date: dateCol || '-', unit: unitCol || '-' };
      }
    }
  }

  // Free-text format: "Bpk. Yohanis Pattinama (18 Nov) - Unit Silo"
  const unit = inferUnit(clean) || inferSektor(clean) || '-';
  const dateMatch = clean.match(SHORT_DATE_RE) || clean.match(NUMERIC_DATE_RE);
  const date = dateMatch ? normalizeWhitespace(dateMatch[0]) : '-';

  let name = clean;
  if (dateMatch && dateMatch[0]) {
    name = name.replace(dateMatch[0], ' ');
  }
  if (unit !== '-') {
    name = name.replace(new RegExp(unit, 'ig'), ' ');
  }
  name = name
    .replace(/\(\s*\)/g, ' ')
    .replace(/[\-|–—,:;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (name.length < 2) return null;
  return { name, date, unit };
}

function parsePastoralLine(raw: string, contextType: WartaPastoralNews['type']): WartaPastoralNews | null {
  const clean = stripBulletPrefix(raw);
  if (clean.length < 3) return null;
  if (/^(no\.?|jenis|nama|keterangan|detail)\b/i.test(clean) && clean.includes('|')) {
    return null;
  }

  if (clean.includes('|') || clean.includes('\t')) {
    const parts = clean
      .split(/[|\t]+/)
      .map((p) => normalizeWhitespace(p))
      .filter(Boolean);
    const cols = parts.length >= 3 && /^\d+\.?$/.test(parts[0]) ? parts.slice(1) : parts;
    if (cols.length >= 2) {
      const firstIsType = /^(sakit|duka|sukacita|duka cita)$/i.test(cols[0]);
      if (firstIsType && cols.length >= 3) {
        return {
          type: inferPastoralType(cols[0]),
          name: cols[1],
          detail: cols.slice(2).join(' - '),
        };
      }
      return {
        type: inferPastoralType(clean),
        name: cols[0],
        detail: cols.slice(1).join(' - '),
      };
    }
  }

  const inferred = inferPastoralType(clean);
  const type = /sakit|duka|meninggal|sukacita|lahir|nikah|syukur/i.test(clean) ? inferred : contextType;
  const split = clean.split(/\s*[:\-–—]\s+/);
  if (split.length >= 2) {
    return {
      type,
      name: normalizeWhitespace(split[0].replace(/^(sakit|duka|sukacita)\s*/i, '') || split[0]),
      detail: normalizeWhitespace(split.slice(1).join(' - ')),
    };
  }
  return {
    type,
    name: clean.slice(0, 60),
    detail: clean,
  };
}

function extractBirthdaysFromTables(tables: string[][][]): WartaBirthday[] {
  const results: WartaBirthday[] = [];
  for (const table of tables) {
    if (table.length < 2) continue;
    const header = table[0].map((c) => c.toLowerCase()).join(' ');
    const isBirthdayTable =
      /nama/.test(header) && (/hut|ulang|tanggal|tgl|lahir/.test(header) || /unit|sektor/.test(header));
    if (!isBirthdayTable || /ibadah|pelayan|liturgos|lokasi|tempat/.test(header)) continue;

    const nameIdx = table[0].findIndex((c) => /nama|warga|jemaat/.test(c.toLowerCase()));
    const dateIdx = table[0].findIndex((c) => /tanggal|tgl|hut|ulang/.test(c.toLowerCase()));
    const unitIdx = table[0].findIndex((c) => /unit|sektor|unsur|kel/.test(c.toLowerCase()));

    for (let i = 1; i < table.length; i++) {
      const row = table[i];
      const name = normalizeWhitespace(row[nameIdx >= 0 ? nameIdx : 0] || '');
      if (!name) continue;
      const date = normalizeWhitespace(row[dateIdx >= 0 ? dateIdx : 1] || '-') || '-';
      const unit =
        normalizeWhitespace(row[unitIdx >= 0 ? unitIdx : 2] || '') ||
        inferUnit(row.join(' ')) ||
        inferSektor(row.join(' ')) ||
        '-';
      results.push({ name, date, unit });
    }
  }
  return results;
}

function extractPastoralFromTables(tables: string[][][]): WartaPastoralNews[] {
  const results: WartaPastoralNews[] = [];
  for (const table of tables) {
    if (table.length < 2) continue;
    const header = table[0].map((c) => c.toLowerCase()).join(' ');
    const isPastoralTable = /sakit|duka|sukacita|pastoral|pergumulan/.test(header);
    if (!isPastoralTable) continue;

    const typeIdx = table[0].findIndex((c) => /jenis|kategori|tipe|berita/.test(c.toLowerCase()));
    const nameIdx = table[0].findIndex((c) => /nama|keluarga|warga|jemaat/.test(c.toLowerCase()));
    const detailIdx = table[0].findIndex((c) => /keterangan|detail|ket|alamat|rumah sakit|catatan/.test(c.toLowerCase()));

    for (let i = 1; i < table.length; i++) {
      const row = table[i];
      const joined = row.join(' ');
      if (!normalizeWhitespace(joined)) continue;
      const type = inferPastoralType(typeIdx >= 0 ? row[typeIdx] || joined : joined);
      const name = normalizeWhitespace(row[nameIdx >= 0 ? nameIdx : typeIdx === 0 ? 1 : 0] || '');
      const detail = normalizeWhitespace(row[detailIdx >= 0 ? detailIdx : row.length - 1] || joined);
      if (!name) continue;
      results.push({ type, name, detail });
    }
  }
  return results;
}

export function parseWartaFromText(
  fileName: string,
  text: string,
  tables: string[][][] = []
): WartaItem {
  const rawLines = text
    .split(/\r\n|\n/)
    .map((l) => normalizeWhitespace(l))
    .filter(Boolean);

  const fallbackTitle = cleanFileTitle(fileName) || 'Warta Jemaat';
  let title = '';
  let edition = '';
  let date = '';
  let summary = '';

  const announcements: string[] = [];
  const birthdays: WartaBirthday[] = extractBirthdaysFromTables(tables);
  const pastoralNews: WartaPastoralNews[] = extractPastoralFromTables(tables);
  const unmatchedHeaderLines: string[] = [];

  let currentSection: WartaSection = 'header';
  let currentPastoralType: WartaPastoralNews['type'] = 'Sakit';

  for (const line of rawLines) {
    // Check explicit metadata lines anywhere near the top
    if (currentSection === 'header') {
      if (!edition) {
        const edMatch =
          line.match(/edisi\s*[:\-–]?\s*(.+)/i) ||
          line.match(/\b(no\.?|nomor)\s*[:\-–]?\s*([0-9]+\s*(?:\/\s*[\w.\s]+)?)/i);
        if (edMatch) {
          edition = normalizeWhitespace(edMatch[0]);
          if (edMatch[0].length >= line.length * 0.65) continue;
        }
      }
      if (!date) {
        const detected = detectDateInText(line);
        if (detected) {
          date = detected;
        }
      }
      if (!summary) {
        const sumMatch = line.match(/^(?:tema|ringkasan|ikhtisar|sub\s*tema|nats|bacaan)\s*[:\-–]\s*(.+)/i);
        if (sumMatch) {
          summary = normalizeWhitespace(sumMatch[0]);
          continue;
        }
      }
      if (!title && /warta\s+jemaat|warta\s+minggu|warta\s+pelayanan|buletin/i.test(line)) {
        title = line.length <= 100 ? line : line.slice(0, 100);
        continue;
      }
    }

    const nextSection = detectWartaSection(line);
    if (nextSection) {
      currentSection = nextSection;
      if (nextSection === 'pastoral') {
        currentPastoralType = inferPastoralType(line);
      }
      continue;
    }

    // Sub-headings within pastoral section
    if (currentSection === 'pastoral') {
      if (/^(sakit|jemaat sakit|warga sakit)\s*:?$/i.test(line)) {
        currentPastoralType = 'Sakit';
        continue;
      }
      if (/^(duka|berita duka|duka cita)\s*:?$/i.test(line)) {
        currentPastoralType = 'Duka';
        continue;
      }
      if (/^(sukacita|berita sukacita|ucapan syukur)\s*:?$/i.test(line)) {
        currentPastoralType = 'Sukacita';
        continue;
      }
    }

    if (currentSection === 'birthdays') {
      const bday = parseBirthdayLine(line);
      if (bday) {
        const exists = birthdays.some(
          (b) => b.name.toLowerCase() === bday.name.toLowerCase() && b.date === bday.date
        );
        if (!exists) birthdays.push(bday);
      }
    } else if (currentSection === 'pastoral') {
      const item = parsePastoralLine(line, currentPastoralType);
      if (item) {
        const exists = pastoralNews.some(
          (p) => p.name.toLowerCase() === item.name.toLowerCase() && p.detail === item.detail
        );
        if (!exists) pastoralNews.push(item);
      }
    } else if (currentSection === 'announcements') {
      const cleaned = stripBulletPrefix(line);
      if (cleaned.length >= 4 && !/^(no\.?|keterangan|uraian)$/i.test(cleaned)) {
        announcements.push(cleaned);
      }
    } else {
      // Header lines that weren't metadata
      if (!title && line.length >= 5 && line.length <= 90) {
        title = line;
      } else if (line.length >= 8) {
        unmatchedHeaderLines.push(stripBulletPrefix(line));
      }
    }
  }

  // Fallback so admins never lose text from unstructured Word/PDF files
  if (announcements.length === 0 && unmatchedHeaderLines.length > 0) {
    announcements.push(...unmatchedHeaderLines);
  }
  if (!summary && unmatchedHeaderLines.length > 0 && announcements !== unmatchedHeaderLines) {
    summary = unmatchedHeaderLines[0];
  }
  if (!date) {
    date = detectDateInText(text) || new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }
  if (!edition) {
    edition = `Edisi Impor (${date})`;
  }
  if (!title) {
    title = fallbackTitle;
  }

  return {
    id: `warta-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    edition,
    title,
    date,
    summary,
    announcements,
    birthdays,
    pastoralNews,
    allowPdfDownload: true,
    pdfUrl: '',
  };
}

interface ScheduleColumnMap {
  category: number;
  unsur: number;
  sektor: number;
  unit: number;
  title: number;
  date: number;
  time: number;
  location: number;
  leader: number;
  liturgos: number;
  notes: number;
}

function isLikelyScheduleHeaderCell(cell: string): boolean {
  const clean = cell.trim();
  if (!clean || clean.length > 34) return false;
  if (TIME_RE.test(clean) || SHORT_DATE_RE.test(clean) || NUMERIC_DATE_RE.test(clean)) return false;
  if (/\b(pdt|pnt|dkn|ev|kel|bpk|ibu|sdr|sdri)\.\s/i.test(clean)) return false;
  if (/\d{2,}/.test(clean)) return false;
  return true;
}

function detectScheduleColumns(headerRow: string[]): { map: ScheduleColumnMap; score: number } {
  const map: ScheduleColumnMap = {
    category: -1,
    unsur: -1,
    sektor: -1,
    unit: -1,
    title: -1,
    date: -1,
    time: -1,
    location: -1,
    leader: -1,
    liturgos: -1,
    notes: -1,
  };

  let score = 0;
  headerRow.forEach((cell, idx) => {
    if (!isLikelyScheduleHeaderCell(cell)) return;
    const h = cell.toLowerCase().trim();
    if (!h) return;
    if (map.category < 0 && /^(kategori|jenis)(\s|$|\/)/.test(h)) {
      map.category = idx;
      score += 2;
    } else if (map.unsur < 0 && /^(unsur|wadah|kategorial)(\s|$|\/)/.test(h)) {
      map.unsur = idx;
      score += 2;
    } else if (map.sektor < 0 && /^sektor(\s|$|\/)/.test(h)) {
      map.sektor = idx;
      score += 2;
    } else if (map.unit < 0 && /^unit(\s|$|\/)/.test(h)) {
      map.unit = idx;
      score += 2;
    } else if (map.liturgos < 0 && /(liturgos|liturgi|pendamping)/.test(h)) {
      map.liturgos = idx;
      score += 2;
    } else if (map.leader < 0 && /(pelayan|pemimpin|khotbah|pengkhotbah|\bpf\b|pendeta|majelis)/.test(h)) {
      map.leader = idx;
      score += 2;
    } else if (map.date < 0 && /(tanggal|tgl|hari)/.test(h)) {
      map.date = idx;
      score += 2;
    } else if (map.time < 0 && /(waktu|jam|pukul)/.test(h)) {
      map.time = idx;
      score += 2;
    } else if (map.location < 0 && /(lokasi|tempat|rumah|keluarga|alamat|gedung)/.test(h)) {
      map.location = idx;
      score += 2;
    } else if (map.notes < 0 && /(catatan|keterangan|\bket\b|tema|bacaan)/.test(h)) {
      map.notes = idx;
      score += 1;
    } else if (map.title < 0 && /(judul|kegiatan|acara|nama|jenis\s+ibadah|ibadah)/.test(h)) {
      map.title = idx;
      score += 2;
    }
  });

  return { map, score };
}

function isLikelyScheduleHeaderRow(row: string[]): boolean {
  const nonEmpty = row.map((c) => c.trim()).filter(Boolean);
  if (nonEmpty.length < 2) return false;
  if (row.some((c) => TIME_RE.test(c) || INDONESIAN_DATE_RE.test(c) || NUMERIC_DATE_RE.test(c))) {
    return false;
  }
  const { score } = detectScheduleColumns(row);
  return score >= 4;
}

function buildSchedule(
  partial: Partial<ServiceSchedule>,
  index: number,
  contextCategory: ServiceSchedule['category'],
  contextUnsur?: UnsurName,
  contextSektor?: SektorName,
  contextUnit?: UnitName
): ServiceSchedule {
  const combinedText = [
    partial.category,
    partial.title,
    partial.location,
    partial.notes,
    partial.unsur,
    partial.sektor,
    partial.unit,
  ]
    .filter(Boolean)
    .join(' ');

  const explicitUnsur = partial.unsur || inferUnsur(combinedText);
  const explicitSektor = partial.sektor || inferSektor(combinedText);
  const explicitUnit = partial.unit || inferUnit(combinedText);

  let category: ServiceSchedule['category'] = partial.category
    ? partial.category
    : explicitUnsur
      ? 'Unsur'
      : explicitSektor || explicitUnit
        ? 'Sektor/Unit'
        : inferCategory(combinedText, contextCategory);

  const unsur = category === 'Unsur' ? explicitUnsur || contextUnsur || 'PAR' : undefined;
  const sektor = category === 'Sektor/Unit' ? explicitSektor || contextSektor : undefined;
  const unit = category === 'Sektor/Unit' ? explicitUnit || contextUnit : undefined;

  const location = normalizeWhitespace(partial.location || 'Gedung Gereja GPI Getsemani, Malanu');

  return {
    id: `sch-import-${Date.now()}-${index}`,
    category,
    unsur,
    sektor,
    unit,
    title: normalizeWhitespace(partial.title || 'Ibadah Jemaat'),
    date: normalizeWhitespace(partial.date || '-'),
    time: partial.time ? normalizeTime(partial.time) : '09.00 WIT',
    location,
    mapsQuery: location,
    leader: normalizeWhitespace(partial.leader || 'Majelis Jemaat'),
    liturgos: partial.liturgos ? normalizeWhitespace(partial.liturgos) : undefined,
    notes: partial.notes ? normalizeWhitespace(partial.notes) : undefined,
  };
}

export function parseSchedulesFromTableRows(tables: string[][][]): ServiceSchedule[] {
  const results: ServiceSchedule[] = [];
  let rowCounter = 0;

  for (const table of tables) {
    if (table.length < 2) continue;

    // Look for header row within first 3 rows
    let headerIdx = -1;
    let bestMap: ScheduleColumnMap | null = null;
    let bestScore = 0;

    for (let r = 0; r < Math.min(3, table.length); r++) {
      const { map, score } = detectScheduleColumns(table[r]);
      if (score > bestScore && score >= 4) {
        bestScore = score;
        bestMap = map;
        headerIdx = r;
      }
    }

    if (!bestMap || headerIdx < 0) continue;

    let contextCategory: ServiceSchedule['category'] = 'Ibadah Minggu';
    let contextUnsur: UnsurName | undefined;
    let contextSektor: SektorName | undefined;
    let contextUnit: UnitName | undefined;

    for (let r = headerIdx + 1; r < table.length; r++) {
      const row = table[r].map((c) => normalizeWhitespace(c));
      const nonEmpty = row.filter(Boolean);
      if (nonEmpty.length === 0) continue;

      // Single merged section row inside table
      if (nonEmpty.length === 1 && row.length >= 2) {
        const heading = nonEmpty[0];
        if (isLikelyHeading(heading) || /ibadah|sektor|unit|unsur|wadah/i.test(heading)) {
          contextCategory = inferCategory(heading, contextCategory);
          contextUnsur = inferUnsur(heading) || contextUnsur;
          contextSektor = inferSektor(heading) || contextSektor;
          contextUnit = inferUnit(heading) || contextUnit;
          continue;
        }
      }

      // Skip repeated header rows
      if (isLikelyScheduleHeaderRow(row)) continue;

      const rawCat = bestMap.category >= 0 ? row[bestMap.category] : '';
      const rawUnsur = bestMap.unsur >= 0 ? row[bestMap.unsur] : '';
      const rawSektor = bestMap.sektor >= 0 ? row[bestMap.sektor] : '';
      const rawUnit = bestMap.unit >= 0 ? row[bestMap.unit] : '';
      const rawDate = bestMap.date >= 0 ? row[bestMap.date] : '';
      const rawTime = bestMap.time >= 0 ? row[bestMap.time] : '';
      const rawLocation = bestMap.location >= 0 ? row[bestMap.location] : '';
      const rawLeader = bestMap.leader >= 0 ? row[bestMap.leader] : '';
      const rawLiturgos = bestMap.liturgos >= 0 ? row[bestMap.liturgos] : '';
      const rawNotes = bestMap.notes >= 0 ? row[bestMap.notes] : '';
      let rawTitle = bestMap.title >= 0 ? row[bestMap.title] : '';

      if (!rawTitle && !rawDate && !rawLocation && !rawLeader) continue;
      if (!rawTitle) {
        rawTitle = rawUnsur
          ? `Ibadah ${rawUnsur}`
          : rawUnit
            ? `Ibadah ${rawUnit}`
            : rawSektor
              ? `Ibadah ${rawSektor}`
              : 'Ibadah Jemaat';
      }

      // If date cell also contains time, split cleanly
      let finalDate = rawDate;
      let finalTime = rawTime;
      if (rawDate && !rawTime && TIME_RE.test(rawDate)) {
        const tm = rawDate.match(TIME_RE);
        if (tm) {
          finalTime = normalizeTime(tm[0]);
          finalDate = normalizeWhitespace(rawDate.replace(tm[0], '').replace(/[,/|\-]+$/, ''));
        }
      }

      const categoryFromCell = rawCat ? inferCategory(rawCat, contextCategory) : undefined;
      rowCounter++;
      results.push(
        buildSchedule(
          {
            category: categoryFromCell,
            unsur: inferUnsur(rawUnsur || rawCat),
            sektor: inferSektor(rawSektor || rawCat || rawUnit),
            unit: inferUnit(rawUnit || rawSektor || rawLocation),
            title: rawTitle,
            date: finalDate,
            time: finalTime,
            location: rawLocation,
            leader: rawLeader,
            liturgos: rawLiturgos,
            notes: rawNotes,
          },
          rowCounter,
          contextCategory,
          contextUnsur,
          contextSektor,
          contextUnit
        )
      );
    }
  }

  return results;
}

export function parseSchedulesFromText(text: string): ServiceSchedule[] {
  const lines = text
    .split(/\r\n|\n/)
    .map((l) => normalizeWhitespace(l))
    .filter(Boolean);

  const results: ServiceSchedule[] = [];
  let rowCounter = 0;

  let contextCategory: ServiceSchedule['category'] = 'Ibadah Minggu';
  let contextUnsur: UnsurName | undefined;
  let contextSektor: SektorName | undefined;
  let contextUnit: UnitName | undefined;

  // Support key: value block entries
  let block: Partial<ServiceSchedule> | null = null;
  const flushBlock = () => {
    if (block && (block.title || block.date || block.location || block.leader)) {
      rowCounter++;
      results.push(buildSchedule(block, rowCounter, contextCategory, contextUnsur, contextSektor, contextUnit));
    }
    block = null;
  };

  for (const rawLine of lines) {
    const line = stripBulletPrefix(rawLine);
    if (!line) continue;

    // Detect section headings
    if (
      line.length <= 70 &&
      !TIME_RE.test(line) &&
      !line.includes('|') &&
      !line.includes('\t') &&
      /^(ibadah\s+minggu|ibadah\s+unsur|wadah\s+kategorial|ibadah\s+sektor|ibadah\s+unit|sektor\s+filadelfia|sektor\s+petra|unit\s+rehoboth|unit\s+silo|unit\s+pniel|unit\s+siloam|par\b|pp\b|perwata\b|perpri\b|lansia\b)/i.test(
        line
      )
    ) {
      flushBlock();
      contextCategory = inferCategory(line, contextCategory);
      const u = inferUnsur(line);
      const s = inferSektor(line);
      const un = inferUnit(line);
      if (u) contextUnsur = u;
      if (s) contextSektor = s;
      if (un) contextUnit = un;
      continue;
    }

    // Check pipe / tab / semicolon delimited line (typical from PDF table rows)
    if (/[|\t;]/.test(line)) {
      const cols = line
        .split(/[|\t;]+/)
        .map((c) => normalizeWhitespace(c))
        .filter(Boolean);

      // Skip table header rows
      if (isLikelyScheduleHeaderRow(cols)) {
        flushBlock();
        continue;
      }

      if (cols.length >= 2) {
        flushBlock();
        const trimmed = cols.length >= 3 && /^\d+\.?$/.test(cols[0]) ? cols.slice(1) : cols;
        const dateIdx = trimmed.findIndex((c) => SHORT_DATE_RE.test(c) || NUMERIC_DATE_RE.test(c));
        const timeIdx = trimmed.findIndex((c) => TIME_RE.test(c));

        const title = trimmed[0] || 'Ibadah Jemaat';
        let date = dateIdx >= 0 ? trimmed[dateIdx] : '';
        let time = timeIdx >= 0 ? trimmed[timeIdx] : '';

        if (dateIdx >= 0 && dateIdx === timeIdx) {
          const tm = date.match(TIME_RE);
          if (tm) {
            time = normalizeTime(tm[0]);
            date = normalizeWhitespace(date.replace(tm[0], '').replace(/[,/|\-]+$/, ''));
          }
        }

        const remaining = trimmed.filter((_, idx) => idx !== 0 && idx !== dateIdx && idx !== timeIdx);
        const location = remaining[0] || '';
        const leader = remaining[1] || '';
        const liturgos = remaining[2] || '';
        const notes = remaining.slice(3).join(' - ');

        rowCounter++;
        results.push(
          buildSchedule(
            { title, date, time, location, leader, liturgos, notes },
            rowCounter,
            contextCategory,
            contextUnsur,
            contextSektor,
            contextUnit
          )
        );
        continue;
      }
    }

    // Check key: value labeled block style
    const kv = line.match(
      /^(judul|ibadah|acara|hari\s*\/\s*tanggal|tanggal|tgl|hari|waktu|jam|pukul|tempat|lokasi|rumah|pelayan|pf|pemimpin|khotbah|liturgos|catatan|keterangan|ket)\s*[:\-]\s*(.+)$/i
    );
    if (kv) {
      const key = kv[1].toLowerCase().replace(/\s+/g, '');
      const val = normalizeWhitespace(kv[2]);
      if (/^(judul|ibadah|acara)$/.test(key)) {
        if (block && (block.title || block.date)) flushBlock();
        block = { ...(block || {}), title: val };
      } else {
        if (!block) block = {};
        if (/tanggal|tgl|hari/.test(key)) {
          block.date = val;
          if (!block.time && TIME_RE.test(val)) {
            const tm = val.match(TIME_RE);
            if (tm) {
              block.time = normalizeTime(tm[0]);
              block.date = normalizeWhitespace(val.replace(tm[0], '').replace(/[,/|\-]+$/, ''));
            }
          }
        } else if (/waktu|jam|pukul/.test(key)) {
          block.time = normalizeTime(val);
        } else if (/tempat|lokasi|rumah/.test(key)) {
          block.location = val;
        } else if (/pelayan|pf|pemimpin|khotbah/.test(key)) {
          block.leader = val;
        } else if (/liturgos/.test(key)) {
          block.liturgos = val;
        } else if (/catatan|keterangan|ket/.test(key)) {
          block.notes = val;
        }
      }
      continue;
    }

    // Free-form single line containing time or date (e.g. "Ibadah Minggu Pagi, Minggu 22 Nov 2026 09.00 WIT di Gedung Gereja - Pdt. Y. Pattinama")
    if (TIME_RE.test(line) && (SHORT_DATE_RE.test(line) || NUMERIC_DATE_RE.test(line) || /ibadah|unit|sektor|par|pp|perwata|perpri|lansia/i.test(line))) {
      flushBlock();
      const timeMatch = line.match(TIME_RE);
      const dateMatch = line.match(INDONESIAN_DATE_RE) || line.match(SHORT_DATE_RE) || line.match(NUMERIC_DATE_RE);
      const time = timeMatch ? normalizeTime(timeMatch[0]) : '09.00 WIT';
      const date = dateMatch ? normalizeWhitespace(dateMatch[0]) : '-';

      let rest = line;
      if (timeMatch) rest = rest.replace(timeMatch[0], ' ');
      if (dateMatch) rest = rest.replace(dateMatch[0], ' ');
      rest = normalizeWhitespace(rest);

      const parts = rest.split(/\s+(?:\-|–|—)\s+/).map((p) => normalizeWhitespace(p)).filter(Boolean);
      const mainPart = parts[0] || rest;
      const leader = parts.length >= 2 ? parts[1] : '';
      const locSplit = mainPart.split(/\s+(?:di|tempat\s*:?)\s+/i);
      const title = normalizeWhitespace(locSplit[0] || 'Ibadah Jemaat').replace(/[,;:\-]+$/, '');
      const location = locSplit.length >= 2 ? normalizeWhitespace(locSplit.slice(1).join(' ')) : '';

      rowCounter++;
      results.push(
        buildSchedule(
          { title, date, time, location, leader },
          rowCounter,
          contextCategory,
          contextUnsur,
          contextSektor,
          contextUnit
        )
      );
    }
  }

  flushBlock();
  return results;
}

export function parseDocumentForWarta(doc: ExtractedDocument): WartaItem {
  return parseWartaFromText(doc.fileName, doc.text, doc.tables);
}

export function parseDocumentForSchedules(doc: ExtractedDocument): ServiceSchedule[] {
  const fromTables = parseSchedulesFromTableRows(doc.tables);
  if (fromTables.length > 0) return fromTables;
  return parseSchedulesFromText(doc.text);
}
