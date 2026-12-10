/**
 * OCR for scanned quotes and POs (lib/importText) — tesseract.js, English +
 * Indonesian, run on the server only when a file has no text layer.
 *
 * The language data ships with the app (@tesseract.js-data/eng and /ind, the
 * LSTM "best_int" models), so OCR never depends on a CDN at run time. The
 * worker's errors come back as a rejected promise: without an errorHandler
 * tesseract.js throws them on the worker's message port, which would take the
 * whole server function down instead of failing one import.
 * Not used by tests (they pass a fake OCR function).
 */
import { copyFile, mkdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { OcrFn } from './importText.ts';

const LANGS = ['eng', 'ind'] as const;
const OCR_TIMEOUT_MS = 90_000;
const LANG_DIR = '/tmp/icaproc-ocr-lang';

/** tesseract.js reads `<langPath>/<code>.traineddata.gz` from one folder, and
 *  the packages keep each language in its own — so they are copied together
 *  into /tmp once per server instance. */
async function langFolder(): Promise<string> {
  await mkdir(LANG_DIR, { recursive: true });
  for (const code of LANGS) {
    const to = join(LANG_DIR, `${code}.traineddata.gz`);
    if (await stat(to).then(() => true, () => false)) continue;
    await copyFile(join(process.cwd(), 'node_modules', '@tesseract.js-data', code, '4.0.0_best_int', `${code}.traineddata.gz`), to);
  }
  return LANG_DIR;
}

export const ocrImage: OcrFn = async (image) => {
  const { createWorker } = await import('tesseract.js');
  const langPath = await langFolder();
  let workerError: unknown = null;
  const worker = await createWorker([...LANGS], 1, {
    langPath,
    gzip: true,
    cacheMethod: 'none',
    errorHandler: (e: unknown) => { workerError = e; },
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('OCR took too long on this page.')), OCR_TIMEOUT_MS);
    });
    const { data } = await Promise.race([worker.recognize(Buffer.from(image)), timeout]);
    return data.text ?? '';
  } catch (e) {
    throw new Error(`OCR failed: ${e instanceof Error ? e.message : String(workerError ?? e)}`);
  } finally {
    clearTimeout(timer);
    await worker.terminate().catch(() => undefined);
  }
};
