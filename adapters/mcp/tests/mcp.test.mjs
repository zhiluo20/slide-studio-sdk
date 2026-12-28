import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { access, link, mkdir, mkdtemp, readFile, readdir, rm, symlink, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {
  addShape,
  addText,
  createDeck,
  createDemo,
  createShapeAsset,
  getJSONSchemas,
  packSLD,
  toNativeOperation,
  unpackAsset,
  unpackSLD,
} from '@slidestudio/sdk';

const serverPath = fileURLToPath(new URL('../bin/slide-studio-mcp.mjs', import.meta.url));
const { colorJPEG, htmlCredit, chartLayout } = JSON.parse(await readFile(new URL('./fixtures.json', import.meta.url), 'utf8'));

async function connect(context, explicitRoot = false) {
  const parent = await mkdtemp(join(tmpdir(), 'sld-stdio-'));
  const root = join(parent, 'workspace');
  await mkdir(root);
  const client = new Client({ name: 'sdk-offline-test', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: explicitRoot ? [serverPath, '--root', root] : [serverPath],
    cwd: explicitRoot ? parent : root,
    stderr: 'pipe',
  });
  let stderr = '';
  transport.stderr.on('data', chunk => { stderr += chunk; });
  context.after(async () => {
    await client.close();
    await rm(parent, { recursive: true, force: true });
    assert.equal(stderr, '');
  });
  await client.connect(transport);
  async function call(name, input) {
    const response = await client.callTool({ name, arguments: input });
    assert.ok(!response.isError, response.content[0].text);
    assert.deepEqual(response.structuredContent, JSON.parse(response.content[0].text));
    return response.structuredContent;
  }
  async function fails(name, input, pattern = /./) {
    const response = await client.callTool({ name, arguments: input });
    assert.equal(response.isError, true, name);
    assert.equal(response.structuredContent, undefined);
    assert.match(response.content[0].text, pattern);
    assert.ok(response.content[0].text.length <= 2048);
    return response.content[0].text;
  }
  return { client, root, parent, call, fails };
}

function assetCases() {
  const deck = createDeck('Fixtures');
  const [slide] = deck.slides;
  const shapeItem = addShape(deck, slide.id, 'ellipse', { fill: '#4080C0' });
  const textItem = addText(deck, slide.id, '离线编辑', { bold: true });
  const origin = { x: 0, y: 0, z: 0 };
  return {
    text: { textItem },
    shape: { shapeItem },
    chart: { chartData: { title: 'Count', unit: '', categories: ['A', 'B'], series: [{ name: 'Total', values: [1, 3] }] } },
    code_component: {
      source: 'function draw() {}',
      transparentBackground: false,
      parameters: [{ name: 'speed', minimum: 1, maximum: 10, value: 3, label: 'Speed' }],
    },
    code_animation: {
      markup: '<p>Offline</p>',
      editableTextSlots: [{ selector: 'p', label: 'Heading', defaultText: 'Offline' }],
    },
    scene_3d: {
      allowsOrbit: false,
      nodes: [{
        id: 'orb', name: 'Orb', primitive: 'sphere',
        pose: { position: origin, rotation: origin, scale: { x: 1, y: 1, z: 1 } },
        material: { color: '#4455AA', metallic: 0.3, roughness: 0.6 },
      }],
    },
    flowing_background: { meshPreset: 'aurora', animated: false, flowSpeed: 1.5, grain: 0 },
  };
}

test('adapter help lists all seven kinds and rejects invalid arguments and missing roots', async context => {
  const root = await mkdtemp(join(tmpdir(), 'sld-adapter-cli-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  function run(args, failure) {
    const result = spawnSync(process.execPath, [serverPath, ...args], {
      cwd: root, env: {}, encoding: 'utf8', timeout: 15000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, failure ? 1 : 0, args.join(' ') + ': ' + result.stderr);
    if (failure) {
      assert.equal(result.stdout, '');
      assert.match(result.stderr, failure);
      assert.doesNotMatch(result.stderr, /at file:\/\//);
    } else {
      assert.equal(result.stderr, '');
    }
    return result.stdout;
  }
  const help = run(['--help']);
  for (const kind of Object.keys(assetCases())) assert.ok(help.includes(kind));
  assert.match(help, /--root/);
  run(['--bad'], /slide-studio-mcp/);
  run(['--root', 'absent'], /ENOENT/);
  assert.deepEqual(await readdir(root), []);
});

test('stdio returns the installed SDK schemas, including single-target requests', async context => {
  const { client, call, fails } = await connect(context);
  const { tools } = await client.listTools();
  assert.equal(tools.length, 10);
  const schemas = getJSONSchemas();
  assert.deepEqual(await call('sld_get_schemas', {}), schemas);
  assert.deepEqual(await call('sld_get_schemas', { target: 'both' }), schemas);
  for (const [target, entry] of [['document', '@slidestudio/sdk/schema'], ['asset', '@slidestudio/sdk/schema/asset']]) {
    const schema = JSON.parse(await readFile(new URL(import.meta.resolve(entry)), 'utf8'));
    assert.deepEqual(await call('sld_get_schemas', { target }), { [target]: schema });
  }
  await fails('sld_get_schemas', { target: 'unknown' });
});

test('stdio uses the installed animation limits for dense text and regular elements', async context => {
  const { call, fails, root } = await connect(context);
  const grid = count => '<div>' + '<span>字</span>'.repeat(count) + '</div>';
  for (const [title, markup, invalid] of [
    ['dense', grid(2046), grid(2047)],
    ['regular', '<p/>'.repeat(383), '<p/>'.repeat(384)],
  ]) {
    const spec = { kind: 'code_animation', title };
    const path = title + '.sldasset';
    await call('sld_create_asset', { ...spec, markup, outputPath: path });
    const { asset } = await call('sld_unpack_asset', { path });
    assert.equal(asset.markup, markup);
    const outputPath = 'invalid-' + path;
    await fails('sld_create_asset', { ...spec, markup: invalid, outputPath }, /markup/i);
    await assert.rejects(access(join(root, outputPath)), { code: 'ENOENT' });
  }
});

test('stdio creates editable image records without echoing image bytes in summaries', async context => {
  const { root, call, fails } = await connect(context);
  const slides = [{ title: 'Media', images: [{ name: 'local.jpeg', bytes: colorJPEG, width: 640, height: 480 }] }];
  const file = 'media.sld';
  const receipt = await call('sld_create_deck', { slides, outputPath: file });
  assert.equal(receipt.summary.slides[0].imageCount, 1);
  assert.equal(JSON.stringify(receipt).includes(colorJPEG), false);
  assert.deepEqual(await call('sld_inspect', { path: file }), receipt.summary);
  const { document } = unpackSLD(await readFile(join(root, file)));
  assert.equal(document.slides[0].mediaItems[0].assetID, document.mediaAssets[0].id);
  assert.equal(document.slides[0].mediaItems[0].width, 640);
  slides[0].images[0].bytes = 'data:image/jpeg;base64,' + colorJPEG;
  await fails('sld_create_deck', { slides, outputPath: 'bad.sld' }, /base64|image/i);
  await assert.rejects(access(join(root, 'bad.sld')), { code: 'ENOENT' });
});

test('stdio lists and round-trips all seven kinds, metadata and native operation previews', async context => {
  const { client, root, call, fails } = await connect(context);
  const cases = assetCases();
  const { tools } = await client.listTools();
  const create = tools.find(tool => tool.name === 'sld_create_asset');
  assert.deepEqual(create.inputSchema.properties.kind.enum.toSorted(), Object.keys(cases).sort());
  assert.equal(create.annotations.destructiveHint, false);
  assert.ok(tools.every(tool => tool.annotations.openWorldHint === false));
  assert.ok(tools.find(tool => tool.name === 'sld_inspect_asset').annotations.readOnlyHint);
  const metadata = { author: 'SDK', description: '本地测试', license: 'CC0', tags: ['offline'] };
  for (const [kind, fields] of Object.entries(cases)) {
    const path = 'assets/' + kind + '.sldasset';
    const receipt = await call('sld_create_asset', {
      outputPath: path, kind, title: kind, ...fields, ...metadata, slideIdForOp: 'first',
    });
    const bytes = await readFile(join(root, path));
    const { asset, manifest } = unpackAsset(bytes);
    assert.equal(receipt.bytes, bytes.length);
    assert.equal(receipt.id, asset.id);
    assert.equal(asset.kind, kind);
    for (const [name, value] of Object.entries(metadata)) assert.deepEqual(asset[name], value);
    if (kind === 'flowing_background') {
      for (const [name, value] of Object.entries(fields)) assert.deepEqual(asset.gradient[name], value);
    } else {
      for (const [name, value] of Object.entries(fields)) assert.deepEqual(asset[name], value);
    }
    assert.deepEqual(receipt.nativeOperation, toNativeOperation(asset, { slide: 'first' }));
    const report = await call('sld_to_native_operation', { path, slide: 'first', report: true });
    assert.deepEqual(report.operation, receipt.nativeOperation);
    assert.deepEqual(report.omittedFields, receipt.omittedFields);
    for (const field of Object.keys(metadata)) assert.ok(report.omittedFields.includes(field));
    assert.deepEqual(await call('sld_to_native_operation', { path, slide: 'first' }), receipt.nativeOperation);
    assert.deepEqual(await call('sld_to_native_operation', { asset, slide: 'first' }), receipt.nativeOperation);
    const info = await call('sld_inspect_asset', { path });
    assert.equal(info.kind, kind);
    assert.equal(info.assetSHA256, manifest.assetSHA256);
    assert.equal(info.source, undefined);
    assert.equal(info.markup, undefined);
    assert.equal((await call('sld_validate_asset', { asset })).valid, true);
    assert.deepEqual((await call('sld_unpack_asset', { path })).asset, asset);
    const copied = await call('sld_create_asset', { asset, outputPath: 'copies/' + kind + '.sldasset' });
    assert.equal(copied.id, asset.id);
    assert.deepEqual(unpackAsset(await readFile(copied.outputPath)).asset, asset);
  }
  const sample = htmlCredit;
  const spec = { kind: 'code_animation', title: 'Credit', ...sample.input };
  const saved = await call('sld_create_asset', { ...spec, outputPath: 'credit.sldasset', slideIdForOp: 'first' });
  const { asset } = unpackAsset(await readFile(saved.outputPath));
  assert.equal(asset.license, sample.expected.license);
  assert.equal(asset.author, sample.expected.author);
  assert.equal(asset.description, sample.expected.description);
  assert.equal(saved.nativeOperation.markup, sample.expected.markup);
  await fails('sld_validate_asset', { asset: { ...asset, ...sample.input } }, /markup/);
  await fails('sld_create_asset', { ...spec, outputPath: 'pinned.sldasset', preserveCreditPosition: true }, /markup/);
  await assert.rejects(access(join(root, 'pinned.sldasset')), { code: 'ENOENT' });
});

test('stdio preserves zero, null and omitted chart offsets in assets and direct proposals', async context => {
  const { call, fails, root } = await connect(context);
  const spec = structuredClone(chartLayout);
  const design = spec.chartData.worksheet.design;
  design.titleOffsetX = null;
  delete design.legendOffsetX;
  const outputPath = 'layout.sldasset';
  const result = await call('sld_create_asset', { ...spec, outputPath, slideIdForOp: 'page' });
  const { asset } = unpackAsset(await readFile(join(root, outputPath)));
  assert.deepEqual(asset.chartData.worksheet.design, design);
  assert.deepEqual(result.nativeOperation, await call('sld_to_native_operation', { path: outputPath, slide: 'page' }));
  const compiled = result.nativeOperation.data.design;
  assert.equal(compiled.titleOffsetX, null);
  assert.equal(compiled.titleOffsetY, 0);
  assert.equal('legendOffsetX' in compiled, false);
  assert.equal(compiled.legendOffsetY, -0.05);
  design.legendOffsetY = 1.501;
  await fails('sld_create_asset', { ...spec, outputPath: 'invalid.sldasset' });
  assert.deepEqual(await readdir(root), [outputPath]);
});

test('stdio keeps high-level slide formatting, Morph pairs and complete document IDs and layer order', async context => {
  const { root, call, fails } = await connect(context, true);
  const morphID = randomUUID();
  const matchID = randomUUID();
  const style = { typeface: 'inter', bold: true, italic: false, underline: false };
  const textRuns = [{ text: 'One', style }, { text: 'Two', style: { ...style, bold: false } }];
  const transition = { preset: 'morph', direction: 'left', durationMS: 700 };
  const slides = [
    {
      title: 'Opening', notes: 'Note', meshPreset: 'ocean', animatedBackground: true,
      shapes: [{ kind: 'ellipse', matchID }], texts: [{ text: 'OneTwo', textRuns, morphID }],
    },
    { title: 'Next', transition, shapes: [{ matchID }], texts: [{ text: 'Next', morphID }] },
  ];
  const path = 'decks/high.sld';
  const receipt = await call('sld_create_deck', { slides, outputPath: path });
  const summary = await call('sld_inspect', { path });
  assert.deepEqual(summary, receipt.summary);
  assert.equal(summary.slides[0].hasFlowingBackground, true);
  assert.equal(summary.slides[1].transition, 'morph');
  const { document } = await call('sld_unpack_deck', { path });
  const [first, second] = document.slides;
  assert.deepEqual(first.items[0].textRuns, textRuns);
  assert.equal(second.items[0].morphID, morphID);
  assert.equal(second.shapeItems[0].matchID, matchID);
  first.layerOrder = [first.items[0].id, first.shapeItems[0].id];
  const validated = await call('sld_validate_document', { document });
  assert.deepEqual(validated, { valid: true, slides: 2 });
  const packed = await call('sld_create_deck', { document, outputPath: join(root, 'full.sld') });
  assert.deepEqual(unpackSLD(await readFile(packed.outputPath)).document, document);
  await call('sld_unpack_deck', { path: 'full.sld', outputPath: 'full.json' });
  assert.deepEqual(JSON.parse(await readFile(join(root, 'full.json'), 'utf8')), document);
  assert.deepEqual(await call('sld_validate_document', { path: 'full.json' }), validated);
  await fails('sld_create_deck', { slides, outputPath: path }, /EEXIST/);
  await fails('sld_unpack_deck', { path, outputPath: 'full.json' }, /EEXIST/);
  await fails('sld_create_deck', { slides, document, outputPath: 'bad.sld' }, /combination/);
  await fails('sld_create_deck', { slides: [{ title: 'First', transition }], outputPath: 'bad.sld' }, /first slide/);
  await assert.rejects(access(join(root, 'bad.sld')), { code: 'ENOENT' });
  assert.deepEqual(await call('sld_validate_document', { path: 'full.sld' }), validated);
});

test('stdio rejects invalid inputs before writes and preserves rich assets when a native operation would lose data', async context => {
  const { call, fails, root } = await connect(context);
  const deck = createDeck();
  const shapeItem = addShape(deck, deck.slides[0].id, 'roundedRectangle', { cornerRadius: 24 });
  const asset = createShapeAsset({ title: 'Rich', shapeItem });
  const outputPath = 'nested/rich.sldasset';
  await fails('sld_create_asset', { asset, outputPath, slideIdForOp: 'first' }, /cornerRadius|import/i);
  const report = await call('sld_to_native_operation', { asset, slide: 'first', report: true });
  assert.equal(report.blockedField, 'shapeItem.cornerRadius');
  assert.equal(report.operation, null);
  assert.equal(report.requiresImport, true);
  await fails('sld_create_asset', { asset, outputPath, kind: 'text' }, /combination/);
  await fails('sld_create_asset', { kind: 'shape', title: 'Oops', shapeItem, markup: 'No', outputPath });
  await fails('sld_create_asset', { kind: 'code_component', title: 'URL', source: 'https://invalid.example', outputPath });
  await fails('sld_create_asset', { kind: 'code_animation', title: 'Script', markup: '<script></script>', outputPath });
  await fails('sld_validate_asset', { asset: { ...asset, kind: 'other' } });
  await fails('sld_validate_asset', { asset, path: 'unused.json' }, /exactly one/);
  await fails('sld_validate_document', {});
  await fails('sld_create_deck', { outputPath: 'test.sld', slides: [{ title: 'Typo', unknownField: true }] });
  assert.deepEqual(await readdir(root), []);
  const saved = await call('sld_create_asset', { asset, outputPath });
  const original = await readFile(saved.outputPath);
  await fails('sld_create_asset', { asset: { ...asset, title: 'Replacement' }, outputPath }, /EEXIST/);
  assert.deepEqual(await readFile(saved.outputPath), original);
  await call('sld_unpack_asset', { path: outputPath, outputPath: 'copy.json' });
  assert.deepEqual(JSON.parse(await readFile(join(root, 'copy.json'), 'utf8')), asset);
  assert.equal((await call('sld_validate_asset', { path: 'copy.json' })).id, asset.id);
  const repacked = await call('sld_create_asset', { path: 'copy.json', outputPath: 'repacked.sldasset' });
  assert.deepEqual(unpackAsset(await readFile(repacked.outputPath)).asset, asset);
  const corrupt = Buffer.from(original);
  const offset = corrupt.indexOf('Rich');
  assert.notEqual(offset, -1);
  corrupt[offset] ^= 1;
  await writeFile(join(root, 'bad.sldasset'), corrupt);
  await fails('sld_inspect_asset', { path: 'bad.sldasset' }, /checksum/i);
  await fails('sld_unpack_asset', { path: 'bad.sldasset', outputPath: 'bad.json' }, /checksum/i);
  await assert.rejects(access(join(root, 'bad.json')), { code: 'ENOENT' });
});

test('concurrent stdio calls cannot replace the winning output', async context => {
  const { client, root } = await connect(context);
  const outputPath = 'concurrent/new.sld';
  const replies = await Promise.all(['First', 'Second'].map(title => client.callTool({
    name: 'sld_create_deck',
    arguments: { outputPath, slides: [{ title }] },
  })));
  const successful = replies.filter(reply => !reply.isError);
  assert.equal(successful.length, 1);
  assert.match(replies.find(reply => reply.isError).content[0].text, /EEXIST/);
  const { document } = unpackSLD(await readFile(join(root, outputPath)));
  assert.equal(document.slides[0].id, successful[0].structuredContent.summary.slides[0].id);
});

test('stdio restricts file access to allowed workspace paths and rejects link escapes', async context => {
  const { root, parent, fails } = await connect(context, true);
  const outside = join(parent, 'outside.sld');
  const document = createDemo();
  await writeFile(outside, packSLD(document));
  await symlink(parent, join(root, 'escape'), 'dir');
  await symlink(outside, join(root, 'alias.sld'));
  await link(outside, join(root, 'hard.sld'));
  for (const path of [outside, '../outside.sld', 'escape/outside.sld', 'alias.sld', 'hard.sld', 'https://example.invalid/x.sld']) {
    await fails('sld_inspect', { path }, /workspace|regular|links|symlink|local file/i);
  }
  for (const outputPath of ['../written.sld', 'escape/written.sld', '.hidden/written.sld', 'bad.sh', 'alias.sld']) {
    await fails('sld_create_deck', { document, outputPath });
  }
  assert.deepEqual((await readdir(parent)).sort(), ['outside.sld', 'workspace']);
  assert.deepEqual((await readdir(root)).sort(), ['alias.sld', 'escape', 'hard.sld']);
  assert.deepEqual(unpackSLD(await readFile(outside)).document, document);
});

test('stdio bounds files, inline JSON, response size and validation errors without breaking subsequent calls', async context => {
  const { root, call, fails } = await connect(context);
  const oversized = join(root, 'large.sldasset');
  await writeFile(oversized, '');
  await truncate(oversized, 4 * 1024 * 1024 + 1);
  await fails('sld_inspect_asset', { path: 'large.sldasset' }, /4 MiB/);
  await fails('sld_validate_asset', { asset: { title: '文'.repeat(700000) } }, /2 MiB/);
  await fails('sld_validate_asset', { ['extra'.repeat(1000)]: true });
  await writeFile(join(root, 'broken.json'), '{"broken": "not-for-diagnostics"');
  const message = await fails('sld_validate_document', { path: 'broken.json' }, /JSON/);
  assert.doesNotMatch(message, /not-for-diagnostics/);
  const document = {
    slides: Array.from({ length: 20 }, () => {
      const deck = createDeck('Large');
      addText(deck, deck.slides[0].id, 'X'.repeat(120000));
      return deck.slides[0];
    }),
  };
  await writeFile(join(root, 'large.sld'), packSLD(document));
  await fails('sld_unpack_deck', { path: 'large.sld' }, /outputPath/);
  await call('sld_unpack_deck', { path: 'large.sld', outputPath: 'large.json' });
  assert.deepEqual(await call('sld_validate_document', { path: 'large.json' }), { valid: true, slides: 20 });
});
