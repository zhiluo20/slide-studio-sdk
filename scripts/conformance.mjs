#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Cross-repository conformance test against Slide Studio's native `studio-sld` CLI.
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import {
  addChart, nativeOperationReport, packSLD, packAsset, setChartCells, unpackAsset, unpackSLD, toNativeChartEdit, toNativeOperation,
} from '../src/index.mjs';
import { ChartLayoutOffsetsSchema } from '../src/schemas.mjs';
import { appendChartMatrix, chartAppearance, chartEdits, chartLayoutFixture, exchangeFixtures } from './exchange-fixtures.mjs';
import { imageDeck } from './image-fixtures.mjs';
import { pythonChartEdit, pythonChartMatrix, pythonOperation, repackInPython } from './python-bridge.mjs';

const execFileAsync = promisify(execFile);
const studioSLD = process.env.STUDIO_SLD_BIN;
if (!studioSLD?.trim()) {
  console.error('Set STUDIO_SLD_BIN to a trusted native studio-sld CLI before running conformance checks.');
  process.exit(1);
}
const python = process.argv.includes('--python');
const { deck, destination, operationAssets, archiveAssets } = exchangeFixtures();
const catalog = {
  author: 'SDK Test Studio',
  license: 'Test only',
  description: 'Offline fixture\nCopyright (c) SDK Test Studio — https://example.invalid/credit',
  tags: ['署名', 'offline'],
};
for (const asset of new Set([...operationAssets, ...archiveAssets])) {
  Object.assign(asset, structuredClone(catalog));
  if (asset.kind === 'code_animation') {
    asset.editableTextSlots = [{ selector: '.badge', label: '状态', defaultText: 'LIVE' }];
  }
}
const work = await mkdtemp(join(tmpdir(), 'sld-sdk-conformance-'));

async function native(...args) {
  const { stdout } = await execFileAsync(studioSLD, args);
  return stdout;
}

async function decode(path, label) {
  const json = join(work, label + '.json');
  await native('decode', path, json);
  return JSON.parse(await readFile(json, 'utf8'));
}

async function apply(source, baseRevision, operations, label) {
  const proposal = join(work, label + '-proposal.json');
  const output = join(work, label + '.sld');
  await writeFile(proposal, JSON.stringify({ version: 1, baseRevision, operations }));
  await native('apply', source, proposal, output);
  const document = await decode(output, label);
  assert.equal(document.slides[1].id, destination.id);
  return { output, slide: document.slides[1], slides: document.slides };
}

async function exerciseImages() {
  const original = imageDeck();
  const input = join(work, 'images.sld');
  const reencoded = join(work, 'images-native.sld');
  await writeFile(input, packSLD(original));
  const source = python ? await repackInPython(input) : input;
  const decoded = await decode(source, 'images-input');
  await native('encode', join(work, 'images-input.json'), reencoded);
  const reopened = await decode(reencoded, 'images-reopened');
  assert.equal(reopened.mediaAssets.length, 2);
  for (const asset of original.mediaAssets) {
    const returned = reopened.mediaAssets.find(item => item.id === asset.id);
    assert.equal(returned.name, asset.name);
    assert.equal(returned.kind, asset.kind);
    assert.equal(returned.bytes, asset.bytes);
  }
  assert.deepEqual(decoded, reopened);
  for (const [index, page] of reopened.slides.entries()) {
    assert.deepEqual(page.layerOrder, original.slides[index].layerOrder);
    assert.deepEqual(page.mediaItems, original.slides[index].mediaItems);
  }
  assert.equal(reopened.slides[1].incomingTransition.preset, 'morph');
  console.log('PASS native PNG/JPEG decode → protected save → reopen, preserving bytes, order, rotation and Morph identities');
}

async function exerciseWorksheet(source, baseRevision) {
  const frame = { x: 270, y: 240, width: 800, height: 450 };
  const data = {
    kind: 'line', title: '城市', unit: '人',
    table: '城市,计划,实际\n杭州,32,43\n"City, B",91,63',
    transparentBackground: false,
    design: { theme: 'neonAurora', curve: 'straight', background: '#162241' },
    grid: [
      { action: 'columnWidth', column: 2, value: 128 },
      { action: 'style', row: 2, column: 1, rows: 1, columns: 1, style: { bold: true } },
    ],
  };
  const { output, slide } = await apply(source, baseRevision, [
    { op: 'addChart', slide: destination.id, data, ...frame },
  ], 'worksheet');
  const chart = slide.chartItems[0];
  const path = join(work, 'worksheet.sldasset');
  await native('export-asset', output, destination.id, chart.id, path);
  const asset = unpackAsset(await readFile(path)).asset;
  assert.deepEqual(asset.chartData, chart.data);
  assert.equal(asset.chartData.worksheet.design.theme, data.design.theme);
  assert.equal(asset.chartData.worksheet.design.curve, data.design.curve);
  const operation = toNativeOperation(asset, { slide: destination.id, ...frame });
  if (python) {
    await repackInPython(path);
    assert.deepEqual(await pythonOperation(path, destination.id, frame), operation);
  }
  const rebuilt = await apply(source, baseRevision, [operation], 'worksheet-rebuilt');
  assert.deepEqual(rebuilt.slide.chartItems[0].data, chart.data);
  console.log('PASS native worksheet → asset → operation → native worksheet, including theme, overrides and grid');
}

function verifyArchiveContent(original, exported) {
  for (const key of ['schemaVersion', 'id', 'title', 'author', 'license', 'description', 'tags', 'recommendedSize']) {
    assert.deepEqual(exported[key], original[key], original.kind + ' archive: ' + key);
  }
  assert.equal(exported.kind, original.kind);
  switch (original.kind) {
    case 'code_component':
      assert.equal(exported.language, original.language);
      assert.equal(exported.source, original.source);
      assert.equal(exported.transparentBackground, original.transparentBackground);
      assert.deepEqual(exported.parameters, original.parameters);
      break;
    case 'code_animation':
      assert.equal(exported.markup, original.markup);
      assert.equal(exported.stylesheet, original.stylesheet);
      assert.deepEqual(exported.editableTextSlots, original.editableTextSlots);
      assert.equal(exported.transparentBackground, original.transparentBackground);
      break;
    case 'scene_3d':
      for (const key of ['nodes', 'camera', 'background', 'allowsOrbit', 'lighting', 'timeline']) {
        assert.deepEqual(exported[key], original[key], key);
      }
      break;
    case 'flowing_background':
      assert.deepEqual(exported.gradient, original.gradient);
      break;
    case 'text':
      assert.notEqual(exported.textItem.id, original.textItem.id);
      for (const key of ['text', 'textRuns', 'boxStyle', 'width', 'height', 'fontSize']) {
        assert.deepEqual(exported.textItem[key], original.textItem[key], key);
      }
      break;
    case 'shape':
      assert.notEqual(exported.shapeItem.matchID, original.shapeItem.matchID);
      for (const key of ['kind', 'style', 'cornerRadius', 'width', 'height']) {
        assert.deepEqual(exported.shapeItem[key], original.shapeItem[key], key);
      }
      break;
    case 'chart':
      assert.deepEqual(exported.chartData, original.chartData);
      break;
    default:
      assert.fail('No native content comparison for ' + original.kind);
  }
}

function placement(item) {
  return { x: item.x, y: item.y, width: item.width, height: item.height };
}

async function verifyProjection(output, selection, asset, operation, label) {
  const report = nativeOperationReport(asset, { slide: destination.id });
  assert.equal(report.requiresImport, false);
  assert.deepEqual(report.operation, operation);
  const omitted = ['id', ...Object.keys(catalog)];
  if (asset.recommendedSize) omitted.push('recommendedSize');
  if (asset.kind === 'code_component') {
    assert.deepEqual(asset.parameters.map(parameter => parameter.label), ['流速', '缩放']);
    omitted.push('parameters[0].label', 'parameters[1].label');
  }
  if (asset.kind === 'code_animation') {
    assert.deepEqual(asset.editableTextSlots, [{ selector: '.badge', label: '状态', defaultText: 'LIVE' }]);
    omitted.push('editableTextSlots');
  }
  if (['flowing_background', 'text', 'shape', 'chart'].includes(asset.kind)) omitted.push('title');
  if (asset.kind === 'text') omitted.push('textItem.id');
  if (asset.kind === 'shape') omitted.push('shapeItem.id', 'shapeItem.matchID');
  assert.deepEqual(report.omittedFields, omitted, label + ' projection report');
  for (const key of ['schemaVersion', 'id', 'recommendedSize', 'editableTextSlots', ...Object.keys(catalog)]) {
    assert.equal(Object.hasOwn(operation, key), false, label + ' unexpected proposal field: ' + key);
  }
  const path = join(work, label + '-proposal.sldasset');
  await native('export-asset', output, destination.id, selection, path);
  const projected = unpackAsset(await readFile(path)).asset;
  if (python) {
    const input = join(work, label + '-projection-input.sldasset');
    await writeFile(input, packAsset(asset), { flag: 'wx' });
    assert.deepEqual(await pythonOperation(input, destination.id), operation);
    assert.deepEqual(unpackAsset(await readFile(await repackInPython(path))).asset, projected);
  }
  assert.equal(projected.kind, asset.kind);
  assert.notEqual(projected.id, asset.id);
  for (const key of Object.keys(catalog)) {
    assert.equal(Object.hasOwn(projected, key), false, label + ' unbound export: ' + key);
  }
  if (omitted.includes('title')) {
    assert.equal(Object.hasOwn(operation, 'title'), false);
    assert.notEqual(projected.title, asset.title);
  } else {
    assert.equal(operation.title, asset.title);
    assert.equal(projected.title, asset.title);
  }
  if (asset.kind === 'flowing_background') {
    assert.equal(projected.recommendedSize, undefined);
    assert.deepEqual(projected.gradient, asset.gradient);
  } else {
    assert.deepEqual(projected.recommendedSize, { width: operation.width, height: operation.height });
  }
  if (asset.kind === 'code_component') {
    const values = asset.parameters.map(({ label, ...parameter }) => parameter);
    assert.deepEqual(operation.parameters, values);
    assert.deepEqual(projected.parameters, values);
    assert.equal(projected.language, asset.language);
    assert.equal(projected.source, asset.source);
    assert.equal(projected.transparentBackground, asset.transparentBackground);
  } else if (asset.kind === 'code_animation') {
    assert.deepEqual(projected.editableTextSlots, []);
    assert.equal(projected.markup, asset.markup);
    assert.equal(projected.stylesheet, asset.stylesheet);
    assert.equal(projected.transparentBackground, asset.transparentBackground);
  } else if (asset.kind === 'scene_3d') {
    for (const key of ['nodes', 'camera', 'background', 'allowsOrbit', 'lighting', 'timeline']) {
      assert.deepEqual(projected[key], asset[key], key);
    }
  } else if (asset.kind === 'chart') {
    assert.deepEqual(projected.chartData, asset.chartData);
  } else if (asset.kind === 'text') {
    assert.notEqual(projected.textItem.id, asset.textItem.id);
    assert.equal(projected.textItem.text, asset.textItem.text);
    assert.equal(projected.textItem.fontSize, asset.textItem.fontSize);
    assert.deepEqual(placement(projected.textItem), placement(operation));
  } else if (asset.kind === 'shape') {
    assert.notEqual(projected.shapeItem.id, asset.shapeItem.id);
    assert.notEqual(projected.shapeItem.matchID, asset.shapeItem.matchID);
    assert.equal(projected.shapeItem.kind, asset.shapeItem.kind);
    assert.deepEqual(projected.shapeItem.style.fill, asset.shapeItem.style.fill);
    assert.equal(projected.shapeItem.style.strokeWidth, 0);
    assert.equal(Object.hasOwn(operation, 'stroke'), false);
    assert.deepEqual(placement(projected.shapeItem), placement(operation));
  }
  console.log('PASS unbound operation → native export: ' + label);
}

async function exerciseArchive(source, asset, { label = asset.kind, proposedItem } = {}) {
  const input = join(work, label + '.sldasset');
  const nativeDocument = join(work, label + '.sld');
  const returned = join(work, label + '-native.sldasset');
  await writeFile(input, packAsset(asset));
  const file = python ? await repackInPython(input) : input;
  assert.deepEqual(unpackAsset(await readFile(file)).asset, asset, label + ' original package');
  const inserted = JSON.parse(await native('import-asset', source, destination.id, file, nativeDocument));
  const background = asset.kind === 'flowing_background';
  assert.equal(inserted.length, background ? 0 : 1);
  const selection = background ? 'background' : inserted[0];
  if (proposedItem) {
    const reopened = await decode(nativeDocument, label + '-inserted');
    const page = reopened.slides[1];
    const collection = asset.kind === 'chart' ? page.chartItems : page.mediaItems;
    const imported = collection.find(item => item.id === selection);
    assert.deepEqual(placement(imported), placement(proposedItem), label + ' import vs proposal');
    assert.deepEqual(placement(imported), placement(toNativeOperation(asset, { slide: destination.id })));
  }
  await native('export-asset', nativeDocument, destination.id, selection, returned);
  const bytes = await readFile(returned);
  const exported = unpackAsset(bytes).asset;
  verifyArchiveContent(asset, exported);
  if (python) verifyArchiveContent(asset, unpackAsset(await readFile(await repackInPython(returned))).asset);
  if (background) {
    await assert.rejects(native('export-asset', nativeDocument, destination.id, deck.slides[0].items[0].id, join(work, 'invalid.sldasset')));
    await assert.rejects(native('export-asset', nativeDocument, destination.id, selection, returned));
    assert.deepEqual(await readFile(returned), bytes);
    await assert.rejects(native('import-asset', source, destination.id, file, source));
  }
  console.log('PASS native .sldasset import → protected .sld → export: ' + label);
  return { exported, nativeDocument, selection, returned };
}

async function exerciseOffsetReset(direct, layout) {
  const reset = structuredClone(layout);
  const design = reset.chartData.worksheet.design;
  const fields = Object.keys(ChartLayoutOffsetsSchema.shape);
  for (const field of fields) design[field] = null;
  const addition = toNativeOperation(reset, { slide: destination.id });
  if (python) {
    const path = join(work, 'chart-reset.sldasset');
    await writeFile(path, packAsset(reset), { flag: 'wx' });
    assert.deepEqual(await pythonOperation(path, destination.id), addition);
  }
  const { baseRevision } = JSON.parse(await native('context', direct.output));
  const originalID = direct.slide.chartItems[0].id;
  const replaced = await apply(direct.output, baseRevision, [
    { op: 'setChartData', slide: destination.id, object: originalID, data: addition.data },
    addition,
  ], 'chart-reset');
  for (const field of fields) delete design[field];
  assert.equal(replaced.slide.chartItems.length, 2);
  assert.equal(replaced.slide.chartItems[0].id, originalID);
  for (const chart of replaced.slide.chartItems) assert.deepEqual(chart.data, reset.chartData);
  console.log('PASS native addChart.data and setChartData.data: four null axes reopen as automatic placement');
}

async function exerciseChartLayout(source, sourceRevision, originalPage) {
  const layout = { ...chartLayoutFixture(), ...catalog };
  const { exported, nativeDocument, selection, returned } = await exerciseArchive(source, layout, { label: 'chart-layout' });
  assert.deepEqual(exported.recommendedSize, layout.recommendedSize);
  const proposal = toNativeOperation(exported, { slide: destination.id });
  if (python) assert.deepEqual(await pythonOperation(returned, destination.id), proposal);
  const direct = await apply(source, sourceRevision, [proposal], 'chart-layout-proposal');
  assert.deepEqual(direct.slide.chartItems[0].data, layout.chartData);
  console.log('PASS native addChart preserves all four offsets, including an explicit zero');
  await exerciseOffsetReset(direct, layout);
  const changes = chartEdits();
  const offsets = { titleOffsetX: null, titleOffsetY: 0.075, legendOffsetX: 0 };
  const options = { slide: destination.id, object: selection, cells: changes, offsets };
  const operation = toNativeChartEdit(exported, options);
  if (python) assert.deepEqual(await pythonChartEdit(returned, options), operation);
  setChartCells(exported, changes);
  if (python) {
    const revised = await repackInPython(returned, changes);
    assert.deepEqual(unpackAsset(await readFile(revised)).asset, exported);
  }
  const expected = exported.chartData.worksheet.design;
  delete expected.titleOffsetX;
  expected.titleOffsetY = 0.075;
  expected.legendOffsetX = 0;
  assert.equal(expected.legendOffsetY, -0.05);
  const { baseRevision } = JSON.parse(await native('context', nativeDocument));
  const updated = await apply(nativeDocument, baseRevision, [operation], 'chart-native-edit');
  const [chart] = updated.slide.chartItems;
  assert.equal(updated.slide.chartItems.length, 1);
  assert.equal(chart.id, selection);
  assert.deepEqual(chart.data, exported.chartData);
  assert.deepEqual(updated.slide.items, originalPage.items);
  const modified = join(work, 'chart-native-edit.sldasset');
  await native('export-asset', updated.output, destination.id, selection, modified);
  verifyArchiveContent(exported, unpackAsset(await readFile(modified)).asset);
  const revised = python ? await repackInPython(modified) : modified;
  const asset = unpackAsset(await readFile(revised)).asset;
  verifyArchiveContent(exported, asset);
  assert.deepEqual(asset.chartData, exported.chartData);
  console.log('PASS native setChartData: cells, reset, zero, untouched axis, original object ID and adjacent text');
  const design = asset.chartData.worksheet.design;
  design.titleOffsetX = -1.5;
  design.legendOffsetY = 1.5;
  design.transparentBackground = false;
  const { exported: edited } = await exerciseArchive(source, asset, { label: 'chart-layout-edited' });
  assert.deepEqual(edited.recommendedSize, layout.recommendedSize);
  assert.deepEqual(edited.chartData.worksheet.cells, exported.chartData.worksheet.cells);
  console.log('PASS native chart layout re-edit: zero, fractional offsets, theme, colors and transparency');
}

async function exerciseChartAppearance() {
  const asset = chartLayoutFixture();
  const design = asset.chartData.worksheet.design;
  Object.assign(design, { kind: 'column', theme: 'frostedGlass', glassFinish: 'engraved', ...chartAppearance('column', false) });
  const document = structuredClone(deck);
  const chart = addChart(document, destination.id, asset.chartData);
  const input = join(work, 'chart-appearance.sld');
  const packed = packSLD(document);
  assert.equal(unpackSLD(packed).manifest.formatVersion, 180);
  await writeFile(input, packed, { flag: 'wx' });
  let source = python ? await repackInPython(input) : input;
  const original = await decode(source, 'chart-appearance-input');
  assert.deepEqual(original.slides[1].chartItems, [chart]);
  const updates = [
    ['square', { glassFinish: 'segmented', barCornerRadius: 0, bodyOpacity: 0, showXTicks: false, showYTicks: true,
      elementStyles: { 'column.dataMark.0.0': { barCornerRadius: 12.5, lineWidth: 0 } } }],
    ['engraved', { glassFinish: 'engraved' }],
    ['shape-only', { glassFinish: 'shapeOnly' }],
    ['reset', { glassFinish: null, barCornerRadius: null, bodyOpacity: null, showXTicks: null, showYTicks: null, elementStyles: null }],
  ];
  for (const [name, patch] of updates) {
    const proposal = toNativeChartEdit(asset, { slide: destination.id, object: chart.id, design: patch });
    const { baseRevision } = JSON.parse(await native('context', source));
    const result = await apply(source, baseRevision, [proposal], 'chart-appearance-' + name);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) delete design[key];
      else design[key] = value;
    }
    assert.deepEqual(result.slide.chartItems, [{ ...chart, data: asset.chartData }], name);
    if (patch.glassFinish === 'shapeOnly') {
      const exported = join(work, 'chart-appearance-shape-only.sldasset');
      await native('export-asset', result.output, destination.id, chart.id, exported);
      const archive = python ? await repackInPython(exported) : exported;
      const restored = unpackAsset(await readFile(archive)).asset;
      assert.equal(restored.schemaVersion, '0.3');
      assert.deepEqual(restored.chartData, asset.chartData, 'shapeOnly export');
    }
    source = result.output;
  }
  console.log('PASS native v180 worksheet, glass finish switches, square corners, local overrides and restoring defaults');
}

async function exerciseChartThemes() {
  const matrix = structuredClone(deck);
  const { cases: expected, count } = appendChartMatrix(matrix);
  const operations = expected.map(({ asset, slide, frame }) => toNativeOperation(asset, { slide, ...frame }));
  assert.equal(operations.length, count);
  const saved = expected.map(({ asset }) => {
    const data = structuredClone(asset.chartData);
    if (data.worksheet.design.glassFinish === null) delete data.worksheet.design.glassFinish;
    return data;
  });
  const input = join(work, 'theme-matrix.sld');
  await writeFile(input, packSLD(matrix));
  const { baseRevision } = JSON.parse(await native('context', input));
  const { slides } = await apply(input, baseRevision, operations, 'theme-matrix-applied');
  const actual = slides.slice(deck.slides.length).flatMap(page => page.chartItems.map(item => item.data));
  assert.equal(actual.length, count);
  const cases = actual.map((chartData, index) => {
    assert.deepEqual(chartData, saved[index], 'chart matrix index ' + index);
    const restored = unpackAsset(packAsset({ ...expected[index].asset, chartData })).asset;
    assert.deepEqual(restored.chartData, chartData);
    return { chartData, slide: operations[index].slide, frame: placement(operations[index]) };
  });
  if (python) {
    const path = join(work, 'chart-matrix.json');
    await writeFile(path, JSON.stringify(cases), { flag: 'wx' });
    const compiled = await pythonChartMatrix(path);
    assert.equal(compiled.length, operations.length);
    operations.forEach((operation, index) => {
      const projected = structuredClone(operation);
      if (projected.data.design.glassFinish === null) delete projected.data.design.glassFinish;
      assert.deepEqual(compiled[index], projected, 'Python chart matrix index ' + index);
    });
    console.log(`PASS Python re-pack and recompile: ${compiled.length} native worksheets match the JS proposals`);
  }
  console.log(`PASS native chart matrix: ${actual.length} combinations with offsets, colors, glass finishes, tick marks and bar radii`);
}

async function exerciseOpaqueCode(source, baseRevision) {
  const assets = archiveAssets.filter(asset => ['code_component', 'code_animation'].includes(asset.kind));
  const opaque = structuredClone(assets);
  for (const asset of opaque) {
    asset.transparentBackground = false;
    asset.recommendedSize = { width: 701, height: 451 };
    if (asset.kind === 'code_component') {
      asset.parameters[0].minimum = 0;
      asset.parameters[0].value = 0;
    }
  }
  const operations = opaque.map(asset => toNativeOperation(asset, { slide: destination.id }));
  const applied = await apply(source, baseRevision, operations, 'opaque-code');
  for (const [index, asset] of opaque.entries()) {
    const proposedItem = applied.slide.mediaItems[index];
    const label = asset.kind + '-opaque';
    await verifyProjection(applied.output, proposedItem.id, asset, operations[index], label);
    await exerciseArchive(source, asset, { label, proposedItem });
  }
  console.log('PASS native opaque animation and component: centered fractional origin and zero slider value');
}

try {
  const input = join(work, 'sdk-v0.2.sld');
  const original = packSLD(deck);
  await writeFile(input, original);
  const source = python ? await repackInPython(input) : input;
  const sourceBytes = await readFile(source);
  const reencoded = join(work, 'native-reencoded.sld');
  const nativeDeck = await decode(source, 'first');
  await native('encode', join(work, 'first.json'), reencoded);
  assert.deepEqual(await decode(reencoded, 'reopened'), nativeDeck);
  assert.equal(nativeDeck.slides.length, 2);
  const cover = nativeDeck.slides[0];
  assert.deepEqual(cover.backgroundGradient, deck.slides[0].backgroundGradient);
  assert.deepEqual(cover.layerOrder, deck.slides[0].layerOrder);
  assert.deepEqual(cover.items[0].boxStyle, deck.slides[0].items[0].boxStyle);
  assert.deepEqual(cover.items[0].textRuns, deck.slides[0].items[0].textRuns);
  assert.deepEqual(cover.shapeItems[0].style, deck.slides[0].shapeItems[0].style);
  assert.deepEqual(nativeDeck.slides[1].incomingTransition, destination.incomingTransition);
  console.log('PASS native .sld decode → encode → reopen, including text layout and paint order');

  const { baseRevision } = JSON.parse(await native('context', source));
  assert.ok(baseRevision);
  const operations = operationAssets.map(asset => toNativeOperation(asset, { slide: destination.id }));
  const { slide: applied, output } = await apply(source, baseRevision, operations, 'applied');
  assert.equal(applied.backgroundGradient.animated, true);
  assert.equal(applied.backgroundGradient.flowSpeed, 1.25);
  assert.equal(applied.mediaItems.length, 3);
  assert.equal(applied.items.at(-1).text, '支持编辑');
  assert.equal(applied.shapeItems.at(-1).kind, 'rectangle');
  assert.deepEqual(applied.chartItems[0].data, operationAssets.find(asset => asset.kind === 'chart').chartData);
  console.log('PASS native proposal: ' + operations.map(operation => operation.op).join(', '));

  assert.equal(new Set(archiveAssets.map(asset => asset.kind)).size, 7);
  const proposedItems = {
    code_component: applied.mediaItems[0],
    code_animation: applied.mediaItems[1],
    scene_3d: applied.mediaItems[2],
    chart: applied.chartItems[0],
  };
  const selections = {
    flowing_background: 'background',
    text: applied.items.at(-1).id,
    shape: applied.shapeItems.at(-1).id,
    ...Object.fromEntries(Object.entries(proposedItems).map(([kind, item]) => [kind, item.id])),
  };
  for (const [index, asset] of operationAssets.entries()) {
    await verifyProjection(output, selections[asset.kind], asset, operations[index], asset.kind);
  }
  for (const asset of archiveAssets) {
    await exerciseArchive(source, asset, { proposedItem: proposedItems[asset.kind] });
    if (!asset.recommendedSize) {
      const item = asset.textItem ?? asset.shapeItem;
      const recommendedSize = item ? { width: item.width, height: item.height } : { width: 731, height: 453 };
      await exerciseArchive(source, { ...asset, recommendedSize }, { label: asset.kind + '-size' });
    }
  }
  console.log('PASS native placement parity: component, animation, scene and chart');
  await exerciseOpaqueCode(source, baseRevision);
  await exerciseChartLayout(source, baseRevision, nativeDeck.slides[1]);
  await exerciseChartAppearance();
  await exerciseChartThemes();
  await exerciseWorksheet(source, baseRevision);
  await exerciseImages();
  assert.deepEqual(await readFile(input), original);
  assert.deepEqual(await readFile(source), sourceBytes);
  console.log('PASS non-overwrite and invalid selection checks');
} finally {
  await rm(work, { recursive: true, force: true });
}
