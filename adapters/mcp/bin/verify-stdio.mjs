import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { getJSONSchemas } from '@slidestudio/sdk';
import adapter from '../package.json' with { type: 'json' };

const entry = fileURLToPath(new URL('./slide-studio-mcp.mjs', import.meta.url));
const root = await mkdtemp(join(tmpdir(), 'slide-studio-stdio-'));
const client = new Client({ name: 'slide-studio-offline-check', version: adapter.version });

async function call(name, input) {
  const result = await client.callTool({ name, arguments: input });
  assert.ok(!result.isError, result.content[0].text);
  assert.deepEqual(result.structuredContent, JSON.parse(result.content[0].text));
  return result.structuredContent;
}

try {
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [entry, '--root', root],
    cwd: root,
  }));
  assert.equal(client.getServerVersion().version, adapter.version);
  const sdk = '@slidestudio/sdk';
  const linked = adapter.bundleDependencies?.includes(sdk) ? adapter.dependencies : adapter.peerDependencies;
  assert.equal(linked?.[sdk], adapter.version);
  const { tools } = await client.listTools();
  const names = tools.map(tool => tool.name).sort();
  assert.deepEqual(names, [
    'sld_create_asset', 'sld_create_deck', 'sld_get_schemas', 'sld_inspect', 'sld_inspect_asset',
    'sld_to_native_operation', 'sld_unpack_asset', 'sld_unpack_deck', 'sld_validate_asset', 'sld_validate_document',
  ]);
  const schemas = await call('sld_get_schemas', { target: 'both' });
  assert.deepEqual(schemas, getJSONSchemas());
  assert.match(schemas.document.$id, /\/document-v0\.3\.schema\.json$/);
  assert.match(schemas.asset.$id, /\/asset-v0\.3\.schema\.json$/);
  const kinds = schemas.asset.oneOf.map(branch => branch.properties.kind.const).sort();
  const create = tools.find(tool => tool.name === 'sld_create_asset');
  assert.deepEqual(kinds, [
    'chart', 'code_animation', 'code_component', 'flowing_background', 'react_reference',
    'scene_3d', 'shape', 'text', 'vector_drawing',
  ]);
  assert.equal(create.inputSchema.properties.vectorPDF.type, 'string');
  assert.deepEqual(create.inputSchema.properties.kind.enum.toSorted(), kinds);
  const path = 'offline.sld';
  await call('sld_create_deck', { slides: [{ title: 'Offline' }], outputPath: path });
  assert.deepEqual(await call('sld_validate_document', { path }), { valid: true, slides: 1 });
  const { document } = await call('sld_unpack_deck', { path });
  assert.equal(document.slides[0].title, 'Offline');
  const assetPath = 'offline.sldasset';
  const reactReference = { name: 'OfflineCards', revision: 'a1'.repeat(20), variant: 'JS-CSS' };
  await call('sld_create_asset', { kind: 'react_reference', title: 'Offline', reactReference, outputPath: assetPath });
  const { asset } = await call('sld_unpack_asset', { path: assetPath });
  assert.equal(asset.schemaVersion, '0.3');
  assert.deepEqual(asset.reactReference, reactReference);
  const report = await call('sld_to_native_operation', { path: assetPath, slide: 'first', report: true });
  assert.equal(report.requiresImport, true);
  assert.equal(report.operation, null);
  console.log(JSON.stringify({
    ok: true, version: adapter.version, tools: names, schemas: Object.keys(schemas), slides: document.slides.length, kinds,
  }));
} finally {
  await client.close();
  await rm(root, { recursive: true, force: true });
}
