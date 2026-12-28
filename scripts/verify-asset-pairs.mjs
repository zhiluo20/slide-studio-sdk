import { readdir, readFile, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { AssetSchema, compareAssets, nativeOperationReport, packAsset, unpackAsset } from '../src/index.mjs';
import { pythonAssetPair } from './python-bridge.mjs';

if (process.argv.length !== 4) {
  throw new Error('Usage: node scripts/verify-asset-pairs.mjs <original-fixtures> <returned-fixtures>');
}
const [, , originals, returned] = process.argv;
const entries = await readdir(returned, { withFileTypes: true });

async function readPackage(path, kind) {
  const info = await lstat(path);
  if (!info.isFile() || info.size > 4 * 1024 * 1024) throw new Error(kind + ': expected a local .sldasset under 4 MiB');
  const bytes = await readFile(path);
  const value = unpackAsset(bytes);
  if (value.asset.kind !== kind) throw new Error(kind + ': unexpected package kind');
  return { ...value, bytes };
}

for (const variant of AssetSchema.options) {
  const kind = variant.shape.kind.value;
  const original = join(originals, kind + '.sldasset');
  const matches = entries.filter(entry => entry.isFile() && (
    entry.name === kind + '.sldasset' || entry.name === 'SDK-' + kind + '.sldasset' ||
    (entry.name.startsWith('SDK-' + kind + '_') && entry.name.endsWith('.sldasset'))
  ));
  if (matches.length !== 1) throw new Error(kind + ': expected exactly one matching returned fixture');
  const result = join(returned, matches[0].name);
  const before = await readPackage(original, kind);
  const after = await readPackage(result, kind);
  const python = await pythonAssetPair(original, result);
  const diff = compareAssets(before.asset, after.asset);
  if (!isDeepStrictEqual(diff, python.diff)) throw new Error(kind + ': inconsistent field differences');
  for (const [index, { asset, manifest }] of [before, after].entries()) {
    const peer = python.packages[index];
    const restored = unpackAsset(Buffer.from(peer.archive, 'base64')).asset;
    if (manifest.assetSHA256 !== peer.digest || !isDeepStrictEqual(asset, restored) ||
        !isDeepStrictEqual(asset, unpackAsset(packAsset(asset)).asset)) {
      throw new Error(kind + ': package digest or re-pack mismatch');
    }
    if (!isDeepStrictEqual(nativeOperationReport(asset, { slide: 'page' }), peer.report)) {
      throw new Error(kind + ': inconsistent native projection report');
    }
  }
  const { blockedField, omittedFields } = python.packages[1].report;
  const identicalBytes = before.bytes.equals(after.bytes);
  console.log(JSON.stringify({ kind, identicalBytes, diff, blockedField, omittedFields }));
}
