'use client';
/**
 * BOM Calculator — the Mounting tab (lib/bomCalc/mounting.ts). Sets are the
 * recipes (one per roof type, preset in Settings); arrays are rows × modules
 * on a roof, on a set, tied to the DC roof whose strings they carry. The rail
 * pieces, splices, supports, clamps and clips follow from them.
 */
import React from 'react';
import { useT } from '@/hooks/useT';
import { mountingOf, type BomCalcDoc, type BomCalcResult, type BomRow } from '@/lib/bomCalc';
import { MOUNTING_PART_KEYS, fmtM, newMountingSet, type MountingArray, type MountingDoc, type MountingSet } from '@/lib/bomCalc/mounting';
import { linkedRow } from '@/lib/bomCalc/template';
import { describeKey, type Explanation } from '@/lib/bomCalc/links';
import { NumField, TextField, Card, CELL, SMALL_BTN, DEL_BTN, GRID_TABLE, DupBtn, COL_SHORT, COL_TEXT, COL_ACT, GRID_HEAD, GRID_ROW } from './Fields';
import { dupAfter } from '@/lib/bomCalc/duplicate';
import { fmtN, LinkLines } from './LinkBits';
import { MountingSetEditor } from './MountingSetEditor';

let uid = 0;
const newId = (p: string) => `${p}${Date.now().toString(36)}${(uid++).toString(36)}`;

/** Typed rail pieces: "4.85 + 4.85 + 0.6" → numbers; blank → the best fit. */
function PiecesField({ value, best, onChange }: { value: number[] | null; best: number[]; onChange: (v: number[] | null) => void }) {
  const shown = value ? value.map(fmtM).join(' + ') : '';
  const [text, setText] = React.useState(shown);
  const [seen, setSeen] = React.useState(shown);
  if (shown !== seen) { setSeen(shown); setText(shown); }
  const commit = () => {
    const v = text.split(/[+,;\s]+/).map((s) => Number(s)).filter((n) => Number.isFinite(n) && n > 0);
    onChange(v.length ? v : null);
  };
  return <input value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
    placeholder={best.length ? best.map(fmtM).join(' + ') : '—'} className={`${CELL} tabular-nums`} />;
}

export function MountingTab({ doc, res, edit, explain, usage, onGo, companySets }: {
  doc: BomCalcDoc; res: BomCalcResult; edit: (fn: (d: BomCalcDoc) => BomCalcDoc) => void;
  explain: (key: string) => Explanation | null; usage: Map<string, BomRow[]>; onGo: (rowId: string) => void;
  companySets: MountingSet[];
}) {
  const { t, tf } = useT();
  const md = mountingOf(doc);
  const mr = res.mounting;
  const m = doc.module;
  const setMd = (fn: (x: MountingDoc) => MountingDoc) => edit((d) => ({ ...d, mounting: fn(mountingOf(d)) }));
  const setSet = (id: string, p: Partial<MountingSet>) => setMd((x) => ({ ...x, sets: x.sets.map((s) => (s.id === id ? { ...s, ...p } : s)) }));
  const setArr = (id: string, p: Partial<MountingArray>) => setMd((x) => ({ ...x, arrays: x.arrays.map((a) => (a.id === id ? { ...a, ...p } : a)) }));
  const newArray = (over: Partial<MountingArray> = {}): MountingArray =>
    ({ id: newId('m'), label: '', roofId: null, setId: md.sets[0]?.id ?? '', rows: 1, modulesPerRow: 0, railPiecesM: null, ...over });

  const notYet = companySets.filter((c) => !md.sets.some((s) => s.id === c.id));
  const roofsWithout = doc.roofs.filter((r) => !md.arrays.some((a) => a.roofId === r.id));
  const usual = doc.inverterGroups.find((g) => g.modulesPerString > 0)?.modulesPerString ?? 0;
  const dims = m.lengthMm && m.widthMm ? `${fmtN(m.lengthMm)} × ${fmtN(m.widthMm)}${m.frameMm ? ` × ${fmtN(m.frameMm)}` : ''} mm` : null;

  const railKeys = Object.keys(mr.bought.railPieces).sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)));
  const setKeys = md.sets.length > 1 ? md.sets.map((s) => `mnt.set.${s.id}.supports`) : [];
  const keys = ['mnt.modules', 'mnt.rail.m', ...railKeys, ...MOUNTING_PART_KEYS, ...setKeys];
  // Rows for the parts — one click instead of typing them; only for parts no row reads yet.
  const partKeys = [...railKeys, ...MOUNTING_PART_KEYS.filter((k) => k !== 'mnt.supports' || !setKeys.length), ...setKeys]
    .filter((k) => (res.values[k] ?? 0) > 0 && !(usage.get(k)?.length));
  const addRows = () => edit((d) => ({
    ...d,
    rows: [...d.rows, ...partKeys.map((k) => {
      const info = describeKey(d, k);
      const s = d.mounting?.sets[0];
      const label = k.startsWith('mnt.rail.') && s?.railName ? `${s.railName} ${info?.label.toLowerCase() ?? ''}` : info?.label ?? k;
      return linkedRow('mounting', label, 'pcs', k);
    })],
  }));
  const kitRow = doc.rows.find((r) => r.category === 'mounting' && r.qty.mode === 'link' && ['pv.wp', 'pv.kwp', 'pv.modules', 'mnt.modules'].includes(r.qty.key));

  const problems = mr.checks.filter((c) => c.level !== 'ok');

  return (
    <div className="space-y-4">
      {problems.length > 0 && (
        <ul className="space-y-1.5">
          {problems.map((c, i) => (
            <li key={i} className={`text-xs rounded-lg px-3 py-1.5 border ${c.level === 'error' ? 'border-red-500/30 bg-red-500/5 text-red-200' : 'border-amber-500/30 bg-amber-500/5 text-amber-200'}`}>
              <span className="font-semibold">{c.where}</span> — {c.message}
            </li>
          ))}
        </ul>
      )}
      <Card title={t('Mounting sets')} pick={notYet.length > 0 && (
            <select value="" className={`${CELL} !w-auto`} onChange={(e) => { const c = notYet.find((x) => x.id === e.target.value); if (c) setMd((x) => ({ ...x, sets: [...x.sets, { ...c, stockLengthsM: [...c.stockLengthsM] }] })); }}>
              <option value="">{tf('+ Company set ({n})', { n: notYet.length })}</option>
              {notYet.map((c) => <option key={c.id} value={c.id}>{c.label || c.supportName}</option>)}
            </select>
        )} action={
        <div className="flex flex-wrap gap-1.5">
          <button className={SMALL_BTN} onClick={() => setMd((x) => ({ ...x, sets: [...x.sets, newMountingSet(newId('s'))] }))}>{t('+ Set')}</button>
        </div>}>
        <p className="text-[11px] text-slate-500">{t('A set is the recipe for one roof type: the part the rail sits on, the rails under each module row, the purlin spacing, the rail lengths on the shelf and the clamp. The company sets are kept in Settings › BOM Calculator; a new calculation starts with them.')}</p>
        <p className="text-[11px] text-slate-400">{dims ? tf('Module {m}: {d} (Strings tab).', { m: m.model || '—', d: dims }) : t('The module has no size yet — enter it on the Strings tab, or pick the module from the catalogue.')}</p>
        {md.sets.length === 0 && <p className="text-xs text-slate-500 italic">{t('No sets yet.')}</p>}
        {md.sets.map((s) => (
          <MountingSetEditor key={s.id} set={s} inUse={md.arrays.filter((a) => a.setId === s.id).length}
            onChange={(p) => setSet(s.id, p)} onRemove={() => setMd((x) => ({ ...x, sets: x.sets.filter((y) => y.id !== s.id) }))}
            onDuplicate={() => setMd((x) => ({ ...x, sets: dupAfter(x.sets, s.id, (y) => ({ ...structuredClone(y), id: newId('s') })) }))} />
        ))}
      </Card>

      <Card id="card-arrays" title={t('Arrays')} action={
        <div className="flex flex-wrap gap-1.5">
          {roofsWithout.length > 0 && md.sets.length > 0 && (
            <button className={SMALL_BTN} onClick={() => setMd((x) => ({ ...x, arrays: [...x.arrays, ...roofsWithout.map((r) => newArray({ label: r.label, roofId: r.id, modulesPerRow: r.modulesPerString ?? usual }))] }))}>
              {tf('+ One array per roof ({n})', { n: roofsWithout.length })}
            </button>
          )}
          <button className={SMALL_BTN} disabled={!md.sets.length} onClick={() => setMd((x) => ({ ...x, arrays: [...x.arrays, newArray()] }))}>{t('+ Array')}</button>
        </div>}>
        <p className="text-[11px] text-slate-500">{t('Rows × modules per row on one set. Tie an array to its DC roof and the calculator checks that the roof mounts exactly the modules its strings hold. Rail per line: leave blank for the best fit (the fewest pieces, then the shortest), or type the pieces from the layout, e.g. 4.85 + 4.85 + 0.6.')}</p>
        {md.arrays.length === 0 ? <p className="text-xs text-slate-500 italic">{md.sets.length ? t('No arrays yet.') : t('Add a set first.')}</p> : (
          <div className="overflow-x-auto">
            <table className={`w-full table-fixed text-xs min-w-[1120px] ${GRID_TABLE}`}>
              <thead><tr className={GRID_HEAD}>
                <th className={`${COL_TEXT} py-1 w-[200px]`}>{t('Array')}</th><th className={`${COL_TEXT} w-[160px]`}>{t('DC roof')}</th><th className={`${COL_TEXT} w-[176px]`}>{t('Set')}</th>
                <th className={COL_SHORT}>{t('Rows')}</th><th className={COL_SHORT}>{t('Modules per row')}</th>
                <th className={`${COL_TEXT} w-[176px]`}>{t('Rail per line (m)')}</th><th className={COL_TEXT}>{t('Result')}</th><th className={COL_ACT} />
              </tr></thead>
              <tbody>
                {md.arrays.map((a) => {
                  const ar = mr.arrays.find((x) => x.id === a.id);
                  const strings = usual > 0 && ar ? ar.modules / usual : null;
                  return (
                    <tr key={a.id} className={`align-top ${GRID_ROW}`}>
                      <td className="py-1 px-1.5"><TextField suggest="mountingArray" value={a.label} onChange={(v) => setArr(a.id, { label: v })} /></td>
                      <td className="px-1.5">
                        <select value={a.roofId ?? ''} className={CELL} onChange={(e) => setArr(a.id, { roofId: e.target.value || null })}>
                          <option value="">{t('— none —')}</option>
                          {doc.roofs.map((r) => <option key={r.id} value={r.id}>{r.label || t('Roof')}</option>)}
                        </select>
                      </td>
                      <td className="px-1.5">
                        <select value={a.setId} className={CELL} onChange={(e) => setArr(a.id, { setId: e.target.value })}>
                          {!md.sets.some((s) => s.id === a.setId) && <option value="">{t('Choose…')}</option>}
                          {md.sets.map((s) => <option key={s.id} value={s.id}>{s.label || s.supportName}</option>)}
                        </select>
                      </td>
                      <td className="px-1.5"><NumField value={a.rows} onChange={(v) => setArr(a.id, { rows: Math.max(0, Math.round(v ?? 0)) })} /></td>
                      <td className="px-1.5"><NumField value={a.modulesPerRow || null} onChange={(v) => setArr(a.id, { modulesPerRow: Math.max(0, Math.round(v ?? 0)) })} /></td>
                      <td className="px-1.5"><PiecesField value={a.railPiecesM} best={ar?.bestPiecesM ?? []} onChange={(v) => setArr(a.id, { railPiecesM: v })} /></td>
                      <td className="px-1.5 text-[11px] text-slate-400 leading-relaxed">
                        {ar && ar.lines > 0 && <>
                          {tf('{m} modules', { m: fmtN(ar.modules) })}{strings != null && ` (${tf('{s} strings of {n}', { s: fmtN(strings, strings % 1 ? 1 : 0), n: usual })})`}
                          {' · '}{tf('{l} rail lines', { l: fmtN(ar.lines) })}
                          {' · '}{tf('needs {n} m, laid {l} m', { n: fmtM(ar.needM), l: fmtM(ar.lineM) })}{ar.typed ? ` (${t('typed')})` : ''}
                          {' · '}{tf('{s} supports, {j} splices', { s: fmtN(ar.supports), j: fmtN(ar.splices) })}
                        </>}
                      </td>
                      <td className={COL_ACT}><DupBtn onClick={() => setMd((x) => ({ ...x, arrays: dupAfter(x.arrays, a.id, (y) => ({ ...structuredClone(y), id: newId('m') })) }))} /><button className={DEL_BTN} title={t('Remove')} onClick={() => setMd((x) => ({ ...x, arrays: x.arrays.filter((y) => y.id !== a.id) }))}>×</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {mr.lines > 0 && (
        <Card title={t('Parts to buy')} action={partKeys.length > 0 ? <button className={SMALL_BTN} onClick={addRows}>{tf('+ BOM rows for the parts ({n})', { n: partKeys.length })}</button> : undefined}>
          <p className="text-[11px] text-slate-500">
            {tf('Laid {l} m of rail on {n} lines; bought with spares ({r} % rails, {p} % parts — Parameters tab).', { l: fmtN(mr.needed.railM, 2), n: fmtN(mr.lines), r: mr.settings.railSparePct, p: mr.settings.partsSparePct })}
            {kitRow ? ` ${tf('The BOM sells the mounting as a kit on "{row}" — price either the kit or the parts, not both.', { row: kitRow.description })}` : ''}
          </p>
          <LinkLines keys={keys} explain={explain} usage={usage} onGo={onGo}
            mustUse={kitRow ? [] : ['mnt.rail.m', 'mnt.endClamps', 'mnt.midClamps', 'mnt.supports']} />
        </Card>
      )}
    </div>
  );
}
