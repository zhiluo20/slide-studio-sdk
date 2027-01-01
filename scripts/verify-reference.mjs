import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Script } from 'node:vm';
import { zipSync } from 'fflate';
import {
  ASSET_SCHEMA_VERSION, SCHEMA_VERSION, addSlide, addText, color, compareAssets, createDeck,
  createTextAsset, nativeOperationReport, packAsset, packSLD, renderHTML, resolveFormatVersion,
  setTextBoxLayout, unpackAsset, unpackSLD,
} from '../src/index.mjs';

const { values } = parseArgs({ options: {
  scratch: { type: 'string' }, cli: { type: 'string' }, 'after-playback': { type: 'string' },
} });
const executable = values.cli ?? process.env.STUDIO_SLD_BIN;
if (!executable || !values.scratch) {
  throw new Error('Usage: node scripts/verify-reference.mjs --cli <studio-sld> --scratch <output-directory> [--after-playback <playback.json>]');
}
const cli = resolve(executable);
const python = process.env.PYTHON ?? 'python3';
const bridge = fileURLToPath(new URL('./verify-reference.py', import.meta.url));
const guide = JSON.parse(readFileSync(new URL('../schemas/asset-v0.3.guide.json', import.meta.url), 'utf8'));
assert.equal(guide.schemaVersion, '0.3');
assert.equal(ASSET_SCHEMA_VERSION, '0.3');
assert.equal(SCHEMA_VERSION, '0.3');
const scratch = resolve(values.scratch);
mkdirSync(scratch, { recursive: true });
const playback = values['after-playback'];
const work = mkdtempSync(join(scratch, playback ? 'after-playback-' : 'verify-reference-'));
const options = {
  cwd: work, timeout: 30000, maxBuffer: 12 * 1024 * 1024,
  env: { PATH: process.env.PATH, TMPDIR: work, HOME: work, CFFIXED_USER_HOME: work, PYTHONDONTWRITEBYTECODE: '1' },
  stdio: ['pipe', 'pipe', 'pipe'],
};
const results = [];
const patterns = { shortDash: [6, 4], longDash: [16, 6], dotted: [2, 4], dashDot: [10, 4, 2, 4] };
const credits = {
  author: 'SDK Test Studio', license: 'Test only', tags: ['interop', '署名'],
  description: 'Synthetic 0.3 exchange fixture',
};
const react = guide.kinds.react_reference.example;
assert.deepEqual(react.reactReference, {
  name: 'AccordionGallery', revision: 'f6ca0448b525380bf8ee724df0dbe368cf3aaaac', variant: 'JS-CSS',
});
assert.equal(react.author, 'David Haz');
assert.equal(react.license, 'MIT + Commons Clause License Condition v1.0');

function write(filename, bytes) {
  const path = join(work, filename);
  writeFileSync(path, bytes, { flag: 'wx', mode: 0o600 });
  return path;
}

function native(...args) {
  return execFileSync(cli, args, options).toString('utf8');
}

function peer(mode, input = Buffer.alloc(0)) {
  return JSON.parse(execFileSync(python, ['-I', '-B', '-S', bridge, mode], { ...options, input }));
}

function check(group, name, test) {
  try {
    const details = test();
    results.push({ group, name, passed: true, ...details });
    console.log('PASS', group, name);
  } catch (error) {
    const message = (error.stderr?.toString() || error.message).slice(0, 700);
    results.push({ group, name, passed: false, message });
    console.error('FAIL', group, name, message);
    process.exitCode = 1;
  }
}

function decode(input, name) {
  const output = join(work, name + '.json');
  native('decode', input, output);
  return { path: output, document: JSON.parse(readFileSync(output, 'utf8')) };
}

function saveAndReopen(decoded, name) {
  const saved = join(work, name + '.saved.sld');
  native('encode', decoded.path, saved);
  const reopened = decode(saved, name + '.reopened');
  assert.deepEqual(reopened.document, decoded.document);
  return { saved, reopened };
}

function exchangeAsset(bytes) {
  const { manifest, asset } = unpackAsset(bytes);
  const other = peer('asset', bytes);
  assert.equal(manifest.schemaVersion, '0.3');
  assert.deepEqual(other.manifest, manifest);
  assert.deepEqual(other.asset, asset);
  const repacked = Buffer.from(other.archive, 'base64');
  assert.deepEqual(unpackAsset(repacked).asset, asset);
  if (['react_reference', 'vector_drawing'].includes(asset.kind) || asset.textItem?.boxStyle?.borderDash) {
    const projection = nativeOperationReport(asset, { slide: 'page' });
    assert.deepEqual(other.projection, projection);
    assert.equal(projection.requiresImport, true);
    assert.equal(projection.operation, null);
    assert.equal(projection.blockedField, ({react_reference: 'reactReference', vector_drawing: 'vectorPDF'})[asset.kind] ?? 'textItem.boxStyle.borderDash');
  }
  return { asset, repacked };
}

function verifyReturned(original, returned, slide, selection, media = []) {
  const binding = slide.assetBindings[selection];
  assert.equal(binding.sourceID, original.id);
  if (original.kind === 'react_reference') assert.equal(binding.title, original.title);
  for (const field of ['kind', 'author', 'license', 'description', 'tags']) {
    assert.deepEqual(binding[field], original[field], 'Native binding: ' + field);
  }
  const expected = structuredClone(original);
  if (original.kind === 'vector_drawing') {
    const item = slide.mediaItems.find(entry => entry.id === selection);
    const drawing = media.find(entry => entry.id === item.assetID);
    assert.equal(drawing.kind, 'png');
    assert.match(drawing.vectorPDF, /^JVBERi0/);
    // Native import isolates the unsigned PDF page. Re-export must carry that exact page.
    expected.vectorPDF = drawing.vectorPDF;
  }
  if (original.kind === 'text' || original.kind === 'shape') {
    const text = original.kind === 'text';
    const item = expected[text ? 'textItem' : 'shapeItem'];
    const placed = (text ? slide.items : slide.shapeItems).find(entry => entry.id === selection);
    const match = text ? 'morphID' : 'matchID';
    assert.notEqual(selection, item.id);
    assert.match(placed[match], /^[0-9a-f-]{36}$/i);
    assert.notEqual(placed[match], item[match]);
    item.id = selection;
    item[match] = placed[match];
    item.x = (1920 - item.width) / 2;
    item.y = (1080 - item.height) / 2;
    assert.deepEqual(placed, item);
  }
  assert.deepEqual(compareAssets(expected, returned), { changed: [], missing: [], added: [] });
  assert.deepEqual(returned, expected);
  return compareAssets(original, returned);
}

function verifyAfterPlayback(receipt) {
  const root = dirname(dirname(resolve(receipt)));
  const proof = JSON.parse(readFileSync(receipt, 'utf8'));
  const previous = JSON.parse(readFileSync(join(root, 'report.json'), 'utf8'));
  const digest = createHash('sha256').update(readFileSync(join(root, 'reference-178.html'))).digest('hex');
  assert.equal(proof.htmlSHA256, digest);
  assert.deepEqual(proof.pages, [1, 2, 1]);
  assert.deepEqual(proof.errors, []);
  assert.deepEqual(proof.blocked, []);
  assert.deepEqual(proof.dashes, Object.values(patterns).map(lengths => [lengths.join(' '), 'butt', true]));
  assert.ok(proof.count >= 2 && proof.active >= 0 && proof.next === (proof.active + 1) % proof.count);
  assert.equal(previous.summary.sdk, guide.sdkVersion);
  assert.ok(previous.results.every(result => result.passed));
  const groups = Object.fromEntries(['asset', 'portable', 'native'].map(group =>
    [group, previous.results.filter(result => result.group === group).length]));
  assert.deepEqual(groups, { asset: 26, portable: 2, native: 1 });
  const nativeResult = previous.results.find(result => result.name === 'mixed-178');
  assert.equal(nativeResult.component, react.reactReference.name);
  if (nativeResult.htmlSHA256) assert.equal(nativeResult.htmlSHA256, digest);
  const saved = join(root, 'mixed-178.saved.sld');
  const { document } = decode(saved, 'reopened');
  assert.deepEqual(document, JSON.parse(readFileSync(join(root, 'mixed-178.json'), 'utf8')));
  const slide = document.slides[1];
  const selection = slide.mediaItems[0].id;
  const output = join(work, 'after-playback.sldasset');
  native('export-asset', saved, slide.id, selection, output);
  const returned = exchangeAsset(readFileSync(output)).asset;
  const diff = verifyReturned(react, returned, slide, selection);
  const summary = {
    sdk: guide.sdkVersion, groups: { ...groups, offlineWebKit: 1, postPlaybackExport: 1 },
    passed: previous.results.length + 2, total: previous.results.length + 2, playback: proof,
    postPlayback: { sameDecodedDeck: true, reference: returned.reactReference, author: returned.author, license: returned.license, diff },
  };
  write('summary.json', JSON.stringify(summary, null, 2) + '\n');
  console.log(JSON.stringify({ ...summary, work }));
}

if (playback) {
  verifyAfterPlayback(playback);
  process.exit(0);
}

const blank = join(work, 'blank.sld');
native('new', blank, 'Synthetic exchange');
const blankPage = decode(blank, 'blank').document.slides[0];
assert.deepEqual(blankPage.items, []);
const fixtures = Object.entries(guide.kinds).map(([kind, entry]) => ({
  label: kind, asset: kind === 'react_reference' ? entry.example : { ...entry.example, ...credits },
}));
assert.equal(fixtures.length, 9);
for (const borderDash of Object.keys(patterns)) {
  const boxStyle = { alignment: 'center', borderWidth: 2, border: color('#336699'), borderDash };
  const textItem = { ...guide.kinds.text.example.textItem, text: borderDash, boxStyle };
  fixtures.push({ label: borderDash, asset: createTextAsset({ title: borderDash, textItem, ...credits }) });
}

for (const { label, asset } of fixtures) {
  const original = packAsset(asset);
  const exchanged = exchangeAsset(original);
  assert.deepEqual(exchanged.asset, asset);
  for (const [writer, bytes] of [['js', original], ['python', exchanged.repacked]]) {
    const name = writer + '-' + label;
    check('asset', name, () => {
      const file = write(name + '.sldasset', bytes);
      const deck = join(work, name + '.sld');
      const inserted = JSON.parse(native('import-asset', blank, blankPage.id, file, deck));
      assert.equal(inserted.length, asset.kind === 'flowing_background' ? 0 : 1);
      const selection = inserted[0] ?? 'background';
      const { document } = decode(deck, name);
      assert.equal(document.slides.length, 1);
      assert.equal(document.slides[0].id, blankPage.id);
      const output = join(work, name + '.returned.sldasset');
      native('export-asset', deck, blankPage.id, selection, output);
      const returned = exchangeAsset(readFileSync(output)).asset;
      const placement = verifyReturned(asset, returned, document.slides[0], selection, document.mediaAssets);
      return { kind: asset.kind, placement };
    });
  }
}

function buildDocument() {
  const deck = createDeck('JavaScript 0.3');
  const slide = deck.slides[0];
  for (const [index, pattern] of [...Object.keys(patterns), 'solid'].entries()) {
    addText(deck, slide.id, pattern, {
      x: 140, y: 80 + index * 165, width: 750, height: 120, fontSize: 32,
      morphID: randomUUID().toUpperCase(), border: '#336699', borderWidth: 2, alignment: 'center',
      ...(pattern === 'solid' ? {} : { borderDash: pattern }),
    });
  }
  addSlide(deck, 'Gallery');
  return packSLD(deck);
}

function nativeVersionProbe(document, formatVersion) {
  const payload = Buffer.from(JSON.stringify(document));
  const manifest = {
    format: 'studio.slide.document', formatVersion, document: 'document.json',
    documentSHA256: createHash('sha256').update(payload).digest('hex'),
  };
  return Buffer.from(zipSync({ 'manifest.json': Buffer.from(JSON.stringify(manifest)), 'document.json': payload }, { level: 0 }));
}

function requireNativeRejection(path, name) {
  const output = join(work, name + '.rejected.json');
  const result = spawnSync(cli, ['decode', path, output], options);
  assert.ifError(result.error);
  assert.equal(result.status, 1, 'Expected native rejection of ' + name);
  assert.ok(result.stderr.length && !existsSync(output));
}

function verifyPortable(writer, bytes) {
  const { manifest, document } = unpackSLD(bytes);
  assert.equal(manifest.formatVersion, 177);
  assert.equal(resolveFormatVersion(document), 177);
  const other = peer('document', bytes);
  assert.deepEqual(other.manifest, manifest);
  assert.deepEqual(other.document, document);
  const copy = writer === 'js' ? Buffer.from(other.archive, 'base64') : packSLD(other.document);
  assert.deepEqual(unpackSLD(copy).document, document);
  const slide = document.slides[0];
  assert.deepEqual(slide.items.map(item => item.boxStyle.borderDash ?? 'solid'), [...Object.keys(patterns), 'solid']);
  const preview = renderHTML(document);
  const arrays = Array.from(preview.matchAll(/stroke-dasharray="([^"]+)"/g), match => match[1]);
  assert.deepEqual(arrays, Object.values(patterns).map(lengths => lengths.join(' ')));
  const label = writer + '-177';
  const original = write(label + '.sld', bytes);
  const repacked = write(label + '.peer.sld', copy);
  const decoded = decode(original, label);
  assert.deepEqual(decoded.document, document);
  assert.deepEqual(decode(repacked, label + '.peer').document, document);
  const { reopened } = saveAndReopen(decoded, label);
  const fromSwift = peer('reopened', readFileSync(reopened.path));
  assert.deepEqual(fromSwift.document, document);
  const jsReturn = unpackSLD(packSLD(reopened.document));
  const pythonReturn = unpackSLD(Buffer.from(fromSwift.archive, 'base64'));
  for (const returned of [jsReturn, pythonReturn]) {
    assert.equal(returned.manifest.formatVersion, 177);
    assert.deepEqual(returned.document, document);
  }
  const solid = structuredClone(reopened.document);
  for (const item of solid.slides[0].items) {
    setTextBoxLayout(solid, slide.id, item.id, { borderDash: null });
  }
  const solidVersion = unpackSLD(packSLD(solid)).manifest.formatVersion;
  const pythonSolid = unpackSLD(Buffer.from(fromSwift.solidArchive, 'base64'));
  assert.ok(solidVersion < 174);
  assert.equal(pythonSolid.manifest.formatVersion, solidVersion);
  assert.deepEqual(pythonSolid.document, solid);
  const downgraded = nativeVersionProbe(document, 176);
  requireNativeRejection(write(label + '.v176.sld', downgraded), label);
  assert.throws(() => unpackSLD(downgraded), /manifest|formatVersion/);
  assert.equal(peer('reject-native', downgraded).rejectedVersion, true);
  return {
    pages: document.slides.length, patterns: Object.keys(patterns), formatVersion: manifest.formatVersion,
    swiftJSONRepacked: { js: jsReturn.manifest.formatVersion, python: pythonReturn.manifest.formatVersion },
    solidVersion, rejectedV176: ['js', 'python', 'swift'],
  };
}

function verifyPlayer(saved, document, selection) {
  const output = join(work, 'reference-178.html');
  native('html', saved, output);
  const html = readFileSync(output, 'utf8');
  const scene = JSON.parse(html.match(/<script id="studio-scene" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(scene.pages.length, document.slides.length);
  for (const item of document.slides[0].items) {
    const object = scene.pages[0].objects.find(entry => entry.objectID === item.id);
    const pattern = item.boxStyle.borderDash;
    assert.equal(object.textBox.borderWidth, 2);
    assert.equal(object.textBox.borderDash, pattern);
    assert.deepEqual(object.textBorderDashLengths, patterns[pattern], 'Native playback lengths: ' + item.text);
  }
  const object = scene.pages[1].objects.find(entry => entry.objectID === selection);
  const asset = document.mediaAssets.find(entry => entry.id === object.asset);
  const nativeScene = JSON.parse(Buffer.from(asset.bytes, 'base64').toString('utf8'));
  assert.deepEqual(nativeScene.reactSource.identity, react.reactReference);
  assert.equal(nativeScene.transparentBackground, react.transparentBackground);
  const library = nativeScene.source.reactLibrary._0;
  for (const key of ['name', 'revision', 'variant']) assert.equal(library[key], react.reactReference[key]);
  const web = scene.assets[asset.id].webScene;
  assert.equal(web.reactLibrary, true);
  assert.ok(web.document.includes('Content-Security-Policy'));
  assert.ok(web.document.includes('studioRuntime.ready'));
  for (const value of [react.author, react.license, library.origin, library.revision]) {
    assert.ok(library.notice.includes(value));
  }
  for (const field of ['notice', 'program', 'stylesheet']) {
    assert.ok(library[field]?.length && web.document.includes(library[field]), 'Missing player field: ' + field);
  }
  new Script(library.program);
  return {
    html: 'reference-178.html', htmlSHA256: createHash('sha256').update(html).digest('hex'),
    pages: scene.pages.length, component: library.name, reference: nativeScene.reactSource.identity,
    acceptedVersion: 178, rejectedBindingVersion: 177, portableReadersRejected178: ['js', 'python'],
  };
}

for (const writer of ['js', 'python']) {
  check('portable', writer + '-177', () => {
    const bytes = writer === 'js' ? buildDocument() : Buffer.from(peer('build').archive, 'base64');
    return verifyPortable(writer, bytes);
  });
}

check('native', 'mixed-178', () => {
  const source = join(work, 'js-177.peer.sld');
  const portable = unpackSLD(readFileSync(source)).document;
  const slide = portable.slides[1];
  const input = join(work, 'python-react_reference.sldasset');
  const merged = join(work, 'mixed-178.sld');
  const inserted = JSON.parse(native('import-asset', source, slide.id, input, merged));
  assert.equal(inserted.length, 1);
  const decoded = decode(merged, 'mixed-178');
  assert.deepEqual(decoded.document.slides[0], portable.slides[0]);
  const { saved } = saveAndReopen(decoded, 'mixed-178');
  const wrapped = nativeVersionProbe(decoded.document, 178);
  const path = write('native-178.sld', wrapped);
  assert.deepEqual(decode(path, 'native-178').document, decoded.document);
  requireNativeRejection(write('native-177.sld', nativeVersionProbe(decoded.document, 177)), 'native-177');
  assert.throws(() => unpackSLD(wrapped), /manifest|formatVersion/);
  assert.equal(peer('reject-native', wrapped).rejectedVersion, true);
  for (const [name, file] of [['saved', saved], ['native', path]]) {
    const result = join(work, name + '-178.returned.sldasset');
    native('export-asset', file, slide.id, inserted[0], result);
    const returned = exchangeAsset(readFileSync(result)).asset;
    verifyReturned(react, returned, decoded.document.slides[1], inserted[0]);
  }
  return verifyPlayer(saved, decoded.document, inserted[0]);
});

const summary = {
  sdk: guide.sdkVersion, passed: results.filter(result => result.passed).length,
  total: results.length, cli, browserPlayback: 'not tested',
};
write('report.json', JSON.stringify({ summary, results }, null, 2) + '\n');
console.log(JSON.stringify({ ...summary, work }));
