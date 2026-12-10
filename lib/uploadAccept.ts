/**
 * The Inbox upload box's `accept` list. Its own file, with no imports, so the
 * browser page can use it without pulling the server-only reader (and its PDF
 * and OCR libraries) into the client bundle. lib/inboxRead re-exports it, and
 * lib/inboxRead.test.ts checks it lists every type the reader takes.
 */
export const UPLOAD_ACCEPT = [
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv', 'text/plain', '.xlsx', '.csv', '.txt',
].join(',');
