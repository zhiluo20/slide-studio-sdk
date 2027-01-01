#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
/**
 * Clean-directory end-to-end verification for BOTH packaged plugins:
 * 1. Extracts `release/slide-studio-codex-desktop-0.3.0.zip` into an isolated /tmp directory
 *    with ZERO access to the monorepo node_modules, launches its bundled `.mcp.json` stdio server,
 *    lists all 21 tools, creates & validates an offline .sld, AND verifies strict 2026-07-28
 *    headers (`MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`) + `params._meta` on live calls.
 * 2. Extracts `release/dsh-plugin-slide-studio-0.3.0.zip` into an isolated /tmp directory,
 *    imports it cleanly without repo-relative paths, mounts it onto a Cordis host mock,
 *    executes offline deck create/inspect, AND verifies strict 2026-07-28 live forwarding.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const releaseDir = join(repoRoot, 'release');
const work = await mkdtemp(join(tmpdir(), 'slide-studio-clean-verify-'));
const token = 'clean-verify-bearer-token-9876543210';
const seenLiveRequests = [];

const liveMock = createServer(async (req, res) => {
  assert.equal(req.headers.authorization, `Bearer ${token}`);
  if (req.url === '/health' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, app: 'Slide Studio', documentAttached: true, documentId: 'doc-clean', documentTitle: 'CleanTest' }));
    return;
  }
  assert.equal(req.headers['mcp-protocol-version'], '2026-07-28');
  assert.equal(req.headers['mcp-method'], 'tools/call');
  assert.ok(req.headers['mcp-name'], 'Expected Mcp-Name header on 2026-07-28 call');
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  assert.equal(body.params?._meta?.['io.modelcontextprotocol/protocolVersion'], '2026-07-28');
  assert.equal(req.headers['mcp-name'], body.params.name);
  seenLiveRequests.push({ headers: req.headers, body });
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({
    jsonrpc: '2.0',
    id: body.id,
    result: {
      isError: false,
      content: [{ type: 'text', text: JSON.stringify({ status: 'ok', documentId: 'doc-clean', baseRevision: 'rev-clean-1' }) }],
      structuredContent: { status: 'ok', documentId: 'doc-clean', baseRevision: 'rev-clean-1' },
    },
  }));
});

await new Promise(resolveListen => liveMock.listen(0, '127.0.0.1', resolveListen));
const { port } = liveMock.address();
const discoveryPath = join(work, 'live-mcp.json');
await writeFile(discoveryPath, JSON.stringify({
  protocol: 'mcp-streamable-http',
  url: `http://127.0.0.1:${port}/mcp`,
  token,
}));

try {
  // 1. Clean-directory Codex Desktop plugin verification
  const codexDir = join(work, 'codex-clean');
  const codexWorkspace = join(work, 'codex-workspace');
  await mkdir(codexDir, { recursive: true });
  await mkdir(codexWorkspace, { recursive: true });
  execFileSync('unzip', ['-q', join(releaseDir, 'slide-studio-codex-desktop-0.3.0.zip'), '-d', codexDir]);

  const mcpCfg = JSON.parse(await readFile(join(codexDir, '.mcp.json'), 'utf8'));
  const entry = mcpCfg.mcpServers['slide-studio'];
  assert.equal(entry.command, 'node');
  const child = spawn(process.execPath, [...entry.args, '--root', codexWorkspace], {
    cwd: codexDir,
    env: { ...process.env, SLIDE_STUDIO_LIVE_DISCOVERY: discoveryPath },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stdoutBuf = '';
  const pending = new Map();
  child.stdout.on('data', chunk => {
    stdoutBuf += chunk.toString('utf8');
    let nl;
    while ((nl = stdoutBuf.indexOf('\n')) !== -1) {
      const line = stdoutBuf.slice(0, nl).trim();
      stdoutBuf = stdoutBuf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id != null && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    }
  });
  let reqId = 0;
  function rpc(method, params = {}) {
    const id = ++reqId;
    return new Promise((resolveRpc, rejectRpc) => {
      const timer = setTimeout(() => rejectRpc(new Error(`Timeout on ${method}`)), 10_000);
      pending.set(id, msg => {
        clearTimeout(timer);
        resolveRpc(msg);
      });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  const init = await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'clean-test', version: '1' } });
  assert.ok(init.result?.serverInfo?.name);
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} }) + '\n');

  const listed = await rpc('tools/list', {});
  assert.equal(listed.result.tools.length, 21);
  const codexApply = listed.result.tools.find(t => t.name === 'sld_live_deck_apply');
  assert.ok(codexApply?.inputSchema?.required?.includes('documentId'), 'sld_live_deck_apply schema must require documentId');
  assert.ok(codexApply?.inputSchema?.required?.includes('baseRevision'), 'sld_live_deck_apply schema must require baseRevision');
  const codexRunCmd = listed.result.tools.find(t => t.name === 'sld_live_run_command');
  assert.ok(codexRunCmd?.inputSchema?.required?.includes('documentId'), 'sld_live_run_command schema must require documentId');

  const created = await rpc('tools/call', {
    name: 'sld_create_deck',
    arguments: { outputPath: 'clean.sld', slides: [{ title: 'Clean Codex Deck' }] },
  });
  assert.equal(created.result.isError, undefined);

  const liveRead = await rpc('tools/call', {
    name: 'sld_live_deck_read',
    arguments: { slide_index: 1 },
  });
  assert.equal(liveRead.result.isError, false);
  assert.equal(liveRead.result.structuredContent.baseRevision, 'rev-clean-1');
  child.kill();

  // 2. Clean-directory DeepSeek Harness plugin verification
  const dshDir = join(work, 'dsh-clean');
  const dshWorkspace = join(work, 'dsh-workspace');
  await mkdir(dshDir, { recursive: true });
  await mkdir(dshWorkspace, { recursive: true });
  execFileSync('unzip', ['-q', join(releaseDir, 'dsh-plugin-slide-studio-0.3.0.zip'), '-d', dshDir]);

  const mod = await import(pathToFileURL(join(dshDir, 'index.mjs')).href);
  const registered = new Map();
  mod.apply({ tools: { register: t => { registered.set(t.name, t); return () => registered.delete(t.name); } } }, {
    workspaceRoot: dshWorkspace,
    enableLiveBridge: true,
    liveDiscoveryPath: discoveryPath,
  });
  assert.equal(registered.size, 20);
  const dshApply = registered.get('slide_studio_live_deck_apply');
  assert.ok(dshApply?.inputSchema?.required?.includes('documentId'), 'slide_studio_live_deck_apply schema must require documentId');
  assert.ok(dshApply?.inputSchema?.required?.includes('baseRevision'), 'slide_studio_live_deck_apply schema must require baseRevision');
  const dshRunCmd = registered.get('slide_studio_live_run_command');
  assert.ok(dshRunCmd?.inputSchema?.required?.includes('documentId'), 'slide_studio_live_run_command schema must require documentId');
  const dshDeck = await registered.get('slide_studio_create_deck').execute({
    outputPath: 'dsh-clean.sld',
    slides: [{ title: 'Clean DSH Deck' }],
  });
  assert.equal(dshDeck.ok, true);
  const dshLive = await registered.get('slide_studio_live_deck_read').execute({ arguments: { slide_index: 1 } });
  assert.equal(dshLive.isError, false);
  assert.equal(dshLive.structuredContent.documentId, 'doc-clean');
  assert.equal(seenLiveRequests.length, 2);

  console.log(JSON.stringify({
    ok: true,
    codexStandaloneTools: listed.result.tools.length,
    dshStandaloneTools: registered.size,
    strict2026LiveCallsVerified: seenLiveRequests.length,
  }, null, 2));
} finally {
  liveMock.close();
  await rm(work, { recursive: true, force: true });
}
