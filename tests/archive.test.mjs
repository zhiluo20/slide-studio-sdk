import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { unzipSync, zipSync } from 'fflate';
import {
  addShape, createDeck, createCodeAnimationAsset, packAsset, packSLD, unpackAsset, unpackSLD,
} from '../src/index.mjs';

const deck = createDeck('档案交换');
addShape(deck, deck.slides[0].id, 'rectangle');
const animation = createCodeAnimationAsset({ title: 'Title', markup: '<div>Hello</div>' });
const profiles = [
  { archive: packSLD(deck), unpack: unpackSLD, manifest: 'manifest.json', name: 'document', value: deck, limitMiB: 6 },
  { archive: packAsset(animation), unpack: unpackAsset, manifest: 'asset-manifest.json', name: 'asset', value: animation, limitMiB: 2 },
];

function withManifest(profile, changes) {
  const entries = unzipSync(profile.archive);
  const manifest = JSON.parse(new TextDecoder().decode(entries[profile.manifest]));
  entries[profile.manifest] = Buffer.from(JSON.stringify({ ...manifest, ...changes }));
  return zipSync(entries);
}

for (const profile of profiles) {
  const { archive, unpack, manifest, name, value, limitMiB } = profile;
  const payload = name + '.json';
  const digest = name + 'SHA256';
  test(name + ': accepts stored or compressed UTF-8 content, typed arrays and buffers', () => {
    const compressed = zipSync(unzipSync(archive), { level: 6 });
    assert.deepEqual(unpack(archive)[name], value);
    assert.deepEqual(unpack(compressed.buffer.slice(compressed.byteOffset, compressed.byteOffset + compressed.length))[name], value);
    assert.throws(() => unpack('not a binary package'));
  });

  test(name + ': checks the exact exchange members, pointer, payload hash and UTF-8', () => {
    const entries = unzipSync(archive);
    assert.throws(() => unpack(zipSync({ ...entries, 'unexpected.json': Buffer.from('{}') })));
    assert.throws(() => unpack(zipSync({ [manifest]: entries[manifest] })));
    assert.throws(() => unpack(withManifest(profile, { [name]: 'other.json' })));
    assert.throws(() => unpack(withManifest(profile, { [digest]: '0'.repeat(64) })), /checksum/i);
    assert.throws(() => unpack(withManifest(profile, { extra: true })));
    const malformed = Buffer.from([34, 255, 34]);
    const changed = unzipSync(withManifest(profile, { [digest]: createHash('sha256').update(malformed).digest('hex') }));
    changed[payload] = malformed;
    assert.throws(() => unpack(zipSync(changed)), /utf-?8/i);
  });

  test(name + ': rejects a second member of the same name and oversized decompressed members', () => {
    const entries = unzipSync(archive);
    const duplicateName = 'z' + payload.slice(1);
    const duplicate = zipSync({ ...entries, [duplicateName]: entries[payload] });
    const buffer = Buffer.from(duplicate);
    for (const offset of [buffer.indexOf(duplicateName), buffer.lastIndexOf(duplicateName)]) {
      assert.ok(offset > 0);
      buffer.write(payload, offset);
    }
    assert.throws(() => unpack(buffer), /archive/i);
    for (const [member, limit] of [[manifest, 16384], [payload, limitMiB * 1024 * 1024]]) {
      const bytes = Buffer.alloc(limit + 1, 32);
      const oversized = zipSync({ ...entries, [member]: bytes });
      assert.throws(() => unpack(oversized), /archive/i);
    }
    assert.throws(() => unpack(new Uint8Array((limitMiB + 2) * 1024 * 1024 + 1)), /bounded/i);
  });
}

test('document: version must cover all features and be readable by the native reader', () => {
  for (const formatVersion of [0, 1, 2.5, '6', 174]) {
    assert.throws(() => unpackSLD(withManifest(profiles[0], { formatVersion })));
  }
  assert.deepEqual(unpackSLD(withManifest(profiles[0], { formatVersion: 173 })).document, deck);
});

test('asset: rejects unsupported versions and manifest/payload kind confusion', () => {
  assert.throws(() => unpackAsset(withManifest(profiles[1], { schemaVersion: '0.2' })));
  assert.throws(() => unpackAsset(withManifest(profiles[1], { schemaVersion: '0.4' })));
  assert.throws(() => unpackAsset(withManifest(profiles[1], { kind: 'text' })), /kind/);
});
