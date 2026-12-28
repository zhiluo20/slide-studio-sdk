import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packSLD, unpackSLD, packAsset, unpackAsset, setChartCells, toNativeChartEdit, toNativeOperation } from '../src/index.mjs';
import { chartEdits, chartLayoutFixture, exchangeFixtures } from './exchange-fixtures.mjs';
import { imageDeck } from './image-fixtures.mjs';
import { pythonChartEdit, pythonOperation, repackInPython } from './python-bridge.mjs';

const { deck, destination, archiveAssets, operationAssets } = exchangeFixtures();
const work = await mkdtemp(join(tmpdir(), 'sld-exchange-'));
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
  console.log('PASS same setChartData operation: one-based grid with omitted, zero and null offsets');
  const revised = unpackAsset(await readFile(await repackInPython(layoutFile, changes))).asset;
  assert.deepEqual(revised, setChartCells(returned, changes));
  assert.deepEqual(revised.chartData.series[1].missing, [2]);
  assert.equal(revised.chartData.series[0].values[0], 31);
  assert.deepEqual(revised.chartData.worksheet.design, layout.chartData.worksheet.design);
  console.log('PASS same JS and Python worksheet edits: header, value, missing point and retained layout');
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
