/**
 * Worked examples — a real job translated into the calculator, so an engineer
 * opens a filled-in calculation instead of a blank one (owner, 2026-12-02:
 * "right now the BoM starts with a totally blank fields. possible to make one
 * example with Hon Chuan's R2 as example, how you would translate Hon Chuan's
 * to the BOM Calculator?").
 *
 * The source is the engineers' workbook "Bill of Material - Hon Chuan R2"
 * (Drive, last edited 2026-12-02 13:59). Every figure below is read from it
 * and the cell is named next to it. Where the workbook is inconsistent the
 * example takes the workbook's own design and lets the calculator's checks
 * say what is wrong — the example does not quietly fix it. Where the
 * calculator works differently (one price per tray size, anchors counted from
 * length), the row's remarks say so. lib/bomCalc/honChuanR2.test.ts pins the
 * reconciliation, quantity by quantity.
 *
 * Prices are R2's of December 2026. They age: the example teaches the method,
 * it is not a price list.
 *
 * 2026-12-10: refreshed to the BOM as submitted to the client (R2, 9 %
 * default margin, panels 15 %, transformer 12 %; the DC combiner panels and
 * the SSB → transformer feeder added; O&M quoted apart, not inside the EPC).
 *
 * 2026-12-14: refreshed to R2 as the engineers edited it on 2026-12-10 03:58
 * (owner: "re-update using the Hon Chuan R2"). The feeder is now 6 × NYY 240
 * a phase with 3 × NYA 240 earth (it was 4 × NYY 300, too small), the AC
 * trays are 400 × 100 and 800 × 100, and the tray accessories sit inside
 * R2's tray prices. Total excl. PPN in R2: Rp 22,308,923,180.
 */
import { newBomCalcDoc, type BomCalcDoc } from './index.ts';
import { costLinked, linkedRow, typedRow } from './template.ts';
import { newRacewayDoc, type TrayRun } from './raceway.ts';
import { newCivilDoc } from './civil.ts';
import { newWorksDoc } from './works.ts';
import type { BomRow } from './bom.ts';
import type { AcSegment } from './ac.ts';
import type { PvsystReport } from './pvsyst.ts';

/** A row with its prices: cost and installation per unit, IDR; margin null = the project default. */
const priced = (row: BomRow, o: { cost?: number | null; margin?: number | null; install?: number | null; brand?: string; remarks?: string }): BomRow =>
  ({ ...row, cost: o.cost ?? null, margin: o.margin ?? null, install: o.install ?? null, brand: o.brand ?? '', remarks: o.remarks ?? '' });

/** The calculator's own row ids are time-based; an example gets stable ones so a test can find a row. */
const withIds = (rows: BomRow[]): BomRow[] => rows.map((r, i) => ({ ...r, id: `hc${String(i + 1).padStart(3, '0')}` }));

const seg = (over: Partial<AcSegment> & Pick<AcSegment, 'id' | 'label'>): AcSegment => ({
  circuits: 1, lengthM: 0, tailM: 0, currentA: 0, voltageV: 800, powerFactor: 0.9,
  cableType: 'NYY', sizeMm2: 185, runs: 1, neutrals: 0, ampacityA: null, k1: 1, k2: 1, k3: 1,
  pe: null, reactanceOhmKm: 0.08, ...over,
});

const dcTray = (id: string, label: string, size: string, lengthM: number, cables: number): TrayRun => ({
  id, label, lengthM, size,
  cables: cables > 0 ? [{ id: `${id}-c`, label: 'PV cable 6 mm²', source: { kind: 'typed', count: cables }, odMm: 6.3 }] : [],
});

/**
 * The PVsyst report beside R2 on Drive — "PVsyst - PT Hon Chuan KIIC -
 * Karawang_Ageing - R1.pdf" (PVsyst V8.1.8, simulated 2026-12-02), transcribed
 * from its pages 2–6 and 10. Nine arrays of 20 strings × 27 modules.
 */
export const HON_CHUAN_PVSYST_R1: PvsystReport = {
  version: 'V8.1.8', project: 'PT Hon Chuan KIIC - Karawang', variant: 'PLTS On Grid 3.523kWp / 2.970kWAC-R1', simulationDate: '2026-12-02',
  module: { manufacturer: 'Trina Solar', model: 'TSM-NEG-21C-20-725', wp: 725 },
  modulesTotal: 4860, pnomKwp: 3524,
  inverter: { manufacturer: 'Huawei Technologies', model: 'SUN2000-330KTL-H1', kwac: 330 },
  invertersTotal: 9, kwacTotal: 2970, pnomRatio: 1.19,
  arrays: Array.from({ length: 9 }, (_, i) => ({ name: `Array #${i + 1} - INV ${i + 1}`, inverters: 1, modules: 540, strings: 20, modulesPerString: 27 })),
  dcWiringLossPct: 1.5,
  acLine: { voltageV: 800, section: 'Copper 9 x 3 x 150 mm²', sectionMm2: 150, lengthM: 3, lossPct: 0.03 },
  mvLine: { section: 'Copper 3 x 25 mm²', sectionMm2: 25, lengthM: 20, lossPct: 0.01 },
  transformerMva: 3.47,
  production: { p50Kwh: 4_426_536, p90Kwh: 4_095_256, specificKwhKwp: 1256, prPct: 73.35 },
};

/** Hon Chuan R2 — 3,523.5 kWp rooftop, 4,860 × Trina 725 Wp, 9 × Huawei 330 kW, 3.5 MVA step-up. */
export function honChuanR2Example(): BomCalcDoc {
  const doc = newBomCalcDoc();
  doc.project = { customer: 'PT Hon Chuan Indonesia', location: 'KIIC, Karawang', defaultMargin: 0.09, ppnPct: 11, targetPerWp: null };

  // TRINA TSM-725NEG21C.20 as the catalogue (3.0_components) has it. R2's
  // 'Kabel DC'!L3:M5 uses Impp 18.34 A and Vmpp 52.72 V — 967 W a module,
  // not 725 W — so its 3.5 % length table allows runs that are too long.
  doc.module = { model: 'TRINA TSM-725NEG21C.20', wp: 725, vocV: 49.6, vmpV: 41.5, iscA: 18.54, impA: 17.47, tempCoeffVocPct: -0.24, maxSystemV: 1500,
    // 3.0_components dimensions_l_w_h_mm. R2's 'Mounting' sheet sizes rails on a 1,134 mm module — another job's sheet.
    lengthMm: 2384, widthMm: 1303, frameMm: 33, componentId: null };
  doc.inverterGroups = [{
    id: 'g1', label: 'INV 1–9', componentId: null, count: 9, stringsEach: 20, modulesPerString: 27,
    inverter: { model: 'SUN2000-330KTL-H1', acKw: 330, acVoltageV: 800, acCurrentA: 238.2, maxDcV: 1500, mpptMinV: 500, mpptMaxV: 1500, mppts: 6, stringsPerMppt: 5, maxIscPerMpptA: 120 },
  }];

  // 'Kabel DC' rows 9–16: distance to the string start, strings, average run.
  // Row 16 also puts Factory Timur 2's 18 strings on 6 mm² (K16:N16) when its
  // 20 strings are already on 4 mm² — cabled once here, so 6 mm² is 3,960 m
  // less than R2 and the roofs add up to the inverters' 180 strings.
  const roof = (id: string, label: string, distanceM: number, strings: number, runM: number, size: 4 | 6) =>
    ({ id, label, strings, modulesPerString: null, distanceM, runM, size });
  doc.roofs = [
    roof('og', 'Atap Oil Grinder', 340, 13, 56, 6), roof('ld', 'Atap Loading', 245, 19, 45, 6),
    roof('pb', 'Atap Packaging - Barat', 175, 32, 78, 6), roof('pt', 'Atap Packaging - Timur', 162, 34, 76, 6),
    roof('fb2', 'Atap Factory Barat 2', 114, 22, 52, 4), roof('fb1', 'Atap Factory Barat 1', 88, 20, 44, 4),
    roof('ft1', 'Atap Factory Timur 1', 62, 20, 44, 4), roof('ft2', 'Atap Factory Timur 2', 38, 20, 43, 4),
  ];
  // R2's new rule: 3.5 % drop ('Kabel DC'!B3). No slack (BOM reads I18/N18, not the ×1.1 row 19).
  doc.dc = { ...doc.dc, maxVdPct: 3.5, slackPct: 0, jumpersPerString: 2 };

  // 'Kabel AC'. Inverter cable E7 = 5 inverters at 18 m and 4 at 16 m, less
  // 1.25 m per position; earth K7 likewise; spares E12/K12 go on the BOM rows.
  // Rating: NYY 185 409 A in air (Jembo, 'Kabel AC'!N11).
  const inv = { currentA: 238.2, cableType: 'NYY' as const, sizeMm2: 185, ampacityA: 409, k1: 0.94, pe: { cableType: 'NYA' as const, sizeMm2: 95, count: 1 } };
  doc.acSegments = [
    seg({ id: 'inv5', label: 'Inverter → AC combiner (INV 1–5)', circuits: 5, lengthM: 18 - 5 * 1.25, ...inv }),
    seg({ id: 'inv4', label: 'Inverter → AC combiner (INV 6–9)', circuits: 4, lengthM: 16 - 4 * 1.25, ...inv }),
    // C8 = 159 m × 3 × 6 = 2,862 m: NYY 1C × 240, 6 runs a phase. R2's KHA
    // block: 485 A in air (Jembo), k1 = 1 ÷ 1.0638 = 0.94; 6 × 485 × 0.94 =
    // 2,735 A against the 2,679.75 A needed. Earth G8 = 3 × NYA 240 on 151 m
    // (the +8 m of the phase route left off — the calculator uses 159 m).
    seg({ id: 'feeder', label: 'AC combiner → interconnection', lengthM: 159, currentA: 9 * 238.2, sizeMm2: 240, runs: 6, ampacityA: 485, k1: 0.94,
      pe: { cableType: 'NYA', sizeMm2: 240, count: 3 } }),
    // C9 = 20 m × 3 × 6 = 360 m SSB → transformer, same 6 × NYY 240 a phase, no separate earth.
    seg({ id: 'ssbtr', label: 'SSB → transformer', lengthM: 20, currentA: 9 * 238.2, sizeMm2: 240, runs: 6, ampacityA: 485, k1: 0.94 }),
    // B10 = (2.5+8+6.5+1.5+4+1.5+2) × 3.
    // MV current = 3,500 kVA ÷ (√3 × 20 kV) = 101 A. R2 gives no rating for the
    // N2XSY 50, and a rating is never invented here — the AC tab asks for it.
    seg({ id: 'mv', label: 'MV transformer → cubicle → interconnection', cableType: 'N2XSY', sizeMm2: 50, voltageV: 20000, lengthM: 26, currentA: 101 }),
  ];

  // 'Tray DCAC'. One price per tray size here (stick = 3 m × R2's Rp/m), from
  // R2's detail rows. R2 prices some sizes differently on the DC and AC side
  // (400 × 100: Rp 440,000 DC, Rp 348,000 AC; 200 × 100: Rp 272,000 DC,
  // Rp 244,000 AC) — the example takes the side with more metres. R2's BOM
  // rows 64–67 blend sizes into four classes, so its Rp/m there differs.
  const rw = newRacewayDoc();
  const sizes: [number, number, number][] = [
    [50, 50, 102_000], [100, 50, 144_000], [100, 100, 187_000], [150, 100, 230_000],
    [200, 100, 272_000], [300, 100, 356_000], [400, 100, 440_000], [800, 100, 568_000],
  ];
  rw.sizes = sizes.map(([w, h, perM]) => ({ widthMm: w, heightMm: h, stickCost: perM * 3, coverCost: null }));
  rw.trays = [
    dcTray('t06', 'Oil Grinder', '50x50', 115, 26),
    dcTray('t08', 'Loading 1', '100x50', 98, 36), dcTray('t09', 'Loading 2', '50x50', 64, 30),
    dcTray('t10', 'Loading out', '100x100', 34, 66),
    dcTray('t12', 'Packaging Barat A', '50x50', 48, 22), dcTray('t13', 'Packaging Barat A + Loading', '100x100', 21, 0),
    dcTray('t14', 'Packaging Barat B', '50x50', 66, 0), dcTray('t15', 'Packaging Barat B', '100x50', 15, 44),
    dcTray('t16', 'Packaging Barat out', '150x100', 26, 132),
    dcTray('t18', 'Packaging Timur A', '50x50', 60, 28), dcTray('t19', 'Packaging Timur A', '100x50', 10, 32),
    dcTray('t20', 'Packaging Timur B', '50x50', 66, 28), dcTray('t21', 'Packaging Timur B', '100x50', 15, 36),
    dcTray('t22', 'Packaging Timur out', '200x100', 36, 200),
    dcTray('t24', 'Factory Barat 2 A', '50x50', 60, 28), dcTray('t25', 'Factory Barat 2 A', '100x50', 12, 36),
    dcTray('t26', 'Factory Barat 2 B', '50x50', 22, 10), dcTray('t27', 'Factory Barat 2 out', '200x100', 26, 240),
    dcTray('t29', 'Factory Barat 1 A', '50x50', 60, 28), dcTray('t30', 'Factory Barat 1 A', '100x50', 12, 36),
    dcTray('t31', 'Factory Barat 1 B', '50x50', 22, 6), dcTray('t32', 'Factory Barat 1 out', '300x100', 26, 282),
    dcTray('t34', 'Factory Timur 1 A', '50x50', 60, 28), dcTray('t35', 'Factory Timur 1 A', '100x50', 12, 36),
    dcTray('t36', 'Factory Timur 1 B', '50x50', 22, 6), dcTray('t37', 'Factory Timur 1 out', '300x100', 26, 318),
    dcTray('t39', 'Factory Timur 2 A', '50x50', 60, 28), dcTray('t40', 'Factory Timur 2 A', '100x50', 12, 36),
    dcTray('t41', 'Factory Timur 2 B', '50x50', 22, 6), dcTray('t42', 'Factory Timur 2 out', '400x100', 40, 360),
    // AC side (rows 78–94): the cables follow the AC tab. The feeder (18 × NYY 240
    // + 3 × NYA 240) runs in 800 × 100 from the ACDP to the transformer.
    { id: 'a78', label: 'INV → ACDP', lengthM: 12, size: '400x100', cables: [
      { id: 'a78a', label: 'NYY 185 (INV 1–5)', source: { kind: 'seg', segId: 'inv5', part: 'phase' }, odMm: 24.9 },
      { id: 'a78b', label: 'NYY 185 (INV 6–9)', source: { kind: 'seg', segId: 'inv4', part: 'phase' }, odMm: 24.9 },
      { id: 'a78c', label: 'NYA 95 earth (INV 1–5)', source: { kind: 'seg', segId: 'inv5', part: 'pe' }, odMm: 15.5 },
      { id: 'a78d', label: 'NYA 95 earth (INV 6–9)', source: { kind: 'seg', segId: 'inv4', part: 'pe' }, odMm: 15.5 },
    ] },
    { id: 'a83', label: 'ACDP → PBI', lengthM: 150, size: '800x100', cables: [
      { id: 'a83a', label: 'NYY 240 feeder', source: { kind: 'seg', segId: 'feeder', part: 'phase' }, odMm: 28 },
      { id: 'a83b', label: 'NYA 240 earth', source: { kind: 'seg', segId: 'feeder', part: 'pe' }, odMm: 24.2 },
    ] },
    { id: 'a88', label: 'PBI → transformer', lengthM: 15, size: '800x100', cables: [
      { id: 'a88a', label: 'NYY 240 feeder', source: { kind: 'seg', segId: 'feeder', part: 'phase' }, odMm: 28 },
      { id: 'a88b', label: 'NYA 240 earth', source: { kind: 'seg', segId: 'feeder', part: 'pe' }, odMm: 24.2 },
    ] },
    { id: 'a93', label: 'Transformer → interconnection', lengthM: 25, size: '200x100', cables: [
      { id: 'a93a', label: 'N2XSY 50 MV', source: { kind: 'seg', segId: 'mv', part: 'phase' }, odMm: 44.8 },
    ] },
  ];
  // Conduit: 3 m per string (String!AE15 × 2 × 1.5), 16 m per inverter (DC 14 + AC 2);
  // glands 1.2 per string, 7 per inverter. Monitoring's 250 m and 7 glands are added on the rows.
  // Labels, ties and clips are priced by the lot in R2 — their per-piece counts are off.
  rw.settings = { ...rw.settings, conduitPerStringM: 3, conduitPerInverterM: 16, glandsPerString: 1.2, glandsPerInverter: 7,
    labelsPerString: 0, labelsPerInverter: 0, labelsPerAcCircuit: 0, labelsExtra: 0, tiesPerModule: 0, clipsPerModule: 0 };
  doc.raceway = rw;

  // 'Plumb walkw lifeline' rows 64–78: metres per area off the layout (× 1.01 waste).
  const civil = newCivilDoc();
  civil.areas = [
    { id: 'og', label: 'Oil Grinder (Kecil Selatan)', walkwayM: 21 + 103, lifelineM: 21 + 103, pipeM: 105 - 10 },
    { id: 'ld', label: 'Loading area (Barat)', walkwayM: 63 + 25, lifelineM: 63 + 25, pipeM: 88 - 10 },
    { id: 'pkb', label: 'Packaging, small west', walkwayM: 26 + 21 + 144, lifelineM: 26 + 21 + 144, pipeM: 26 + 124 },
    { id: 'pkt', label: 'Packaging, small east', walkwayM: 25, lifelineM: 25, pipeM: 25 },
    { id: 'fb', label: 'Factory, large west', walkwayM: 27 + 93 + 52, lifelineM: 27 + 93 + 52, pipeM: 61 + 61 + 22 + 20 + 55 },
    { id: 'ft', label: 'Factory, large east', walkwayM: 93 + 30, lifelineM: 93 + 30, pipeM: 61 + 20 + 55 },
    { id: 'dn', label: 'Down to ground level', walkwayM: 0, lifelineM: 0, pipeM: 30 },
  ];
  civil.settings = {
    ...civil.settings,
    // ZAM walkway without tripod (submitted R2 rows 23–31): panel + 2 jointers + 6 end clamps per 2.4 m,
    // one support (3 mini rail 80 + 2 Kliplok clamps, Rp 212,000) per metre — Rp 448,250/m.
    walkwayPanelM: 2.4, walkwayPanelCost: 475_000 + 44_000 + 48_000, supportsPerPanel: 2.4, walkwaySupportCost: 212_000,
    // Lifeline (rows 74–78): 8 mm stainless sling Rp 60,000/m; end anchor L28, intermediate L39.
    // R2 counts anchors by hand per area (25 end, 18 middle-end at Rp 675,750, 112 intermediate:
    // Rp 176,169/m); the calculator counts them from length (an end every 30 m, an
    // intermediate every 6 m) and has no middle-end anchor yet.
    lifelineWireCostPerM: 60_000, lifelineEndAnchorCost: 564_750, lifelineIntAnchorCost: 522_750,
    pumpSets: 1,
    // 'Gnd Syst': 4 pits — AC, DC, MV cubicle, transformer (< 3 Ω). Not per inverter.
    pitsPerInverter: 0, pitsExtra: 4,
    invertersPerStation: 1,
  };
  // Submitted R2 BOM rows 112–114: O&M priced a year but quantity blank — none
  // inside the EPC price; the '17Y OnM' sheet quotes it apart. Cleaning is inside
  // preventive maintenance ("including four cleanings"), so it has no item of its own.
  civil.om = {
    items: [
      { id: 'pm', label: 'Preventive and corrective maintenance (incl. four cleanings)', basis: 'year', rate: 83_670_000, visitsPerYear: 0 },
      { id: 'k3l', label: 'Periodic inspection AC combiner box (K3L)', basis: 'year', rate: 5_940_000, visitsPerYear: 0 },
      { id: 'report', label: 'Monthly report including performance analysis', basis: 'year', rate: 6_342_300, visitsPerYear: 0 },
    ],
    settings: { includedYears: 0, escalationPct: 0, contractYears: 0 },
  };
  doc.civil = civil;

  // 'Project work' and BOM rows 114–132, as lumps. Two R2 left at Rp 0 stay
  // unpriced so the checks say so (temporary warehouse, CAR insurance).
  const works = newWorksDoc();
  const lump: Record<string, number | null> = {
    survey: 8_970_000, hse: 10_236_000, warehouse: null, office: 54_745_000, scaffolding: 25_116_000,
    machinery: 152_000_000, management: 363_000_000, liaison: 50_000_000, cleaning: 28_188_000,
    insurance: null, design: 65_000_000, commissioning: 10_000_000,
  };
  works.items = works.items
    .filter((i) => i.id !== 'civil')   // R2 row 120 has no quantity: no civil works on this job
    .map((i) => (i.id in lump ? { ...i, basis: i.id === 'insurance' ? 'percent' : 'lump', rate: lump[i.id] } : i));
  // Submitted R2 row 135: Rp 50 m typed as a lump (no quantity, no unit). The
  // Dec 2 draft had 0.13 % of the contract; 0.13 % of this BOM is about Rp 28 m.
  works.items.push({ id: 'workerins', label: 'Worker insurance (BPJS Konstruksi)', basis: 'lump', rate: 50_000_000 });
  doc.works = works;

  const tray = (size: string, label: string, install: number) =>
    priced(linkedRow('raceway', `HDG cable tray ${label}, cover, clamp, support (min. 1.5 mm)`, 'm', `rw.tray.${size}.m`), {
      cost: sizes.find(([w, h]) => `${w}x${h}` === size)![2], install, brand: 'HDG',
    });

  doc.rows = withIds([
    // 1–3
    priced(linkedRow('modules', 'Solar Photovoltaic (PV) Module — Trina Solar 725 Wp, bifacial', 'pcs', 'pv.modules'),
      { cost: 1_600_000, install: 85_000, brand: 'Trinasolar' }),
    priced(linkedRow('inverters', 'Huawei inverter 330 kW (SUN2000-330KTL-H1)', 'sets', 'inv.count'),
      { cost: 156_000_000, install: 450_000, brand: 'Huawei',
        remarks: 'Open in R2: "add the price of the extended warranty to 10 years" — not priced yet.' }),
    priced(linkedRow('mounting', 'PV mounting — Kliplok (including rail, ground lugs and ground clips)', 'Wp', 'pv.wp'),
      { cost: 280, install: 90, brand: 'Mibet', remarks: 'Stainless bolts and ring plates named in the offer.' }),

    // 4. AC and DC cable
    priced(linkedRow('ac_dc_cable', 'Solar cable 6 mm²', 'm', 'dc.cable.6'), { cost: 18_249, install: 3_500, brand: 'Jembo Cable' }),
    priced(linkedRow('ac_dc_cable', 'Solar cable 4 mm²', 'm', 'dc.cable.4'), { cost: 13_860, install: 4_000, brand: 'Jembo Cable' }),
    priced(linkedRow('ac_dc_cable', 'PV connector and accessories 6 mm', 'pairs', 'dc.connectors.6'), { cost: 35_000, install: 6_000, brand: 'Suntree' }),
    priced(linkedRow('ac_dc_cable', 'PV connector and accessories 4 mm', 'pairs', 'dc.connectors.4'), { cost: 25_000, install: 3_500, brand: 'Suntree',
      remarks: 'R2 counts all 180 strings (540 pairs); only the 82 on 4 mm² need them (246 pairs).' }),
    priced(linkedRow('ac_dc_cable', 'AC cable inverter 330KTL to AC combiner: NYY 1C×185 mm²', 'm', 'ac.cable.NYY 185', 1, 18.75), { cost: 514_500, install: 30_000, brand: 'Jembo Cable',
      remarks: "+18.75 m spare ('Kabel AC'!E12). R2's quote column beside it says Rp 750,000." }),
    priced(linkedRow('ac_dc_cable', 'AC cable AC combiner to interconnection: NYY 1C×240 mm²', 'm', 'ac.cable.NYY 240', 1, 18), { cost: 656_250, install: 40_000, brand: 'Jembo Cable',
      remarks: "ACDP → SSB 159 m + SSB → transformer 20 m, 6 runs a phase, +18 m spare ('Kabel AC'!C12)." }),
    priced(linkedRow('ac_dc_cable', 'AC cable MV transformer to cubicle to interconnection: N2XSY 1C×50 mm²', 'm', 'ac.seg.mv.phase', 1, 7), { cost: 240_450, install: 15_000, brand: 'Jembo Cable',
      remarks: "+7 m spare ('Kabel AC'!B12)." }),
    priced(typedRow('ac_dc_cable', 'Other AC cables and accessories (cable lugs, insulation)', 'lot', 1), { cost: 48_495_000, brand: 'GAE cable lugs',
      remarks: 'R2 row 32: lugs for 240, 185 and 95 mm² with vinyl caps.' }),

    // 5. AC switchgear
    priced(linkedRow('switchgear', 'DC Combiner Panel (20 DC MCB, one a string)', 'sets', 'inv.count'), { cost: 20_026_000, margin: 0.15, install: 150_000,
      remarks: 'New in the submitted R2 (row 46). One box per inverter.' }),
    priced(typedRow('switchgear', 'AC Combiner Panel (ACB 3200A 66kA 1140V motorised)', 'sets', 1), { cost: 499_000_000, margin: 0.15, install: 10_000_000,
      remarks: 'ACB 3P 3200A motorised ×1, MCCB 3P 320A ×9, MCCB 3P 125A ×1, PM5560, CT 3200/5 ×3, aux trafo, pilot lamps.' }),
    priced(typedRow('switchgear', 'Solar Service Breaker panel (ACB 3200A 66kA 1140V manual)', 'sets', 1), { cost: 172_000_000, margin: 0.15, install: 3_500_000 }),
    priced(typedRow('switchgear', 'Panel MV Cubicle 20 kV', 'sets', 1), { cost: 250_000_000, margin: 0.15, install: 17_000_000, brand: 'SM6-4 DM1A motorised, CT 100–200A, VT, P3U30' }),
    priced(typedRow('switchgear', 'Transformer step-up PLTS 0.8 kV – 20 kV 3,500 kVA Cu', 'sets', 1), { cost: 1_200_000_000, margin: 0.12, install: 30_000_000, brand: 'B&D' }),
    priced(typedRow('switchgear', 'Termination at interconnection point and modification on existing', 'sets', 1), { cost: 29_500_000, install: 7_000_000, brand: 'Raychem MV termination + accessories' }),
    priced(typedRow('switchgear', 'Zero export', 'sets', 1), { cost: 28_000_000, install: 5_000_000, brand: 'Janitza' }),
    priced(linkedRow('switchgear', 'Inverter station (support, canopy, civil)', 'sets', 'civil.stations'), { cost: 28_148_000 / 9, install: 3_000_000,
      brand: 'UNP 10 / UNP 8, HDG', remarks: "'Inv Station'!F14 ÷ 9." }),

    // 6. Grounding
    priced(linkedRow('grounding', 'Grounding cable inverter 330KTL to AC combiner: NYA 1C×95 mm²', 'm', 'ac.cable.NYA 95', 1, 9.25), { cost: 253_050, install: 15_000, brand: 'Jembo Cable',
      remarks: "+9.25 m spare ('Kabel AC'!K12)." }),
    priced(linkedRow('grounding', 'Grounding cable AC combiner to grounding rod: NYA 1×240 mm²', 'm', 'ac.seg.feeder.pe', 1, 7), { cost: 645_750, install: 40_000, brand: 'Jembo Cable',
      remarks: "+7 m spare. R2 measures the earth on 151 m (460 m), the phases on 159 m." }),
    priced(typedRow('grounding', 'Grounding cable transformer to grounding rod: NYA 1×70 mm²', 'm', 30), { cost: 181_650, install: 15_000, brand: 'Jembo Cable' }),
    priced(typedRow('grounding', 'Grounding cable (PV) NYA 1×6 mm²', 'm', 1758), { cost: 15_750, install: 2_500, brand: 'Jembo Cable', remarks: "'Kabel DC'!T23 = 377 × 4 + 250." }),
    priced(typedRow('grounding', 'Grounding cable (PV) NYA 1×16 mm²', 'm', 188), { cost: 43_050, install: 2_500, brand: 'Jembo Cable', remarks: "'Kabel DC'!T24 = 53 + 135." }),
    priced(typedRow('grounding', 'Grounding cable (PV) NYA 1×35 mm²', 'm', 270), { cost: 93_450, install: 10_000, brand: 'Jembo Cable' }),
    priced(typedRow('grounding', 'Accessories grounding cable, grounding test box', 'overall', 1), { cost: 2_808_000, install: 500_000,
      remarks: "'Gnd Syst'!F22." }),
    priced(linkedRow('grounding', 'Grounding pit, rod and accessories (AC, DC, MV cubicle, transformer; < 3 Ω)', 'set', 'civil.pits'), { cost: 11_889_000, install: 1_500_000 }),

    // 7. Cable raceway — one row per tray size, as R2 prices them by size class.
    tray('50x50', '50 × 50', 20_000), tray('100x50', '100 × 50', 20_000),
    tray('100x100', '100 × 100', 30_000), tray('150x100', '150 × 100', 30_000), tray('200x100', '200 × 100', 30_000),
    tray('300x100', '300 × 100', 30_000), tray('400x100', '400 × 100', 30_000), tray('800x100', '800 × 100', 40_000),
    priced(typedRow('raceway', 'Tray accessories (R2: 5 % on DC trays, 50 % on AC trays)', 'lot', 1), { cost: 4_758_300 + 1_301_200 + 3_446_400 + 51_998_000,
      remarks: "'Tray DCAC'!H52 + H57 + H63 + H97. R2 puts them inside its tray Rp/m; here they are one lot. A %-of-tray option is not built yet." }),
    priced(linkedRow('raceway', 'Flexible metal conduit, with accessories', 'm', 'rw.conduit', 1, 250), { cost: 14_660_000 / 934, install: 3_750,
      remarks: "+250 m for monitoring ('Tray DCAC'!B120). Cost = R2's Rp 14.66 m ÷ 934 m (20 mm and 32 mm mixed)." }),
    priced(typedRow('raceway', 'Weatherproof sealant for cable conduits', 'overall', 1), { cost: 1_500_000, brand: 'Sika Bom, Duct Seal' }),
    priced(typedRow('raceway', 'Sealant for electrical panel', 'overall', 1), { cost: 600_000 }),
    priced(typedRow('raceway', 'UV rated weatherproof labelling of all equipment and cables', 'lot', 1), { cost: 4_395_000, install: 1_000_000, remarks: "'Kabel AC'!G40, priced by the lot." }),
    priced(typedRow('raceway', 'UV rated cable ties (outdoor type)', 'lot', 1), { cost: 12_765_000, install: 2_000_000, remarks: "'Kabel AC'!E29 (four tie sizes)." }),
    priced(typedRow('raceway', 'Solar cable hangers (clips)', 'lot', 1), { cost: 14_580_000, install: 750_000, remarks: "'Kabel AC'!D32." }),
    priced(linkedRow('raceway', 'Cable gland (metal)', 'pcs', 'rw.glands', 1, 7), { cost: 8_375_000 / 286, install: 7_000,
      remarks: "+7 for monitoring ('Tray DCAC'!B125). Cost = R2's Rp 8.375 m ÷ 286." }),

    // 8. Monitoring
    priced(typedRow('monitoring', 'RS485 cable (1 pair) for inverters and energy meters', 'm', 227), { cost: 18_000, install: 3_500, brand: 'Belden 20AWG' }),
    priced(typedRow('monitoring', 'RS485 cable (2 pairs) for weather station', 'm', 480), { cost: 25_000, install: 4_500, brand: 'Belden 20AWG' }),
    priced(typedRow('monitoring', 'Other communication and control cable, conduit and accessories', 'overall', 1), { brand: 'Belden CAT6', remarks: 'R2 row 96: no price.' }),
    priced(typedRow('monitoring', 'Irradiance sensor (POA) and module temperature sensor, with mounting', 'set', 2), { cost: 17_500_000, install: 750_000, brand: 'IMT Si-RS485TC-T-Tm-MB' }),
    priced(typedRow('monitoring', 'Inverter room ambient temperature sensor, with mounting', 'set', 1), { cost: 9_500_000, install: 1_000_000, brand: 'IMT Ta-ext-RS485-MB' }),
    priced(typedRow('monitoring', 'Irradiance (POA), module temperature and wind speed sensor', 'set', 1), { cost: 24_000_000, install: 1_000_000, brand: 'IMT Si-RS485TC-2T-v-MB' }),
    priced(typedRow('monitoring', 'Huawei SmartLogger 3000A', 'set', 1), { cost: 9_800_000, install: 750_000 }),
    priced(typedRow('monitoring', 'Monitoring box (DC SPD, UPS 1300 VA, router, power supply)', 'set', 1), { cost: 14_250_000, install: 500_000 }),
    priced(typedRow('monitoring', 'Hikvision CCTV, NVR and accessories', 'set'), { cost: 6_310_000, install: 750_000,
      remarks: 'R2 row 102: priced, quantity 0. Type how many.' }),
    priced(typedRow('monitoring', 'Internet with router', 'year', 3), { cost: 150_000 * 12, brand: '4G provider' }),
    priced(typedRow('monitoring', 'Signage display panel 75" + bracket', 'set', 2), { cost: 56_000_000, brand: 'LG or equivalent' }),

    // 9. Operation & maintenance
    priced(costLinked(linkedRow('om', 'ZAM steel walkway without tripod, and accessories', 'meter', 'civil.walkway.m'), 'civil.walkway.costPerM'), { install: 70_000,
      brand: 'Warranty 10 years, anti-corrosion' }),
    priced(costLinked(linkedRow('om', 'Stainless permanent safety line (8 mm sling), and accessories', 'meter', 'civil.lifeline.m'), 'civil.lifeline.costPerM'), { install: 20_000 }),
    priced(linkedRow('om', 'Water cleaning pipe (HDPE 3/4"), taps and fittings', 'meter', 'civil.pipe.m'), { cost: 25_336_435 / 740.33, install: 15_000,
      remarks: "'Plumb walkw lifeline'!E51 ÷ C44 = Rp 34,224/m. R2 row 109 puts pipe, pump and tank in one Rp/m." }),
    priced(linkedRow('om', 'Water pump, pump house and 5,000 L tank with support', 'set', 'civil.pump'), { cost: 7_525_000 + 20_225_000,
      remarks: "'Plumb walkw lifeline'!E57 + E62." }),
    priced(typedRow('om', 'Fire extinguisher CO2 5 kg', 'pcs', 2), { cost: 2_899_150 }),
    priced(typedRow('om', 'Access ladder', 'set'), { cost: 27_191_000, install: 5_000_000,
      remarks: 'R2 row 111: priced, quantity left blank — so not in its total. Type how many.' }),
    priced(costLinked(linkedRow('om', 'Preventive and corrective maintenance (incl. four cleanings)', 'year', 'om.years'), 'om.pm.perYear'), {}),
    priced(costLinked(linkedRow('om', 'Periodic inspection AC combiner box (K3L)', 'year', 'om.years'), 'om.k3l.perYear'), {}),
    priced(costLinked(linkedRow('om', 'Monthly report including performance analysis', 'year', 'om.years'), 'om.report.perYear'), {}),

    // 10. Project works — each reads its cost from the Works tab.
    ...[
      ['survey', 'Site survey'], ['hse', 'HSE, safety signs, safety equipment, temporary walkway'], ['warehouse', 'Temporary warehouse'],
      ['office', 'Temporary site office (20 ft container office)'], ['scaffolding', 'Scaffolding'], ['machinery', 'Heavy machinery (forklift, scissor lift)'],
      ['management', 'Site management, supervision and reporting (incl. 2 TKBT)'], ['liaison', 'Liaisoning with authorities'],
      ['cleaning', 'Complete PV module cleaning after installation (PR test)'], ['insurance', 'Construction All Risk (CAR) insurance incl. third-party liability'],
      ['workerins', 'Worker insurance (BPJS Konstruksi)'], ['design', 'Overall engineering design'], ['commissioning', 'Overall commissioning'],
    ].map(([id, label]) => costLinked(typedRow('project', label, 'overall', 1), `works.${id}.cost`)),

    // 11. Miscellaneous
    priced(typedRow('misc', 'Equipment transport', 'overall', 1), { cost: 35_000_000 }),
    priced(typedRow('misc', 'Mobilisation and demobilisation', 'overall', 1), { cost: 75_000_000 }),
    priced(typedRow('misc', 'NIDI, SLO, IUPTLS and permits', 'overall', 1), { cost: 100_000_000 }),
  ]);
  doc.pvsyst = { report: HON_CHUAN_PVSYST_R1, fileName: 'PVsyst - PT Hon Chuan KIIC - Karawang_Ageing - R1.pdf', readAt: '2026-12-03T00:00:00Z', by: 'transcribed' };
  return doc;
}
