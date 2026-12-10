/**
 * PVsyst .PAN / .OND reader. The sample files are written here in PVsyst's text
 * layout (blocks of Key=Value, "End of …"); the numbers are a 725 W TOPCon module
 * and a 330 kW string inverter, close to what the catalogue holds.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePvsystFile, parsePvsystText, decodePvsystBytes, pvsystDiff, mergePvsyst, modelMismatch, pvsystKind, safeFileName, readPvsystBlocks } from './pvsystFiles.ts';

const PAN = `PVObject_=pvModule
  Version=7.4.0
  Flags=$00900243

  PVObject_Commercial=pvCommercial
    Comment=Sample file for tests
    Flags=$0041
    Manufacturer=Trina Solar
    Model=TSM-725NEG21C.20
    DataSource=Manufacturer 2024
    YearBeg=2024
    Width=1.303
    Height=2.384
    Depth=0.033
    Weight=38.300
    NPieces=100
    PriceDate=02/06/24 00:00
  End of PVObject pvCommercial

  Technol=mtSiMono
  NCelS=66
  NCelP=2
  GRef=1000
  PNom=725.0
  PNomTolUp=1.0
  Isc=18.540
  Voc=49.60
  Imp=17.470
  Vmp=41.50
  muISC=7.42
  muVocSpec=-119.0
  muPmpReq=-0.290
  RShunt=500
  VMaxIEC=1500
  BifacialityFactor=0.800

  PVObject_IAM=pvIAM
    Flags=$00
    IAMMode=UserProfile
    NPtsEff=3
    Point_1=0.0,1.00000
  End of PVObject pvIAM
End of PVObject pvModule
`;

const OND = `PVObject_=pvGInverter
  Version=7.4.0

  PVObject_Commercial=pvCommercial
    Manufacturer=Huawei Technologies
    Model=SUN2000-330KTL-H1
    Width=1.048
    Height=0.732
    Depth=0.395
    Weight=112.00
  End of PVObject pvCommercial

  Transfo=Without

  Converter=TConverter
    PNomConv=300.000
    PMaxOUT=330.000
    VOutConv=800.0
    VMppMin=500
    VMPPMax=1500
    VAbsMax=1500
    PSeuil=1.500
    EfficMax=99.00
    EfficEuro=98.80
    ModeOper=MPPT
    MonoTri=Tri
    PNomDC=306.000
    PMaxDC=345.000
    IMaxDC=390.0
    IMaxAC=238.2
  End of Converter

  NbInputs=28
  NbMPPT=6
End of PVObject pvGInverter
`;

const bytes = (s: string) => new TextEncoder().encode(s);

test('a .PAN file maps to the pv_module spec keys, unit for unit', () => {
  const r = parsePvsystFile('TSM-725.PAN', bytes(PAN));
  assert.ok(r.ok);
  const v = Object.fromEntries(r.values.map((x) => [x.key, x.value]));
  assert.deepEqual(v, {
    power_stc_w: 725, voc_stc_v: 49.6, isc_stc_a: 18.54, vmp_stc_v: 41.5, imp_stc_a: 17.47,
    temp_coeff_voc_percent_per_c: -0.24,     // -119 mV/°C ÷ 49.6 V
    temp_coeff_isc_percent_per_c: 0.04,      // 7.42 mA/°C ÷ 18.54 A
    temp_coeff_pmax_percent_per_c: -0.29,
    number_of_cells: 132, cell_type: 'Monocrystalline', max_system_voltage_vdc: 1500,
    bifacial: true, bifaciality_percent: 80,
    dimensions_l_w_h_mm: '2384 x 1303 x 33', weight_kg: 38.3,
  });
  assert.equal(r.model, 'TSM-725NEG21C.20');
  assert.equal(r.manufacturer, 'Trina Solar');
  assert.equal(r.version, '7.4.0');
});

test('a .OND file maps to the on_grid_inverter keys and says what it does not fill', () => {
  const r = parsePvsystFile('SUN2000.OND', bytes(OND));
  assert.ok(r.ok);
  const v = Object.fromEntries(r.values.map((x) => [x.key, x.value]));
  assert.deepEqual(v, {
    rated_output_power_kw: 300, nominal_ac_voltage_vac: 800, max_output_current_a: 238.2, pv_max_voltage_vdc: 1500,
    pv_mppt_voltage_range_vdc: '500–1500', no_of_mppts: 6, max_pv_input_power_kw: 345,
    max_efficiency_percent: 99, euro_efficiency_percent: 98.8,
    dimensions_w_h_d_mm: '1048 x 732 x 395', weight_kg: 112,
  });
  assert.ok(!('strings_per_mppt' in v), 'never guessed from NbInputs');
  assert.ok(r.notes.some((n) => /28 string inputs but not how they split/.test(n)));
});

test('the commercial block keeps its own keys apart', () => {
  const { root, fields } = readPvsystBlocks(PAN);
  assert.equal(root, 'pvModule');
  assert.equal(fields.get('Commercial.Width'), '1.303');
  assert.equal(fields.get('Flags'), '$00900243', 'the root Flags, not the commercial one');
});

test('a binary or encrypted file is refused, no values read', () => {
  const bin = new Uint8Array([0x50, 0x56, 0x00, 0x01, 0xff, 0x13, 0x88]);
  const r = parsePvsystFile('x.PAN', bin);
  assert.equal(r.ok, false);
  assert.match((r as { error: string }).error, /not in PVsyst's text format.*binary or encrypted.*No values were read/);
  const text = parsePvsystFile('x.OND', bytes('Some other text file\nwith lines'));
  assert.equal(text.ok, false);
  assert.match((text as { error: string }).error, /not in PVsyst's text format/);
  assert.equal(parsePvsystFile('x.OND', new Uint8Array()).ok, false);
});

test('a module file under .OND (or the other way) is refused', () => {
  const r = parsePvsystText(PAN, 'ond');
  assert.equal(r.ok, false);
  assert.match((r as { error: string }).error, /holds pvModule, not an inverter/);
  assert.equal(parsePvsystText(OND, 'pan').ok, false);
  assert.equal(pvsystKind('a.pdf'), null);
  assert.equal(parsePvsystFile('a.txt', bytes(PAN)).ok, false);
});

test('a value that is not a plain number maps to nothing', () => {
  const r = parsePvsystText(PAN.replace('Voc=49.60', 'Voc=49,60'), 'pan');
  assert.ok(r.ok);
  const keys = r.values.map((x) => x.key);
  assert.ok(!keys.includes('voc_stc_v'));
  assert.ok(!keys.includes('temp_coeff_voc_percent_per_c'), 'needs Voc');
});

test('Windows-1252 text decodes', () => {
  const b = new Uint8Array([...bytes(PAN.replace('Trina Solar', 'Trina Solar X')), 0x0a]);
  b[b.indexOf(0x58)] = 0xe9; // é in Windows-1252
  const d = decodePvsystBytes(b);
  assert.ok('text' in d);
  assert.match(d.text, /Trina Solar é/);
});

test('the review shows old vs new; same values are not ticked; wording is kept unless ticked', () => {
  const r = parsePvsystFile('TSM-725.PAN', bytes(PAN));
  assert.ok(r.ok);
  const current = { power_stc_w: 725, voc_stc_v: '49.5', cell_type: 'N-type i-TOPCon Monocrystalline', dimensions_l_w_h_mm: '2384 x 1303 x 33' };
  const rows = pvsystDiff(current, r.values);
  const by = Object.fromEntries(rows.map((x) => [x.key, x]));
  assert.equal(by.power_stc_w.change, 'same');
  assert.equal(by.power_stc_w.take, false);
  assert.deepEqual([by.voc_stc_v.change, by.voc_stc_v.old, by.voc_stc_v.next, by.voc_stc_v.take], ['changed', '49.5', 49.6, true]);
  assert.deepEqual([by.cell_type.change, by.cell_type.take], ['changed', false]);
  assert.equal(by.dimensions_l_w_h_mm.change, 'same');
  assert.deepEqual([by.weight_kg.change, by.weight_kg.take], ['new', true]);
  const { specs, merged } = mergePvsyst({ ...current, junction_box: 'IP68' }, rows);
  assert.equal(specs.voc_stc_v, 49.6);
  assert.equal(specs.cell_type, 'N-type i-TOPCon Monocrystalline');
  assert.equal(specs.junction_box, 'IP68', 'keys the file does not touch stay');
  assert.deepEqual(merged.voc_stc_v, { old: '49.5', new: 49.6 });
  assert.ok(!('power_stc_w' in merged));
});

test('a different model in the file is flagged', () => {
  assert.equal(modelMismatch('TSM-725NEG21C.20', 'TRINA TSM-725NEG21C.20'), false);
  assert.equal(modelMismatch('SUN2000-330KTL-H1', 'HUAWEI SUN2000-330KTL-H1'), false);
  assert.equal(modelMismatch('SUN2000-215KTL-H3', 'HUAWEI SUN2000-330KTL-H1'), true);
  assert.equal(modelMismatch(null, 'x'), false);
});

test('storage file names are safe', () => {
  assert.equal(safeFileName('Trina TSM 725 (v2).PAN'), 'Trina_TSM_725_v2_.PAN');
  assert.equal(safeFileName('../../etc/passwd'), '.._.._etc_passwd');
});
