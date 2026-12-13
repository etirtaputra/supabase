/**
 * Test fixtures built on the Hon Chuan R2 worked example. Not used by the app.
 *
 * honChuanR2Submitted() is R2 as it went to the client on 2026-12-10: the
 * feeder 4 × NYY 1C×300 a phase (587 A, k1 0.91), earth 2 × NYA 300, in
 * 300 × 100 trays. That feeder is too small (2,136.68 A < 2,679.75 A); the
 * engineers changed it to 6 × NYY 240 on the same day, and the example now
 * has the new design. The tests of one-click fixes, step placement and the
 * feeder check keep the old design, because it is a real error to catch.
 */
import { honChuanR2Example } from './examples.ts';
import type { BomCalcDoc } from './index.ts';

export function honChuanR2Submitted(): BomCalcDoc {
  const doc = honChuanR2Example();
  const old = { sizeMm2: 300, runs: 4, ampacityA: 587, k1: 0.91 };
  doc.acSegments = doc.acSegments.map((s) =>
    s.id === 'feeder' ? { ...s, ...old, pe: { cableType: 'NYA' as const, sizeMm2: 300, count: 2 } }
    : s.id === 'ssbtr' ? { ...s, ...old } : s);
  if (doc.raceway) {
    doc.raceway.sizes = doc.raceway.sizes.map((z) => (z.widthMm === 300 && z.heightMm === 100 ? { ...z, stickCost: 296_000 * 3 } : z));
    doc.raceway.trays = doc.raceway.trays.map((t) => (t.id === 'a83' || t.id === 'a88'
      ? { ...t, size: '300x100', cables: t.cables.map((c) => ({ ...c, odMm: c.source.kind === 'seg' && c.source.part === 'pe' ? 27 : 31 })) }
      : t));
  }
  doc.rows = doc.rows.map((r) => {
    if (/combiner to interconnection: NYY/.test(r.description)) {
      return { ...r, description: 'AC cable AC combiner to interconnection: NYY 1C×300 mm²', cost: 812_700,
        qty: { mode: 'link' as const, key: 'ac.cable.NYY 300', factor: 1, add: 15, roundUp: false } };
    }
    if (/combiner to grounding rod: NYA/.test(r.description)) return { ...r, description: 'Grounding cable AC combiner to grounding rod: NYA 1×300 mm²', cost: 800_100 };
    return r;
  });
  return doc;
}
