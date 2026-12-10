'use client';
/**
 * Inbox → "Send to MIRA" (owner, 2026-12-10: Document Import, "Add to Inbox").
 * Pick Quote or PO, then a file (PDF, picture, Excel, CSV) or pasted text.
 * MIRA reads it through her API on the server; her draft opens on the review
 * screen (app/inbox/[id]). Shown to the owner and buy admins only.
 */
import React, { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/hooks/useT';
import { BAR_BTN, BAR_BTN_OFF, BAR_BTN_ON, BAR_BTN_ON_SKY, BAR_BOX } from '@/constants/controls';
import { sendToMira } from '@/lib/inboxClient';

export const MIRA_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.csv,text/csv';

export default function MiraImportPanel({ onDone }: { onDone: () => void | Promise<void> }) {
  const { t, tf } = useT();
  const router = useRouter();
  const [docType, setDocType] = useState<'quote' | 'po'>('quote');
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const [state, setState] = useState<{ busy: boolean; name?: string; error?: string }>({ busy: false });
  const fileRef = useRef<HTMLInputElement>(null);

  async function send(input: { file?: File; text?: string }) {
    setState({ busy: true, name: input.file?.name ?? t('Pasted text') });
    try {
      const { item } = await sendToMira(input, docType);
      setState({ busy: false });
      setText(''); setPasting(false);
      await onDone();
      router.push(`/inbox/${item.item_id}`);
    } catch (e) {
      setState({ busy: false, error: e instanceof Error ? e.message : String(e) });
      await onDone();
    }
  }

  return (
    <section className="rounded-2xl border border-violet-500/30 bg-violet-500/[0.04] p-4 sm:p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-slate-100 font-semibold">{t('Send to MIRA')}</p>
          <p className="text-[12px] text-slate-400 mt-0.5">{t('MIRA reads a quote or PO and makes a draft. You check it next to the file. Nothing is saved until you press Save.')}</p>
        </div>
        <div className="flex flex-wrap gap-2 flex-shrink-0" role="group" aria-label={t('Document type')}>
          <button type="button" aria-pressed={docType === 'quote'} onClick={() => setDocType('quote')} className={`${BAR_BTN} px-3 ${docType === 'quote' ? BAR_BTN_ON_SKY : BAR_BTN_OFF}`}>{t('Quote')}</button>
          <button type="button" aria-pressed={docType === 'po'} onClick={() => setDocType('po')} className={`${BAR_BTN} px-3 ${docType === 'po' ? BAR_BTN_ON_SKY : BAR_BTN_OFF}`}>{t('PO')}</button>
          <button type="button" disabled={state.busy} onClick={() => fileRef.current?.click()} className={`${BAR_BTN} px-4 ${BAR_BTN_ON} disabled:opacity-50`}>{t('Choose file')}</button>
          <button type="button" disabled={state.busy} onClick={() => setPasting((p) => !p)} aria-expanded={pasting} className={`${BAR_BTN} px-3 ${BAR_BTN_OFF} disabled:opacity-50`}>{t('Paste text')}</button>
        </div>
        <input ref={fileRef} type="file" accept={MIRA_ACCEPT} className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void send({ file: f }); }} />
      </div>
      {pasting && (
        <div className="space-y-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} placeholder={t('Paste the quote or PO text here.')}
            className={`w-full p-3 ${BAR_BOX} text-white text-base sm:text-[13px] font-mono`} />
          <button type="button" disabled={state.busy || !text.trim()} onClick={() => void send({ text })} className={`${BAR_BTN} px-4 ${BAR_BTN_ON} disabled:opacity-50`}>{t('Send to MIRA')}</button>
        </div>
      )}
      {state.busy && (
        <p className="flex items-center gap-2 text-[12px] text-slate-300">
          <span className="w-4 h-4 border-2 border-violet-400/30 border-t-violet-400 rounded-full animate-spin flex-shrink-0" />
          {tf('MIRA is reading {name}. This can take up to two minutes.', { name: state.name ?? '' })}
        </p>
      )}
      {state.error && <p className="text-[12px] text-red-300">{tf('Not sent: {error}', { error: state.error })}</p>}
    </section>
  );
}
