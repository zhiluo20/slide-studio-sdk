import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DocumentSchema,
  addShape,
  addSlide,
  addText,
  color,
  createDeck,
  getSlidePaintOrder,
  meshGradient,
  packSLD,
  renderHTML,
  resolveFormatVersion,
  setSlideBackground,
  setSlidePaintOrder,
  setTextBoxLayout,
  unpackSLD,
  validateDocument,
} from '../src/index.mjs';

const plain = { typeface: 'system', bold: false, italic: false, underline: false };
const axis = { fromX: 0.25, fromY: 0.5, toX: 0.75, toY: 0.5 };

function expectVersion(deck, version) {
  assert.equal(resolveFormatVersion(deck), version);
  const restored = unpackSLD(packSLD(deck));
  assert.equal(restored.manifest.formatVersion, version);
  assert.deepEqual(restored.document, deck);
}

function expectRejected(deck, edit) {
  const before = structuredClone(deck);
  assert.throws(edit, TypeError);
  assert.deepEqual(deck, before);
}

function renderedIDs(deck) {
  return [...renderHTML(deck).matchAll(/data-id="([^"]+)"/g)].map((match) => match[1]);
}

test('the v0.1 demo stays editable under the v0.2 document schema', () => {
  const demo = JSON.parse(readFileSync(new URL('../examples/demo.json', import.meta.url), 'utf8'));
  assert.deepEqual(DocumentSchema.parse(demo), demo);
  assert.equal(demo.slides[1].incomingTransition.preset, 'morph');
  expectVersion(demo, 28);
  const [slide] = demo.slides;
  setTextBoxLayout(demo, slide.id, slide.items[0].id, { padding: 18, verticalAlignment: 'top' });
  expectVersion(demo, 110);
});

test('ordinary later-page transitions do not raise the native version, even with a background gradient', () => {
  for (const preset of ['none', 'fade', 'morph', 'push']) {
    const transition = { preset, durationMS: preset === 'none' ? 0 : 500, direction: 'left' };
    const deck = createDeck();
    const page = addSlide(deck, 'Transition', { transition });
    expectVersion(deck, 1);
    setSlideBackground(deck, page.id, { meshPreset: 'aurora', animated: true });
    expectVersion(deck, 1);
    setSlideBackground(deck, page.id, { color: '#123456' });
    expectVersion(deck, 28);
    assert.throws(() => createDeck('First', { transition }), /first slide/);
  }
});

test('text options write complete native boxStyle and preserve rich text through layout edits', () => {
  const deck = createDeck('排版', { notes: '第一页' });
  const [slide] = deck.slides;
  const runs = [
    { text: '标题', style: { ...plain, fontWeight: 610, letterSpacing: -0.05, pointSize: 48 } },
    { text: '\n<&>', style: { ...plain, typeface: 'georgia', italic: true } },
  ];
  const item = addText(deck, slide.id, '标题\n<&>', {
    alignment: 'right',
    padding: { top: 8, right: 16, left: 24 },
    verticalAlignment: 'bottom',
    lineHeight: { unit: 'multiple', value: 1.5 },
    balancedWrap: true,
    background: '#102030',
    border: '#FFFFFF',
    fontSize: 64,
    rotationDegrees: -12,
    textRuns: runs,
  });
  assert.deepEqual(item.boxStyle, {
    alignment: 'right',
    borderWidth: 2,
    background: color('#102030'),
    border: color('#FFFFFF'),
    contentLayout: { verticalAlignment: 'bottom', top: 8, right: 16, bottom: 0, left: 24 },
    lineHeight: { unit: 'multiple', value: 1.5 },
    balancedWrap: true,
  });
  assert.equal(item.padding, undefined);
  assert.equal(item.verticalAlignment, undefined);
  expectVersion(deck, 110);
  const preview = renderHTML(deck);
  for (const snippet of [
    'text-align:right', 'inset:0.416667cqw 0.833333cqw 0cqw 1.25cqw', 'margin-top:auto',
    'line-height:5cqw', 'text-wrap:balance', 'font-size:2.5cqw', 'font-weight:610',
    'letter-spacing:-0.05em', 'font-family:Georgia,serif', 'background-color:rgba(16,32,48,1)',
    'box-shadow:inset', 'transform:rotate(-12deg)', '&lt;&amp;&gt;',
  ]) assert.ok(preview.includes(snippet), snippet);
  assert.ok(!preview.includes('margin-bottom:auto'));
  const edited = setTextBoxLayout(deck, slide.id, item.id, {
    contentLayout: { verticalAlignment: 'top', bottom: 12 },
    lineHeight: { unit: 'points', value: 48 },
    alignment: 'justify',
    borderWidth: 0,
  });
  assert.equal(edited, item);
  assert.deepEqual(item.textRuns, runs);
  assert.deepEqual(item.boxStyle.contentLayout, { verticalAlignment: 'top', top: 8, right: 16, bottom: 12, left: 24 });
  assert.equal(item.boxStyle.border, undefined);
  assert.ok(renderHTML(deck).includes('line-height:2.5cqw'));
  assert.ok(!renderHTML(deck).includes('margin-top:auto'));
  expectVersion(deck, 116);
  runs[0].style.fontWeight = 0;
  assert.equal(item.textRuns[0].style.fontWeight, 610);
});

test('defaults and clearing optional fields avoid unnecessary native versions', () => {
  const deck = createDeck();
  const [slide] = deck.slides;
  const item = addText(deck, slide.id, 'Default', { alignment: 'left', padding: 0, verticalAlignment: 'center' });
  assert.ok(!('boxStyle' in item));
  expectVersion(deck, 1);
  const preview = renderHTML(deck);
  assert.match(preview, /margin-top:auto;margin-bottom:auto/);
  setTextBoxLayout(deck, slide.id, item.id, { padding: 12, background: '#123456', border: '#ABCDEF' });
  assert.deepEqual(item.boxStyle.contentLayout, { verticalAlignment: 'center', top: 12, right: 12, bottom: 12, left: 12 });
  setTextBoxLayout(deck, slide.id, item.id, { contentLayout: null, balancedWrap: true });
  expectVersion(deck, 105);
  setTextBoxLayout(deck, slide.id, item.id, { balancedWrap: false, lineHeight: { unit: 'points', value: 720 } });
  expectVersion(deck, 101);
  setTextBoxLayout(deck, slide.id, item.id, { lineHeight: null, background: null, border: null });
  assert.ok(!('boxStyle' in item));
  expectVersion(deck, 1);
});

test('only native keys and complete non-optional Swift values are accepted in raw documents', () => {
  const deck = createDeck();
  const [slide] = deck.slides;
  const item = addText(deck, slide.id, 'Raw', { boxStyle: { alignment: 'center', contentLayout: { left: 15 } } });
  assert.equal(item.boxStyle.borderWidth, 0);
  const invalid = [
    { alignment: 'right' },
    { borderWidth: 0 },
    { ...item.boxStyle, padding: 4 },
    { ...item.boxStyle, verticalAlignment: 'bottom' },
    { ...item.boxStyle, contentLayout: { left: 1 } },
    { ...item.boxStyle, lineHeight: { unit: 'points', value: 5.9 } },
    { ...item.boxStyle, typingStyle: { ...plain, pointSize: 241 } },
  ];
  for (const boxStyle of invalid) {
    const document = { slides: [{ ...slide, items: [{ ...item, boxStyle }] }] };
    assert.throws(() => validateDocument(document), TypeError);
  }
  assert.throws(() => validateDocument({ slides: [{ ...slide, paintOrder: [item.id] }] }), TypeError);
});

test('invalid layout and run edits leave the existing objects unchanged', () => {
  const deck = createDeck();
  const [slide] = deck.slides;
  const item = addText(deck, slide.id, 'Keep', { padding: 4 });
  for (const options of [
    { alignment: 'start' }, { verticalAlignment: 'middle' }, { padding: -1 }, { padding: { right: 257 } },
    { contentLayout: { top: Infinity } }, { contentLayout: {} }, { contentLayout: { top: 0 }, padding: 5 },
    { padding: { unknown: 4 } }, { lineHeight: { unit: 'points', value: 721 } }, { borderWidth: 33 },
    { lineHeight: { unit: 'multiple', value: 0.59 } }, { lineHeight: { unit: 'multiple', value: 3.1 } },
    { lineHeight: { unit: 'px', value: 12 } }, { border: '#bad' }, { background: '' }, { balancedWrap: 1 },
  ]) {
    expectRejected(deck, () => addText(deck, slide.id, 'Invalid', options));
    expectRejected(deck, () => setTextBoxLayout(deck, slide.id, item.id, options));
  }
  for (const options of [
    { x: null }, { boxStyle: { alignment: 'center' }, alignment: 'right' },
    { letterSpacing: -0.26 }, { letterSpacing: 1.01 }, { pointSize: 1 }, { fontWeight: 0 },
    { fontWeight: 501.5 }, { fontWeight: 1001 }, { rotationDegrees: 180 }, { color: '' },
    { textRuns: [{ text: 'Invalid', style: plain }], bold: true }, { unsupported: 4 },
  ]) expectRejected(deck, () => addText(deck, slide.id, 'Invalid', options));
  expectRejected(deck, () => setTextBoxLayout(deck, slide.id, slide.id, { alignment: 'center' }));
  expectRejected(deck, () => setTextBoxLayout(deck, slide.id, item.id, {}));
  assert.equal(slide.items[0], item);
});

test('mixed paint order is bottom to top; new objects append and null restores native order', () => {
  const deck = createDeck();
  const [slide] = deck.slides;
  const back = addShape(deck, slide.id, 'ellipse');
  const title = addText(deck, slide.id, 'Title');
  assert.ok(!('layerOrder' in slide));
  const front = addShape(deck, slide.id, 'rectangle');
  assert.deepEqual(slide.layerOrder, [back.id, title.id, front.id]);
  const requested = [front.id, title.id.toLowerCase(), back.id];
  assert.equal(setSlidePaintOrder(deck, slide.id, requested), slide);
  requested.reverse();
  getSlidePaintOrder(slide).pop();
  assert.deepEqual(renderedIDs(deck), [front.id, title.id, back.id]);
  const caption = addText(deck, slide.id, 'Caption');
  const top = addShape(deck, slide.id, 'diamond');
  assert.deepEqual(renderedIDs(deck), [front.id, title.id, back.id, caption.id, top.id]);
  expectVersion(deck, 6);
  setSlidePaintOrder(deck, slide.id, null);
  assert.ok(!('layerOrder' in slide));
  assert.deepEqual(getSlidePaintOrder(slide), [back.id, front.id, top.id, title.id, caption.id]);
  assert.deepEqual(renderedIDs(deck), getSlidePaintOrder(slide));
});

test('text-only ordering uses version 5 and drops back to 1 for the canonical order', () => {
  const deck = createDeck();
  const [slide] = deck.slides;
  const first = addText(deck, slide.id, 'First');
  const second = addText(deck, slide.id, 'Second');
  setSlidePaintOrder(deck, slide.id, [second.id, first.id]);
  expectVersion(deck, 5);
  setSlidePaintOrder(deck, slide.id, [first.id.toLowerCase(), second.id]);
  assert.ok(!('layerOrder' in slide));
  expectVersion(deck, 1);
});

test('layerOrder must be a complete permutation of local instance IDs, not match IDs', () => {
  const deck = createDeck();
  const [slide] = deck.slides;
  const title = addText(deck, slide.id, 'First');
  const shape = addShape(deck, slide.id, 'triangle');
  const other = addSlide(deck, 'Second');
  const foreign = addText(deck, other.id, 'Other');
  for (const order of [
    [], [title.id], [shape.id, title.id, foreign.id], [shape.id, shape.id.toLowerCase()],
    [shape.id, foreign.id], [title.id, shape.matchID], [slide.id, title.id], [title.id, 'bad'],
  ]) {
    expectRejected(deck, () => setSlidePaintOrder(deck, slide.id, order));
    const invalid = { slides: [{ ...slide, layerOrder: order }, other] };
    assert.throws(() => validateDocument(invalid), /layerOrder/);
    assert.throws(() => renderHTML(invalid), TypeError);
  }
  expectRejected(deck, () => addText(deck, slide.id, 'Wrong', { morphID: shape.matchID }));
  expectRejected(deck, () => addShape(deck, slide.id, 'triangle', { matchID: title.id }));
});

test('minimum text versions reflect native font, run, alignment and spacing gates', () => {
  const fixtures = [
    [{ fontSize: 10 }, 1], [{ rotationDegrees: -180 }, 5], [{ typeface: 'serif' }, 7],
    [{ typeface: 'monospaced' }, 7], [{ typeface: 'inter' }, 28], [{ alignment: 'center' }, 28],
    [{ letterSpacing: 0 }, 97], [{ lineHeight: { unit: 'multiple', value: 0.6 } }, 101],
    [{ fontWeight: 1 }, 103], [{ balancedWrap: true }, 105], [{ padding: 256 }, 110],
    [{ typeface: 'arial' }, 115], [{ alignment: 'justify' }, 116], [{ fontSize: 9.99 }, 117],
    [{ boxStyle: { typingStyle: { ...plain, typeface: 'arial' } } }, 115],
    [{ boxStyle: { typingStyle: { ...plain, pointSize: 2 } } }, 117],
    [{ textRuns: [{ text: 'Test', style: { ...plain, pointSize: 8 } }] }, 117],
  ];
  for (const [options, version] of fixtures) {
    const deck = createDeck();
    addText(deck, deck.slides[0].id, 'Test', options);
    expectVersion(deck, version);
  }
});

test('textRuns accepts 2048 native runs and rejects larger arrays before insertion', () => {
  const deck = createDeck();
  const [slide] = deck.slides;
  const runs = Array.from({ length: 2048 }, (_, index) => ({ text: '字', style: { ...plain, bold: index % 2 === 0 } }));
  addText(deck, slide.id, '字'.repeat(runs.length), { textRuns: runs });
  expectVersion(deck, 7);
  runs.push({ text: '字', style: plain });
  expectRejected(deck, () => addText(deck, slide.id, '字'.repeat(runs.length), { textRuns: runs }));
});

test('each serialized text string must contain complete Unicode scalar values', () => {
  const deck = createDeck('📖');
  const [slide] = deck.slides;
  expectRejected(deck, () => addSlide(deck, 'Title', { notes: '\uDC00' }));
  expectRejected(deck, () => addText(deck, slide.id, '\uD83D'));
  const split = [{ text: '\uD83D', style: plain }, { text: '\uDE00', style: plain }];
  expectRejected(deck, () => addText(deck, slide.id, '😀', { textRuns: split }));
  addText(deck, slide.id, '😀', { textRuns: [{ text: '😀', style: plain }] });
  expectVersion(deck, 7);
});

test('gradient version gates apply only to shapes; the highest feature wins across slides', () => {
  const linear = meshGradient(['#000000', '#FFFFFF'], { kind: 'linear', axis });
  const deck = createDeck('Gradient', { backgroundGradient: linear });
  const [slide] = deck.slides;
  expectVersion(deck, 1);
  assert.match(renderHTML(deck), /linear-gradient\(90deg, rgba\(0,0,0,1\) 25%, rgba\(255,255,255,1\) 75%\)/);
  const next = addSlide(deck, 'Shapes', { notes: 'Test' });
  expectVersion(deck, 2);
  addShape(deck, next.id, 'rectangle');
  expectVersion(deck, 6);
  addShape(deck, next.id, 'roundedRectangle', { cornerRadius: 0 });
  expectVersion(deck, 75);
  const radial = meshGradient('forest', { kind: 'radial', centerX: 0.3, centerY: 0.4, radiusX: 0.7, radiusY: 0.8 });
  addShape(deck, next.id, 'ellipse', { gradient: radial });
  assert.match(renderHTML(deck), /radial-gradient\(ellipse 70% 80% at 30% 40%/);
  expectVersion(deck, 85);
  addShape(deck, next.id, 'arrow', { gradient: linear });
  expectVersion(deck, 87);
  addText(deck, slide.id, 'Small', { fontSize: 9 });
  expectVersion(deck, 117);
});

test('background edits switch fill type, inherit flow settings and never alias caller data', () => {
  const deck = createDeck('Background', { background: '#123456' });
  const [slide] = deck.slides;
  expectVersion(deck, 28);
  setSlideBackground(deck, slide.id, { animated: true, grain: 0.2 });
  assert.equal(slide.backgroundColor, undefined);
  assert.deepEqual(slide.backgroundGradient.stops[0].color, color('#123456'));
  assert.equal(slide.backgroundGradient.flowSpeed, 1);
  setSlideBackground(deck, slide.id, { meshPreset: 'forest', angle: 135 });
  assert.equal(slide.backgroundGradient.animated, true);
  assert.equal(slide.backgroundGradient.grain, 0.2);
  assert.equal(slide.backgroundGradient.angle, 135);
  setSlideBackground(deck, slide.id, { animated: false, flowSpeed: 2 });
  assert.equal(slide.backgroundGradient.animated, undefined);
  assert.equal(slide.backgroundGradient.flowSpeed, 2);
  expectVersion(deck, 1);
  const supplied = meshGradient('sunrise');
  setSlideBackground(deck, slide.id, { gradient: supplied });
  supplied.stops[0].color.red = -1;
  assert.deepEqual(slide.backgroundGradient, meshGradient('sunrise'));
  setSlideBackground(deck, slide.id, { color: '#000000' });
  assert.ok(!('backgroundGradient' in slide));
  expectVersion(deck, 28);
  setSlideBackground(deck, slide.id, { color: null });
  expectVersion(deck, 1);
});

test('invalid gradients, geometry and slide options cannot partially overwrite a valid deck', () => {
  const deck = createDeck('Stable', { background: '#112233' });
  const [slide] = deck.slides;
  const gradient = meshGradient('ocean');
  gradient.stops[1].offset = 0;
  expectRejected(deck, () => addSlide(deck, 'Invalid', { backgroundGradient: gradient }));
  expectRejected(deck, () => addSlide(deck, 'Other', { notes: 1 }));
  expectRejected(deck, () => setSlideBackground(deck, slide.id, { gradient }));
  expectRejected(deck, () => setSlideBackground(deck, slide.id, { grain: 1 }));
  expectRejected(deck, () => setSlideBackground(deck, slide.id, { angle: NaN }));
  expectRejected(deck, () => setSlideBackground(deck, slide.id, { meshPreset: 'bad' }));
  expectRejected(deck, () => setSlideBackground(deck, slide.id, { gradient: null, animated: true }));
  expectRejected(deck, () => setSlideBackground(deck, slide.id, { gradient: meshGradient(), meshPreset: 'amber' }));
  assert.throws(() => meshGradient('forest', { meshPreset: 'aurora' }), TypeError);
  assert.throws(() => meshGradient(['#FFFFFF', '#112233'], { kind: 'linear', meshPreset: 'forest' }), TypeError);
  assert.throws(() => meshGradient('amber', { kind: 'radial', axis }), TypeError);
  assert.throws(() => meshGradient('amber', { kind: 'linear', axis: { ...axis, toX: axis.fromX } }), TypeError);
  for (const options of [
    { gradient }, { gradient: null }, { strokeOpacity: 2 }, { fillOpacity: NaN }, { matchID: null },
    { rotationDegrees: 180 }, { rotationDegrees: -181 }, { cornerRadius: 1 }, { width: 1920 },
  ]) expectRejected(deck, () => addShape(deck, slide.id, 'rectangle', options));
  const shape = addShape(deck, slide.id, 'rectangle', { fill: color('#112233'), fillOpacity: 0, strokeOpacity: 0.5 });
  assert.equal(shape.style.fill.opacity, 0);
  assert.equal(shape.style.stroke.opacity, 0.5);
});
