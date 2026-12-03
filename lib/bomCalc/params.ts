/**
 * The BOM calculator's PARAMETERS — every setting a calculation carries, named
 * once (owner, 2026-12-03: "are the parameters interlinked? … general
 * parameters settings for projects?" → company defaults + a Parameters tab).
 *
 * One list feeds three places, so they cannot disagree:
 *   · Settings › BOM Calculator — the company's standard figures (AppSettings.bomDefaults);
 *   · a NEW calculation starts from them (applyBomDefaults);
 *   · each calculation's Parameters tab shows its own value, the company's,
 *     where they differ, and what each one drives right now.
 *
 * Prices are not parameters (they belong to the catalogue and the engineer);
 * the walkway / lifeline / tray-accessory costs stay on their tabs.
 * `params.test.ts` fails when a new numeric setting is added to a tab and not here.
 */
import { DC_DEFAULTS } from './dc.ts';
import { AC_DEFAULTS } from './ac.ts';
import { RACEWAY_DEFAULTS } from './raceway.ts';
import { CIVIL_DEFAULTS, OM_DEFAULTS } from './civil.ts';
import { WORKS_DEFAULTS } from './works.ts';
import { MOUNTING_DEFAULTS } from './mounting.ts';
import { racewayOf, civilOf, worksOf, mountingOf, type BomCalcDoc, type BomCalcResult } from './index.ts';

export type ParamGroup = 'project' | 'dc' | 'ac' | 'mounting' | 'raceway' | 'civil' | 'om' | 'works';

export const PARAM_GROUPS: { key: ParamGroup; label: string; labelId: string; tab: string }[] = [
  { key: 'project', label: 'Price', labelId: 'Harga', tab: 'bom' },
  { key: 'dc', label: 'DC cable and strings', labelId: 'Kabel DC dan string', tab: 'dc' },
  { key: 'ac', label: 'AC cable', labelId: 'Kabel AC', tab: 'ac' },
  { key: 'mounting', label: 'Mounting', labelId: 'Dudukan panel', tab: 'mounting' },
  { key: 'raceway', label: 'Cable raceway', labelId: 'Jalur kabel', tab: 'raceway' },
  { key: 'civil', label: 'Civil', labelId: 'Sipil', tab: 'civil' },
  { key: 'om', label: 'O&M', labelId: 'O&M', tab: 'civil' },
  { key: 'works', label: 'Project works', labelId: 'Pekerjaan proyek', tab: 'works' },
];

/** Bilingual text for a parameter's live effect. */
export interface ParamEffect { en: string; id: string }

export interface BomParam {
  /** Stable key — stored in AppSettings.bomDefaults; never rename one. */
  key: string;
  group: ParamGroup;
  label: string;
  labelId: string;
  unit: string;
  /** The standard figure when the company has set none (the calculator's built-in default). */
  fallback: number;
  min: number;
  max: number;
  step: number;
  /** Shown ×100 (the document stores a fraction, the screen shows %). */
  percentOfOne?: boolean;
  get: (doc: BomCalcDoc) => number;
  set: (doc: BomCalcDoc, v: number) => BomCalcDoc;
  /** What it drives in this calculation now; null when there is nothing yet. */
  effect?: (doc: BomCalcDoc, res: BomCalcResult) => ParamEffect | null;
}

const n0 = (v: number) => (Math.round(v) + 0).toLocaleString('en-US');   // + 0: never "-0"
const n2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('en-US');
const e = (en: string, id: string): ParamEffect => ({ en, id });

// Setters per area, reading older documents through their *Of() helpers.
const setDc = (k: keyof BomCalcDoc['dc']) => (d: BomCalcDoc, v: number): BomCalcDoc => ({ ...d, dc: { ...d.dc, [k]: v } });
const setAc = (k: keyof BomCalcDoc['ac']) => (d: BomCalcDoc, v: number): BomCalcDoc => ({ ...d, ac: { ...d.ac, [k]: v } });
const setRw = (k: string) => (d: BomCalcDoc, v: number): BomCalcDoc => { const rw = racewayOf(d); return { ...d, raceway: { ...rw, settings: { ...rw.settings, [k]: v } } }; };
const setCv = (k: string) => (d: BomCalcDoc, v: number): BomCalcDoc => { const cv = civilOf(d); return { ...d, civil: { ...cv, settings: { ...cv.settings, [k]: v } } }; };
const setOm = (k: string) => (d: BomCalcDoc, v: number): BomCalcDoc => { const cv = civilOf(d); return { ...d, civil: { ...cv, om: { ...cv.om, settings: { ...cv.om.settings, [k]: v } } } }; };
const setWk = (k: string) => (d: BomCalcDoc, v: number): BomCalcDoc => { const w = worksOf(d); return { ...d, works: { ...w, settings: { ...w.settings, [k]: v } } }; };
const setMt = (k: string) => (d: BomCalcDoc, v: number): BomCalcDoc => { const m = mountingOf(d); return { ...d, mounting: { ...m, settings: { ...m.settings, [k]: v } } }; };
const rwGet = (k: keyof ReturnType<typeof racewayOf>['settings']) => (d: BomCalcDoc) => Number(racewayOf(d).settings[k]);
const cvGet = (k: keyof ReturnType<typeof civilOf>['settings']) => (d: BomCalcDoc) => Number(civilOf(d).settings[k]);

const conduit = (_: BomCalcDoc, r: BomCalcResult) => e(`Conduit ${n0(r.raceway.conduitM)} m`, `Conduit ${n0(r.raceway.conduitM)} m`);
const glands = (_: BomCalcDoc, r: BomCalcResult) => e(`${n0(r.raceway.glands)} glands`, `${n0(r.raceway.glands)} gland`);
const labels = (_: BomCalcDoc, r: BomCalcResult) => e(`${n0(r.raceway.labels)} labels`, `${n0(r.raceway.labels)} label`);
const trayParts = (_: BomCalcDoc, r: BomCalcResult) => e(`${n0(r.raceway.pieces)} tray pieces: ${n0(r.raceway.clamps)} clamps, ${n0(r.raceway.joints)} joints, ${n0(r.raceway.bolts)} bolts`,
  `${n0(r.raceway.pieces)} batang tray: ${n0(r.raceway.clamps)} klem, ${n0(r.raceway.joints)} sambungan, ${n0(r.raceway.bolts)} baut`);
const civilMetres = (_: BomCalcDoc, r: BomCalcResult) => r.civil.walkwayM + r.civil.lifelineM + r.civil.pipeM > 0
  ? e(`Walkway ${n2(r.civil.walkwayM)} m, lifeline ${n2(r.civil.lifelineM)} m, pipe ${n2(r.civil.pipeM)} m`, `Walkway ${n2(r.civil.walkwayM)} m, lifeline ${n2(r.civil.lifelineM)} m, pipa ${n2(r.civil.pipeM)} m`)
  : null;
const omYears = (_: BomCalcDoc, r: BomCalcResult) => {
  const total = r.civil.om.total;
  return e(`O&M in this price: Rp ${n0(total)} cost over ${r.civil.om.includedYears} years`, `O&M dalam harga ini: biaya Rp ${n0(total)} selama ${r.civil.om.includedYears} tahun`);
};

export const BOM_PARAMS: readonly BomParam[] = [
  // ── Price ──
  { key: 'project.defaultMargin', group: 'project', label: 'Default margin', labelId: 'Margin standar', unit: '%', fallback: 0.11, min: 0, max: 0.9, step: 0.005, percentOfOne: true,
    get: (d) => d.project.defaultMargin, set: (d, v) => ({ ...d, project: { ...d.project, defaultMargin: v } }),
    effect: (d) => { const n = d.rows.filter((r) => r.margin == null).length; const own = d.rows.length - n;
      return e(`${n} BOM rows use it${own ? `; ${own} set their own` : ''}. Material sell = cost ÷ (1 − margin)`, `${n} baris BOM memakainya${own ? `; ${own} punya margin sendiri` : ''}. Harga jual material = biaya ÷ (1 − margin)`); } },
  { key: 'project.ppnPct', group: 'project', label: 'PPN', labelId: 'PPN', unit: '%', fallback: 11, min: 0, max: 30, step: 0.5,
    get: (d) => d.project.ppnPct, set: (d, v) => ({ ...d, project: { ...d.project, ppnPct: v } }),
    effect: (_, r) => e(`Total incl. PPN Rp ${n0(r.totals.totalInclPpn)}`, `Total termasuk PPN Rp ${n0(r.totals.totalInclPpn)}`) },

  // ── DC ──
  { key: 'dc.maxVdPct', group: 'dc', label: 'Max DC voltage drop', labelId: 'Susut tegangan DC maks.', unit: '%', fallback: DC_DEFAULTS.maxVdPct, min: 0.5, max: 10, step: 0.1,
    get: (d) => d.dc.maxVdPct, set: setDc('maxVdPct'),
    effect: (d, r) => { const rs = r.dc.roofs.filter((x) => x.vdPct != null); if (!rs.length) return null;
      const over = rs.filter((x) => (x.vdPct as number) > d.dc.maxVdPct); const worst = rs.reduce((a, x) => ((x.vdPct as number) > (a.vdPct as number) ? x : a));
      return over.length
        ? e(`Checks ${rs.length} roofs — ${over.length} over the limit (${over.map((x) => `${x.label} ${n2(x.vdPct as number)} %`).join(', ')})`, `Memeriksa ${rs.length} atap — ${over.length} melebihi batas (${over.map((x) => `${x.label} ${n2(x.vdPct as number)} %`).join(', ')})`)
        : e(`Checks ${rs.length} roofs — all within; highest ${worst.label} ${n2(worst.vdPct as number)} %`, `Memeriksa ${rs.length} atap — semua dalam batas; tertinggi ${worst.label} ${n2(worst.vdPct as number)} %`); } },
  { key: 'dc.minCellTempC', group: 'dc', label: 'Coldest cell temperature', labelId: 'Suhu sel terdingin', unit: '°C', fallback: DC_DEFAULTS.minCellTempC, min: -20, max: 40, step: 1,
    get: (d) => d.dc.minCellTempC, set: setDc('minCellTempC'),
    effect: (_, r) => (r.dc.vocColdV == null ? null : e(`Cold string voltage ${n0(r.dc.vocColdV)} V`, `Tegangan string dingin ${n0(r.dc.vocColdV)} V`)) },
  { key: 'dc.maxCellTempC', group: 'dc', label: 'Hottest cell temperature', labelId: 'Suhu sel terpanas', unit: '°C', fallback: DC_DEFAULTS.maxCellTempC, min: 30, max: 90, step: 1,
    get: (d) => d.dc.maxCellTempC, set: setDc('maxCellTempC'),
    effect: () => e('Low end of the MPPT window: strings below the inverter minimum on hot days are flagged', 'Batas bawah jendela MPPT: string di bawah minimum inverter saat panas ditandai') },
  { key: 'dc.slackPct', group: 'dc', label: 'DC cable slack', labelId: 'Cadangan kabel DC', unit: '%', fallback: DC_DEFAULTS.slackPct, min: 0, max: 30, step: 1,
    get: (d) => d.dc.slackPct, set: setDc('slackPct'),
    effect: (_, r) => { const m = Object.values(r.dc.cableBySize).reduce((a, x) => a + x, 0); return m > 0 ? e(`DC cable ${n0(m)} m`, `Kabel DC ${n0(m)} m`) : null; } },
  { key: 'dc.jumpersPerString', group: 'dc', label: 'Connector pairs per string, besides its ends', labelId: 'Pasangan konektor per string, selain ujungnya', unit: '', fallback: DC_DEFAULTS.jumpersPerString, min: 0, max: 10, step: 1,
    get: (d) => d.dc.jumpersPerString, set: setDc('jumpersPerString'),
    effect: (_, r) => { const n = Object.values(r.dc.connectorsBySize).reduce((a, x) => a + x, 0); return n > 0 ? e(`${n0(n)} connector pairs`, `${n0(n)} pasang konektor`) : null; } },

  // ── AC ──
  { key: 'ac.designFactor', group: 'ac', label: 'Design factor on current, PUIL 125 %', labelId: 'Faktor desain arus, PUIL 125 %', unit: '×', fallback: AC_DEFAULTS.designFactor, min: 1, max: 2, step: 0.05,
    get: (d) => d.ac.designFactor, set: setAc('designFactor'),
    effect: (_, r) => { const s = r.ac.segments.filter((x) => x.capacityA != null); if (!s.length) return null; const short = s.filter((x) => (x.capacityA as number) < x.designCurrentA);
      return short.length ? e(`Ampacity checked on ${s.length} segments — ${short.map((x) => x.label).join(', ')} short`, `Kapasitas arus diperiksa pada ${s.length} segmen — ${short.map((x) => x.label).join(', ')} kurang`)
        : e(`Ampacity checked on ${s.length} segments — all sufficient`, `Kapasitas arus diperiksa pada ${s.length} segmen — semua cukup`); } },
  { key: 'ac.maxVdPct', group: 'ac', label: 'Max AC voltage drop, PUIL 3 %', labelId: 'Susut tegangan AC maks., PUIL 3 %', unit: '%', fallback: AC_DEFAULTS.maxVdPct, min: 0.5, max: 10, step: 0.1,
    get: (d) => d.ac.maxVdPct, set: setAc('maxVdPct'),
    effect: (d, r) => { const s = r.ac.segments.filter((x) => x.vdPct != null); if (!s.length) return null; const over = s.filter((x) => (x.vdPct as number) > d.ac.maxVdPct);
      return e(`Voltage drop checked on ${s.length} segments${over.length ? ` — ${over.length} over` : ' — all within'}`, `Susut tegangan diperiksa pada ${s.length} segmen${over.length ? ` — ${over.length} melebihi` : ' — semua dalam batas'}`); } },
  { key: 'ac.spareLugs', group: 'ac', label: 'Spare lugs per size', labelId: 'Sepatu kabel cadangan per ukuran', unit: 'pcs', fallback: AC_DEFAULTS.spareLugs, min: 0, max: 50, step: 1,
    get: (d) => d.ac.spareLugs, set: setAc('spareLugs'),
    effect: (_, r) => { const n = Object.values(r.ac.lugsBySize).reduce((a, x) => a + x, 0); return n > 0 ? e(`${n0(n)} cable lugs`, `${n0(n)} sepatu kabel`) : null; } },

  // ── Mounting ──
  { key: 'mounting.railSparePct', group: 'mounting', label: 'Spare rails', labelId: 'Rel cadangan', unit: '%', fallback: MOUNTING_DEFAULTS.railSparePct, min: 0, max: 20, step: 0.5,
    get: (d) => mountingOf(d).settings.railSparePct, set: setMt('railSparePct'),
    effect: (_, r) => (r.mounting.lines ? e(`Rail ${n2(r.mounting.bought.railM)} m bought for ${n2(r.mounting.needed.railM)} m laid`, `Rel ${n2(r.mounting.bought.railM)} m dibeli untuk ${n2(r.mounting.needed.railM)} m terpasang`) : null) },
  { key: 'mounting.partsSparePct', group: 'mounting', label: 'Spare clamps, splices, supports and clips', labelId: 'Klem, sambungan, penyangga dan klip cadangan', unit: '%', fallback: MOUNTING_DEFAULTS.partsSparePct, min: 0, max: 20, step: 0.5,
    get: (d) => mountingOf(d).settings.partsSparePct, set: setMt('partsSparePct'),
    effect: (_, r) => (r.mounting.lines ? e(`${n0(r.mounting.bought.supports)} supports, ${n0(r.mounting.bought.midClamps)} mid clamps, ${n0(r.mounting.bought.endClamps)} end clamps`, `${n0(r.mounting.bought.supports)} penyangga, ${n0(r.mounting.bought.midClamps)} klem tengah, ${n0(r.mounting.bought.endClamps)} klem ujung`) : null) },

  // ── Raceway ──
  { key: 'raceway.fillLimitPct', group: 'raceway', label: 'Tray fill limit', labelId: 'Batas isi tray', unit: '%', fallback: RACEWAY_DEFAULTS.fillLimitPct, min: 10, max: 80, step: 1,
    get: rwGet('fillLimitPct'), set: setRw('fillLimitPct'),
    effect: (d, r) => { const t = r.raceway.trays.filter((x) => x.fillPct != null); if (!t.length) return null; const lim = racewayOf(d).settings.fillLimitPct;
      const over = t.filter((x) => (x.fillPct as number) > lim); const max = Math.max(...t.map((x) => x.fillPct as number));
      return e(`${t.length} trays checked — fullest ${n2(max)} %${over.length ? `, ${over.length} over` : ''}`, `${t.length} tray diperiksa — terpenuh ${n2(max)} %${over.length ? `, ${over.length} melebihi` : ''}`); } },
  { key: 'raceway.stickM', group: 'raceway', label: 'Tray stick length', labelId: 'Panjang batang tray', unit: 'm', fallback: RACEWAY_DEFAULTS.stickM, min: 1, max: 6, step: 0.5, get: rwGet('stickM'), set: setRw('stickM'), effect: trayParts },
  { key: 'raceway.clampsPerCover', group: 'raceway', label: 'Clamps per cover', labelId: 'Klem per tutup', unit: '', fallback: RACEWAY_DEFAULTS.clampsPerCover, min: 0, max: 10, step: 1, get: rwGet('clampsPerCover'), set: setRw('clampsPerCover'), effect: trayParts },
  { key: 'raceway.jointsPerPiece', group: 'raceway', label: 'Joints per tray piece', labelId: 'Sambungan per batang', unit: '', fallback: RACEWAY_DEFAULTS.jointsPerPiece, min: 0, max: 10, step: 1, get: rwGet('jointsPerPiece'), set: setRw('jointsPerPiece'), effect: trayParts },
  { key: 'raceway.boltsPerJoint', group: 'raceway', label: 'Bolts per joint', labelId: 'Baut per sambungan', unit: '', fallback: RACEWAY_DEFAULTS.boltsPerJoint, min: 0, max: 20, step: 1, get: rwGet('boltsPerJoint'), set: setRw('boltsPerJoint'), effect: trayParts },
  { key: 'raceway.conduitPerStringM', group: 'raceway', label: 'Flexible conduit per string', labelId: 'Conduit fleksibel per string', unit: 'm', fallback: RACEWAY_DEFAULTS.conduitPerStringM, min: 0, max: 20, step: 0.5, get: rwGet('conduitPerStringM'), set: setRw('conduitPerStringM'), effect: conduit },
  { key: 'raceway.conduitPerInverterM', group: 'raceway', label: 'Flexible conduit per inverter', labelId: 'Conduit fleksibel per inverter', unit: 'm', fallback: RACEWAY_DEFAULTS.conduitPerInverterM, min: 0, max: 50, step: 0.5, get: rwGet('conduitPerInverterM'), set: setRw('conduitPerInverterM'), effect: conduit },
  { key: 'raceway.glandsPerString', group: 'raceway', label: 'Glands per string', labelId: 'Gland per string', unit: '', fallback: RACEWAY_DEFAULTS.glandsPerString, min: 0, max: 10, step: 0.1, get: rwGet('glandsPerString'), set: setRw('glandsPerString'), effect: glands },
  { key: 'raceway.glandsPerInverter', group: 'raceway', label: 'Glands per inverter', labelId: 'Gland per inverter', unit: '', fallback: RACEWAY_DEFAULTS.glandsPerInverter, min: 0, max: 50, step: 1, get: rwGet('glandsPerInverter'), set: setRw('glandsPerInverter'), effect: glands },
  { key: 'raceway.labelsPerString', group: 'raceway', label: 'Labels per string', labelId: 'Label per string', unit: '', fallback: RACEWAY_DEFAULTS.labelsPerString, min: 0, max: 50, step: 1, get: rwGet('labelsPerString'), set: setRw('labelsPerString'), effect: labels },
  { key: 'raceway.labelsPerInverter', group: 'raceway', label: 'Labels per inverter', labelId: 'Label per inverter', unit: '', fallback: RACEWAY_DEFAULTS.labelsPerInverter, min: 0, max: 100, step: 1, get: rwGet('labelsPerInverter'), set: setRw('labelsPerInverter'), effect: labels },
  { key: 'raceway.labelsPerAcCircuit', group: 'raceway', label: 'Labels per AC circuit', labelId: 'Label per sirkuit AC', unit: '', fallback: RACEWAY_DEFAULTS.labelsPerAcCircuit, min: 0, max: 50, step: 1, get: rwGet('labelsPerAcCircuit'), set: setRw('labelsPerAcCircuit'), effect: labels },
  { key: 'raceway.labelsExtra', group: 'raceway', label: 'Extra labels (panels, warning signs)', labelId: 'Label tambahan (panel, tanda peringatan)', unit: 'pcs', fallback: RACEWAY_DEFAULTS.labelsExtra, min: 0, max: 1000, step: 10, get: rwGet('labelsExtra'), set: setRw('labelsExtra'), effect: labels },
  { key: 'raceway.tiesPerModule', group: 'raceway', label: 'Cable ties per module', labelId: 'Cable tie per modul', unit: '', fallback: RACEWAY_DEFAULTS.tiesPerModule, min: 0, max: 10, step: 0.1, get: rwGet('tiesPerModule'), set: setRw('tiesPerModule'),
    effect: (_, r) => e(`${n0(r.raceway.ties)} ties`, `${n0(r.raceway.ties)} cable tie`) },
  { key: 'raceway.clipsPerModule', group: 'raceway', label: 'Cable clips per module', labelId: 'Klip kabel per modul', unit: '', fallback: RACEWAY_DEFAULTS.clipsPerModule, min: 0, max: 10, step: 0.1, get: rwGet('clipsPerModule'), set: setRw('clipsPerModule'),
    effect: (_, r) => e(`${n0(r.raceway.clips)} clips`, `${n0(r.raceway.clips)} klip`) },

  // ── Civil ──
  { key: 'civil.wasteFactor', group: 'civil', label: 'Waste factor on layout metres', labelId: 'Faktor sisa pada meter layout', unit: '×', fallback: CIVIL_DEFAULTS.wasteFactor, min: 1, max: 1.5, step: 0.01, get: cvGet('wasteFactor'), set: setCv('wasteFactor'), effect: civilMetres },
  { key: 'civil.walkwayPanelM', group: 'civil', label: 'Walkway panel length', labelId: 'Panjang panel walkway', unit: 'm', fallback: CIVIL_DEFAULTS.walkwayPanelM, min: 0.5, max: 6, step: 0.1, get: cvGet('walkwayPanelM'), set: setCv('walkwayPanelM'),
    effect: (_, r) => (r.civil.walkwayPanels ? e(`${n0(r.civil.walkwayPanels)} walkway panels`, `${n0(r.civil.walkwayPanels)} panel walkway`) : null) },
  { key: 'civil.supportsPerPanel', group: 'civil', label: 'Walkway supports per panel', labelId: 'Penyangga walkway per panel', unit: '', fallback: CIVIL_DEFAULTS.supportsPerPanel, min: 0, max: 10, step: 0.1, get: cvGet('supportsPerPanel'), set: setCv('supportsPerPanel'),
    effect: (_, r) => (r.civil.walkwaySupports ? e(`${n0(r.civil.walkwaySupports)} supports`, `${n0(r.civil.walkwaySupports)} penyangga`) : null) },
  { key: 'civil.lifelineEndEveryM', group: 'civil', label: 'Lifeline end anchor every', labelId: 'Angkur ujung lifeline setiap', unit: 'm', fallback: CIVIL_DEFAULTS.lifelineEndEveryM, min: 1, max: 100, step: 1, get: cvGet('lifelineEndEveryM'), set: setCv('lifelineEndEveryM'),
    effect: (_, r) => (r.civil.lifelineM ? e(`${n0(r.civil.endAnchors)} end anchors`, `${n0(r.civil.endAnchors)} angkur ujung`) : null) },
  { key: 'civil.lifelineIntEveryM', group: 'civil', label: 'Lifeline intermediate anchor every', labelId: 'Angkur tengah lifeline setiap', unit: 'm', fallback: CIVIL_DEFAULTS.lifelineIntEveryM, min: 1, max: 50, step: 0.5, get: cvGet('lifelineIntEveryM'), set: setCv('lifelineIntEveryM'),
    effect: (_, r) => (r.civil.lifelineM ? e(`${n0(r.civil.intAnchors)} intermediate anchors`, `${n0(r.civil.intAnchors)} angkur tengah`) : null) },
  { key: 'civil.pumpSets', group: 'civil', label: 'Pump and tank sets (where there is water pipe)', labelId: 'Set pompa dan tangki (bila ada pipa air)', unit: 'sets', fallback: CIVIL_DEFAULTS.pumpSets, min: 0, max: 20, step: 1, get: cvGet('pumpSets'), set: setCv('pumpSets'),
    effect: (_, r) => e(`${n0(r.civil.pumps)} pump sets`, `${n0(r.civil.pumps)} set pompa`) },
  { key: 'civil.pitsPerInverter', group: 'civil', label: 'Grounding pits per inverter', labelId: 'Grounding pit per inverter', unit: '', fallback: CIVIL_DEFAULTS.pitsPerInverter, min: 0, max: 10, step: 0.5, get: cvGet('pitsPerInverter'), set: setCv('pitsPerInverter'),
    effect: (_, r) => e(`${n0(r.civil.pits)} grounding pits`, `${n0(r.civil.pits)} grounding pit`) },
  { key: 'civil.pitsExtra', group: 'civil', label: 'Grounding pits, extra (AC, DC, MV cubicle, transformer)', labelId: 'Grounding pit tambahan (AC, DC, kubikel MV, trafo)', unit: 'pcs', fallback: CIVIL_DEFAULTS.pitsExtra, min: 0, max: 50, step: 1, get: cvGet('pitsExtra'), set: setCv('pitsExtra'),
    effect: (_, r) => e(`${n0(r.civil.pits)} grounding pits`, `${n0(r.civil.pits)} grounding pit`) },
  { key: 'civil.invertersPerStation', group: 'civil', label: 'Inverters per station', labelId: 'Inverter per stasiun', unit: '', fallback: CIVIL_DEFAULTS.invertersPerStation, min: 1, max: 50, step: 1, get: cvGet('invertersPerStation'), set: setCv('invertersPerStation'),
    effect: (_, r) => e(`${n0(r.civil.stations)} inverter stations`, `${n0(r.civil.stations)} stasiun inverter`) },

  // ── O&M ──
  { key: 'om.includedYears', group: 'om', label: 'O&M years in the EPC price', labelId: 'Tahun O&M dalam harga EPC', unit: 'years', fallback: OM_DEFAULTS.includedYears, min: 0, max: 30, step: 1,
    get: (d) => civilOf(d).om.settings.includedYears, set: setOm('includedYears'), effect: omYears },
  { key: 'om.escalationPct', group: 'om', label: 'O&M price rise a year', labelId: 'Kenaikan harga O&M per tahun', unit: '%', fallback: OM_DEFAULTS.escalationPct, min: 0, max: 30, step: 0.5,
    get: (d) => civilOf(d).om.settings.escalationPct, set: setOm('escalationPct'), effect: omYears },
  { key: 'om.contractYears', group: 'om', label: 'Separate long-term O&M contract', labelId: 'Kontrak O&M jangka panjang terpisah', unit: 'years', fallback: OM_DEFAULTS.contractYears, min: 0, max: 30, step: 1,
    get: (d) => civilOf(d).om.settings.contractYears, set: setOm('contractYears'),
    effect: (_, r) => (r.civil.om.contract ? e(`Years ${r.civil.om.contract.fromYear}–${r.civil.om.contract.toYear}, after the years in the price: Rp ${n0(r.civil.om.contract.total)}`, `Tahun ${r.civil.om.contract.fromYear}–${r.civil.om.contract.toYear}, setelah tahun dalam harga: Rp ${n0(r.civil.om.contract.total)}`) : null) },

  // ── Works ──
  { key: 'works.durationMonths', group: 'works', label: 'Project duration', labelId: 'Durasi proyek', unit: 'months', fallback: WORKS_DEFAULTS.durationMonths, min: 0.5, max: 36, step: 0.5,
    get: (d) => worksOf(d).settings.durationMonths, set: setWk('durationMonths'),
    effect: (_, r) => e(`${n2(r.works.months)} months, ${n0(r.works.projectDays)} working days — prices every monthly item and the crew`, `${n2(r.works.months)} bulan, ${n0(r.works.projectDays)} hari kerja — menghitung item bulanan dan kru`) },
  { key: 'works.workingDaysPerMonth', group: 'works', label: 'Working days a month', labelId: 'Hari kerja per bulan', unit: 'days', fallback: WORKS_DEFAULTS.workingDaysPerMonth, min: 10, max: 31, step: 1,
    get: (d) => worksOf(d).settings.workingDaysPerMonth, set: setWk('workingDaysPerMonth'),
    effect: (_, r) => e(`${n0(r.works.projectDays)} working days on site`, `${n0(r.works.projectDays)} hari kerja di lokasi`) },
];

/** The company's standard figures, by parameter key. Missing = the built-in fallback. */
export type BomDefaults = Record<string, number>;

/** The built-in figures, for a company that has set none. */
export const BUILTIN_BOM_DEFAULTS: BomDefaults = Object.fromEntries(BOM_PARAMS.map((p) => [p.key, p.fallback]));

/** Stored settings → a full, sane set: unknown keys dropped, out-of-range values clamped, missing ones filled. */
export function coerceBomDefaults(raw: unknown): BomDefaults {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(BOM_PARAMS.map((p) => {
    const v = Number(r[p.key]);
    return [p.key, Number.isFinite(v) && r[p.key] !== null && r[p.key] !== '' ? Math.min(p.max, Math.max(p.min, v)) : p.fallback];
  }));
}

/** A new calculation, set to the company's figures. */
export function applyBomDefaults(doc: BomCalcDoc, defaults: BomDefaults): BomCalcDoc {
  const d = coerceBomDefaults(defaults);
  return BOM_PARAMS.reduce((acc, p) => p.set(acc, d[p.key]), doc);
}

/** Does this calculation's value differ from the company's? (Within a rounding hair.) */
export const differs = (p: BomParam, doc: BomCalcDoc, defaults: BomDefaults): boolean =>
  Math.abs(p.get(doc) - coerceBomDefaults(defaults)[p.key]) > 1e-9;
