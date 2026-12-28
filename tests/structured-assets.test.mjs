import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addShape, addText, AssetSchema, color, createChartAsset, createCodeAnimationAsset,
  createCodeComponentAsset, createDeck, createFlowingBackgroundAsset, createScene3DAsset,
  createShapeAsset, createTextAsset, meshGradient, packAsset, setChartCells, toNativeChartEdit, toNativeOperation,
  unpackAsset, validateAsset,
} from '../src/index.mjs';

const minimalChartData = {
  title: '销量',
  unit: '',
  categories: ['A', 'B'],
  series: [{ name: '件数', values: [1, 2] }],
};

const deck = createDeck('Offline');
const slide = deck.slides[0].id;
const frame = { x: 80, y: 60, width: 560, height: 280 };
const textItem = addText(deck, slide, '样本', { ...frame, fontSize: 52 });
const shapeItem = addShape(deck, slide, 'ellipse', { ...frame, fill: '#135AC0' });
const origin = { x: 0, y: 0, z: 0 };
const pose = { position: origin, rotation: origin, scale: { x: 1, y: 1, z: 1 } };
const node = { id: 'orb', name: 'Orb', primitive: 'sphere', pose, material: { color: '#4455AA' } };
const camera = { eye: { x: 0, y: 0, z: 4 }, target: origin };
const lighting = { direction: { x: 1, y: 2, z: 1 }, color: '#FFF2DD', intensity: 1.2, ambient: 0.4 };
const timeline = {
  durationMS: 4000,
  mode: 'pingPong',
  smooth: true,
  camera: [{ at: 0, value: camera }, { at: 1, value: { ...camera, eye: { x: 4, y: 1, z: 2 }, fov: 55 } }],
  nodes: [{
    node: 'orb',
    keys: [{ at: 0, value: pose }, { at: 1, value: { ...pose, rotation: { x: 0, y: 360, z: 0 } } }],
  }],
};

function roundTrip(asset) {
  const { asset: restored, manifest } = unpackAsset(packAsset(asset));
  assert.equal(manifest.kind, asset.kind);
  assert.deepEqual(restored, asset);
  return restored;
}

function requiresImport(asset) {
  const restored = roundTrip(asset);
  assert.throws(() => toNativeOperation(restored, { slide }), { name: 'TypeError', message: /import-asset.*\.sldasset/ });
}

test('all seven builders round-trip metadata and emit real single-operation names', () => {
  const metadata = {
    title: '素材', description: '离线', tags: ['test'], author: 'Studio', license: 'CC0',
    recommendedSize: { width: 720, height: 360 },
  };
  const cases = [
    [createTextAsset({ ...metadata, textItem }), 'text', 'addText'],
    [createShapeAsset({ ...metadata, shapeItem }), 'shape', 'addShape'],
    [createChartAsset({ ...metadata, chartData: minimalChartData }), 'chart', 'addChart'],
    [createCodeComponentAsset({ ...metadata, source: 'function draw() {}' }), 'code_component', 'addCodeComponent'],
    [createCodeAnimationAsset({ ...metadata, markup: '<p>Offline</p>' }), 'code_animation', 'addCodeAnimation'],
    [createScene3DAsset({ ...metadata, nodes: [node] }), 'scene_3d', 'addScene3D'],
    [createFlowingBackgroundAsset({ ...metadata, gradient: meshGradient() }), 'flowing_background', 'setSlideBackground'],
  ];
  assert.equal(new Set(cases.map(([asset]) => asset.id)).size, 7);
  for (const [asset, kind, operation] of cases) {
    assert.equal(asset.kind, kind);
    assert.equal(asset.schemaVersion, '0.2');
    for (const [key, value] of Object.entries(metadata)) assert.deepEqual(asset[key], value);
    const compiled = toNativeOperation(roundTrip(asset), { slide });
    assert.equal(compiled.op, operation);
    assert.equal(compiled.slide, slide);
    if (kind === 'flowing_background') assert.equal('width' in compiled, false);
    else assert.equal(compiled.width, 720);
    assert.throws(() => toNativeOperation(asset, {}), /slide/);
    assert.throws(() => validateAsset({ ...asset, title: '文'.repeat(41) }), /title/);
  }
  assert.throws(() => toNativeOperation({ ...cases[0][0], kind: 'other' }, { slide }), TypeError);
  assert.throws(() => createCodeComponentAsset({ ...metadata, source: 'function draw() {}', shapeItem }), /shapeItem/);
  assert.throws(() => createCodeAnimationAsset({ ...metadata, markup: '<p>Offline</p>', textItem }), /textItem/);
  assert.throws(() => createFlowingBackgroundAsset({ ...metadata, gradient: meshGradient(), chartData: minimalChartData }), /chartData/);
});

test('addText maps only supported whole-run styling and preserves source geometry unless overridden', () => {
  const plain = createTextAsset({ title: 'Plain', textItem });
  assert.deepEqual(toNativeOperation(plain, { slide }), { op: 'addText', slide, text: '样本', fontSize: 52, ...frame });
  const styled = addText(deck, slide, 'Headline', {
    ...frame, fontSize: 38, bold: true, typeface: 'inter', color: '#0044AA', letterSpacing: 0.05, alignment: 'center',
  });
  const asset = createTextAsset({ title: 'Caption', textItem: styled });
  assert.deepEqual(toNativeOperation(asset, { slide, x: 0, height: 88 }), {
    op: 'addText', slide, text: 'Headline', fontSize: 38, ...frame, x: 0, height: 88,
    textStyle: { typeface: 'inter', weight: 700, color: '#0044AA', alignment: 'center', letterSpacing: 0.05 },
  });
  assert.deepEqual(asset.textItem, styled);
  assert.notEqual(asset.textItem, styled);
});

test('native pasteboard coordinates survive, but proposals need an explicit in-canvas frame', () => {
  const text = createTextAsset({ title: 'Left', textItem: { ...textItem, x: -60 } });
  const shape = createShapeAsset({ title: 'Right', shapeItem: { ...shapeItem, x: 1870 } });
  for (const asset of [text, shape]) {
    requiresImport(asset);
    assert.equal(toNativeOperation(asset, { slide, x: 10 }).x, 10);
  }
  requiresImport(createTextAsset({ title: 'Empty', textItem: { ...textItem, text: '' } }));
  assert.throws(() => createShapeAsset({ title: 'Outside', shapeItem: { ...shapeItem, x: 5700 } }), /pasteboard/);
  assert.throws(() => toNativeOperation(text, { slide, x: null }), /frame/);
  assert.throws(() => toNativeOperation(text, { slide, x: 0, rotationDegrees: 15 }), /unsupported option/);
  const background = createFlowingBackgroundAsset({ title: 'Slide', gradient: meshGradient() });
  assert.throws(() => toNativeOperation(background, { slide, ...frame }), /entire slide/);
});

test('native text runs, box layout, font preferences and theme ink survive archive import without flattening', () => {
  const style = { typeface: 'serif', bold: false, italic: false, underline: false };
  const textRuns = [
    { text: '样', style: { ...style, pointSize: 42, fontWeight: 650, installedFontPostScriptName: 'Georgia' } },
    { text: '本', style: { ...style, foreground: color('#FFEEDD', 0.7), referenceFontID: 'a'.repeat(64) } },
  ];
  const boxStyle = {
    alignment: 'right', background: color('#112233'), border: color('#FFFFFF'), borderWidth: 2,
    lineHeight: { unit: 'multiple', value: 1.3 }, balancedWrap: true, typingStyle: textRuns[0].style,
    contentLayout: { verticalAlignment: 'top', top: 8, right: 12, bottom: 8, left: 12 },
    fluidTypography: { standard: { minimum: 12, percent: 4, maximum: 44, axis: 'vw' } },
  };
  const rich = { ...textItem, boxStyle, textRuns, rotationDegrees: -22, themeInk: 'accent' };
  const asset = createTextAsset({ title: 'Rich', textItem: rich });
  assert.deepEqual(asset.textItem, rich);
  requiresImport(asset);
  for (const changes of [{ boxStyle }, { themeInk: 'link' }, { textRuns }, { rotationDegrees: 13 }]) {
    requiresImport(createTextAsset({ title: 'Text', textItem: { ...textItem, ...changes } }));
  }
  for (const attribute of [{ italic: true }, { underline: true }, { pointSize: 50 }, { fontWeight: 475 },
    { foreground: color('#335577', 0.5) }, { installedFontPostScriptName: 'Georgia' }]) {
    const run = { text: textItem.text, style: { ...style, ...attribute } };
    requiresImport(createTextAsset({ title: 'Run', textItem: { ...textItem, textRuns: [run] } }));
  }
  assert.throws(() => validateAsset({ ...asset, textItem: { ...rich, text: 'Mismatch' } }), /textRuns/);
  assert.throws(() => createTextAsset({ title: 'Bad', textItem: { ...rich, themeInk: 'other' } }), /themeInk/);
});

test('addShape uses an opaque hex fill, never discards contours, materials, theme binding or rotation', () => {
  const plain = createShapeAsset({ title: 'Oval', shapeItem });
  assert.deepEqual(toNativeOperation(plain, { slide }), { op: 'addShape', slide, kind: 'ellipse', fill: '#135AC0', ...frame });
  const contour = { segments: [
    { command: 'M', values: [0, 0] }, { command: 'L', values: [900, 200] },
    { command: 'Q', values: [500, 500, 200, 800] }, { command: 'Z', values: [] },
  ] };
  const shadow = { color: color('#000000', 0.5), x: 1, y: 3, blur: 6, spread: 0 };
  for (const changes of [{ contour }, { followsTheme: true }, { rotationDegrees: 45 },
    { kind: 'roundedRectangle', cornerRadius: 12 }]) {
    const item = { ...shapeItem, ...changes };
    const asset = createShapeAsset({ title: 'Custom', shapeItem: item });
    assert.deepEqual(asset.shapeItem, item);
    requiresImport(asset);
  }
  for (const appearance of [
    { strokeWidth: 1 }, { gradient: meshGradient('ocean') }, { fill: color('#123456', 0.4) },
    { fill: { ...shapeItem.style.fill, red: 0.5 } }, { backdropGlass: { blur: 4, saturation: 2 } },
    { outerShadows: [shadow], insetShadows: [shadow] },
    { svgAppearance: { rule: 'evenodd', cap: 'round', join: 'bevel', miterLimit: 4 } },
    { rimLight: { softSideAngle: 225, lineWidth: 12, blur: 62, tint: 0.22, halo: 0.8, grain: 0.07, movement: 0,
      haloColor: color('#55CCFF'), lineColor: color('#FFFFFF') } },
  ]) {
    const item = { ...shapeItem, style: { ...shapeItem.style, ...appearance } };
    const asset = createShapeAsset({ title: 'Custom', shapeItem: item });
    assert.deepEqual(asset.shapeItem, item);
    requiresImport(asset);
  }
  assert.throws(() => createShapeAsset({ title: 'Bad', shapeItem: { ...shapeItem, cornerRadius: 5 } }), /cornerRadius/);
  const invalid = { ...shapeItem, contour: { segments: contour.segments.slice(1) } };
  assert.throws(() => createShapeAsset({ title: 'Bad', shapeItem: invalid }), /contour/);
});

test('minimal native chart fixture compiles as addChart.data, not the surrounding asset', () => {
  const asset = createChartAsset({ title: 'Catalogue', chartData: minimalChartData });
  const operation = toNativeOperation(roundTrip(asset), { slide, ...frame });
  assert.deepEqual(operation, { op: 'addChart', slide, ...frame, data: minimalChartData });
  const { unit, ...withoutUnit } = minimalChartData;
  assert.equal(createChartAsset({ title: 'Default', chartData: withoutUnit }).chartData.unit, unit);
  for (const change of [{ width: 319 }, { height: 219 }, { x: -1 }, { x: 1700 }, { y: NaN }, { width: Infinity }]) {
    assert.throws(() => toNativeOperation(asset, { slide, ...frame, ...change }), /frame/);
  }
  const palette = { surface: color('#000000'), foreground: color('#FFFFFF'), series: Array(4).fill(color('#112233')) };
  requiresImport(createChartAsset({ title: 'Custom', chartData: { ...minimalChartData, palette } }));
});

test('chart validation rejects malformed, ambiguous or non-native legacy data', () => {
  const asset = createChartAsset({ title: 'Valid', chartData: minimalChartData });
  for (const change of [
    { title: ' ' }, { title: '文'.repeat(43) }, { unit: '年'.repeat(9) }, { title: 'x\nz' },
    { categories: ['A'] }, { categories: ['A', 'A'] }, { categories: ['é', 'e\u0301'] },
    { categories: ['A', '文'.repeat(17)] }, { categories: Array.from({ length: 9 }, (unused, index) => String(index)) },
    { series: [] }, { series: Array(2).fill(minimalChartData.series[0]) },
    { series: [{ name: 'S', values: [1, 2], column: 1 }] }, { series: [{ name: 'S', values: [1, 2, 3] }] },
    ...[-1, 1e9 + 1, NaN, Infinity, '2', null].map((value) => ({ series: [{ name: 'S', values: [1, value] }] })),
    { palette: {} }, { worksheet: {} }, { kind: 'pie' }, { table: 'A,B' },
  ]) {
    const invalid = { ...asset, chartData: { ...minimalChartData, ...change } };
    assert.equal(AssetSchema.safeParse(invalid).success, false);
    assert.throws(() => validateAsset(invalid), /chartData/);
    assert.throws(() => toNativeOperation(invalid, { slide }), /chartData/);
  }
  assert.throws(() => createChartAsset({ title: 'Empty', chartData: {} }), /chartData/);
});

function worksheetChart() {
  return {
    title: 'Revenue', unit: '%', categories: ['A,1', 'B', 'C'],
    series: [{ name: 'Growth', column: 1, values: [0.25, 0, -1234], missing: [1] }],
    worksheet: {
      cells: [['Region', 'Growth'], ['A,1', '25%'], ['B', '—'], ['C', '(1,234)']],
      styles: { 65: { bold: true, ink: color('#ABCDEF') } }, spans: [],
      columnWidths: { 1: 160 }, rowHeights: { 2: 42 }, categoryColumn: 0, plottedColumns: [1],
      design: {
        kind: 'column', theme: 'obsidianGlow', stack: 'grouped', motion: 'grow', duration: 0.8,
        interactive: true, showTitle: true, showLegend: true, showLabels: false, grid: true,
        showAxis: true, points: true, curve: 'straight', fillRadar: false, depth: false, wireframe: false,
        contour: false, explode: false, pieSplit: 'none', hole: 0.55, lineWidth: 3.5, gap: 0.27,
        bins: 0, showTotal: true, volume: false, xTitle: '', yTitle: '', format: 'general',
        decimals: 1, fontSize: 17, fontName: '', colors: [color('#ABCDEF')], background: color('#111111'),
        transparentBackground: true, fillHeader: true, plots: { 0: 'column' }, secondary: [0],
        firstRowHeader: true, firstColumnHeader: false, banded: true, borders: true, alignment: 'leading',
        borderWidth: 1, selectedSeries: 0, pairedX: false,
      },
    },
  };
}

test('native insert sizes and centering apply per axis without changing explicit placement or asset metadata', () => {
  const assets = [
    createCodeAnimationAsset({ title: 'Pulse', markup: '<p>Live</p>', transparentBackground: false }),
    createCodeComponentAsset({ title: 'Canvas', source: 'function draw() {}', transparentBackground: false }),
    createScene3DAsset({ title: 'Orbit', nodes: [node] }),
    createChartAsset({ title: 'Data', chartData: minimalChartData }),
  ];
  for (const asset of assets) {
    const snapshot = structuredClone(asset);
    const operation = toNativeOperation(roundTrip(asset), { slide });
    const expected = asset.kind === 'code_animation' ? [480, 270, 960, 540] : [320, 180, 1280, 720];
    assert.deepEqual([operation.x, operation.y, operation.width, operation.height], expected, asset.kind);
    if ('transparentBackground' in asset) assert.equal(operation.transparentBackground, false);
    const sized = { ...asset, recommendedSize: { width: 701, height: 451 } };
    const centered = toNativeOperation(sized, { slide });
    assert.deepEqual([centered.x, centered.y], [609.5, 314.5]);
    const partial = toNativeOperation(sized, { slide, x: 0, height: 600 });
    assert.deepEqual([partial.x, partial.y, partial.width, partial.height], [0, 240, 701, 600]);
    const full = toNativeOperation(sized, { slide, y: 0, width: 1920, height: 1080 });
    assert.deepEqual([full.x, full.y, full.width, full.height], [0, 0, 1920, 1080]);
    assert.throws(() => toNativeOperation(asset, { slide, width: '960' }), /frame/);
    assert.deepEqual(asset, snapshot);
  }
});

test('addChart preserves explicit offsets and resets without inventing missing axes', () => {
  const chartData = worksheetChart();
  const design = chartData.worksheet.design;
  for (const field of ['titleOffsetX', 'titleOffsetY', 'legendOffsetX', 'legendOffsetY']) {
    for (const value of [-1.5, 0, 1.5, null]) {
      design[field] = value;
      const asset = roundTrip(createChartAsset({ title: 'Layout', chartData }));
      assert.deepEqual(asset.chartData, chartData);
      const compiled = toNativeOperation(asset, { slide }).data.design;
      assert.equal(compiled[field], value);
      assert.deepEqual(Object.keys(compiled).filter(key => key.includes('Offset')), [field]);
    }
    delete design[field];
  }
  const plain = createChartAsset({ title: 'Auto', chartData });
  const operation = toNativeOperation(plain, { slide });
  assert.equal(operation.op, 'addChart');
  assert.equal(Object.keys(operation.data.design).some(key => key.includes('Offset')), false);
});

test('chart offsets reject non-finite, out-of-range and unknown values before packaging', () => {
  const chartData = worksheetChart();
  const design = chartData.worksheet.design;
  for (const field of ['titleOffsetX', 'titleOffsetY', 'legendOffsetX', 'legendOffsetY']) {
    for (const value of [-1.5001, 1.5001, NaN, Infinity, false, '0']) {
      design[field] = value;
      assert.throws(() => createChartAsset({ title: 'Layout', chartData }), new RegExp(field));
    }
    delete design[field];
  }
  design.titleOffsetZ = 0;
  assert.throws(() => createChartAsset({ title: 'Layout', chartData }), /titleOffsetZ/);
});

test('setChartData targets one worksheet with sparse offsets and one-based edits, not a replacement', () => {
  const chartData = worksheetChart();
  Object.assign(chartData.worksheet.design, { legendOffsetX: 0.375, titleOffsetX: -1.5 });
  const asset = createChartAsset({ title: 'Growth', chartData });
  const before = structuredClone(asset);
  const target = { slide, object: 'sales' };
  const offsets = { titleOffsetX: null, titleOffsetY: 0, legendOffsetY: 1.5 };
  const cells = [{ row: 1, column: 1, value: '45%' }];
  const operation = toNativeChartEdit(asset, { ...target, offsets, cells });
  assert.deepEqual(operation, {
    op: 'setChartData', ...target,
    changes: { design: offsets, grid: [{ action: 'setCell', row: 2, column: 2, value: '45%' }] },
  });
  assert.deepEqual(toNativeChartEdit(asset, { ...target, offsets }).changes, { design: offsets });
  assert.deepEqual(toNativeChartEdit(asset, { ...target, cells }).changes, { grid: operation.changes.grid });
  for (const invalid of [
    {}, { cells: [] }, { cells: [cells[0], cells[0]] }, { cells: [{ ...cells[0], value: 'bad' }] },
    { offsets: {} }, { offsets: { theme: null } }, { offsets: { titleOffsetX: true } },
    { offsets: { legendOffsetY: -1.501 } }, { offsets, object: '' }, { offsets, slide: ' ' }, { offsets, data: {} },
  ]) assert.throws(() => toNativeChartEdit(asset, { ...target, ...invalid }));
  assert.deepEqual(asset, before);
});

test('the native grid limits edits to 128 cells and one MiB without limiting local batches to 128', () => {
  const chartData = worksheetChart();
  chartData.worksheet.design.kind = 'table';
  chartData.worksheet.cells = Array.from({ length: 129 }, () => ['', '']);
  chartData.categories = [];
  chartData.series = [];
  const asset = createChartAsset({ title: 'Table', chartData });
  const target = { slide, object: 'table' };
  const changes = chartData.worksheet.cells.map((row, index) => ({ row: index, column: 1, value: String(index) }));
  const cells = changes.slice(0, 128);
  assert.equal(toNativeChartEdit(asset, { ...target, cells }).changes.grid.length, 128);
  assert.throws(() => toNativeChartEdit(asset, { ...target, cells: changes }), /128/);
  const oversized = cells.map(cell => ({ ...cell, value: 'x'.repeat(8192) }));
  assert.throws(() => toNativeChartEdit(asset, { ...target, cells: oversized }), /1 MiB/);
  assert.deepEqual(asset.chartData, chartData);
  setChartCells(asset, changes);
  assert.equal(roundTrip(asset).chartData.worksheet.cells[128][1], '128');
});

test('editing worksheet labels and values rebuilds native caches without replacing the asset or its design', () => {
  const chartData = worksheetChart();
  chartData.worksheet.design.titleOffsetY = 0;
  const asset = createChartAsset({ title: 'Growth', chartData, tags: ['sample'] });
  const before = structuredClone(asset);
  const changes = [
    { row: 0, column: 1, value: ' 对照 ' },
    { row: 1, column: 0, value: '东,区' },
    { row: 1, column: 1, value: '—' },
    { row: 2, column: 1, value: '37.5％' },
  ];
  assert.equal(setChartCells(asset, changes), asset);
  const restored = roundTrip(asset);
  assert.equal(restored.id, before.id);
  assert.deepEqual(restored.tags, before.tags);
  assert.deepEqual(restored.chartData.categories, ['东,区', 'B', 'C']);
  assert.deepEqual(restored.chartData.series, [{ name: '对照', column: 1, values: [0, 0.375, -1234], missing: [0] }]);
  const expected = structuredClone(before.chartData.worksheet);
  for (const { row, column, value } of changes) expected.cells[row][column] = value;
  assert.deepEqual(restored.chartData.worksheet, expected);
  assert.deepEqual(chartData, before.chartData);
});

test('invalid cell batches, stale inputs and non-worksheet assets never change the original', () => {
  const asset = createChartAsset({ title: 'Values', chartData: worksheetChart() });
  const before = structuredClone(asset);
  const first = { row: 1, column: 1, value: '8' };
  for (const changes of [
    [], [first, first], [first, { ...first, row: 4 }], [first, { ...first, column: 2 }],
    [first, { ...first, row: 2, value: 'bad' }], [{ ...first, row: false }], [{ ...first, column: 1.5 }],
    [{ ...first, value: 8 }], [{ ...first, value: '港'.repeat(2731) }], [{ ...first, value: '\0' }],
    [{ ...first, extra: true }], [1, 2, 3].map(row => ({ row, column: 1, value: '' })),
  ]) {
    assert.throws(() => setChartCells(asset, changes));
    assert.deepEqual(asset, before);
  }
  asset.chartData.series[0].values[0] = 99;
  assert.throws(() => setChartCells(asset, [first]), /worksheet/);
  assert.equal(asset.chartData.series[0].values[0], 99);
  const legacy = createChartAsset({ title: 'Legacy', chartData: minimalChartData });
  assert.throws(() => setChartCells(legacy, [first]), /worksheet/);
  assert.throws(() => setChartCells(createTextAsset({ title: 'Text', textItem }), [first]), /worksheet/);
});

test('table edits preserve spans and enforce the encoded asset limit before committing', () => {
  const chartData = worksheetChart();
  chartData.worksheet.design.kind = 'table';
  chartData.categories = [];
  chartData.series = [];
  chartData.worksheet.spans = [{ row: 0, column: 0, rows: 1, columns: 2 }];
  chartData.worksheet.cells = Array.from({ length: 128 }, () => ['a'.repeat(8192), 'b'.repeat(8192)]);
  chartData.worksheet.cells[127][1] = '';
  const asset = createChartAsset({ title: 'Table', chartData });
  const edit = { row: 127, column: 1, value: '末行' };
  setChartCells(asset, [edit]);
  assert.deepEqual(asset.chartData.series, []);
  assert.deepEqual(asset.chartData.categories, []);
  assert.deepEqual(asset.chartData.worksheet.spans, chartData.worksheet.spans);
  assert.throws(() => setChartCells(asset, [{ ...edit, value: 'z'.repeat(8192) }]), /2 MiB/);
  assert.equal(roundTrip(asset).chartData.worksheet.cells[127][1], '末行');
});

test('native worksheet retains cached series and translates table, design and grid to one-based bus inputs', () => {
  const chartData = worksheetChart();
  const asset = createChartAsset({ title: 'Growth', chartData });
  const { data } = toNativeOperation(roundTrip(asset), { slide, ...frame });
  assert.deepEqual(asset.chartData, chartData);
  assert.equal(data.table, 'Region,Growth\n"A,1",25%\nB,—\nC,"(1,234)"');
  assert.equal(data.kind, 'column');
  assert.equal(data.motion, 'grow');
  assert.equal(data.transparentBackground, true);
  assert.equal('worksheet' in data || 'series' in data || 'categories' in data, false);
  assert.equal('kind' in data.design || 'motion' in data.design, false);
  assert.equal(data.design.theme, 'obsidianGlow');
  assert.equal(data.design.foreground, null);
  assert.equal(data.design.categoryColumn, 1);
  assert.equal(data.design.selectedSeries, 1);
  assert.deepEqual(data.design.plottedColumns, [2]);
  assert.deepEqual(data.design.secondary, [1]);
  assert.deepEqual(data.design.plots, ['column']);
  assert.deepEqual(data.grid, [
    { action: 'columnWidth', column: 2, value: 160 },
    { action: 'rowHeight', row: 3, value: 42 },
    { action: 'style', row: 2, column: 2, rows: 1, columns: 1, style: chartData.worksheet.styles[65] },
  ]);
});

test('all eleven chart themes preserve explicit styling, including cleared colors and the no-theme case', () => {
  const chartData = worksheetChart();
  const design = chartData.worksheet.design;
  design.kind = 'line';
  design.background = color('#162332', 0.8);
  design.foreground = color('#FFF1E7', 0.9);
  design.colors = [color('#556688'), color('#995544', 0.7)];
  design.curve = 'smooth';
  design.transparentBackground = false;
  for (const theme of [
    'obsidianGlow', 'neonAurora', 'nordicGold', 'acidVolt', 'cyberRose', 'nebulaRidge',
    'frostedCobalt', 'etherealAura', 'arcticVoxel', 'solarThermal', 'opticPrism', null,
  ]) {
    design.theme = theme;
    const asset = createChartAsset({ title: 'Custom', chartData });
    const { data } = toNativeOperation(roundTrip(asset), { slide });
    assert.equal(data.design.theme, theme);
    assert.equal(data.transparentBackground, false);
    for (const field of ['background', 'foreground', 'colors', 'curve', 'fillRadar', 'explode']) {
      assert.deepEqual(data.design[field], design[field]);
    }
    assert.deepEqual(asset.chartData, chartData);
  }
  delete design.theme;
  delete design.background;
  delete design.foreground;
  design.colors = [];
  const unthemed = createChartAsset({ title: 'Plain', chartData });
  const { data } = toNativeOperation(unthemed, { slide });
  assert.equal(data.design.theme, null);
  assert.equal(data.design.background, null);
  assert.equal(data.design.foreground, null);
  assert.deepEqual(data.design.colors, []);
  design.theme = 'invented';
  assert.throws(() => createChartAsset({ title: 'Invalid', chartData }), /theme/);
});

test('native table uses empty series and categories, escaped cells and merged spans', () => {
  const chartData = worksheetChart();
  const { worksheet } = chartData;
  worksheet.design.kind = 'table';
  delete worksheet.design.theme;
  chartData.series = [];
  chartData.categories = [];
  worksheet.spans = [{ row: 1, column: 0, rows: 2, columns: 1 }];
  worksheet.cells[1][0] = 'Mixed\n"quotes"';
  const asset = createChartAsset({ title: 'Table', chartData });
  const { data } = toNativeOperation(roundTrip(asset), { slide });
  assert.equal(data.kind, 'table');
  assert.equal(data.design.theme, null);
  assert.match(data.table, /"Mixed\n""quotes"""/);
  assert.deepEqual(data.grid.at(-1), { action: 'merge', row: 2, column: 1, rows: 2, columns: 1 });
});

test('bubble worksheets retain paired coordinates, missing samples and sizes through the native table', () => {
  const chartData = worksheetChart();
  chartData.worksheet.design.kind = 'bubble';
  chartData.worksheet.design.pairedX = true;
  chartData.worksheet.cells = [['X', 'Amount', 'Size'], ['1', '-3', '2'], ['2', '4', ''], ['3', '5', '6']];
  chartData.categories = ['1', '2', '3'];
  chartData.series = [{
    name: 'Amount', column: 1, x: [1, 2, 3], values: [-3, 4, 5], sizes: [2, 0, 6], missing: [1],
  }];
  const asset = createChartAsset({ title: 'Bubbles', chartData });
  const { data } = toNativeOperation(roundTrip(asset), { slide });
  assert.equal(data.design.pairedX, true);
  setChartCells(asset, [{ row: 2, column: 2, value: '8' }, { row: 3, column: 0, value: '9' }]);
  assert.deepEqual(roundTrip(asset).chartData.series, [{
    name: 'Amount', column: 1, x: [1, 2, 9], values: [-3, 4, 5], sizes: [2, 8, 6],
  }]);
  assert.equal(data.table, 'X,Amount,Size\n1,-3,2\n2,4,\n3,5,6');
  chartData.series[0].sizes[1] = -1;
  assert.throws(() => createChartAsset({ title: 'Invalid', chartData }), /chartData/);
  chartData.series[0].sizes[1] = 0;
  chartData.series[0].x[2] = 1;
  assert.throws(() => createChartAsset({ title: 'Invalid', chartData }), /chartData/);
});

test('unrepresentable worksheet history, sparse plots and oversized grid edits require import-asset', () => {
  for (const changes of [{ previousChart: 'line' }, { chartTitleVisible: false }, { plots: { 1: 'area' } }]) {
    const chartData = worksheetChart();
    Object.assign(chartData.worksheet.design, changes);
    requiresImport(createChartAsset({ title: 'State', chartData }));
  }
  const chartData = worksheetChart();
  chartData.series = [];
  chartData.categories = [];
  chartData.worksheet.design.kind = 'table';
  chartData.worksheet.cells = Array.from({ length: 130 }, () => ['A', 'B']);
  chartData.worksheet.rowHeights = Object.fromEntries(Array.from({ length: 130 }, (unused, index) => [index, 32]));
  requiresImport(createChartAsset({ title: 'Tall table', chartData }));
});

test('native worksheet rejects stale caches, invalid styles, selections and overlapping cells', () => {
  for (const mutate of [
    (data) => { data.series[0].values[0] = 25; },
    (data) => { delete data.series[0].missing; },
    (data) => { data.series[0].column = 2; },
    (data) => { data.categories[0] = 'not in worksheet'; },
    (data) => { data.worksheet.cells[0].pop(); },
    (data) => { data.worksheet.cells[1][1] = 'not a number'; },
    (data) => { data.worksheet.styles[67] = { italic: true }; },
    (data) => { data.worksheet.columnWidths[0] = 5001; },
    (data) => { data.worksheet.design.minimum = 2; data.worksheet.design.maximum = 1; },
    (data) => { data.worksheet.design.kind = 'pie'; },
    (data) => { data.worksheet.plottedColumns = [0]; },
    (data) => { data.worksheet.plottedColumns = [-1]; },
    (data) => { data.worksheet.spans = Array(2).fill({ row: 0, column: 0, rows: 1, columns: 2 }); },
  ]) {
    const chartData = worksheetChart();
    mutate(chartData);
    assert.throws(() => createChartAsset({ title: 'Invalid', chartData }), /chartData/);
  }
  const chartData = worksheetChart();
  chartData.worksheet.design.kind = 'pie';
  chartData.worksheet.cells[3][1] = '10';
  chartData.series[0].values[2] = 10;
  const asset = createChartAsset({ title: 'Pie', chartData });
  asset.chartData.worksheet.design.selectedSeries = -1;
  assert.equal(AssetSchema.safeParse(asset).success, false);
  assert.throws(() => validateAsset(asset), /selectedSeries/);
});

test('animation markup requires bounded, well-formed native shapes and local SVG references', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path id="arc" pathLength="20" d="M0 0L10 10"/><use href="#arc"/></svg>';
  const create = (markup) => createCodeAnimationAsset({ title: 'Local artwork', markup });
  assert.equal(roundTrip(create(svg)).markup, svg);
  assert.equal(roundTrip(create('<span>one</span><span>two</span>')).kind, 'code_animation');
  for (const markup of [
    'text only', '<div>', '<div>&broken;</div>', '<iframe/>', '<div onclick="foo"/>',
    '<div xmlns="http://www.w3.org/2000/svg"/>', svg.replace('www.w3.org', 'example.invalid'),
    svg.replace('#arc', 'file.svg#arc'), svg.replace('pathLength="20"', 'pathLength="0"'),
    '<!DOCTYPE root><p/>', '<p>https://example.invalid</p>', '<p class="https&#58;//example.invalid"/>',
    '<div>'.repeat(24) + '</div>'.repeat(24), '<p/>'.repeat(384), '<p id="' + 'a'.repeat(8193) + '"/>',
  ]) assert.throws(() => create(markup), /markup/i);
});

test('animation counts shallow plain span leaves in groups of six across the entire fragment', () => {
  const glyph = '<span>字</span>';
  const field = (size) => '<div>' + glyph.repeat(size) + '</div>';
  const mixed = '<p/>'.repeat(380) + '<div><span/><span/><span/></div>' + field(3);
  const create = (markup) => createCodeAnimationAsset({ title: 'Glyph grid', markup });
  const base = create('<p/>');
  for (const markup of [
    field(1260), field(2046), '<p/>'.repeat(383), mixed,
    '<p/>'.repeat(50) + glyph.repeat(1997),
    '<div>' + field(384) + '</div>', '<span><span/></span>'.repeat(328),
  ]) {
    const asset = roundTrip(create(markup));
    assert.equal(asset.markup, markup);
    assert.equal(toNativeOperation(asset, { slide }).markup, markup);
  }
  for (const markup of [
    field(2047), '<p/>'.repeat(384), mixed + '<span/>',
    '<p/>'.repeat(51) + glyph.repeat(1996),
    '<span class="cell"/>'.repeat(384), '<span><span/></span>'.repeat(384),
    '<span><i/></span>'.repeat(192), '<div><div>' + field(384) + '</div></div>',
    field(1260) + '<span onclick="bad"/>', field(1260) + '<SPAN/>',
    field(1260) + '<span style="background:url(https://example.invalid/)"/>',
    field(1260) + '<span>https&#58;//example.invalid</span>', field(1260) + '<script/>',
  ]) {
    assert.throws(() => create(markup), /markup/i);
    assert.throws(() => packAsset({ ...base, markup }), /markup/i);
  }
});

test('dense span discounts never change animation UTF-8 limits', () => {
  const grid = '<span>字</span>'.repeat(1260);
  const markup = grid + ' '.repeat(50000 - Buffer.byteLength(grid));
  const stylesheet = ' '.repeat(30000);
  const asset = roundTrip(createCodeAnimationAsset({ title: 'Glyph grid', markup, stylesheet }));
  assert.equal(asset.markup, markup);
  assert.equal(asset.stylesheet, stylesheet);
  assert.throws(() => packAsset({ ...asset, markup: markup + ' ' }), /markup/i);
  assert.throws(() => packAsset({ ...asset, stylesheet: stylesheet + ' ' }), /stylesheet/i);
});

test('addCodeAnimation sends the actual background flag, including explicit false and legacy default true', () => {
  for (const transparentBackground of [true, false]) {
    const asset = createCodeAnimationAsset({ title: 'Animation', markup: '<div>Demo</div>', transparentBackground });
    const operation = toNativeOperation(roundTrip(asset), { slide, ...frame });
    assert.deepEqual(operation, {
      op: 'addCodeAnimation', title: 'Animation', markup: asset.markup, stylesheet: '', transparentBackground, slide, ...frame,
    });
    delete asset.transparentBackground;
    delete asset.stylesheet;
    assert.equal(toNativeOperation(asset, { slide }).transparentBackground, true);
    assert.equal(toNativeOperation(asset, { slide }).stylesheet, '');
  }
});

test('legacy scenes omit optional tracks and lights, while all provided cameras receive a native fov', () => {
  const legacy = roundTrip(createScene3DAsset({ title: 'Still', nodes: [node] }));
  const operation = toNativeOperation(legacy, { slide });
  for (const key of ['lighting', 'timeline', 'camera']) assert.equal(key in operation || key in legacy, false);
  const scene = createScene3DAsset({ title: 'Orbit', nodes: [node], camera, lighting, timeline, allowsOrbit: false });
  const compiled = toNativeOperation(roundTrip(scene), { slide, ...frame });
  assert.equal(compiled.op, 'addScene3D');
  assert.deepEqual(compiled.camera, { ...camera, fov: 40 });
  assert.deepEqual(compiled.lighting, lighting);
  assert.equal(compiled.allowsOrbit, false);
  assert.equal(compiled.timeline.camera[0].value.fov, 40);
  assert.equal(compiled.timeline.camera[1].value.fov, 55);
  assert.deepEqual(compiled.timeline.nodes, timeline.nodes);
  assert.equal('fov' in camera, false);
  assert.deepEqual(validateAsset({ ...scene, camera, timeline }), scene);
  const still = { ...timeline, camera: [], nodes: [] };
  assert.deepEqual(createScene3DAsset({ title: 'Empty', nodes: [node], timeline: still }).timeline, still);
});

test('3D validates light direction, camera paths, time bounds and references before compiling', () => {
  const base = { title: '3D', nodes: [node], lighting, timeline };
  const reversed = { ...camera, eye: { ...origin, z: -4 } };
  const track = timeline.nodes[0];
  for (const invalid of [
    { lighting: { ...lighting, direction: origin } }, { lighting: { ...lighting, ambient: 2 } },
    { lighting: { ...lighting, intensity: -1 } }, { lighting: { ...lighting, color: '#FFF' } },
    { camera: { ...camera, fov: 17 } }, { camera: { ...camera, eye: origin } },
    { textures: [] }, { productStage: {} }, { nodes: [node, node] },
  ]) assert.throws(() => createScene3DAsset({ ...base, ...invalid }), TypeError);
  for (const invalid of [
    { durationMS: 499 }, { durationMS: 60001 }, { mode: 'reverse' }, { smooth: 1 },
    { nodes: [track, track] }, { nodes: [{ ...track, node: 'unknown' }] }, { nodes: [{ ...track, keys: [] }] },
    { camera: [{ at: 0, value: camera }, { at: 1, value: reversed }] },
    { camera: [{ at: 0, value: camera }] },
    ...[[0.1, 1], [0, 0.9], [0, 0.5, 0.5, 1], [0, 0.9, 0.7, 1], Array.from({ length: 13 }, (unused, index) => index / 12)]
      .map((times) => ({ nodes: [{ ...track, keys: times.map((at) => ({ at, value: pose })) }] })),
  ]) assert.throws(() => createScene3DAsset({ ...base, timeline: { ...timeline, ...invalid } }), /timeline/);
});
