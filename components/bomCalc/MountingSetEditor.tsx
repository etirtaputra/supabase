'use client';
/**
 * One mounting SET — the recipe for a roof type, preset once (lib/bomCalc/mounting).
 * The same editor serves Settings › BOM Calculator (the company's sets) and a
 * calculation's Mounting tab (its own copies), so the two never drift apart.
 */
import React, { useState } from 'react';
import { useT } from '@/hooks/useT';
import type { MountingSet } from '@/lib/bomCalc/mounting';
import { NumField, TextField, Labeled, CELL, DEL_BTN, AtField, DupBtn } from './Fields';

/** Rail lengths typed as "4.85, 2.4, 1.2" — kept as text while typing, read on leaving the field. */
function LengthsField({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  const shown = value.join(', ');
  const [text, setText] = useState(shown);
  const [seen, setSeen] = useState(shown);
  if (shown !== seen) { setSeen(shown); setText(shown); }
  const commit = () => {
    const v = text.split(/[;,\s]+/).map((s) => Number(s.replace(',', '.'))).filter((n) => Number.isFinite(n) && n > 0);
    onChange([...new Set(v)].sort((a, b) => b - a));
  };
  return <input value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} className={`${CELL} tabular-nums`} placeholder="4.85, 2.4, 1.2" />;
}

export function MountingSetEditor({ set, onChange, onRemove, onDuplicate, inUse = 0 }: {
  set: MountingSet; onChange: (p: Partial<MountingSet>) => void; onRemove?: () => void; onDuplicate?: () => void; inUse?: number;
}) {
  const { t, tf } = useT();
  return (
    <div data-issue-box="" className="rounded-xl border border-slate-800 p-3 space-y-2">
      <div className="flex flex-wrap items-start gap-2">
        <Labeled label={t('Set name')} className="flex-1 min-w-[200px]"><TextField suggest="mountingSet" value={set.label} placeholder={t('e.g. Factory roof — Kliplok, Y-38 rail')} onChange={(v) => onChange({ label: v })} /></Labeled>
        <Labeled label={t('Support part')} className="w-44"><TextField suggest="supportName" value={set.supportName} placeholder="L-feet kit" onChange={(v) => onChange({ supportName: v })} /></Labeled>
        <Labeled label={t('Rail')} className="w-28"><TextField suggest="railName" value={set.railName} placeholder="Y-38" onChange={(v) => onChange({ railName: v })} /></Labeled>
        {inUse > 0 && <AtField className="text-[11px] text-slate-500">{tf('{n} arrays', { n: inUse })}</AtField>}
        {(onRemove || onDuplicate) && <AtField>{onDuplicate && <DupBtn onClick={onDuplicate} />}{onRemove && <button className={DEL_BTN} title={t('Remove')} onClick={onRemove}>×</button>}</AtField>}
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2">
        <Labeled label={t('Rails per module row')} hint={t('2, or 3 on a long purlin span')}><NumField value={set.railsPerRow} onChange={(v) => onChange({ railsPerRow: Math.max(1, Math.round(v ?? 2)) })} /></Labeled>
        <Labeled label={t('Module orientation')}>
          <select value={set.orientation} className={CELL} onChange={(e) => onChange({ orientation: e.target.value === 'landscape' ? 'landscape' : 'portrait' })}>
            <option value="portrait">{t('Portrait')}</option>
            <option value="landscape">{t('Landscape')}</option>
          </select>
        </Labeled>
        <Labeled label={t('Purlin spacing (m)')} hint={t('Where the supports land along the rail — from the roof drawing')}>
          <NumField value={set.supportSpacingM || null} placeholder={t('required')} onChange={(v) => onChange({ supportSpacingM: v ?? 0 })} />
        </Labeled>
        <Labeled label={t('Rail lengths (m)')} hint={t('Every length on the shelf, separated by commas')} className="col-span-2"><LengthsField value={set.stockLengthsM} onChange={(v) => onChange({ stockLengthsM: v })} /></Labeled>
        <Labeled label={t('Clamp frame (mm)')} hint={t('The frame height the clamps are made for; blank if adjustable')}><NumField value={set.clampFrameMm} placeholder={t('adjustable')} onChange={(v) => onChange({ clampFrameMm: v && v > 0 ? v : null })} /></Labeled>
        <Labeled label={t('Mid gap (mm)')}><NumField value={set.midGapMm} onChange={(v) => onChange({ midGapMm: v ?? 0 })} /></Labeled>
        <Labeled label={t('End clamp (mm)')}><NumField value={set.endClampMm} onChange={(v) => onChange({ endClampMm: v ?? 0 })} /></Labeled>
        <Labeled label={t('Rail beyond the end clamps (mm)')} hint={t('Both ends together')} className="col-span-2"><NumField value={set.endAllowanceMm} onChange={(v) => onChange({ endAllowanceMm: v ?? 0 })} /></Labeled>
        <Labeled label={t('Extra cable clips per row')} className="col-span-2"><NumField value={set.cableClipsExtraPerRow} onChange={(v) => onChange({ cableClipsExtraPerRow: v ?? 0 })} /></Labeled>
      </div>
    </div>
  );
}
