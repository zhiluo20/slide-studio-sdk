import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addImage,
  addShape,
  addSlide,
  addText,
  createDeck,
  getSlidePaintOrder,
  inspectSLD,
  packSLD,
  renderHTML,
  resolveFormatVersion,
  setSlidePaintOrder,
  unpackSLD,
  validateDocument,
} from '../src/index.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const jpeg = Buffer.from('/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYyLjI4LjEwMQD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABMAAEBAAAAAAAAAAAAAAAAAAAABwEBAQAAAAAAAAAAAAAAAAAABAUQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAAGAAgDASIAAhEAAxEA/9oADAMBAAIRAxEAPwCegFpr/9k=', 'base64');
const imageLimit = 2 * 1024 * 1024;

function imageDeck() {
  const deck = createDeck('Images');
  addImage(deck, deck.slides[0].id, png, { name: '点.png' });
  return deck;
}

function rejectEdit(deck, edit) {
  const before = structuredClone(deck);
  assert.throws(edit, TypeError);
  assert.deepEqual(deck, before);
}

function renderedOrder(deck) {
  return [...renderHTML(deck).matchAll(/data-id="([^"]+)"/g)].map((match) => match[1]);
}

test('embedded PNG and JPEG use native fields and survive a store-only document round trip', () => {
  const deck = createDeck('Images');
  const [slide] = deck.slides;
  assert.equal(inspectSLD(packSLD(deck)).slides[0].imageCount, 0);
  assert.equal(resolveFormatVersion(deck), 1);
  const padded = Buffer.concat([Buffer.alloc(2), png, Buffer.alloc(3)]);
  const photo = addImage(deck, slide.id, padded.subarray(2, -3), { name: '点.png' });
  padded.fill(0);
  const second = addImage(deck, slide.id, Uint8Array.from(jpeg).buffer, { name: '照片.jpg', x: 0, y: 0 });
  assert.deepEqual(photo, {
    id: photo.id, matchID: photo.matchID, assetID: deck.mediaAssets[0].id,
    x: 120, y: 120, width: 720, height: 405,
  });
  assert.deepEqual(deck.mediaAssets, [
    { id: photo.assetID, name: '点.png', kind: 'png', bytes: png.toString('base64') },
    { id: second.assetID, name: '照片.jpg', kind: 'jpeg', bytes: jpeg.toString('base64') },
  ]);
  assert.deepEqual(slide.mediaItems, [photo, second]);
  const archive = packSLD(deck);
  assert.equal(inspectSLD(archive).slides[0].imageCount, 2);
  assert.equal(unpackSLD(archive).manifest.formatVersion, 2);
  assert.deepEqual(unpackSLD(archive).document, deck);
  const preview = renderHTML(deck);
  assert.ok(preview.includes('src="data:image/png;base64,' + png.toString('base64') + '"'));
  assert.ok(preview.includes('src="data:image/jpeg;base64,' + jpeg.toString('base64') + '"'));
});

test('matching name and bytes reuse a resource without sharing instances, including across pages', () => {
  const deck = imageDeck();
  const [slide] = deck.slides;
  const [first] = slide.mediaItems;
  const page = addSlide(deck, 'Again');
  const reused = addImage(deck, page.id, png, { name: '点.png', matchID: first.matchID });
  assert.notEqual(first.id, reused.id);
  assert.equal(first.assetID, reused.assetID);
  assert.equal(deck.mediaAssets.length, 1);
  const alternative = addImage(deck, page.id, png, { name: 'Alternative' });
  const changed = addImage(deck, page.id, jpeg, { name: '点.png' });
  assert.notEqual(alternative.assetID, first.assetID);
  assert.notEqual(changed.assetID, first.assetID);
  reused.assetID = reused.assetID.toLowerCase();
  assert.deepEqual(inspectSLD(packSLD(deck)).slides.map((entry) => entry.imageCount), [1, 3]);
  assert.equal(renderHTML(deck).split(png.toString('base64')).length - 1, 2);
  assert.deepEqual(unpackSLD(packSLD(deck)).document, deck);
});

test('default and custom image, shape and text orders include every instance exactly once', () => {
  const deck = createDeck();
  const [slide] = deck.slides;
  const shape = addShape(deck, slide.id, 'rectangle');
  const title = addText(deck, slide.id, 'Caption');
  const picture = addImage(deck, slide.id, jpeg, { name: 'Background' });
  assert.deepEqual(getSlidePaintOrder(slide), [picture.id, shape.id, title.id]);
  assert.deepEqual(renderedOrder(deck), [picture.id, shape.id, title.id]);
  assert.ok(!('layerOrder' in slide));
  setSlidePaintOrder(deck, slide.id, [shape.id, picture.id, title.id]);
  const second = addImage(deck, slide.id, png, { name: 'In front' });
  assert.deepEqual(slide.layerOrder, [shape.id, picture.id, title.id, second.id]);
  assert.deepEqual(renderedOrder(deck), slide.layerOrder);
  rejectEdit(deck, () => setSlidePaintOrder(deck, slide.id, [shape.id, title.id, second.id]));
  rejectEdit(deck, () => setSlidePaintOrder(deck, slide.id, [shape.id, title.id, second.id, picture.assetID]));
  setSlidePaintOrder(deck, slide.id, null);
  assert.deepEqual(renderedOrder(deck), [picture.id, second.id, shape.id, title.id]);
  assert.equal(resolveFormatVersion(deck), 6);
});

test('rotation and custom image order require version 5; higher features still win', () => {
  const deck = imageDeck();
  const [slide] = deck.slides;
  const [first] = slide.mediaItems;
  const caption = addText(deck, slide.id, 'Caption');
  assert.equal(resolveFormatVersion(deck), 2);
  setSlidePaintOrder(deck, slide.id, [caption.id, first.id]);
  assert.equal(unpackSLD(packSLD(deck)).manifest.formatVersion, 5);
  setSlidePaintOrder(deck, slide.id, null);
  assert.equal(resolveFormatVersion(deck), 2);
  addImage(deck, slide.id, jpeg, { name: 'A"<&>.jpg', rotationDegrees: -90, x: 192, y: 108 });
  assert.equal(resolveFormatVersion(deck), 5);
  const preview = renderHTML(deck);
  assert.ok(preview.includes('left:10%;top:10%'));
  assert.ok(preview.includes('object-fit:contain'));
  assert.ok(preview.includes('transform:rotate(-90deg)'));
  assert.ok(preview.includes('alt="A&quot;&lt;&amp;&gt;.jpg"'));
  assert.ok(!preview.includes('A"<&>'));
  addText(deck, slide.id, 'Large', { alignment: 'justify' });
  assert.equal(resolveFormatVersion(deck), 116);
});

test('invalid input, paths, unsafe display names, frames and match collisions are atomic', () => {
  const deck = imageDeck();
  const [slide] = deck.slides;
  const [photo] = slide.mediaItems;
  for (const bytes of ['file.png', 'https://invalid.test', png.toString('base64'), [1, 2], null, Buffer.alloc(0)]) {
    rejectEdit(deck, () => addImage(deck, slide.id, bytes, { name: 'Test' }));
  }
  for (const name of [undefined, '', '.', '..', ' ', ' a', 'file/name', 'file\\name', 'a:b', 'a\n', 'a\t', 'a\u007f',
    'a\u0085', 'a\u2028', 'a\u202e', '汉'.repeat(41)]) {
    rejectEdit(deck, () => addImage(deck, slide.id, jpeg, { name }));
  }
  for (const options of [
    { x: -1 }, { y: NaN }, { width: 23 }, { height: 1080 }, { rotationDegrees: 180 },
    { matchID: 'bad' }, { matchID: photo.matchID.toLowerCase() }, { url: 'forbidden' },
  ]) rejectEdit(deck, () => addImage(deck, slide.id, jpeg, { name: 'Test', ...options }));
  rejectEdit(deck, () => addImage(deck, slide.id, jpeg));
  rejectEdit(deck, () => addImage(deck, slide.id, png, { name: '点.png', matchID: photo.matchID }));
  rejectEdit(deck, () => addText(deck, slide.id, 'Duplicate', { morphID: photo.matchID }));
  rejectEdit(deck, () => addShape(deck, slide.id, 'ellipse', { matchID: photo.matchID }));
  addImage(deck, slide.id, jpeg, { name: '汉'.repeat(40), x: 0, y: 0, width: 1920, height: 1080 });
});

test('validateDocument rejects dangling, unused, duplicate and non-native asset or instance fields', () => {
  const edits = [
    (deck) => { delete deck.mediaAssets; },
    (deck) => { delete deck.slides[0].mediaItems; },
    (deck, asset, item) => { item.assetID = item.id; },
    (deck, asset, item) => { item.id = asset.id.toLowerCase(); },
    (deck, asset, item) => { item.id = deck.slides[0].id.toLowerCase(); },
    (deck, asset, item) => { item.pictureStyle = {}; },
    (deck, asset, item) => { item.x = 1900; },
    (deck, asset, item) => { delete item.matchID; },
    (deck, asset) => { deck.mediaAssets.push({ ...asset, id: asset.id.toLowerCase() }); },
    (deck, asset) => { asset.mediaFile = 'file.png'; },
    (deck, asset) => { asset.kind = 'jpeg'; },
    (deck, asset) => { asset.kind = 'svg'; },
    (deck, asset) => { asset.name = '../file'; },
  ];
  for (const edit of edits) {
    const deck = imageDeck();
    edit(deck, deck.mediaAssets[0], deck.slides[0].mediaItems[0]);
    assert.throws(() => validateDocument(deck), TypeError);
    assert.throws(() => renderHTML(deck), TypeError);
  }
});

test('base64 must use the standard alphabet, exact padding and zero trailing pad bits', () => {
  const original = png.toString('base64');
  for (const bytes of [
    '', original.slice(0, -1), original + '=', original.replace('+', '-'), original.slice(0, -2) + 'J=',
    '    ' + original, 'data:image/png;base64,' + original, '"><script>bad()</script>',
  ]) {
    const deck = imageDeck();
    deck.mediaAssets[0].bytes = bytes;
    assert.throws(() => validateDocument(deck), TypeError);
    assert.throws(() => renderHTML(deck), TypeError);
  }
});

test('rejects bad PNG checksums, invalid dimensions, missing data, APNG and trailing content', () => {
  const deck = createDeck();
  const [slide] = deck.slides;
  const damaged = Buffer.from(png);
  damaged[42] ^= 1;
  const animation = Buffer.from('000000086163544c0000000200000000f38d9370', 'hex');
  const invalid = [
    damaged, png.subarray(0, -1), png.subarray(0, 8), Buffer.concat([png, png]),
    Buffer.concat([png.subarray(0, 33), png.subarray(-12)]),
    Buffer.concat([png.subarray(0, 33), animation, png.subarray(33)]),
  ];
  for (const header of [
    '0000000d4948445200002001000000010804000000338083d5',
    '0000000d494844520000177000000fa10804000000c40e52eb',
    '0000000d49484452000000000000000108040000005ade673c',
  ]) invalid.push(Buffer.concat([png.subarray(0, 8), Buffer.from(header, 'hex'), png.subarray(33)]));
  for (const bytes of invalid) rejectEdit(deck, () => addImage(deck, slide.id, bytes, { name: 'Invalid' }));
});

test('rejects damaged JPEG marker sequences, bad sizes, empty scans and multiple frames', () => {
  const deck = createDeck();
  const [slide] = deck.slides;
  const frame = jpeg.indexOf(Buffer.from([0xff, 0xc0]));
  const scan = jpeg.indexOf(Buffer.from([0xff, 0xda]));
  const invalid = [
    jpeg.subarray(0, -1), jpeg.subarray(0, 2), Buffer.concat([jpeg, jpeg]),
    Buffer.concat([jpeg.subarray(0, scan), jpeg.subarray(-2)]),
    Buffer.concat([jpeg.subarray(0, scan + 14), jpeg.subarray(-2)]),
    Buffer.concat([jpeg.subarray(0, scan), jpeg.subarray(frame)]),
    Buffer.concat([jpeg.subarray(0, 2), Buffer.from('ffe200064d504600', 'hex'), jpeg.subarray(2)]),
  ];
  for (const [width, height] of [[0, 1], [8193, 1], [1, 8193], [6000, 4001]]) {
    const changed = Buffer.from(jpeg);
    changed.writeUInt16BE(height, frame + 5);
    changed.writeUInt16BE(width, frame + 7);
    invalid.push(changed);
  }
  for (const bytes of invalid) rejectEdit(deck, () => addImage(deck, slide.id, bytes, { name: 'Invalid' }));
});

test('2 MiB binary and 6 MiB JSON limits are enforced before committing new images', () => {
  const deck = createDeck();
  const [slide] = deck.slides;
  const chunks = [jpeg.subarray(0, 2)];
  let remaining = imageLimit - jpeg.length;
  while (remaining > 0) {
    const size = Math.min(65536, remaining);
    const comment = Buffer.alloc(size);
    comment.writeUInt16BE(0xfffe);
    comment.writeUInt16BE(size - 2, 2);
    chunks.push(comment);
    remaining -= size;
  }
  const large = Buffer.concat([...chunks, jpeg.subarray(2)]);
  const oversized = Buffer.concat([large, Buffer.alloc(1)]);
  assert.equal(large.length, imageLimit);
  addImage(deck, slide.id, large, { name: 'First' });
  addImage(deck, slide.id, large, { name: 'Second' });
  assert.ok(packSLD(deck).length < 8 * 1024 * 1024);
  rejectEdit(deck, () => addImage(deck, slide.id, oversized, { name: 'Too big' }));
  rejectEdit(deck, () => addImage(deck, slide.id, large, { name: 'Beyond JSON budget' }));
  addImage(deck, slide.id, large, { name: 'First' });
  assert.equal(deck.mediaAssets.length, 2);
  assert.equal(slide.mediaItems.length, 3);
  assert.ok(renderHTML(deck).length < 6 * 1024 * 1024);
});
