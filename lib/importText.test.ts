/**
 * Text out of a document before MIRA reads it: a PDF's own text (no OCR), OCR
 * only for a scan or a picture, Excel sheets as rows, CSV and pasted text as
 * is. The PDFs and the workbook are made here; OCR is a fake that records it
 * was called.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { extractText, pastedText, fileKind, ExtractError, XLSX_MIME } from './importText.ts';
import { makePdf } from './dev/testPdf.ts';


const fakeOcr = () => {
  const calls: Uint8Array[] = [];
  return { calls, fn: async (img: Uint8Array) => { calls.push(img); return 'QUOTATION Q-77 KSTAR BluE-S 10K 4 pcs USD 1,200.00'; } };
};

test('a PDF with text: its own text, and OCR is NOT used', async () => {
  const ocr = fakeOcr();
  const pdf = makePdf(['QUOTATION No. Q-2026-118', 'Supplier: KSTAR New Energy', 'BluE-S 10K  4 pcs  USD 1200.00  4800.00', 'Total USD 4800.00']);
  const r = await extractText(pdf, 'application/pdf', 'q.pdf', { ocr: ocr.fn });
  assert.equal(r.method, 'pdf_text');
  assert.match(r.text, /Q-2026-118/);
  assert.match(r.text, /BluE-S 10K/);
  assert.equal(ocr.calls.length, 0);
});

test('a PDF without text (a scan): each page is rendered and OCR is used', async () => {
  const ocr = fakeOcr();
  const r = await extractText(makePdf(), 'application/pdf', 'scan.pdf', { ocr: ocr.fn });
  assert.equal(r.method, 'ocr');
  assert.equal(ocr.calls.length, 1);
  assert.deepEqual([...ocr.calls[0].slice(0, 4)], [0x89, 0x50, 0x4e, 0x47], 'OCR gets a PNG of the page');
  assert.match(r.text, /Q-77/);
});

test('a picture goes straight to OCR', async () => {
  const ocr = fakeOcr();
  const r = await extractText(new Uint8Array([0xff, 0xd8, 0xff]), 'image/jpeg', 'photo.jpg', { ocr: ocr.fn });
  assert.equal(r.method, 'ocr');
  assert.equal(ocr.calls.length, 1);
});

test('OCR that finds nothing is a clear error', async () => {
  await assert.rejects(extractText(new Uint8Array([1]), 'image/png', 'x.png', { ocr: async () => '  \n ' }), ExtractError);
});

test('Excel: every sheet, each row as tab-separated cells, formulas as their result', async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Quote');
  ws.addRow(['Model', 'Qty', 'Unit price', 'Amount']);
  ws.addRow(['BluE-S 10K', 4, 1200, { formula: 'B2*C2', result: 4800 }]);
  wb.addWorksheet('Terms').addRow(['Payment', '30% T/T']);
  const buf = new Uint8Array(await wb.xlsx.writeBuffer());
  const r = await extractText(buf, XLSX_MIME, 'quote.xlsx');
  assert.equal(r.method, 'excel');
  assert.match(r.text, /--- Sheet: Quote ---/);
  assert.match(r.text, /BluE-S 10K\t4\t1200\t4800/);
  assert.match(r.text, /Payment\t30% T\/T/);
});

test('CSV and pasted text pass through; long text is cut and says so', async () => {
  const csv = await extractText(new TextEncoder().encode('﻿model,qty\nNYY 4x16,100\n'), 'text/csv', 'a.csv');
  assert.equal(csv.method, 'csv');
  assert.equal(csv.text, 'model,qty\nNYY 4x16,100');
  assert.equal(pastedText('PO 123\r\nline').text, 'PO 123\nline');
  assert.match(pastedText('x'.repeat(50), { maxChars: 10 }).text, /text cut at 10 characters/);
  assert.throws(() => pastedText('   '), ExtractError);
});

test('file kinds by type or name; anything else is refused', async () => {
  assert.equal(fileKind('application/octet-stream', 'Quote.XLSX'), 'xlsx');
  assert.equal(fileKind('', 'scan.PDF'), 'pdf');
  assert.equal(fileKind('application/msword', 'a.doc'), null);
  await assert.rejects(extractText(new Uint8Array([1]), 'application/msword', 'a.doc'), ExtractError);
  await assert.rejects(extractText(new TextEncoder().encode('not a pdf'), 'application/pdf', 'bad.pdf'), ExtractError);
});
