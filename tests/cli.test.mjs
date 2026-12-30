import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { access, mkdtemp, readFile, readdir, rm, stat, symlink, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { pixelPNG, colorJPEG } from '../scripts/image-fixtures.mjs';
import {
  addShape,
  addText,
  createCodeAnimationAsset,
  createDeck,
  createDemo,
  packSLD,
  toNativeOperation,
  unpackAsset,
  unpackSLD,
} from '../src/index.mjs';

const cli = fileURLToPath(new URL('../bin/slide-studio-sdk.mjs', import.meta.url));

async function workspace(context) {
  const root = await mkdtemp(join(tmpdir(), 'sld-cli-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  function run(args, input, failure) {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: root, env: {}, encoding: 'utf8', input, timeout: 15000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, failure ? 1 : 0, args.join(' ') + ': ' + result.stderr);
    if (failure) {
      assert.equal(result.stdout, '');
      assert.match(result.stderr, failure);
      assert.doesNotMatch(result.stderr, /at file:\/\//);
      return result.stderr;
    }
    assert.equal(result.stderr, '');
    return result.stdout.trim();
  }
  return { root, run };
}

test('CLI creates attributed animations and previews omissions only on request', async context => {
  const { root, run } = await workspace(context);
  const cases = JSON.parse(await readFile(new URL('./animation-credits.json', import.meta.url)));
  const sample = cases.find(item => item.name === 'css-credit-url');
  const spec = { kind: 'code_animation', title: 'Signal', ...sample.input };
  run(['create-asset', '-', 'signal.sldasset'], JSON.stringify(spec));
  const { asset } = unpackAsset(await readFile(join(root, 'signal.sldasset')));
  assert.equal(asset.description, sample.expected.description);
  assert.equal(asset.author, sample.expected.author);
  const args = ['to-op', 'signal.sldasset', 'page', '1', '2', '400', '300'];
  const report = JSON.parse(run([...args, '--report']));
  assert.deepEqual(report.operation, JSON.parse(run(args)));
  assert.deepEqual(report.omittedFields, ['id', 'author', 'license', 'description']);
  run(['pack-asset', '-', 'invalid.sldasset'], JSON.stringify({ ...asset, ...sample.input }), /stylesheet/);
});

test('CLI creates editable worksheet charts with glass, tick and corner settings', async context => {
  const { root, run } = await workspace(context);
  const spec = JSON.parse(await readFile(new URL('../examples/chart-layout.json', import.meta.url), 'utf8'));
  const data = spec.chartData;
  Object.assign(data.worksheet.design, {
    kind: 'column', theme: 'clearGlass', glassFinish: 'engraved',
    bodyOpacity: 0, showXTicks: false, showYTicks: true, barCornerRadius: null,
    elementStyles: { 'column.dataMark.0.0': { barCornerRadius: 0, opacity: 0.6 } },
  });
  const input = { slides: [{ title: 'Columns', charts: [{ data, x: 0 }], texts: [{ text: 'Overlay' }] }] };
  run(['create-deck', '-', 'columns.sld'], JSON.stringify(input));
  const { document, manifest } = unpackSLD(await readFile(join(root, 'columns.sld')));
  assert.equal(manifest.formatVersion, 180);
  assert.deepEqual(document.slides[0].chartItems[0].data, data);
  assert.equal(JSON.parse(run(['inspect', 'columns.sld'])).slides[0].chartCount, 1);
  data.worksheet.design.glassFinish = 'segmented';
  run(['create-asset', '-', 'segmented.sldasset'], JSON.stringify(spec));
  const proposal = JSON.parse(run(['to-op', 'segmented.sldasset', 'first']));
  assert.equal(proposal.data.design.glassFinish, 'segmented');
  data.worksheet.design.kind = 'pie';
  data.worksheet.design.glassFinish = 'shapeOnly';
  run(['create-asset', '-', 'pie.sldasset'], JSON.stringify(spec));
  const pie = JSON.parse(run(['to-op', 'pie.sldasset', 'first']));
  assert.equal(pie.data.design.glassFinish, 'shapeOnly');
  assert.equal(pie.data.design.bodyOpacity, 0);
  assert.equal(pie.data.design.showXTicks, false);
  run(['create-deck', '-', 'pie.sld'], JSON.stringify(input));
  const stored = unpackSLD(await readFile(join(root, 'pie.sld')));
  assert.equal(stored.document.slides[0].chartItems[0].data.worksheet.design.glassFinish, 'shapeOnly');
  data.worksheet.design.elementStyles['column.dataMark.0.0'].glassFinish = 'engraved';
  run(['create-asset', '-', 'bad.sldasset'], JSON.stringify(spec), /./);
  await assert.rejects(access(join(root, 'bad.sldasset')), { code: 'ENOENT' });
  delete data.worksheet.design.elementStyles['column.dataMark.0.0'].glassFinish;
  data.worksheet.design.elementStyles['column.dataMark.0.0'].barCornerRadius = null;
  run(['create-deck', '-', 'invalid.sld'], JSON.stringify(input), /./);
  await assert.rejects(access(join(root, 'invalid.sld')), { code: 'ENOENT' });
});

test('CLI embeds local image data below other objects and rejects paths or altered base64', async context => {
  const { root, run } = await workspace(context);
  const images = [{ name: 'pixel.png', bytes: pixelPNG }, { name: 'sample.jpg', bytes: colorJPEG }];
  const slides = [{ title: 'Frame', texts: [{ text: 'Title' }], shapes: [{ kind: 'ellipse' }], images }];
  run(['create-deck', '-', 'media.sld'], JSON.stringify({ slides }));
  const { document } = unpackSLD(await readFile(join(root, 'media.sld')));
  assert.deepEqual(document.mediaAssets.map(asset => asset.bytes), [pixelPNG, colorJPEG]);
  assert.equal(document.slides[0].mediaItems.length, 2);
  assert.equal(document.slides[0].layerOrder, undefined);
  const report = JSON.parse(run(['inspect', 'media.sld']));
  assert.equal(report.slides[0].imageCount, 2);
  assert.ok(!JSON.stringify(report).includes(colorJPEG));
  for (const bytes of ['file:///tmp/sample.png', 'https://example.invalid/image', pixelPNG + ' ']) {
    const invalid = { slides: [{ title: 'Bad', images: [{ name: 'bad.png', bytes }] }] };
    run(['create-deck', '-', 'bad-image.sld'], JSON.stringify(invalid), /base64|image/i);
  }
  await assert.rejects(access(join(root, 'bad-image.sld')), { code: 'ENOENT' });
});

test('CLI help explains the seven kinds, input modes and write boundaries; invalid arguments fail', async context => {
  const { root, run } = await workspace(context);
  const help = run(['--help']);
  for (const kind of ['text', 'shape', 'chart', 'code_component', 'code_animation', 'flowing_background', 'scene_3d']) {
    assert.ok(help.includes(kind));
  }
  assert.match(help, /inspect-asset/);
  assert.match(help, /stdin/);
  assert.match(help, /no overwrites/);
  run(['schema', 'unknown'], undefined, /document.*asset/);
  run(['schema', 'asset', 'extra'], undefined, /slide-studio-sdk/);
  run(['--bad'], undefined, /slide-studio-sdk/);
  assert.deepEqual(await readdir(root), []);
});

test('CLI preserves complete deck IDs on stdin and supports high-level deck specs, inspection and preview', async context => {
  const { root, run } = await workspace(context);
  const document = createDemo();
  assert.equal(run(['pack', '-', 'full.sld'], JSON.stringify(document)), 'full.sld');
  assert.deepEqual(JSON.parse(run(['validate', 'full.sld'])), { valid: true, slides: 2 });
  const summary = JSON.parse(run(['inspect', 'full.sld']));
  assert.equal(summary.slides[0].id, document.slides[0].id);
  assert.equal(summary.slides[1].transition, 'morph');
  run(['unpack', 'full.sld', 'copy.json']);
  assert.deepEqual(JSON.parse(await readFile(join(root, 'copy.json'), 'utf8')), document);
  run(['unpack', 'full.sld', 'copy.json'], undefined, /EEXIST/);
  const spec = { slides: [{ title: 'Sample', texts: [{ text: 'A < B', underline: true }], shapes: [{ fill: '#5588AA' }] }] };
  run(['create-deck', '-', 'simple.sld'], JSON.stringify(spec));
  const { document: simple } = unpackSLD(await readFile(join(root, 'simple.sld')));
  assert.equal(simple.slides[0].shapeItems[0].kind, 'roundedRectangle');
  assert.equal(simple.slides[0].items[0].textRuns[0].style.underline, true);
  run(['html', 'simple.sld', 'preview.html']);
  assert.match(await readFile(join(root, 'preview.html'), 'utf8'), /A &lt; B/);
  run(['pack', '-', 'full.sld'], JSON.stringify(simple), /EEXIST/);
  assert.deepEqual(unpackSLD(await readFile(join(root, 'full.sld'))).document, document);
});

test('CLI creates all seven asset kinds and prints the corresponding SDK operation', async context => {
  const { root, run } = await workspace(context);
  const deck = createDeck();
  const [slide] = deck.slides;
  const origin = { x: 0, y: 0, z: 0 };
  const inputs = [
    { kind: 'text', textItem: addText(deck, slide.id, 'Text') },
    { kind: 'shape', shapeItem: addShape(deck, slide.id, 'ellipse') },
    { kind: 'chart', chartData: { title: 'Data', categories: ['Jan', 'Feb'], series: [{ name: 'Count', values: [1, 2] }] } },
    { kind: 'code_component', source: 'function draw() {}' },
    { kind: 'code_animation', markup: '<div>Local</div>' },
    { kind: 'flowing_background', colors: ['#0050AA', '#80DDFF'] },
    {
      kind: 'scene_3d',
      nodes: [{
        id: 'cube', name: 'Cube', primitive: 'box',
        pose: { position: origin, rotation: origin, scale: { x: 1, y: 1, z: 1 } },
        material: { color: '#357AC0' },
      }],
    },
  ];
  for (const input of inputs) {
    const path = input.kind + '.sldasset';
    const spec = { ...input, title: input.kind, author: 'CLI' };
    run(['create-asset', '-', path], JSON.stringify(spec));
    const { asset } = unpackAsset(await readFile(join(root, path)));
    assert.equal(asset.kind, input.kind);
    assert.equal(asset.author, 'CLI');
    const frame = input.kind === 'flowing_background' ? {} : { x: 100, y: 200, width: 500, height: 400 };
    const operation = JSON.parse(run(['to-op', path, slide.id, ...Object.values(frame).map(String)]));
    assert.deepEqual(operation, toNativeOperation(asset, { slide: slide.id, ...frame }));
  }
  run(['to-op', 'flowing_background.sldasset', 'first', '0', '0', '420', '240'], undefined, /entire slide/);
  run(['to-op', 'chart.sldasset', 'first', '0', '0', '100', '100'], undefined, /frame|320/);
  run(['to-op', 'text.sldasset', 'first', 'NaN', '0', '420', '240'], undefined, /number|NaN/i);
  run(['create-asset', '-', 'bad.sldasset'], JSON.stringify({ kind: 'text', title: 'Missing' }), /textItem/);
  await assert.rejects(access(join(root, 'bad.sldasset')), { code: 'ENOENT' });
});

test('CLI keeps native chart title and legend positions when repacking an edited worksheet', async context => {
  const { root, run } = await workspace(context);
  const example = await readFile(new URL('../examples/chart-layout.json', import.meta.url), 'utf8');
  run(['create-asset', '-', 'layout.sldasset'], example);
  run(['unpack-asset', 'layout.sldasset', 'layout.json']);
  const asset = JSON.parse(await readFile(join(root, 'layout.json'), 'utf8'));
  assert.deepEqual(asset.chartData, JSON.parse(example).chartData);
  const proposal = JSON.parse(run(['to-op', 'layout.sldasset', 'first']));
  assert.equal(proposal.data.design.titleOffsetX, -0.125);
  assert.equal(proposal.data.design.titleOffsetY, 0);
  asset.chartData.worksheet.design.legendOffsetX = 0;
  asset.chartData.worksheet.design.legendOffsetY = null;
  run(['pack-asset', '-', 'edited.sldasset'], JSON.stringify(asset));
  assert.deepEqual(unpackAsset(await readFile(join(root, 'edited.sldasset'))).asset, asset);
  const edited = JSON.parse(run(['to-op', 'edited.sldasset', 'first']));
  assert.equal(edited.data.design.legendOffsetX, 0);
  assert.equal(edited.data.design.legendOffsetY, null);
  asset.chartData.worksheet.design.titleOffsetY = 2;
  run(['pack-asset', '-', 'bad.sldasset'], JSON.stringify(asset), /titleOffsetY/);
  await assert.rejects(access(join(root, 'bad.sldasset')), { code: 'ENOENT' });
});

test('CLI edits a worksheet into a new package, rejects invalid batches and never overwrites the source', async context => {
  const { root, run } = await workspace(context);
  const example = fileURLToPath(new URL('../examples/chart-layout.json', import.meta.url));
  const changes = fileURLToPath(new URL('../examples/chart-edits.json', import.meta.url));
  run(['create-asset', example, 'before.sldasset']);
  const source = await readFile(join(root, 'before.sldasset'));
  const before = unpackAsset(source).asset;
  run(['edit-chart-cells', 'before.sldasset', changes, 'after.sldasset']);
  const after = unpackAsset(await readFile(join(root, 'after.sldasset'))).asset;
  assert.equal(after.id, before.id);
  assert.deepEqual(after.chartData.worksheet.design, before.chartData.worksheet.design);
  assert.deepEqual(after.chartData.series[0].values, [31, 81, 64, 39]);
  assert.deepEqual(after.chartData.series[1], { name: '北港（复核）', column: 2, values: [24, 65, 0, 33], missing: [2] });
  run(['edit-chart-cells', 'before.sldasset', changes, 'before.sldasset'], undefined, /EEXIST/);
  const invalid = [{ row: 1, column: 1, value: '10' }, { row: 2, column: 1, value: 'bad' }];
  run(['edit-chart-cells', 'before.sldasset', '-', 'invalid.sldasset'], JSON.stringify(invalid), /worksheet/);
  await assert.rejects(access(join(root, 'invalid.sldasset')), { code: 'ENOENT' });
  assert.deepEqual(await readFile(join(root, 'before.sldasset')), source);
});

test('CLI validates, inspects and extracts complete assets without overwrites or implicit source disclosure', async context => {
  const { root, run } = await workspace(context);
  const asset = createCodeAnimationAsset({
    title: 'Status',
    markup: '<h1>Done</h1>',
    editableTextSlots: [{ selector: 'h1', label: 'Title', defaultText: 'Done' }],
    tags: ['offline'],
  });
  const source = JSON.stringify(asset);
  assert.equal(JSON.parse(run(['validate-asset', '-'], source)).id, asset.id);
  run(['pack-asset', '-', 'status.sldasset'], source);
  const original = await readFile(join(root, 'status.sldasset'));
  const info = JSON.parse(run(['inspect-asset', 'status.sldasset']));
  assert.equal(info.id, asset.id);
  assert.equal(info.kind, asset.kind);
  assert.equal(info.bytes, original.length);
  assert.equal(info.assetSHA256, unpackAsset(original).manifest.assetSHA256);
  assert.equal(info.markup, undefined);
  assert.equal(JSON.parse(run(['validate-asset', 'status.sldasset'])).valid, true);
  run(['unpack-asset', 'status.sldasset', 'extracted.json']);
  assert.deepEqual(JSON.parse(await readFile(join(root, 'extracted.json'), 'utf8')), asset);
  assert.deepEqual(JSON.parse(run(['to-op', 'extracted.json', 'first'])), toNativeOperation(asset, { slide: 'first' }));
  run(['pack-asset', 'extracted.json', 'status.sldasset'], undefined, /EEXIST/);
  run(['unpack-asset', 'status.sldasset', 'extracted.json'], undefined, /EEXIST/);
  assert.deepEqual(await readFile(join(root, 'status.sldasset')), original);
  const damaged = Buffer.from(original);
  const offset = damaged.indexOf('Status');
  assert.notEqual(offset, -1);
  damaged[offset] ^= 1;
  await writeFile(join(root, 'corrupt.sldasset'), damaged);
  run(['unpack-asset', 'corrupt.sldasset', 'broken.json'], undefined, /checksum/i);
  await assert.rejects(access(join(root, 'broken.json')), { code: 'ENOENT' });
});

test('CLI rejects oversized JSON and binary files, malformed input, symlinks and non-files before writing', async context => {
  const { root, run } = await workspace(context);
  for (const [command, path, size, output] of [
    ['pack', 'deck.json', 6, 'deck-output.sld'],
    ['pack-asset', 'asset.json', 2, 'asset-output.sldasset'],
    ['unpack', 'large.sld', 8, 'deck-output.json'],
    ['unpack-asset', 'large.sldasset', 4, 'asset-output.json'],
  ]) {
    await writeFile(join(root, path), '');
    await truncate(join(root, path), size * 1024 * 1024 + 1);
    run([command, path, output], undefined, new RegExp(size + ' MiB'));
    await assert.rejects(access(join(root, output)), { code: 'ENOENT' });
  }
  const message = run(['pack', '-', 'bad.sld'], '{"sample": invalid-example}', /Invalid JSON/);
  assert.doesNotMatch(message, /invalid-example/);
  run(['pack', '-', 'bad.sld'], Buffer.from([0xff, 0x00]), /utf-8/i);
  run(['validate', '.'], undefined, /regular/);
  await symlink(join(root, 'deck.json'), join(root, 'alias.json'));
  run(['validate', 'alias.json'], undefined, /regular/);
  run(['init', 'alias.json'], undefined, /EEXIST/);
  await assert.rejects(access(join(root, 'bad.sld')), { code: 'ENOENT' });
});

test('CLI unpack does not turn a valid near-limit deck into oversized formatted JSON', async context => {
  const { root, run } = await workspace(context);
  const limit = 6 * 1024 * 1024;
  const document = {
    slides: Array.from({ length: 48 }, () => {
      const deck = createDeck('Near limit');
      addText(deck, deck.slides[0].id, 'X'.repeat(131072));
      return deck.slides[0];
    }),
  };
  const last = document.slides.at(-1).items[0];
  const excessBytes = Buffer.byteLength(JSON.stringify(document)) - limit;
  last.text = last.text.slice(0, last.text.length - excessBytes);
  await writeFile(join(root, 'large.sld'), packSLD(document));
  run(['unpack', 'large.sld', 'large.json']);
  assert.equal((await stat(join(root, 'large.json'))).size, limit);
  assert.equal(JSON.parse(run(['validate', 'large.json'])).slides, 48);
});
