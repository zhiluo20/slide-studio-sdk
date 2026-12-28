import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { getJSONSchemas } from '../src/index.mjs';

const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const reports = JSON.parse(readFileSync(0, 'utf8'));
assert.equal(reports.length, 1);
const [report] = reports;
assert.equal(report.name, '@slidestudio/sdk');
assert.equal(report.version, manifest.version);
assert.equal(manifest.private, true);
assert.equal(manifest.license, 'Apache-2.0');
assert.deepEqual(manifest.bin, { 'slide-studio-sdk': './bin/slide-studio-sdk.mjs' });
assert.deepEqual(Object.keys(manifest.dependencies).sort(), ['fflate', 'saxes', 'zod']);
assert.deepEqual(Object.keys(manifest.devDependencies), ['typescript']);
assert.deepEqual(lock.packages[''].dependencies, manifest.dependencies);
assert.deepEqual(Object.keys(lock.packages).sort(), [
  '', 'node_modules/fflate', 'node_modules/saxes', 'node_modules/typescript', 'node_modules/xmlchars', 'node_modules/zod',
]);

const expected = ['package.json', ...manifest.files].sort();
assert.deepEqual(report.files.map(file => file.path).sort(), expected);
const forbiddenPath = /(^|\/)(?:\.|adapters?\/|node_modules\/|node-compile-cache\/|tests?\/|__pycache__\/)|(?:\.tmp|\.log|\.tgz|\.swp|~)$|mcp/i;
const privateContent = /\/(?:Users|home)\/[^/ ]+\/|[A-Za-z]:[\\/]+Users[\\/]+|\/(?:private\/)?(?:var\/folders|tmp)\/|file:\/\/\/|node-compile-cache|@modelcontextprotocol|anthropic|slide-studio-mcp|sld_get_schemas/i;
for (const path of expected) {
  assert.doesNotMatch(path, forbiddenPath);
  assert.ok(lstatSync(path).isFile(), path);
  const content = readFileSync(path, 'utf8');
  assert.ok(!privateContent.test(content), 'Unexpected local path or adapter code in ' + path);
}

const cli = manifest.bin['slide-studio-sdk'];
const schemas = getJSONSchemas();
for (const target of ['document', 'asset', 'both']) {
  const output = execFileSync(process.execPath, [cli, 'schema', target], { encoding: 'utf8' });
  const expectedSchema = target === 'both' ? schemas : schemas[target];
  assert.deepEqual(JSON.parse(output), expectedSchema);
  if (target !== 'both') {
    const entry = target === 'document' ? './schema' : './schema/asset';
    assert.deepEqual(JSON.parse(readFileSync(manifest.exports[entry], 'utf8')), expectedSchema);
  }
}
console.log('Verified ' + report.filename + ': ' + expected.length + ' files, core only; CLI and SDK schemas match.');
