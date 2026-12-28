import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { getJSONSchemas } from '@slidestudio/sdk';

const entry = fileURLToPath(new URL('./slide-studio-mcp.mjs', import.meta.url));
const root = await mkdtemp(join(tmpdir(), 'slide-studio-stdio-'));
const client = new Client({ name: 'slide-studio-offline-check', version: '0.2.0' });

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
  const { tools } = await client.listTools();
  const names = tools.map(tool => tool.name).sort();
  assert.deepEqual(names, [
    'sld_create_asset', 'sld_create_deck', 'sld_get_schemas', 'sld_inspect', 'sld_inspect_asset',
    'sld_to_native_operation', 'sld_unpack_asset', 'sld_unpack_deck', 'sld_validate_asset', 'sld_validate_document',
  ]);
  const schemas = await call('sld_get_schemas', { target: 'both' });
  assert.deepEqual(schemas, getJSONSchemas());
  const path = 'offline.sld';
  await call('sld_create_deck', { slides: [{ title: 'Offline' }], outputPath: path });
  assert.deepEqual(await call('sld_validate_document', { path }), { valid: true, slides: 1 });
  const { document } = await call('sld_unpack_deck', { path });
  assert.equal(document.slides[0].title, 'Offline');
  console.log(JSON.stringify({ ok: true, tools: names, schemas: Object.keys(schemas), slides: document.slides.length }));
} finally {
  await client.close();
  await rm(root, { recursive: true, force: true });
}
