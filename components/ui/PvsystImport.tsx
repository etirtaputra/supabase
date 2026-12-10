'use client';
/**
 * Import a PVsyst file into a catalogue item (owner, 2026-12-10): .PAN for a
 * PV module, .OND for an inverter.
 *
 *   1. Read the file in the browser (lib/pvsystFiles) — a binary or encrypted
 *      file is refused with the reason; nothing is guessed.
 *   2. Review: old value vs new value per spec key; tick what to take.
 *   3. Save: the original file goes to the private bucket `component-files`,
 *      a row in "3.1_component_files" links it to the item and lists what it
 *      changed, then the ticked values merge into specifications.
 *
 * Only for people who may change the catalogue (the database checks again).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createSupabaseClient } from '@/lib/supabase';
import { useT } from '@/hooks/useT';
import { normalizeSpecs } from '@/lib/specSchema';
import {
  parsePvsystFile, pvsystDiff, mergePvsyst, modelMismatch, safeFileName, PVSYST_KIND_CATEGORY,
  type PvsystParse, type SpecDiffRow,
} from '@/lib/pvsystFiles';

const BUCKET = 'component-files';
const TABLE = '3.1_component_files';

interface KeptFile { file_id: string; file_name: string; file_path: string; kind: string; uploaded_at: string; uploaded_by_email: string | null; merged: Record<string, unknown> | null }

const show = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));

async function sha256(bytes: Uint8Array): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', bytes as unknown as ArrayBuffer);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function PvsystImport({ componentId, category, model, specs, userEmail, onSaved, compact = false }: {
  componentId: string; category: string | null; model: string;
  specs: Record<string, unknown> | null; userEmail: string | null;
  onSaved: (specs: Record<string, unknown>) => void; compact?: boolean;
}) {
  const { t, tf } = useT();
  const supabase = createSupabaseClient();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [parsed, setParsed] = useState<PvsystParse | null>(null);
  const [rows, setRows] = useState<SpecDiffRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [kept, setKept] = useState<KeptFile[] | null>(null);

  const ext = category === 'pv_module' ? '.PAN' : category === 'on_grid_inverter' ? '.OND' : null;

  const loadKept = useCallback(async () => {
    const { data, error } = await supabase.from(TABLE)
      .select('file_id, file_name, file_path, kind, uploaded_at, uploaded_by_email, merged')
      .eq('component_id', componentId).order('uploaded_at', { ascending: false });
    setKept(error ? null : (data as KeptFile[]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [componentId]);
  useEffect(() => { if (!compact) void loadKept(); }, [compact, loadKept]);

  if (!ext) return null;

  const reset = () => { setFile(null); setParsed(null); setRows([]); setErr(null); if (input.current) input.current.value = ''; };

  const pick = async (f: File | undefined) => {
    setDone(null); setErr(null);
    if (!f) return;
    const bytes = new Uint8Array(await f.arrayBuffer());
    const p = parsePvsystFile(f.name, bytes);
    if (p.ok && PVSYST_KIND_CATEGORY[p.kind] !== category) {
      setParsed({ ok: false, error: tf('A {ext} file is for another kind of item. This item takes {want}.', { ext: p.kind === 'pan' ? '.PAN' : '.OND', want: ext }) });
      return;
    }
    setFile({ name: f.name, bytes });
    setParsed(p);
    setRows(p.ok ? pvsystDiff(specs, p.values) : []);
  };

  const save = async () => {
    if (!file || !parsed?.ok) return;
    const { specs: next, merged } = mergePvsyst(specs, rows);
    setSaving(true); setErr(null);
    const sha = await sha256(file.bytes);
    const path = `${componentId}/${Date.now()}-${safeFileName(file.name)}`;
    const up = await supabase.storage.from(BUCKET).upload(path, file.bytes, { contentType: 'application/octet-stream', upsert: false });
    if (up.error) { setSaving(false); setErr(tf('The file could not be kept, so nothing was saved: {e}', { e: up.error.message })); return; }
    const row = await supabase.from(TABLE).insert({
      component_id: componentId, kind: parsed.kind === 'pan' ? 'pvsyst_pan' : 'pvsyst_ond',
      file_path: path, file_name: file.name, file_bytes: file.bytes.length, file_sha256: sha,
      merged, uploaded_by_email: userEmail,
    }).select('file_id').single();
    if (row.error) {
      await supabase.storage.from(BUCKET).remove([path]);
      setSaving(false); setErr(tf('The file could not be linked to the item, so nothing was saved: {e}', { e: row.error.message })); return;
    }
    const normalized = normalizeSpecs(category, next);
    const upd = await supabase.from('3.0_components').update({ specifications: normalized }).eq('component_id', componentId);
    if (upd.error) {
      await supabase.from(TABLE).delete().eq('file_id', row.data.file_id);
      await supabase.storage.from(BUCKET).remove([path]);
      setSaving(false); setErr(tf('The specifications could not be saved, so nothing was kept: {e}', { e: upd.error.message })); return;
    }
    setSaving(false);
    onSaved(normalized);
    const n = Object.keys(merged).length;
    setDone(n ? tf('Saved {n} values from {file}. The file is kept with the item.', { n, file: file.name }) : tf('No values changed. {file} is kept with the item.', { file: file.name }));
    reset();
    if (!compact) void loadKept();
  };

  const openKept = async (f: KeptFile) => {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(f.file_path, 600, { download: f.file_name });
    if (data?.signedUrl) window.open(data.signedUrl, '_blank');
  };

  const taking = rows.filter((r) => r.take && r.change !== 'same').length;

  return (
    <div className={compact ? 'space-y-2' : 'bg-slate-900/40 border border-slate-800/80 rounded-2xl p-4 space-y-3'}>
      <div className="flex flex-wrap items-center gap-2">
        {!compact && <h4 className="text-xs font-bold text-white flex-1">{tf('PVsyst file ({ext})', { ext })}</h4>}
        <input ref={input} type="file" accept={ext === '.PAN' ? '.pan,.PAN' : '.ond,.OND'} className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
        <button type="button" onClick={() => input.current?.click()}
          className="text-xs text-slate-300 hover:text-white px-3 py-1.5 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors">
          {tf('Import {ext} file', { ext })}
        </button>
        {done && <span className="text-[11px] text-emerald-300">{done}</span>}
      </div>

      {parsed && !parsed.ok && (
        <div className="text-[11px] rounded-lg border border-red-500/25 bg-red-500/5 px-2.5 py-1.5 text-red-200">
          {parsed.error} <button type="button" className="underline ml-1" onClick={reset}>{t('Close')}</button>
        </div>
      )}

      {parsed?.ok && (
        <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3 space-y-2">
          <div className="text-[11px] text-slate-400">
            {tf('{file}: PVsyst {version}, model {model}.', { file: file?.name ?? '', version: parsed.version ?? '—', model: parsed.model ?? '—' })}
          </div>
          {modelMismatch(parsed.model, model) && (
            <div className="text-[11px] rounded-lg border border-amber-500/30 bg-amber-500/5 px-2.5 py-1.5 text-amber-200">
              {tf('The file is for {fileModel}, but this item is {itemModel}. Check that it is the right file before you save.', { fileModel: parsed.model ?? '', itemModel: model })}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[560px]">
              <thead><tr className="text-[10px] uppercase tracking-wider text-slate-500">
                <th className="w-8" /><th className="text-left py-1 pr-2">{t('Spec key')}</th>
                <th className="text-right px-2">{t('Now')}</th><th className="text-right px-2">{t('From the file')}</th><th className="text-left px-2">{t('Source')}</th>
              </tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.key} className={r.change === 'same' ? 'text-slate-500' : 'text-slate-200'}>
                    <td className="py-1">
                      <input type="checkbox" disabled={r.change === 'same'} checked={r.take && r.change !== 'same'}
                        onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, take: e.target.checked } : x)))} />
                    </td>
                    <td className="pr-2 font-mono">{r.key}</td>
                    <td className="px-2 text-right tabular-nums">{show(r.old)}</td>
                    <td className={`px-2 text-right tabular-nums ${r.change === 'changed' ? 'text-amber-300' : r.change === 'new' ? 'text-emerald-300' : ''}`}>{show(r.next)}</td>
                    <td className="px-2 text-[10px] text-slate-500">{r.change === 'same' ? t('same') : r.from}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {parsed.notes.length > 0 && <ul className="text-[11px] text-slate-400 list-disc pl-4">{parsed.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
          {err && <p className="text-[11px] text-red-400">{err}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={reset} disabled={saving} className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-white/10">{t('Cancel')}</button>
            <button type="button" onClick={() => void save()} disabled={saving}
              className="px-4 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50">
              {saving ? t('Saving…') : tf('Save {n} values and keep the file', { n: taking })}
            </button>
          </div>
        </div>
      )}

      {!compact && kept && kept.length > 0 && (
        <div className="space-y-1">
          <div className="text-[10px] uppercase tracking-wider text-slate-500">{t('Files kept with this item')}</div>
          {kept.map((f) => (
            <div key={f.file_id} className="flex flex-wrap gap-x-3 text-[11px] text-slate-400">
              <button type="button" className="text-emerald-300 hover:underline" onClick={() => void openKept(f)}>{f.file_name}</button>
              <span>{new Date(f.uploaded_at).toLocaleDateString('en-GB')}</span>
              {f.uploaded_by_email && <span>{f.uploaded_by_email}</span>}
              <span>{tf('{n} values changed', { n: Object.keys(f.merged ?? {}).length })}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
