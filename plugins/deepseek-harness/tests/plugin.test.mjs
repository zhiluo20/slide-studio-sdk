// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import plugin from '../index.mjs';

test('Cordis plugin mounts offline SDK tools and executes create/inspect workflow', async () => {
  const workDir = await mkdtemp(join(tmpdir(), 'dsh-slide-studio-'));
  try {
    const registered = new Map();
    let disposed = false;
    const ctx = {
      tools: {
        register(tool) {
          registered.set(tool.name, tool);
          return () => registered.delete(tool.name);
        },
      },
      on(event, fn) {
        if (event === 'dispose') {
          ctx._dispose = () => {
            disposed = true;
            fn();
          };
        }
      },
    };

    plugin.apply(ctx, { workspaceRoot: workDir, enableLiveBridge: true });
    assert.ok(registered.has('slide_studio_create_deck'));
    assert.ok(registered.has('slide_studio_inspect'));
    assert.ok(registered.has('slide_studio_live_status'));
    assert.ok(registered.has('slide_studio_live_deck_apply'));

    const created = await registered.get('slide_studio_create_deck').execute({
      outputPath: 'demo.sld',
      slides: [{ title: 'DSH Deck', texts: [{ text: 'Hello DeepSeek Harness', x: 120, y: 180, width: 900, height: 120 }] }],
    });
    assert.equal(created.ok, true);
    assert.equal(created.summary.slideCount, 1);

    const inspected = await registered.get('slide_studio_inspect').execute({ path: 'demo.sld' });
    assert.equal(inspected.slideCount, 1);
    assert.equal(inspected.slides[0].title, 'DSH Deck');

    ctx._dispose();
    assert.equal(disposed, true);
    assert.equal(registered.size, 0);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
});

test('Live Bridge tools authenticate via discovery file and forward JSON-RPC to loopback server', async () => {
  const workDir = await mkdtemp(join(tmpdir(), 'dsh-slide-live-'));
  const token = 'test-live-bearer-token-1234567890';
  const calls = [];

  const server = createServer(async (req, res) => {
    assert.equal(req.headers.authorization, `Bearer ${token}`);
    if (req.url === '/health' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, app: 'Slide Studio', documentAttached: true, documentTitle: 'LiveDeck' }));
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    calls.push(body);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      jsonrpc: '2.0',
      id: body.id,
      result: {
        isError: false,
        content: [{ type: 'text', text: JSON.stringify({ status: 'ok', baseRevision: 'rev-1' }) }],
        structuredContent: { status: 'ok', baseRevision: 'rev-1' },
      },
    }));
  });

  await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
  const { port } = server.address();
  const discoveryPath = join(workDir, 'live-mcp.json');
  await writeFile(discoveryPath, JSON.stringify({
    protocol: 'mcp-streamable-http',
    url: `http://127.0.0.1:${port}/mcp`,
    token,
  }));

  try {
    const tools = plugin.createSlideStudioTools({
      workspaceRoot: workDir,
      enableLiveBridge: true,
      liveDiscoveryPath: discoveryPath,
    });
    const byName = new Map(tools.map(t => [t.name, t]));

    const status = await byName.get('slide_studio_live_status').execute({});
    assert.equal(status.connected, true);
    assert.equal(status.documentTitle, 'LiveDeck');

    const reply = await byName.get('slide_studio_live_deck_read').execute({ arguments: { slide_index: 1 } });
    assert.equal(reply.isError, false);
    assert.equal(reply.structuredContent.baseRevision, 'rev-1');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].params.name, 'studio_deck_read');
    assert.deepEqual(calls[0].params.arguments, { slide_index: 1 });
  } finally {
    server.close();
    await rm(workDir, { recursive: true, force: true });
  }
});
