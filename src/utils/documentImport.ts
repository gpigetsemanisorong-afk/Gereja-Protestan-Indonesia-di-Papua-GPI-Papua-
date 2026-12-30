import { ExtractedDocument } from './documentParsers';

export type { ExtractedDocument } from './documentParsers';
export {
  parseDocumentForSchedules,
  parseDocumentForWarta,
  parseSchedulesFromTableRows,
  parseSchedulesFromText,
  parseWartaFromText,
} from './documentParsers';

const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024; // 15 MB

function extractTablesFromHtmlSafely(html: string): string[][][] {
  if (typeof DOMParser === 'undefined' || !html.trim()) return [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const tables: string[][][] = [];

  doc.querySelectorAll('table').forEach((tableEl) => {
    const rows: string[][] = [];
    tableEl.querySelectorAll('tr').forEach((tr) => {
      const cells: string[] = [];
      tr.querySelectorAll('th, td').forEach((cell) => {
        const text = (cell.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
        cells.push(text);
      });
      if (cells.some((c) => c.length > 0)) {
        rows.push(cells);
      }
    });
    if (rows.length > 0) {
      tables.push(rows);
    }
  });

  return tables;
}

function buildTextFromDocxHtml(html: string): string {
  if (typeof DOMParser === 'undefined' || !html.trim()) return '';
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const lines: string[] = [];

  const visit = (node: Element) => {
    const tag = node.tagName.toLowerCase();
    if (tag === 'table') {
      node.querySelectorAll('tr').forEach((tr) => {
        const cells = Array.from(tr.querySelectorAll('th, td'))
          .map((c) => (c.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim())
          .filter(Boolean);
        if (cells.length > 0) {
          lines.push(cells.join(' | '));
        }
      });
      return;
    }
    if (/^(h[1-6]|p|li|blockquote)$/.test(tag)) {
      const text = (node.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
      if (text) lines.push(text);
      return;
    }
    Array.from(node.children).forEach(visit);
  };

  Array.from(doc.body.children).forEach(visit);
  return lines.join('\n');
}

async function extractFromDocx(file: File): Promise<ExtractedDocument> {
  const arrayBuffer = await file.arrayBuffer();
  const mammothModule = await import('mammoth');
  const mammoth = mammothModule.default ?? mammothModule;

  const [htmlResult, rawResult] = await Promise.all([
    mammoth.convertToHtml({ arrayBuffer }),
    mammoth.extractRawText({ arrayBuffer }),
  ]);

  const tables = extractTablesFromHtmlSafely(htmlResult.value || '');
  const structuredText = buildTextFromDocxHtml(htmlResult.value || '');
  const text = (structuredText || rawResult.value || '').trim();

  if (!text) {
    throw new Error(
      'File Word tidak berisi teks yang dapat dibaca. Pastikan isi dokumen bukan sekadar gambar tempelan.'
    );
  }

  return {
    fileName: file.name,
    fileType: 'docx',
    text,
    lines: text
      .split(/\r\n|\n/)
      .map((l) => l.trim())
      .filter(Boolean),
    tables,
  };
}

interface PdfTextItemLike {
  str?: string;
  transform?: number[];
  width?: number;
}

async function extractFromPdf(file: File): Promise<ExtractedDocument> {
  const arrayBuffer = await file.arrayBuffer();
  const [pdfjsLib, workerModule] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);

  const workerUrl = workerModule.default;
  if (pdfjsLib.GlobalWorkerOptions && workerUrl) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
  }

  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;

  const allLines: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const items = (content.items as PdfTextItemLike[]).filter(
      (item) => typeof item.str === 'string' && item.str.trim().length > 0 && Array.isArray(item.transform)
    );

    // Group items by Y-coordinate tolerance so columns on the same row stay aligned
    const rows: { y: number; items: { x: number; endX: number; text: string }[] }[] = [];
    const yTolerance = 4.5;

    for (const item of items) {
      const text = item.str!.replace(/\u00a0/g, ' ').trim();
      if (!text) continue;
      const x = item.transform![4];
      const y = item.transform![5];
      const width = item.width || 0;

      let row = rows.find((r) => Math.abs(r.y - y) <= yTolerance);
      if (!row) {
        row = { y, items: [] };
        rows.push(row);
      }
      row.items.push({ x, endX: x + width, text });
    }

    rows.sort((a, b) => b.y - a.y);

    for (const row of rows) {
      row.items.sort((a, b) => a.x - b.x);
      let line = '';
      let prevEndX = 0;

      row.items.forEach((seg, idx) => {
        if (idx === 0) {
          line = seg.text;
        } else {
          const gap = seg.x - prevEndX;
          line += gap > 16 ? ` | ${seg.text}` : ` ${seg.text}`;
        }
        prevEndX = Math.max(prevEndX, seg.endX);
      });

      const cleaned = line.replace(/\s+/g, ' ').trim();
      if (cleaned) allLines.push(cleaned);
    }
  }

  const text = allLines.join('\n').trim();
  if (!text) {
    throw new Error(
      'File PDF ini tidak berisi teks yang dapat dibaca (kemungkinan hasil scan gambar). Gunakan PDF hasil ekspor Word atau file .docx.'
    );
  }

  return {
    fileName: file.name,
    fileType: 'pdf',
    text,
    lines: allLines,
    tables: [],
  };
}

export async function extractDocumentContent(file: File): Promise<ExtractedDocument> {
  if (file.size > MAX_DOCUMENT_BYTES) {
    throw new Error('Ukuran file terlalu besar (maksimal 15 MB).');
  }

  const lowerName = file.name.toLowerCase();
  const mime = (file.type || '').toLowerCase();

  if (lowerName.endsWith('.doc') && !lowerName.endsWith('.docx')) {
    throw new Error(
      'Format Word lama (.doc) belum didukung langsung. Buka di Microsoft Word lalu pilih "Save As" ke format .docx atau .pdf.'
    );
  }

  if (
    lowerName.endsWith('.docx') ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return extractFromDocx(file);
  }

  if (lowerName.endsWith('.pdf') || mime === 'application/pdf') {
    return extractFromPdf(file);
  }

  throw new Error('Pilih file Word (.docx) atau PDF (.pdf) yang valid.');
}
