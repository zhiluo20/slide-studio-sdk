import { createVectorDrawingAsset } from '../src/index.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { unzipSync, zipSync } from 'fflate';
import { z } from 'zod';
import { assetFields, buildAsset } from '../bin/authoring.mjs';
import { ChartKindSchema, ChartThemeSchema } from '../src/schemas.mjs';
import {
  ASSET_SCHEMA_VERSION, SCHEMA_VERSION, AssetSchema, DocumentSchema, compareAssets,
  createCodeAnimationAsset, createCodeComponentAsset, createTextAsset, createReactReferenceAsset, getJSONSchemas,
  nativeOperationReport, packAsset, toNativeOperation, unpackAsset, validateAsset,
  addText, addChart, addShape, createDeck, effectiveGlassFinish, getSlidePaintOrder, inspectSLD, packSLD, renderHTML,
  resolveFormatVersion, setChartCells, setElementStyle, setSlidePaintOrder, setTextBoxLayout, toNativeChartEdit, unpackSLD,
} from '../src/index.mjs';
import { chartAppearance, chartLayoutFixture, exchangeFixtures } from '../scripts/exchange-fixtures.mjs';
import { pixelPNG, colorJPEG } from '../scripts/image-fixtures.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const cases = JSON.parse(read('./animation-credits.json'));
const target = { slide: 'page' };
const title = 'Offline test';
const base = createCodeAnimationAsset({ title, markup: '<p/>' });
const emptyDiff = { missing: [], changed: [], added: [] };
const dashStyles = ['shortDash', 'longDash', 'dotted', 'dashDot'];

function textSpec() {
  const { textItem } = exchangeFixtures().archiveAssets.find(asset => asset.kind === 'text');
  return {
    title, author: 'Studio', license: 'CC0', description: 'Editable caption', tags: ['text'],
    recommendedSize: { width: 640, height: 120 },
    textItem: {
      ...textItem, themeInk: 'accent',
      boxStyle: {
        ...textItem.boxStyle, borderWidth: 1.5, border: { red: 0, green: 0, blue: 1, opacity: 0.5 },
        fluidTypography: { standard: { minimum: 12, percent: 4, maximum: 56, axis: 'vw' } },
      },
    },
  };
}

function referenceSpec() {
  return {
    title, author: 'Studio', license: 'CC0', tags: ['offline'], description: 'Local gallery',
    transparentBackground: false, recommendedSize: { width: 700, height: 400 },
    reactReference: {
      name: 'CardStack_1-A', revision: 'a1'.repeat(20), variant: 'JS-CSS',
      text: '标题\nCaption', textParameters: { 'p:card-label:first': '字\t幕', 'p:second': '' },
      creativeTrigger: 'hover',
      creativeImages: {
        cards: [
          { id: 'first', originalIndex: 0, aspect: 0.1, isIcon: false },
          { id: 'second', originalIndex: 159, aspect: 10, isIcon: true, replacement: {
            name: '像素.png', origin: 'https://example.invalid/credit', bytes: pixelPNG,
            crop: { focusX: 0, focusY: 1, zoom: 3, selection: [[0.1, 0.25], [0.9, 0.5]] },
          } },
        ],
        extras: [{ id: 'third', replacement: {
          name: 'photo.jpg', bytes: colorJPEG, crop: { focusX: 0.5, focusY: 0.5, zoom: 1 },
        } }],
      },
    },
  };
}

function documentArchive(document, formatVersion) {
  const payload = Buffer.from(JSON.stringify(document));
  const manifest = {
    format: 'studio.slide.document', document: 'document.json', formatVersion,
    documentSHA256: createHash('sha256').update(payload).digest('hex'),
  };
  return zipSync({ 'manifest.json': Buffer.from(JSON.stringify(manifest)), 'document.json': payload });
}

test('portable dashed borders preserve the four native patterns and require exactly format 177', () => {
  const deck = createDeck(title);
  const slide = deck.slides[0];
  const item = addText(deck, slide.id, 'Editable', { boxStyle: { borderWidth: 2, borderDash: 'shortDash' } });
  for (const [index, dash] of dashStyles.entries()) {
    setTextBoxLayout(deck, slide.id, item.id, { borderDash: dash });
    const reopened = unpackSLD(packSLD(deck));
    assert.equal(reopened.manifest.formatVersion, 177);
    assert.deepEqual(reopened.document, deck);
    const spacing = ['6 4', '16 6', '2 4', '10 4 2 4'][index];
    assert.ok(renderHTML(deck).includes('stroke-dasharray="' + spacing + '"'));
  }
  for (const version of [173, 174, 175, 176, 178]) {
    assert.throws(() => unpackSLD(documentArchive(deck, version)), /formatVersion|manifest/);
  }
  const initial = structuredClone(deck);
  for (const borderWidth of [0, -1, 33]) {
    assert.throws(() => setTextBoxLayout(deck, slide.id, item.id, { borderWidth, borderDash: 'dotted' }), /borderWidth/);
  }
  assert.throws(() => addText(deck, slide.id, 'Width missing', { borderDash: 'shortDash' }), /borderWidth/);
  assert.throws(() => addText(deck, slide.id, 'Bad dash', { borderDash: 'solid', borderWidth: 2 }), /borderDash/);
  assert.deepEqual(deck, initial);
  setTextBoxLayout(deck, slide.id, item.id, { borderDash: null });
  assert.equal(resolveFormatVersion(deck), 28);
  assert.equal(item.boxStyle.borderWidth, 2);
  assert.equal('borderDash' in item.boxStyle, false);
  for (const version of [174, 175, 176, 177, 178]) assert.throws(() => unpackSLD(documentArchive(deck, version)));
  assert.deepEqual(unpackSLD(documentArchive(deck, 173)).document, deck);
  setTextBoxLayout(deck, slide.id, item.id, { borderWidth: 32, borderDash: 'longDash' });
  setTextBoxLayout(deck, slide.id, item.id, { borderWidth: 0 });
  assert.equal(item.boxStyle, undefined);
  assert.equal(resolveFormatVersion(deck), 1);
});

test('a valid dash never permits nonportable 174–176 fields or arbitrary data inside a 177 package', () => {
  const deck = createDeck(title);
  addText(deck, deck.slides[0].id, 'Title', { borderWidth: 0.5, borderDash: 'dotted' });
  for (const mutate of [
    (document) => { document.slides[0].assetBindings = {}; },
    (document) => { document.slides[0].items[0].boxStyle.typingStyle = {
      typeface: 'system', bold: false, italic: false, underline: false, overridesTextPaint: true,
    }; },
    (document) => { document.presenterRecordings = []; },
    (document) => { document.slides[0].items[0].boxStyle.borderWidth = 0; },
    (document) => { document.slides[0].items[0].boxStyle.borderDash = 'invalid'; },
    (document) => { document.slides[0].items[0].extra = true; },
    (document) => { document.slides[0].reactReference = referenceSpec().reactReference; },
  ]) {
    const invalid = structuredClone(deck);
    mutate(invalid);
    assert.equal(DocumentSchema.safeParse(invalid).success, false);
    assert.throws(() => packSLD(invalid));
    assert.throws(() => unpackSLD(documentArchive(invalid, 177)));
  }
});

test('React references preserve only editable data and require import-asset without a native command', () => {
  for (const variant of ['JS-CSS', 'JS-TW', 'TS-CSS', 'TS-TW']) {
    const spec = referenceSpec();
    spec.reactReference.variant = variant;
    const before = structuredClone(spec);
    const asset = createReactReferenceAsset(spec);
    const reopened = unpackAsset(packAsset(asset));
    assert.deepEqual(spec, before);
    assert.equal(reopened.manifest.schemaVersion, '0.3');
    assert.equal(reopened.manifest.kind, 'react_reference');
    assert.deepEqual(reopened.asset, { ...before, id: asset.id, kind: 'react_reference', schemaVersion: '0.3' });
    assert.deepEqual(compareAssets(asset, reopened.asset), emptyDiff);
    assert.deepEqual(nativeOperationReport(asset, target), {
      requiresImport: true, operation: null, blockedField: 'reactReference', omittedFields: [],
    });
    assert.throws(() => toNativeOperation(asset, target), /reactReference.*import-asset/);
    assert.throws(() => packAsset({ ...asset, schemaVersion: '0.2' }), /schemaVersion/);
  }
  const reactReference = { name: 'Example', revision: '0'.repeat(40), variant: 'TS-CSS' };
  const minimal = createReactReferenceAsset({ title, reactReference });
  assert.deepEqual(unpackAsset(packAsset(minimal)).asset.reactReference, reactReference);
  assert.equal(Object.hasOwn(minimal, 'transparentBackground'), false);
});

test('React references reject executable sources, invalid identities and unsafe dictionary keys', () => {
  const reference = referenceSpec().reactReference;
  const build = (changes) => createReactReferenceAsset({ title, reactReference: { ...reference, ...changes } });
  for (const changes of [
    { name: '0bad' }, { name: 'a'.repeat(121) }, { name: '../component' }, { revision: 'A'.repeat(40) },
    { revision: 'a'.repeat(39) }, { variant: 'jsx' }, { creativeTrigger: 'load' },
    { program: 'expression' }, { files: [] }, { source: 'component' }, { url: 'https://example.invalid' },
    { text: 'bad\0' }, { text: 'bad\u0001' }, { text: 'bad\u202e' }, { text: '\ud800' },
    { textParameters: { 'p:x': '\u007f' } }, { textParameters: { 'p:x': 7 } },
  ]) assert.throws(() => build(changes), /reactReference/);
  assert.throws(() => createReactReferenceAsset({ title, reactReference: reference, program: 'code' }), /program/);
  for (const key of ['', '__proto__', 'prototype', 'constructor', 'x.__proto__', 'path[constructor]', 'p:prototype',
    '../images', '..', 'a/b', 'a\\b', '\0', '\t']) {
    assert.throws(() => build({ textParameters: { [key]: 'value' } }), /textParameters/);
    assert.throws(() => build({ creativeImages: { [key]: [] } }), /creativeImages/);
  }
  assert.throws(() => build({ textParameters: Object.create({ injected: 'bad' }) }), /textParameters/);
  assert.throws(() => build({ creativeImages: JSON.parse('{"__proto__":[]}') }), /creativeImages/);
});

test('glass defaults depend on theme and kind without materializing or overwriting a choice', () => {
  const engraved = new Set([
    'table', 'column', 'bar', 'combo', 'histogram', 'pareto', 'waterfall', 'pie',
    'doughnut', 'treemap', 'sunburst', 'funnel', 'rose', 'map', 'area', 'stream',
  ]);
  assert.equal(ChartThemeSchema.options.length, 13);
  for (const theme of ChartThemeSchema.options) {
    for (const kind of ChartKindSchema.options) {
      const design = { kind, theme };
      const panel = ['clearGlass', 'frostedGlass'].includes(theme) && engraved.has(kind);
      assert.equal(effectiveGlassFinish(design), panel ? 'engraved' : 'segmented');
      assert.ok(!Object.hasOwn(design, 'glassFinish'));
      assert.equal(effectiveGlassFinish({ ...design, glassFinish: null }), effectiveGlassFinish(design));
      for (const glassFinish of ['engraved', 'segmented', 'shapeOnly']) {
        assert.equal(effectiveGlassFinish({ ...design, glassFinish }), glassFinish);
      }
    }
  }
});

test('glass finish survives kind switches, cell edits and v180 packaging; null is an explicit reset', () => {
  const asset = chartLayoutFixture();
  Object.assign(asset.chartData.worksheet.design, {
    theme: 'frostedGlass', glassFinish: 'engraved', barCornerRadius: 0, bodyOpacity: 0, showXTicks: false,
  });
  for (const kind of ['column', 'line', 'pie', 'doughnut', 'bar']) {
    asset.chartData.worksheet.design.kind = kind;
    setChartCells(asset, [{ row: 1, column: 1, value: '31' }]);
    const restored = unpackAsset(packAsset(asset)).asset;
    assert.deepEqual(restored, asset);
    assert.equal(restored.chartData.worksheet.design.glassFinish, 'engraved');
    assert.equal(effectiveGlassFinish(restored.chartData.worksheet.design), 'engraved');
  }
  const design = asset.chartData.worksheet.design;
  design.glassFinish = 'segmented';
  assert.equal(toNativeOperation(asset, target).data.design.glassFinish, 'segmented');
  const patch = { glassFinish: null, barCornerRadius: 0, bodyOpacity: 0, showXTicks: false };
  assert.deepEqual(toNativeChartEdit(asset, { ...target, object: 'bars', design: patch }).changes.design, patch);
  assert.equal(design.glassFinish, 'segmented');
  design.glassFinish = null;
  assert.equal(effectiveGlassFinish(design), 'engraved');
  assert.deepEqual(unpackAsset(packAsset(asset)).asset, asset);
  assert.equal(toNativeOperation(asset, target).data.design.glassFinish, null);
  assert.throws(() => packAsset({ ...asset, schemaVersion: '0.2' }), /schemaVersion/);
});

test('shapeOnly is explicit, chart-wide and independent of the theme, background and element overrides', () => {
  for (const theme of ['clearGlass', 'frostedGlass']) {
    const asset = chartLayoutFixture();
    Object.assign(asset.chartData.worksheet.design, {
      theme, glassFinish: 'shapeOnly', bodyOpacity: 0, showXTicks: false, transparentBackground: false,
      elementStyles: { 'pie.title.0': { bold: false } },
    });
    for (const kind of ['pie', 'doughnut', 'column', 'line']) {
      asset.chartData.worksheet.design.kind = kind;
      setChartCells(asset, [{ row: 1, column: 1, value: '37' }]);
      const { asset: restored } = unpackAsset(packAsset(asset));
      assert.deepEqual(restored, asset);
      assert.equal(effectiveGlassFinish(restored.chartData.worksheet.design), 'shapeOnly');
      const proposal = toNativeOperation(restored, target);
      assert.equal(proposal.data.design.glassFinish, 'shapeOnly');
      assert.equal(proposal.data.transparentBackground, false);
      assert.equal(proposal.data.design.bodyOpacity, 0);
      assert.equal(proposal.data.design.showXTicks, false);
      const deck = createDeck('Shape');
      addChart(deck, deck.slides[0].id, restored.chartData);
      const readback = unpackSLD(packSLD(deck));
      assert.equal(readback.manifest.formatVersion, 180);
      assert.deepEqual(readback.document.slides[0].chartItems[0].data, asset.chartData);
      for (const glassFinish of ['shapeOnly', null]) {
        const patch = toNativeChartEdit(asset, { ...target, object: 'chart', design: { glassFinish } });
        assert.deepEqual(patch.changes, { design: { glassFinish } });
      }
      const automatic = { ...asset.chartData.worksheet.design, glassFinish: null };
      assert.equal(effectiveGlassFinish(automatic), kind === 'line' ? 'segmented' : 'engraved');
      assert.equal(asset.chartData.worksheet.design.glassFinish, 'shapeOnly');
    }
  }
  const asset = chartLayoutFixture();
  asset.chartData.worksheet.design.glassFinish = 'shapeOnly';
  assert.throws(() => packAsset({ ...asset, schemaVersion: '0.2' }), /schemaVersion/);
  const deck = createDeck('Explicit finish only');
  addChart(deck, deck.slides[0].id, asset.chartData);
  assert.equal(resolveFormatVersion(deck), 180);
  assert.throws(() => unpackSLD(documentArchive(deck, 169)));
});

test('glass, tick marks and individual bar radii survive assets, cell edits and sparse proposals', () => {
  for (const theme of ['clearGlass', 'frostedGlass']) {
    const asset = chartLayoutFixture();
    const design = asset.chartData.worksheet.design;
    const appearance = { ...chartAppearance('column', true), theme };
    Object.assign(design, { kind: 'column', ...appearance });
    const before = structuredClone(asset);
    assert.deepEqual(unpackAsset(packAsset(asset)).asset, before);
    const compiled = toNativeOperation(asset, target).data.design;
    for (const [key, value] of Object.entries(appearance)) assert.deepEqual(compiled[key], value);
    const patch = { barCornerRadius: null, bodyOpacity: 0, showXTicks: false, showYTicks: null, elementStyles: null };
    const offsets = { titleOffsetX: 0, titleOffsetY: null };
    const edit = toNativeChartEdit(asset, { ...target, object: 'chart', design: patch, offsets });
    assert.deepEqual(edit.changes, { design: { ...patch, ...offsets } });
    assert.deepEqual(asset, before);
    setChartCells(asset, [{ row: 1, column: 1, value: '0' }]);
    assert.deepEqual(asset.chartData.worksheet.design, design);
    assert.equal(asset.chartData.series[0].values[0], 0);
    assert.throws(() => packAsset({ ...asset, schemaVersion: '0.2' }), /schemaVersion/);
  }
});

test('native document version follows chart features and never admits an unrelated extended version', () => {
  const plain = createDeck('Charts');
  const slide = plain.slides[0];
  const basic = addChart(plain, slide.id, { title: 'One', categories: ['A', 'B'], series: [{ name: 'N', values: [1, 2] }] });
  assert.equal(resolveFormatVersion(plain), 21);
  assert.equal(basic.data.unit, '');
  basic.keepsOriginalPalette = false;
  assert.equal(resolveFormatVersion(plain), 39);
  const label = addText(plain, slide.id, 'Title');
  const asset = chartLayoutFixture();
  const chart = addChart(plain, slide.id, asset.chartData, { width: 24, height: 18, x: 0, y: 0 });
  const shape = addShape(plain, slide.id);
  assert.deepEqual(getSlidePaintOrder(slide), [basic.id, label.id, chart.id, shape.id]);
  setSlidePaintOrder(plain, slide.id, null);
  assert.deepEqual(getSlidePaintOrder(slide), [shape.id, basic.id, chart.id, label.id]);
  assert.equal(inspectSLD(packSLD(plain)).slides[0].chartCount, 2);
  assert.equal(resolveFormatVersion(plain), 169);
  assert.throws(() => unpackSLD(documentArchive(plain, 168)));
  assert.throws(() => unpackSLD(documentArchive(plain, 180)));
  const design = chart.data.worksheet.design;
  for (const [key, value] of Object.entries({
    glassFinish: 'segmented', bodyOpacity: 0, barCornerRadius: 0, showXTicks: false, showYTicks: true,
    elementStyles: { 'line.title.0': { bold: false } },
  })) {
    assert.equal(Object.hasOwn(design, key), false);
    design[key] = null;
    assert.equal(resolveFormatVersion(plain), 169);
    assert.deepEqual(unpackSLD(packSLD(plain)).document, plain);
    design[key] = value;
    assert.equal(resolveFormatVersion(plain), 180);
    delete design[key];
  }
  setTextBoxLayout(plain, slide.id, label.id, { borderWidth: 1, borderDash: 'dotted' });
  assert.equal(resolveFormatVersion(plain), 177);
  for (const theme of ['clearGlass', 'frostedGlass']) {
    design.theme = theme;
    const reopened = unpackSLD(packSLD(plain));
    assert.equal(reopened.manifest.formatVersion, 180);
    assert.deepEqual(reopened.document, plain);
    for (const version of [169, 173, 174, 175, 176, 177, 178, 179, 181]) {
      assert.throws(() => unpackSLD(documentArchive(plain, version)));
    }
  }
  assert.equal(asset.chartData.worksheet.design.theme, 'neonAurora');
  const previous = structuredClone(plain);
  for (const options of [{ matchID: label.morphID ?? label.id }, { height: 17 }, { x: 1920 }, { rotationDegrees: 180 }]) {
    assert.throws(() => addChart(plain, slide.id, asset.chartData, options));
  }
  assert.throws(() => addChart(plain, slide.id, basic.data, { width: 319 }));
  assert.throws(() => setSlidePaintOrder(plain, slide.id, [shape.id, basic.id, label.id]));
  assert.deepEqual(plain, previous);
  chart.data.title = '<script>alert(1)</script>';
  assert.match(renderHTML(plain), /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('clearing an element override restores inheritance without changing the chart radius or other elements', () => {
  const design = chartLayoutFixture().chartData.worksheet.design;
  design.kind = 'column';
  design.barCornerRadius = 16;
  const mark = 'column.dataMark.0.0';
  const other = 'column.dataMark.0.1';
  const square = { barCornerRadius: 0 };
  assert.equal(setElementStyle(design, square, mark), design);
  square.barCornerRadius = 30;
  setElementStyle(design, { barCornerRadius: 7.5 }, other);
  assert.equal(design.elementStyles[mark].barCornerRadius, 0);
  const before = structuredClone(design);
  assert.throws(() => setElementStyle(design, { barCornerRadius: null }, mark));
  assert.throws(() => setElementStyle(design, {}, '../../bad'));
  assert.deepEqual(design, before);
  setElementStyle(design, null, mark);
  assert.deepEqual(design.elementStyles, { [other]: { barCornerRadius: 7.5 } });
  setElementStyle(design, {}, other);
  assert.ok(!Object.hasOwn(design, 'elementStyles'));
  assert.equal(design.barCornerRadius, 16);
});

test('chart design and element styles reject invalid fields in all write paths', () => {
  const asset = chartLayoutFixture();
  const deck = createDeck('Rejected');
  const before = structuredClone(deck);
  const invalid = [
    { glassFinish: 'laser' }, { glassFinish: 'Engraved' }, { glassFinish: false }, { glassFinish: 0 },
    { glassFinish: 'shapeonly' }, { glassFinish: 'shape_only' }, { theme: 'shapeOnly' },
    { bodyOpacity: -0.01 }, { bodyOpacity: 1.01 }, { bodyOpacity: false }, { showXTicks: 0 }, { showYTicks: 'yes' },
    { theme: 'glass' }, { barCornerRadius: -0.1 }, { barCornerRadius: 40.01 }, { barCornerRadius: true },
    { elementStyles: [] }, { elementStyles: { '': { opacity: 1 } } }, { elementStyles: { 'bad/id': { italic: false } } },
    { elementStyles: { ['a'.repeat(113)]: { bold: true } } }, { elementStyles: { ['__proto__']: { opacity: 1 } } },
  ];
  for (const style of [
    {}, null, { glassFinish: 'engraved', opacity: 0 }, { glassFinish: null, bold: false }, { glassFinish: 'shapeOnly' },
    { opacity: undefined }, { opacity: null }, { opacity: 2 }, { opacity: NaN },
    { opacity: 0, bogus: true }, { fontSize: 5.9 }, { fontSize: 100.1 }, { scale: 0.249 }, { scale: Infinity },
    { bold: 1 }, { italic: 'false' }, { lineStyle: 'dot' }, { lineWidth: -1 }, { lineWidth: 15.1 },
    { barCornerRadius: -1 }, { barCornerRadius: 41 }, { barCornerRadius: null, italic: true },
    { color: '#FFFFFF' }, { strokeColor: { red: 0, green: 0, blue: 1 } },
    { color: { red: 0, green: 0, blue: 1, opacity: 0, alpha: 0 } },
    { color: { red: 0, green: 0, blue: 1, opacity: -0.01 } },
  ]) invalid.push({ elementStyles: { 'column.dataMark.0.0': style } });
  for (const design of invalid) {
    const bad = structuredClone(asset);
    Object.assign(bad.chartData.worksheet.design, design);
    assert.throws(() => packAsset(bad));
    assert.throws(() => addChart(deck, deck.slides[0].id, bad.chartData));
    assert.throws(() => toNativeChartEdit(asset, { ...target, object: 'sales', design }));
  }
  assert.deepEqual(deck, before);
});

test('style-map bounds and generated JSON constraints agree for document, asset and guide', () => {
  const asset = chartLayoutFixture();
  const design = asset.chartData.worksheet.design;
  const legacy = { ...asset, schemaVersion: '0.2' };
  assert.deepEqual(unpackAsset(packAsset(legacy)).asset, legacy);
  for (const key of ['glassFinish', 'barCornerRadius', 'bodyOpacity', 'showXTicks', 'showYTicks', 'elementStyles']) {
    assert.ok(!Object.hasOwn(toNativeOperation(asset, target).data.design, key));
  }
  const { asset: schema, document } = getJSONSchemas();
  const guide = JSON.parse(read('../schemas/asset-v0.3.guide.json'));
  for (const chartData of [schema.oneOf.find(item => item.properties.kind.const === 'chart').properties.chartData,
    document.properties.slides.items.properties.chartItems.items.properties.data, guide.kinds.chart.fields.chartData]) {
    const fields = chartData.anyOf[1].properties.worksheet.properties.design.properties;
    const map = fields.elementStyles.anyOf.find(item => item.type === 'object');
    assert.deepEqual(fields.glassFinish.anyOf, [{ type: 'string', enum: ['engraved', 'segmented', 'shapeOnly'] }, { type: 'null' }]);
    assert.ok(!Object.hasOwn(map.additionalProperties.properties, 'glassFinish'));
    assert.equal(map.maxProperties, 16384);
    assert.equal(map.additionalProperties.minProperties, 1);
    assert.equal(map.additionalProperties.additionalProperties, false);
    assert.equal(map.additionalProperties.properties.barCornerRadius.maximum, 40);
    assert.deepEqual(fields.barCornerRadius.anyOf.map(option => option.type), ['number', 'null']);
  }
  const style = { lineWidth: 0, barCornerRadius: 40, fontSize: 6, scale: 0.25, bold: false, lineStyle: 'solid' };
  design.elementStyles = Object.fromEntries(Array.from({ length: 16383 }, (_, index) => ['line.title.' + index, { opacity: 0 }]));
  design.elementStyles['a'.repeat(112)] = style;
  assert.deepEqual(unpackAsset(packAsset(asset)).asset, asset);
  design.elementStyles.extra = { opacity: 0 };
  assert.throws(() => packAsset(asset), /16384/);
});

test('worksheet dictionaries do not silently discard prototype keys before packaging', () => {
  for (const key of ['styles', 'columnWidths', 'rowHeights', 'plots']) {
    const chart = chartLayoutFixture();
    const sheet = chart.chartData.worksheet;
    const owner = key === 'plots' ? sheet.design : sheet;
    owner[key] = { ...owner[key], ['__proto__']: 1 };
    assert.throws(() => packAsset(chart), /dictionary/);
  }
});

test('React text and image maps enforce UTF-8, per-group and aggregate limits', () => {
  const reference = referenceSpec().reactReference;
  const build = (changes) => createReactReferenceAsset({ title, reactReference: { ...reference, ...changes } });
  const full = '字'.repeat(2730) + 'ab';
  const entries = (count, value) => Object.fromEntries(Array.from({ length: count }, (_, index) => ['k' + index, value]));
  const textParameters = entries(16, full);
  const images = Array.from({ length: 160 }, (_, index) => ({ id: 'item-' + index, originalIndex: index }));
  const valid = build({ text: full, textParameters, creativeImages: { cards: images } });
  assert.deepEqual(unpackAsset(packAsset(valid)).asset, valid);
  build({ textParameters: entries(160, ''), creativeImages: entries(16, []) });
  build({ textParameters: { ['a'.repeat(320)]: '' }, creativeImages: { ['a'.repeat(96)]: [] } });
  for (const changes of [
    { text: full + 'x' }, { textParameters: { extra: full + 'x' } }, { textParameters: { ...textParameters, extra: 'a' } },
    { textParameters: entries(161, '') }, { textParameters: { ['字'.repeat(107)]: 'x' } },
    { creativeImages: entries(17, []) }, { creativeImages: { ['字'.repeat(33)]: [] } },
    { creativeImages: { cards: images, more: [{ id: 'another', originalIndex: 0 }] } },
    { creativeImages: { cards: images, more: [{ ...images[0] }] } },
    { creativeImages: { cards: [{ id: 'é', originalIndex: 2 }], more: [{ id: 'e\u0301', originalIndex: 1 }] } },
  ]) assert.throws(() => build(changes), /reactReference/);
});

test('React image references validate native crop rectangles, image bytes and inert origin metadata', () => {
  const { reactReference } = referenceSpec();
  const replacement = reactReference.creativeImages.cards[1].replacement;
  const build = (item) => createReactReferenceAsset({
    title, reactReference: { ...reactReference, creativeImages: { items: [item] } },
  });
  build({ id: 'a'.repeat(100), originalIndex: 0 });
  build({ id: 'a', replacement: { ...replacement, name: '字'.repeat(240), origin: 'http://example.invalid/image' } });
  for (const item of [
    {}, { id: 'item' }, { id: '', originalIndex: 2 }, { id: '字'.repeat(34), originalIndex: 2 },
    { id: 'bad', originalIndex: -1 }, { id: 'bad', originalIndex: 160 }, { id: 'bad', originalIndex: 0.5 },
    { id: 'bad', originalIndex: 1, isIcon: 1 }, { id: 'bad', originalIndex: 1, aspect: 0.09 },
    { id: 'bad', originalIndex: 1, aspect: 11 }, { id: 'bad', originalIndex: 1, source: 'no' },
  ]) assert.throws(() => build(item), /creativeImages/);
  for (const patch of [
    { name: '' }, { name: '字'.repeat(241) }, { origin: 'file:///tmp/image' }, { origin: 'javascript:void(0)' },
    { origin: 'https://' }, { origin: 'https://invalid.invalid:99999/' }, { origin: 'https://example.invalid/\u0002' },
    { origin: 'data:image/png;base64,' + pixelPNG },
    { bytes: 'YWJjZA==' }, { bytes: pixelPNG + ' ' }, { bytes: 'not base64' }, { crop: null }, { source: 'no' },
  ]) assert.throws(() => build({ id: 'x', replacement: { ...replacement, ...patch } }), /replacement/);
  for (const patch of [
    { focusX: -1 }, { focusY: 2 }, { zoom: 0.9 }, { zoom: 3.01 }, { selection: [[0, 0], [1, 0]] },
    { selection: [[0.5, 0], [0.6, 1]] }, { selection: [[0, 1], [1, 0.1]] }, { selection: [0, 0, 1, 1] },
    { selection: [[0, 0], [-1, 1]] }, { selection: [[0], [1, 1]] }, { url: 'https://example.invalid' },
  ]) {
    const crop = { ...replacement.crop, ...patch };
    assert.throws(() => build({ id: 'x', replacement: { ...replacement, crop } }), /crop/);
  }
});

test('the current schemas cover eight kinds, all builders write 0.3 and legacy assets keep their version', () => {
  assert.equal(SCHEMA_VERSION, '0.3');
  assert.equal(ASSET_SCHEMA_VERSION, '0.3');
  const { document, asset } = getJSONSchemas();
  assert.match(document.$id, /\/document-v0\.3\.schema\.json$/);
  assert.match(document.title, /0\.3$/);
  assert.match(asset.$id, /\/asset-v0\.3\.schema\.json$/);
  assert.match(asset.title, /0\.3$/);
  assert.equal(asset.oneOf.length, 9);
  const branches = new Map(asset.oneOf.map(branch => [branch.properties.kind.const, branch]));
  assert.equal(branches.size, 9);
  const { operationAssets } = exchangeFixtures();
  for (const ordinary of operationAssets) {
    assert.equal(ordinary.schemaVersion, '0.3');
    const branch = branches.get(ordinary.kind);
    assert.deepEqual(branch.properties.schemaVersion.enum, ['0.2', '0.3']);
    for (const schemaVersion of ['0.2', '0.3']) {
      const source = { ...ordinary, schemaVersion };
      const { manifest, asset: restored } = unpackAsset(packAsset(source));
      assert.equal(manifest.schemaVersion, schemaVersion);
      assert.deepEqual(restored, source);
    }
  }
  const text = branches.get('text');
  assert.deepEqual(text.if.properties.textItem.properties.boxStyle.required, ['borderDash']);
  assert.equal(text.then.properties.schemaVersion.const, '0.3');
  const reference = branches.get('react_reference');
  assert.equal(reference.properties.schemaVersion.const, '0.3');
  assert.equal(reference.properties.reactReference.additionalProperties, false);
  const documentBox = document.properties.slides.items.properties.items.items.properties.boxStyle;
  for (const box of [documentBox, text.properties.textItem.properties.boxStyle]) {
    assert.deepEqual(box.properties.borderDash.enum, dashStyles);
    assert.equal(box.properties.borderWidth.maximum, 32);
    assert.deepEqual(box.if.required, ['borderDash']);
    assert.equal(box.then.properties.borderWidth.exclusiveMinimum, 0);
  }
  assert.throws(() => createCodeAnimationAsset({ title, markup: '<p/>', schemaVersion: '0.2' }), /schemaVersion/);
});

test('dashed text keeps credits, runs and box editing fields through packaging and requires full import', () => {
  const fields = z.strictObject(assetFields);
  for (const borderDash of dashStyles) {
    const spec = textSpec();
    const box = spec.textItem.boxStyle;
    box.borderDash = borderDash;
    box.borderWidth = borderDash === 'shortDash' ? 0.125 : 32;
    const original = structuredClone(spec);
    const asset = createTextAsset(spec);
    assert.deepEqual(spec, original);
    assert.deepEqual(asset, { ...original, kind: 'text', schemaVersion: '0.3', id: asset.id });
    assert.deepEqual(buildAsset(fields.parse(asset)), asset);
    assert.equal(buildAsset(fields.parse({ ...spec, kind: 'text' })).schemaVersion, '0.3');
    const { manifest, asset: reopened } = unpackAsset(packAsset(asset));
    assert.equal(manifest.schemaVersion, '0.3');
    assert.deepEqual(reopened, asset);
    assert.deepEqual(compareAssets(asset, reopened), emptyDiff);
    const report = nativeOperationReport(reopened, target);
    assert.equal(report.requiresImport, true);
    assert.equal(report.operation, null);
    assert.equal(report.blockedField, 'textItem.boxStyle.borderDash');
    assert.throws(() => toNativeOperation(reopened, target), /textItem\.boxStyle\.borderDash.*import-asset/);
    delete box.borderDash;
    const solid = createTextAsset(spec);
    assert.equal(solid.schemaVersion, '0.3');
    assert.deepEqual(unpackAsset(packAsset(solid)).asset, solid);
    assert.deepEqual(compareAssets(asset, { ...solid, id: asset.id }), {
      missing: ['textItem.boxStyle.borderDash'], changed: [], added: [],
    });
  }
});

test('invalid border styles, widths and explicit version conflicts are rejected without repair', () => {
  const spec = textSpec();
  const solid = createTextAsset(spec);
  const dashed = structuredClone(solid);
  dashed.textItem.boxStyle.borderDash = 'dashDot';
  const reject = (asset, field) => {
    const original = structuredClone(asset);
    assert.equal(AssetSchema.safeParse(asset).success, false);
    for (const attempt of [validateAsset, packAsset, nativeOperationReport]) {
      assert.throws(() => attempt(asset, target), field);
    }
    assert.throws(() => createTextAsset(asset), asset.schemaVersion === '0.3' ? field : /schemaVersion/);
    assert.deepEqual(asset, original);
  };
  reject({ ...dashed, schemaVersion: '0.2' }, /textItem\.boxStyle\.borderDash/);
  reject({ ...dashed, schemaVersion: '0.4' }, /schemaVersion/);
  const noBox = structuredClone(dashed);
  delete noBox.textItem.boxStyle;
  assert.deepEqual(validateAsset(noBox), noBox);
  for (const borderDash of ['solid', 'dashed', '', null, 1, true]) {
    const invalid = structuredClone(dashed);
    invalid.textItem.boxStyle.borderDash = borderDash;
    reject(invalid, /textItem\.boxStyle\.borderDash/);
  }
  for (const borderWidth of [0, -1, 32.01, Infinity, NaN, '1', null, undefined]) {
    const invalid = structuredClone(dashed);
    invalid.textItem.boxStyle.borderWidth = borderWidth;
    reject(invalid, /textItem\.boxStyle\.borderWidth/);
  }
});

test('asset archives reject mixed versions and rehashed payloads that contradict their version', () => {
  const spec = textSpec();
  const solid = createTextAsset(spec);
  spec.textItem.boxStyle.borderDash = 'dotted';
  const dashed = createTextAsset(spec);
  for (const asset of [solid, { ...solid, schemaVersion: '0.2' }, dashed, createReactReferenceAsset(referenceSpec())]) {
    const entries = unzipSync(packAsset(asset));
    const manifest = JSON.parse(Buffer.from(entries['asset-manifest.json']));
    const other = asset.schemaVersion === '0.2' ? '0.3' : '0.2';
    for (const schemaVersion of [other, '0.4', null, 0.3]) {
      entries['asset-manifest.json'] = Buffer.from(JSON.stringify({ ...manifest, schemaVersion }));
      assert.throws(() => unpackAsset(zipSync(entries)), /manifest/);
    }
    if (!asset.textItem?.boxStyle?.borderDash && asset.kind !== 'react_reference') continue;
    const payload = Buffer.from(JSON.stringify({ ...asset, schemaVersion: other }));
    const assetSHA256 = createHash('sha256').update(payload).digest('hex');
    entries['asset.json'] = payload;
    entries['asset-manifest.json'] = Buffer.from(JSON.stringify({ ...manifest, schemaVersion: other, assetSHA256 }));
    assert.throws(() => unpackAsset(zipSync(entries)), /schemaVersion/);
  }
});

test('shared credit cases: authoring separates complete credits, strict packages never rewrite input', () => {
  for (const sample of cases) {
    const original = structuredClone(sample.input);
    const raw = { ...base, ...sample.input };
    const spec = { title, ...sample.input, preserveCreditPosition: sample.preserveCreditPosition ?? false };
    const build = () => createCodeAnimationAsset(spec);
    const buildFromSpec = () => buildAsset(z.strictObject(assetFields).parse({ kind: 'code_animation', ...spec }));
    assert.equal(AssetSchema.safeParse(raw).success, sample.strictValid, sample.name);
    if (!sample.strictValid) {
      assert.throws(() => packAsset(raw), /markup|stylesheet/, sample.name);
      assert.throws(() => nativeOperationReport(raw, target), /markup|stylesheet/, sample.name);
    }
    if (sample.errorField) {
      const field = new RegExp('^' + sample.errorField + ':');
      assert.throws(build, { message: field }, sample.name);
      assert.throws(buildFromSpec, { message: field }, sample.name);
    } else {
      for (const asset of [build(), buildFromSpec()]) {
        assert.deepEqual(asset, { ...base, id: asset.id, ...sample.expected }, sample.name);
        assert.deepEqual(unpackAsset(packAsset(asset)).asset, asset, sample.name);
        const operation = toNativeOperation(asset, target);
        assert.equal(operation.stylesheet, asset.stylesheet);
        assert.equal(operation.markup, asset.markup);
        assert.equal('description' in operation, false);
      }
    }
    assert.deepEqual(sample.input, original);
  }
});

test('credit limits count UTF-8 bytes and delimiters without truncation or silent conflicts', () => {
  const raw = '<!-- Author: ' + '舟'.repeat(40) + ' -->';
  const description = 'a'.repeat(1024 - Buffer.byteLength(raw) - 1);
  const spec = { title, markup: raw + '<p/>', description };
  const asset = createCodeAnimationAsset(spec);
  assert.equal(asset.description, description + '\n' + raw);
  assert.equal(Buffer.byteLength(asset.description), 1024);
  assert.equal(Buffer.byteLength(asset.author), 120);
  assert.throws(() => createCodeAnimationAsset({ ...spec, description: description + 'x' }), /^TypeError: description: .*1025\/1024/);
  assert.throws(() => createCodeAnimationAsset({ title, markup: raw.replace('舟', '舟x') + '<p/>' }), /author: .*120/);
  assert.throws(() => createCodeAnimationAsset({ title, markup: '<!-- License: ' + 'x'.repeat(65) + ' --><p/>' }), /license: .*64/);
  assert.throws(() => createCodeAnimationAsset({ title, markup: '<!-- Author: A --><!-- Author: B --><p/>' }), /author: .*conflict/);
  assert.throws(() => validateAsset({ ...base, author: 'A\vB' }), /author:/);
  assert.throws(() => validateAsset({ ...base, description: '\udfff' }), /description:/);
  assert.equal(spec.description, description);
  assert.equal(spec.markup, raw + '<p/>');
});

test('the native guide has stable examples that compile without running authored code', () => {
  const guide = JSON.parse(read('../schemas/asset-v0.3.guide.json'));
  const digest = file => createHash('sha256').update(read(file).replaceAll('\r\n', '\n')).digest('hex');
  assert.equal(guide.schemaVersion, ASSET_SCHEMA_VERSION);
  assert.equal(guide.schemaSHA256, digest('../schemas/asset-v0.3.schema.json'));
  assert.equal(guide.sourceSHA256, digest('../src/schemas.mjs'));
  const schema = JSON.parse(read('../schemas/asset-v0.3.schema.json'));
  assert.deepEqual(schema, getJSONSchemas().asset);
  assert.deepEqual(JSON.parse(read('../schemas/document-v0.3.schema.json')), getJSONSchemas().document);
  assert.equal(Object.keys(guide.kinds).length, 9);
  for (const variant of schema.oneOf) {
    const kind = variant.properties.kind.const;
    const entry = guide.kinds[kind];
    assert.deepEqual(Object.keys(entry.fields), Object.keys(variant.properties));
    assert.deepEqual(entry.required, variant.required);
    const asset = validateAsset(entry.example);
    const report = nativeOperationReport(asset, target);
    if (kind === 'react_reference' || kind === 'vector_drawing') {
      assert.deepEqual(entry.native, {
        operation: null, defaultSize: null, placement: 'center', omittedFields: [], requiresImport: true,
      });
      assert.deepEqual(report, { operation: null, omittedFields: [], requiresImport: true, blockedField: kind === 'react_reference' ? 'reactReference' : 'vectorPDF' });
      assert.throws(() => toNativeOperation(asset, target), /import-asset/);
    } else {
      assert.equal(report.operation.op, entry.native.operation);
      assert.deepEqual(report.operation, toNativeOperation(asset, target));
    }
    assert.deepEqual(compareAssets(asset, unpackAsset(packAsset(asset)).asset), emptyDiff);
    assert.equal(entry.fields.description.maxUtf8Bytes, 1024);
    assert.ok(entry.fidelity.preserve.every(key => key in entry.fields));
    for (const key of report.omittedFields) {
      assert.ok(entry.native.omittedFields.includes(key.replace(/\[\d+\]/g, '[]')), key);
    }
  }
  const animation = guide.kinds.code_animation;
  assert.deepEqual(animation.defaults, { stylesheet: '', transparentBackground: true, editableTextSlots: [] });
  assert.equal(animation.fields.editableTextSlots.maxItems, 16);
  assert.equal(animation.fields.editableTextSlots.items.properties.defaultText.maxUtf8Bytes, 2048);
  assert.equal(guide.kinds.code_component.fields.parameters.maxItems, 12);
  assert.equal('parameters' in animation.fields, false);
});

test('the report lists only present catalog fields, real slots and specific labels without changing the operation', () => {
  const metadata = { author: 'Studio', description: 'Keep this text', license: 'Test', tags: ['sample'] };
  const asset = createCodeAnimationAsset({
    title, ...metadata, recommendedSize: { width: 400, height: 300 }, transparentBackground: false,
    markup: '<p>Hi</p>', editableTextSlots: [{ selector: 'p', label: 'Title', defaultText: 'Hi' }],
  });
  const initial = structuredClone(asset);
  const report = nativeOperationReport(asset, target);
  assert.deepEqual(report, {
    operation: toNativeOperation(asset, target), requiresImport: false, blockedField: null,
    omittedFields: ['id', 'author', 'license', 'description', 'tags', 'recommendedSize', 'editableTextSlots'],
  });
  assert.equal(report.operation.transparentBackground, false);
  assert.equal(report.operation.width, 400);
  for (const path of report.omittedFields) assert.equal(path in report.operation, false);
  assert.deepEqual(asset, initial);
  assert.deepEqual(nativeOperationReport(base, target).omittedFields, ['id']);
  const component = createCodeComponentAsset({
    title, source: 'function draw() {}',
    parameters: [
      { name: 'speed', minimum: 0, maximum: 1, value: 0 },
      { name: 'scale', label: 'Size', minimum: 0, maximum: 2, value: 1 },
    ],
  });
  const preview = nativeOperationReport(component, target);
  assert.deepEqual(preview.omittedFields, ['id', 'parameters[1].label']);
  assert.equal(preview.operation.parameters[0].value, 0);
  assert.equal('label' in preview.operation.parameters[1], false);
  const returned = { ...component, parameters: preview.operation.parameters };
  assert.deepEqual(compareAssets(component, returned), { ...emptyDiff, missing: ['parameters[1].label'] });
  const lost = { ...base, id: asset.id, markup: asset.markup, transparentBackground: false };
  assert.deepEqual(compareAssets(asset, lost).missing,
    ['author', 'description', 'editableTextSlots[0]', 'license', 'recommendedSize', 'tags']);
});

test('a package-only property is not an invalid asset, and validation errors are not import hints', () => {
  const { archiveAssets } = exchangeFixtures();
  const text = archiveAssets.find(item => item.kind === 'text');
  const shape = archiveAssets.find(item => item.kind === 'shape');
  shape.shapeItem.rotationDegrees = 30;
  const chart = chartLayoutFixture();
  chart.chartData.worksheet.design.chartTitleVisible = false;
  for (const [asset, path] of [
    [text, 'textItem.textRuns'], [shape, 'shapeItem.rotationDegrees'], [chart, 'chartData.worksheet.design.chartTitleVisible'],
  ]) {
    const reopened = unpackAsset(packAsset(asset)).asset;
    assert.throws(() => toNativeOperation(reopened, target), /import-asset/);
    const report = nativeOperationReport(reopened, target);
    assert.equal(report.operation, null);
    assert.equal(report.requiresImport, true);
    assert.equal(report.blockedField, path);
  }
  assert.throws(() => nativeOperationReport(base, { slide: ' ' }), /slide/);
  assert.throws(() => nativeOperationReport(base, { slide: 'page', width: 0 }), /frame/);
  assert.throws(() => compareAssets(text, shape), /kind/);
  const original = chartLayoutFixture();
  const changed = structuredClone(original);
  const design = changed.chartData.worksheet.design;
  design.legendOffsetX = 0;
  design.titleOffsetX = null;
  delete design.legendOffsetY;
  assert.deepEqual(compareAssets(original, changed), {
    missing: ['chartData.worksheet.design.legendOffsetY'],
    changed: ['chartData.worksheet.design.legendOffsetX', 'chartData.worksheet.design.titleOffsetX'],
    added: [],
  });
});

test('vector drawings round-trip as one PDF and cannot grant signing privileges', () => {
  const { vectorPDF } = JSON.parse(read('../schemas/asset-v0.3.guide.json')).kinds.vector_drawing.example;
  const input = { title: 'Stroke', vectorPDF, author: 'Pen' };
  const asset = createVectorDrawingAsset(input);
  assert.equal(buildAsset({ ...input, kind: 'vector_drawing' }).vectorPDF, vectorPDF);
  assert.deepEqual(unpackAsset(packAsset(asset)).asset, asset);
  assert.deepEqual(nativeOperationReport(asset), {
    operation: null, omittedFields: [], requiresImport: true, blockedField: 'vectorPDF'
  });
  for (const change of [{ schemaVersion: '0.2' }, { vectorPDF: vectorPDF.slice(0, -12) },
    { vectorPDF: vectorPDF + '!' }, { signedOrigin: {} }, { vectorPDF: 'data:application/pdf;base64,' + vectorPDF }]) {
    assert.throws(() => packAsset({ ...asset, ...change }));
  }
  assert.throws(() => unpackAsset(Buffer.from('SLAENC01')), /Protected asset/);
});
