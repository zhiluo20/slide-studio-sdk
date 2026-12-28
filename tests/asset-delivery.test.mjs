import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { z } from 'zod';
import { assetFields, buildAsset } from '../bin/authoring.mjs';
import {
  ASSET_SCHEMA_VERSION, AssetSchema, compareAssets, createCodeAnimationAsset, createCodeComponentAsset,
  nativeOperationReport, packAsset, toNativeOperation, unpackAsset, validateAsset,
} from '../src/index.mjs';
import { chartLayoutFixture, exchangeFixtures } from '../scripts/exchange-fixtures.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const cases = JSON.parse(read('./animation-credits.json'));
const guide = JSON.parse(read('../schemas/asset-v0.2.guide.json'));
const target = { slide: 'page' };
const title = 'Offline test';
const base = createCodeAnimationAsset({ title, markup: '<p/>' });
const emptyDiff = { missing: [], changed: [], added: [] };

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
  const digest = file => createHash('sha256').update(read(file).replaceAll('\r\n', '\n')).digest('hex');
  assert.equal(guide.schemaVersion, ASSET_SCHEMA_VERSION);
  assert.equal(guide.schemaSHA256, digest('../schemas/asset-v0.2.schema.json'));
  assert.equal(guide.sourceSHA256, digest('../src/schemas.mjs'));
  const schema = JSON.parse(read('../schemas/asset-v0.2.schema.json'));
  assert.equal(Object.keys(guide.kinds).length, 7);
  for (const variant of schema.oneOf) {
    const kind = variant.properties.kind.const;
    const entry = guide.kinds[kind];
    assert.deepEqual(Object.keys(entry.fields), Object.keys(variant.properties));
    assert.deepEqual(entry.required, variant.required);
    const asset = validateAsset(entry.example);
    const report = nativeOperationReport(asset, target);
    assert.equal(report.operation.op, entry.native.operation);
    assert.deepEqual(report.operation, toNativeOperation(asset, target));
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
