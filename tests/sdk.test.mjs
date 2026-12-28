// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  createDeck,
  addSlide,
  addText,
  addShape,
  setSlideBackground,
  meshGradient,
  validateDocument,
  resolveFormatVersion,
  createDemo,
  packSLD,
  unpackSLD,
  inspectSLD,
  renderHTML,
  color,
  createCodeComponentAsset,
  createCodeAnimationAsset,
  createScene3DAsset,
  createFlowingBackgroundAsset,
  validateAsset,
  packAsset,
  unpackAsset,
  toNativeOperation,
  getJSONSchemas,
} from '../src/index.mjs';

const fresh = () => {
  const doc = createDeck('Test');
  addText(doc, doc.slides[0].id, 'hello');
  return doc;
};
const mutate = (fn) => {
  const d = fresh();
  fn(d);
  assert.throws(() => validateDocument(d), TypeError);
};

// === v0.1 backward-compatibility tests ===

test('create editable slides with unique IDs, notes, and color', () => {
  const d = createDeck('Hello');
  const s = addSlide(d, 'Second', { notes: 'speaker notes', background: '#FFFFFF' });
  const t = addText(d, s.id, 'Test', { color: '#112233', bold: true });
  assert.equal(d.slides.length, 2);
  assert.deepEqual(t.textRuns[0].style.foreground, color('#112233'));
  assert.equal(validateDocument(d), d);
});

test('bad UUID, duplicate IDs, and out-of-canvas text fail', () => {
  mutate((d) => (d.slides[0].id = 'bad'));
  mutate((d) => d.slides.push(structuredClone(d.slides[0])));
  mutate((d) => (d.slides[0].items[0].x = 1900));
});

test('bad text run, non-finite geometry and unknown content fail', () => {
  mutate((d) => (d.slides[0].items[0].width = NaN));
  mutate((d) => (d.slides[0].items[0].textRuns = [{ text: 'different', style: { typeface: 'system', bold: false, italic: false, underline: false } }]));
  mutate((d) => (d.slides[0].items[0].script = 'alert(1)'));
});

test('invalid edits do not mutate the document', () => {
  const d = fresh(), a = JSON.stringify(d);
  assert.throws(() => addText(d, d.slides[0].id, 'x', { x: 2000 }));
  assert.equal(JSON.stringify(d), a);
  assert.throws(() => addSlide(d, '\nBad'));
  assert.equal(JSON.stringify(d), a);
});

test('UUID morph pairing must be distinct within a slide', () => {
  const d = createDemo();
  const item = d.slides[0].items[1];
  d.slides[0].items[0].morphID = item.morphID;
  assert.throws(() => validateDocument(d), /duplicate morph/);
});

test('transition validation and first slide guard', () => {
  mutate((d) => (d.slides[0].incomingTransition = { preset: 'fade', direction: 'left', durationMS: 450 }));
  const d = createDeck('Test');
  assert.throws(() => addSlide(d, 'Invalid', { transition: { preset: 'fade', direction: 'left', durationMS: 1 } }));
  assert.equal(d.slides.length, 1);
});

test('ZIP contains only fixed entries, matching manifest hash and correct version', () => {
  const d = createDemo(), b = packSLD(d);
  const entries = new Map();
  let p = 0;
  while (b.readUInt32LE(p) === 0x04034b50) {
    assert.equal(b.readUInt16LE(p + 8), 0);
    const size = b.readUInt32LE(p + 18), n = b.readUInt16LE(p + 26), ex = b.readUInt16LE(p + 28), start = p + 30 + n + ex;
    entries.set(b.subarray(p + 30, p + 30 + n).toString(), b.subarray(start, start + size));
    p = start + size;
  }
  assert.deepEqual([...entries.keys()], ['manifest.json', 'document.json']);
  const m = JSON.parse(entries.get('manifest.json'));
  assert.equal(m.formatVersion, 28);
  assert.equal(m.documentSHA256, createHash('sha256').update(entries.get('document.json')).digest('hex'));
  assert.deepEqual(JSON.parse(entries.get('document.json')), d);
  assert.deepEqual(packSLD(d), b);
  assert.equal(b.readUInt32LE(p), 0x02014b50);
});

test('HTML treats user text and title as inert content', () => {
  const d = createDeck('"><script>BAD</script>');
  addText(d, d.slides[0].id, '<img src=x onerror=alert(1)>');
  const h = renderHTML(d);
  assert(!h.includes('<img src=x'));
  assert(!h.includes('<script>BAD</script>'));
  assert(h.includes('&lt;img'));
  assert(h.includes('aria-label="&quot;&gt;&lt;script&gt;'));
});

test('UTF-8 byte limit enforced', () => {
  mutate((d) => (d.slides[0].title = '汉'.repeat(200)));
});

test('one slide blank archive can be generated', () => assert(packSLD(createDeck()).length > 100));

// === v0.2 Layer 1 tests: Flowing Mesh Gradients, Shapes, Multi-Run Text, Unpack/Inspect ===

test('flowing mesh gradient background + shapes + multi-run text pack, unpack, inspect & renderHTML', () => {
  const d = createDeck('Flowing Launch');
  const s0 = d.slides[0];
  setSlideBackground(d, s0.id, { meshPreset: 'aurora', animated: true, flowSpeed: 1.4, grain: 0.08 });
  assert.equal(s0.backgroundGradient.kind, 'mesh');
  assert.equal(s0.backgroundGradient.animated, true);
  assert.equal(s0.backgroundGradient.flowSpeed, 1.4);

  const card = addShape(d, s0.id, 'roundedRectangle', {
    x: 120,
    y: 220,
    width: 760,
    height: 440,
    fill: '#0E172A',
    fillOpacity: 0.82,
    stroke: '#38BDF8',
    strokeWidth: 2,
    cornerRadius: 28,
    gradient: meshGradient(['#0F172A', '#1E3A8A'], { kind: 'linear', angle: 135 }),
  });
  assert.equal(card.kind, 'roundedRectangle');
  assert.equal(resolveFormatVersion(d), 85);

  addText(d, s0.id, 'Slide Studio SDK', {
    x: 160,
    y: 260,
    width: 680,
    height: 120,
    fontSize: 64,
    textRuns: [
      { text: 'Slide Studio ', style: { typeface: 'inter', bold: true, italic: false, underline: false, foreground: color('#FFFFFF') } },
      { text: 'SDK', style: { typeface: 'inter', bold: true, italic: false, underline: false, foreground: color('#38BDF8') } },
    ],
  });

  const packed = packSLD(d);
  const unpacked = unpackSLD(packed);
  assert.equal(unpacked.manifest.formatVersion, 85);
  assert.deepEqual(unpacked.document, d);

  const info = inspectSLD(packed);
  assert.equal(info.slideCount, 1);
  assert.equal(info.slides[0].shapeCount, 1);
  assert.equal(info.slides[0].hasFlowingBackground, true);

  const html = renderHTML(d);
  assert(html.includes('animation:sldFlow'));
  assert(html.includes('class="shape"'));
});

test('cornerRadius rejected on non-roundedRectangle shapes', () => {
  const d = createDeck('Shape Guard');
  assert.throws(() => addShape(d, d.slides[0].id, 'ellipse', { cornerRadius: 20 }), TypeError);
});

// === v0.2 Layer 2 tests: AI Structured Asset / Component Contract (.sldasset) ===

test('code_component asset validates parameters, blocks external URLs, round-trips .sldasset & compiles to native op', () => {
  const asset = createCodeComponentAsset({
    title: 'Flowing Starfield',
    language: 'javascript',
    transparentBackground: true,
    source: 'function draw({canvas, width, height, time, parameters}) { const ctx = canvas.getContext("2d"); ctx.clearRect(0,0,width,height); }',
    parameters: [
      { name: 'speed', minimum: 0.1, maximum: 5, value: 1.2, label: '流速' },
      { name: 'density', minimum: 20, maximum: 300, value: 120, label: '星点密度' },
    ],
    tags: ['background', 'stars'],
  });
  const packed = packAsset(asset);
  const { manifest, asset: restored } = unpackAsset(packed);
  assert.equal(manifest.kind, 'code_component');
  assert.deepEqual(restored, asset);

  const op = toNativeOperation(asset, { slide: 'SLIDE-1', x: 0, y: 0, width: 1920, height: 1080 });
  assert.equal(op.op, 'addCodeComponent');
  assert.equal(op.language, 'javascript');
  assert.equal(op.transparentBackground, true);
  assert.equal(op.parameters.length, 2);
  assert.equal(op.parameters[0].name, 'speed');

  // Reserved parameter name must fail
  assert.throws(
    () =>
      createCodeComponentAsset({
        title: 'Bad Param',
        source: 'function draw(){}',
        parameters: [{ name: 'time', minimum: 0, maximum: 1, value: 0.5 }],
      }),
    TypeError
  );

  // External CDN URL must fail offline contract
  assert.throws(
    () =>
      createCodeComponentAsset({
        title: 'Online CDN',
        source: 'import "https://cdn.example.com/three.js"; function draw(){}',
      }),
    TypeError
  );
});

test('code_animation asset enforces static HTML/CSS security & compiles to addCodeAnimation', () => {
  const anim = createCodeAnimationAsset({
    title: 'Aurora Ribbon',
    markup: '<div class="ribbon"><h1>Launch</h1></div>',
    stylesheet: '@keyframes glow { 0%{opacity:.5} 100%{opacity:1} } .ribbon{animation:glow 3s infinite alternate}',
    editableTextSlots: [{ selector: '.ribbon h1', label: '主标题', defaultText: 'Launch' }],
  });
  const op = toNativeOperation(anim, { slide: 'SLIDE-1' });
  assert.equal(op.op, 'addCodeAnimation');
  assert.equal(op.title, 'Aurora Ribbon');

  assert.throws(
    () => createCodeAnimationAsset({ title: 'XSS', markup: '<script>alert(1)</script>' }),
    TypeError
  );
  assert.throws(
    () => createCodeAnimationAsset({ title: 'Bad CSS', markup: '<div>ok</div>', stylesheet: '<style>body{}</style>' }),
    TypeError
  );
});

test('scene_3d and flowing_background assets compile to native addScene3D and setSlideBackground ops', () => {
  const scene = createScene3DAsset({
    title: 'Orbital Core',
    background: '#050814',
    nodes: [
      {
        id: 'core',
        name: 'Core Sphere',
        primitive: 'sphere',
        pose: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1.5, y: 1.5, z: 1.5 } },
        material: { color: '#38BDF8', metallic: 0.6, roughness: 0.2 },
      },
      {
        id: 'ring',
        name: 'Orbital Ring',
        primitive: 'torus',
        pose: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 65, y: 0, z: 0 }, scale: { x: 2.2, y: 2.2, z: 2.2 } },
        material: { color: '#A78BFA', metallic: 0.8, roughness: 0.15 },
      },
    ],
  });
  const sceneOp = toNativeOperation(scene, { slide: 'SLIDE-2', x: 960, y: 140, width: 840, height: 800 });
  assert.equal(sceneOp.op, 'addScene3D');
  assert.equal(sceneOp.nodes.length, 2);

  const bg = createFlowingBackgroundAsset({
    title: 'Ocean Drift',
    gradient: meshGradient('ocean', { animated: true, flowSpeed: 1.2 }),
  });
  const bgOp = toNativeOperation(bg, { slide: 'SLIDE-2' });
  assert.equal(bgOp.op, 'setSlideBackground');
  assert.equal(bgOp.animated, true);
  assert.equal(bgOp.flowSpeed, 1.2);
});

test('getJSONSchemas generates valid JSON Schema 2020-12 from Zod Single Source of Truth', () => {
  const { document, asset } = getJSONSchemas();
  assert.equal(document.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.equal(asset.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert(document.properties.slides);
  assert(Array.isArray(asset.anyOf) || Array.isArray(asset.oneOf));
});
