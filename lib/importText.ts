/**
 * Text out of a supplier document, on the server, before MIRA reads it
 * (owner, 2026-12-10: "Server pulls the text out of the file. Use OCR only if
 * the PDF has no text.").
 *
 *   PDF with a text layer → that text (unpdf). No OCR.
 *   PDF without one (a scan) → each page rendered and read by OCR.
 *   Image (JPG / PNG / WebP) → OCR.
 *   Excel (.xlsx) → every sheet as tab-separated rows (exceljs).
 *   CSV / plain text / pasted text → as is.
 *
 * OCR is passed in (`opts.ocr`) so tests use a fake; the app uses the default,
 * lib/importOcr.ts (tesseract.js), loaded only when a scan needs it.
 * Tested in lib/importText.test.ts.
 */

export type TextMethod = 'pdf_text' | 'ocr' | 'excel' | 'csv' | 'paste';

export interface ExtractedText { text: string; method: TextMethod; pages?: number; ocrPages?: number }

export type OcrFn = (image: Uint8Array) => Promise<string>;

export interface ExtractOptions {
  ocr?: OcrFn;
  /** Most pages a scan is OCR'd for (time on the server). */
  maxOcrPages?: number;
  /** Most characters sent on (a huge price list is cut, and the cut is said). */
  maxChars?: number;
}

export const MAX_TEXT_CHARS = 120_000;
/** Below this many letters or digits per page, a PDF is treated as a scan. */
export const MIN_TEXT_PER_PAGE = 40;

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const IMPORT_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', XLSX_MIME, 'text/csv', 'text/plain'] as const;

export class ExtractError extends Error {
  constructor(message: string) { super(message); this.name = 'ExtractError'; }
}

/** The kind of file, from its type and name (browsers send .csv and .xlsx under several types). */
export function fileKind(mime: string | null | undefined, name: string | null | undefined): 'pdf' | 'image' | 'xlsx' | 'csv' | 'text' | null {
  const m = String(mime ?? '').toLowerCase();
  const n = String(name ?? '').toLowerCase();
  if (m === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (/^image\/(jpeg|png|webp)$/.test(m) || /\.(jpe?g|png|webp)$/.test(n)) return 'image';
  if (m === XLSX_MIME || n.endsWith('.xlsx')) return 'xlsx';
  if (m === 'text/csv' || n.endsWith('.csv')) return 'csv';
  if (m === 'text/plain' || n.endsWith('.txt')) return 'text';
  return null;
}

const meaningful = (s: string) => (s.match(/[\p{L}\p{N}]/gu) ?? []).length;

function cap(text: string, max: number): string {
  const t = text.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim();
  return t.length > max ? `${t.slice(0, max)}\n[… text cut at ${max} characters]` : t;
}

async function pdfText(bytes: Uint8Array, opts: ExtractOptions, max: number): Promise<ExtractedText> {
  const { extractText, getDocumentProxy, renderPageAsImage } = await import('unpdf');
  let pdf;
  try { pdf = await getDocumentProxy(new Uint8Array(bytes)); } catch { throw new ExtractError('The PDF could not be opened. Is it damaged or password-protected?'); }
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const joined = text.map((p, i) => (totalPages > 1 ? `--- Page ${i + 1} ---\n${p}` : p)).join('\n\n');
  if (meaningful(joined) >= MIN_TEXT_PER_PAGE * Math.max(1, Math.min(totalPages, 3))) return { text: cap(joined, max), method: 'pdf_text', pages: totalPages };

  // No real text layer: a scan. Render and OCR.
  const ocr = opts.ocr ?? (await import('./importOcr.ts')).ocrImage;
  const pages = Math.min(totalPages, opts.maxOcrPages ?? 6);
  const out: string[] = [];
  for (let p = 1; p <= pages; p++) {
    const png = await renderPageAsImage(new Uint8Array(bytes), p, { canvasImport: () => import('@napi-rs/canvas'), scale: 2 });
    out.push(`${totalPages > 1 ? `--- Page ${p} ---\n` : ''}${await ocr(png as Uint8Array)}`);
  }
  if (totalPages > pages) out.push(`[… pages ${pages + 1}–${totalPages} were not read]`);
  const t = out.join('\n\n');
  if (!meaningful(t)) throw new ExtractError('No text could be read from this PDF, even with OCR.');
  return { text: cap(t, max), method: 'ocr', pages: totalPages, ocrPages: pages };
}

function cellText(v: unknown): string {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if ('result' in o) return cellText(o.result);           // formula
    if ('richText' in o && Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((r) => r.text).join('');
    if ('text' in o) return String(o.text);                 // hyperlink
    if ('error' in o) return '';
  }
  return String(v).replace(/[\t\n]+/g, ' ').trim();
}

async function xlsxText(bytes: Uint8Array, max: number): Promise<ExtractedText> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer); } catch { throw new ExtractError('The Excel file could not be opened. Save it as .xlsx and try again.'); }
  const parts: string[] = [];
  wb.eachSheet((ws) => {
    const rows: string[] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      for (let c = 1; c <= row.cellCount; c++) cells.push(cellText(row.getCell(c).value));
      while (cells.length && !cells[cells.length - 1]) cells.pop();
      if (cells.some(Boolean)) rows.push(cells.join('\t'));
    });
    if (rows.length) parts.push(`--- Sheet: ${ws.name} ---\n${rows.join('\n')}`);
  });
  const t = parts.join('\n\n');
  if (!meaningful(t)) throw new ExtractError('The Excel file has no data.');
  return { text: cap(t, max), method: 'excel', pages: parts.length };
}

/** Text from an uploaded file. Throws ExtractError with a message a buyer can act on. */
export async function extractText(bytes: Uint8Array, mime: string | null, name: string | null, opts: ExtractOptions = {}): Promise<ExtractedText> {
  const max = opts.maxChars ?? MAX_TEXT_CHARS;
  const kind = fileKind(mime, name);
  if (kind === 'pdf') return pdfText(bytes, opts, max);
  if (kind === 'xlsx') return xlsxText(bytes, max);
  if (kind === 'image') {
    const ocr = opts.ocr ?? (await import('./importOcr.ts')).ocrImage;
    const t = await ocr(bytes);
    if (!meaningful(t)) throw new ExtractError('No text could be read from this picture. Try a sharper photo or the PDF.');
    return { text: cap(t, max), method: 'ocr', pages: 1, ocrPages: 1 };
  }
  if (kind === 'csv' || kind === 'text') {
    const t = new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '');
    if (!meaningful(t)) throw new ExtractError('The file is empty.');
    return { text: cap(t, max), method: kind === 'csv' ? 'csv' : 'paste' };
  }
  throw new ExtractError('Send a PDF, a picture (JPG, PNG, WebP), an Excel file (.xlsx), a CSV, or paste the text.');
}

/** Pasted text, cleaned the same way. */
export function pastedText(text: string, opts: Pick<ExtractOptions, 'maxChars'> = {}): ExtractedText {
  if (!meaningful(text ?? '')) throw new ExtractError('Paste the document text first.');
  return { text: cap(text, opts.maxChars ?? MAX_TEXT_CHARS), method: 'paste' };
}
