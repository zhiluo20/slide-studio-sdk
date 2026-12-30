import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addChart, color, createDeck, effectiveGlassFinish, packSLD, unpackSLD, packAsset, unpackAsset,
  setChartCells, toNativeChartEdit, toNativeOperation } from '../src/index.mjs';
import { appendChartMatrix, chartEdits, chartLayoutFixture, exchangeFixtures } from './exchange-fixtures.mjs';
import { imageDeck } from './image-fixtures.mjs';
import { pythonChartEdit, pythonChartMatrix, pythonOperation, repackInPython } from './python-bridge.mjs';

const { deck, destination, archiveAssets, operationAssets } = exchangeFixtures();
const work = await mkdtemp(join(tmpdir(), 'sld-exchange-'));

async function exerciseChartStyleKeys() {
  const asset = chartLayoutFixture();
  const groups = ['allText', 'title', 'legendText', 'dataLabel', 'dataMark', 'xTitle', 'yTitle', 'xTickLabel', 'yTickLabel'];
  const styles = Object.fromEntries(groups.map((name, index) =>
    ['group.' + name, { color: color('#345678', (index + 1) / 10) }]));
  Object.assign(styles, {
    'line.title.0': { color: color('#142536'), bold: false },
    'frame.line.title.0': { color: color('#FFF0DD'), strokeColor: color('#102030'), lineWidth: 0, lineStyle: 'dotted' },
    'frame.chart': { color: color('#ABCCEF', 0.4), strokeColor: color('#315167'), lineWidth: 2, lineStyle: 'dashed' },
    'line.dataMark.0.0': { color: color('#AC5432'), opacity: 0 },
    'line.xAxis.0': { strokeColor: color('#203040'), lineWidth: 1 },
  });
  const design = asset.chartData.worksheet.design;
  Object.assign(design, { theme: 'clearGlass', glassFinish: 'shapeOnly', elementStyles: structuredClone(styles) });
  const path = join(work, 'chart-style-keys.sldasset');
  await writeFile(path, packAsset(asset), { flag: 'wx' });
  const returned = await repackInPython(path);
  const reopened = unpackAsset(await readFile(returned)).asset;
  assert.deepEqual(reopened, asset);
  assert.deepEqual(reopened.chartData.worksheet.design.elementStyles, styles);
  const proposal = toNativeOperation(reopened, { slide: destination.id });
  assert.deepEqual(proposal.data.design.elementStyles, styles);
  assert.deepEqual(await pythonOperation(path, destination.id), proposal);

  const updated = structuredClone(styles);
  for (const id of ['line.dataMark.0.0', 'line.dataMark.0.1']) {
    updated[id] = { ...updated[id], color: color('#12786A') };
  }
  const options = { slide: destination.id, object: 'ports', design: { elementStyles: updated } };
  const edit = toNativeChartEdit(reopened, options);
  assert.deepEqual(edit, {
    op: 'setChartData', slide: destination.id, object: 'ports', changes: { design: { elementStyles: updated } },
  });
  assert.deepEqual(await pythonChartEdit(path, options), edit);
  assert.deepEqual(reopened.chartData.worksheet.design.elementStyles, styles);
  reopened.chartData.worksheet.design.elementStyles = edit.changes.design.elementStyles;
  const revised = join(work, 'chart-style-keys-revised.sldasset');
  await writeFile(revised, packAsset(reopened), { flag: 'wx' });
  const final = unpackAsset(await readFile(await repackInPython(revised))).asset;
  assert.deepEqual(final, reopened);
  assert.deepEqual(final.chartData.worksheet.design.elementStyles, updated);
  console.log('PASS JS → Python → JS: native group, chart frame, text frame and individual keys in .sldasset and proposals');
}

async function exerciseChartMatrix() {
  const matrix = createDeck('Chart exchange');
  const { cases, count } = appendChartMatrix(matrix);
  assert.equal(cases.length, count);
  const inputs = cases.map(({ asset, slide, frame }) => {
    const { chartData } = unpackAsset(packAsset(asset)).asset;
    assert.deepEqual(chartData, asset.chartData);
    addChart(matrix, slide, chartData, frame);
    return { chartData, slide, frame, effectiveFinish: effectiveGlassFinish(chartData.worksheet.design) };
  });
  const proposals = cases.map(({ asset, slide, frame }) => toNativeOperation(asset, { slide, ...frame }));
  const input = join(work, 'chart-matrix.json');
  await writeFile(input, JSON.stringify(inputs), { flag: 'wx' });
  const compiled = await pythonChartMatrix(input);
  assert.equal(compiled.length, count);
  proposals.forEach((operation, index) => assert.deepEqual(compiled[index], operation, 'chart proposal ' + index));
  const chartDeck = join(work, 'chart-matrix.sld');
  await writeFile(chartDeck, packSLD(matrix), { flag: 'wx' });
  const restored = unpackSLD(await readFile(await repackInPython(chartDeck)));
  assert.equal(restored.manifest.formatVersion, 180);
  assert.deepEqual(restored.document, matrix);
  console.log(`PASS ${count} chart combinations: JS and Python assets, document and addChart proposals`);
}

try {
  const document = join(work, 'deck.sld');
  await writeFile(document, packSLD(deck));
  assert.deepEqual(unpackSLD(await readFile(await repackInPython(document))).document, deck);
  console.log('PASS JS → Python → JS: .sld');
  const images = imageDeck();
  const fileWithImages = join(work, 'images.sld');
  await writeFile(fileWithImages, packSLD(images));
  const roundTrip = unpackSLD(await readFile(await repackInPython(fileWithImages))).document;
  assert.deepEqual(roundTrip, images);
  assert.equal(roundTrip.mediaAssets.length, 2);
  assert.equal(roundTrip.slides[0].mediaItems[1].assetID, roundTrip.slides[1].mediaItems[0].assetID);
  console.log('PASS JS → Python → JS: embedded PNG/JPEG, mixed layer order and cross-page reuse');
  for (const asset of archiveAssets) {
    const file = join(work, asset.kind + '.sldasset');
    await writeFile(file, packAsset(asset));
    assert.deepEqual(unpackAsset(await readFile(await repackInPython(file))).asset, asset);
    console.log('PASS JS → Python → JS: ' + asset.kind);
  }
  const layout = chartLayoutFixture();
  const layoutFile = join(work, 'chart-layout.sldasset');
  await writeFile(layoutFile, packAsset(layout));
  const returned = unpackAsset(await readFile(await repackInPython(layoutFile))).asset;
  assert.deepEqual(returned, layout);
  const proposal = toNativeOperation(returned, { slide: destination.id });
  assert.deepEqual(await pythonOperation(layoutFile, destination.id), proposal);
  assert.equal(proposal.data.design.titleOffsetY, 0);
  assert.equal(proposal.data.design.legendOffsetY, -0.05);
  console.log('PASS JS → Python → JS: addChart offsets, theme, manual colors and transparency');
  const changes = chartEdits();
  const offsets = { titleOffsetX: null, titleOffsetY: 0.075, legendOffsetX: 0 };
  const edit = { slide: destination.id, object: 'ports', cells: changes, offsets };
  assert.deepEqual(await pythonChartEdit(layoutFile, edit), toNativeChartEdit(returned, edit));
  const appearance = { ...edit, design: {
    theme: 'frostedGlass', glassFinish: 'engraved', bodyOpacity: 0, barCornerRadius: null, showXTicks: false, showYTicks: null,
    elementStyles: { 'line.xTick.0': { strokeColor: { red: 0, green: 0, blue: 0, opacity: 1 }, lineWidth: 0 } },
  } };
  assert.deepEqual(await pythonChartEdit(layoutFile, appearance), toNativeChartEdit(returned, appearance));
  for (const glassFinish of ['segmented', 'shapeOnly', null]) {
    const next = { ...edit, design: { glassFinish, bodyOpacity: 0, showXTicks: false } };
    assert.deepEqual(await pythonChartEdit(layoutFile, next), toNativeChartEdit(returned, next));
  }
  console.log('PASS same setChartData operation: one-based grid with omitted, zero and null offsets');
  const revised = unpackAsset(await readFile(await repackInPython(layoutFile, changes))).asset;
  assert.deepEqual(revised, setChartCells(returned, changes));
  assert.deepEqual(revised.chartData.series[1].missing, [2]);
  assert.equal(revised.chartData.series[0].values[0], 31);
  assert.deepEqual(revised.chartData.worksheet.design, layout.chartData.worksheet.design);
  console.log('PASS same JS and Python worksheet edits: header, value, missing point and retained layout');
  await exerciseChartStyleKeys();
  await exerciseChartMatrix();
  for (const asset of operationAssets) {
    const file = join(work, 'operation-' + asset.kind + '.sldasset');
    await writeFile(file, packAsset(asset));
    const expected = toNativeOperation(asset, { slide: destination.id });
    assert.deepEqual(await pythonOperation(file, destination.id), expected);
    console.log('PASS same operation: ' + expected.op);
  }
} finally {
  await rm(work, { recursive: true, force: true });
}
