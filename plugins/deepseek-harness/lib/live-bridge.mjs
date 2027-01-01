// SPDX-License-Identifier: Apache-2.0
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const DEFAULT_DISCOVERY_PATH = join(
  homedir(),
  'Library',
  'Application Support',
  'Slide Studio',
  'live-mcp.json'
);

export const LIVE_TOOL_SPECS = [
  {
    mcpName: 'sld_live_get_app_state',
    nativeName: 'studio_get_app_state',
    title: 'Get Running Slide Studio App State',
    description: 'Read the pinned open presentation title, documentId, slide summaries, selection, and UI state from the running Slide Studio Mac app.',
    readOnly: true,
    destructive: false,
  },
  {
    mcpName: 'sld_live_deck_read',
    nativeName: 'studio_deck_read',
    title: 'Read Live Slide Studio Deck',
    description: 'Read the pinned open deck structure, documentId, and baseRevision, or inspect a specific slide/object/theme/animation in Slide Studio.',
    readOnly: true,
    destructive: false,
  },
  {
    mcpName: 'sld_live_deck_capabilities',
    nativeName: 'studio_deck_capabilities',
    title: 'Inspect Live Native Authoring Capabilities',
    description: 'List all 80+ native Slide Studio operations, schemas, and asset contracts supported by the running app.',
    readOnly: true,
    destructive: false,
  },
  {
    mcpName: 'sld_live_deck_apply',
    nativeName: 'studio_deck_apply',
    title: 'Apply Atomic Native Edits to Live Deck',
    description: 'Atomically apply native operations (all-or-nothing transaction with ⌘Z Undo) to the pinned Slide Studio deck. Requires documentId and full composite baseRevision (<visual>.<notes>) from sld_live_deck_read; supports idempotencyKey for safe retries.',
    readOnly: false,
    destructive: true,
    requiresDocumentId: true,
    requiresBaseRevision: true,
  },
  {
    mcpName: 'sld_live_manage_slides',
    nativeName: 'studio_manage_slides',
    title: 'Manage Live Slides',
    description: 'Create, select, duplicate, delete, rename, reorder slides, or update speaker notes in the pinned Slide Studio deck. Requires documentId and full composite baseRevision from sld_live_deck_read.',
    readOnly: false,
    destructive: true,
    requiresDocumentId: true,
    requiresBaseRevision: true,
  },
  {
    mcpName: 'sld_live_edit_slide_content',
    nativeName: 'studio_edit_slide_content',
    title: 'Quick Edit Live Slide Content',
    description: 'Add or update text/shapes, set animated Mesh/solid backgrounds, move/resize elements, or select objects in the pinned slide. Requires documentId and full composite baseRevision from sld_live_deck_read.',
    readOnly: false,
    destructive: false,
    requiresDocumentId: true,
    requiresBaseRevision: true,
  },
  {
    mcpName: 'sld_live_run_command',
    nativeName: 'studio_run_command',
    title: 'Trigger Live Slide Studio Command',
    description: 'Trigger safe editor commands such as playCurrent, playFromStart, showLayers, showFormat, fitCanvas, undo, redo, group, ungroup. Requires documentId (and composite baseRevision for deck-mutating commands).',
    readOnly: false,
    destructive: true,
    requiresDocumentId: true,
    requiresBaseRevision: false,
  },
  {
    mcpName: 'sld_live_capture_preview',
    nativeName: 'studio_capture_slide_preview',
    title: 'Capture Live Slide WYSIWYG Preview',
    description: 'Capture a rendered PNG preview (including live WebKit/GLSL code layers) of a slide in the pinned Slide Studio deck.',
    readOnly: true,
    destructive: false,
  },
  {
    mcpName: 'sld_live_creative_search',
    nativeName: 'studio_creative_search',
    title: 'Search Built-in Creative Center Assets',
    description: 'Search Slide Studio Creative Center templates, animated backgrounds, and visual effects.',
    readOnly: true,
    destructive: false,
  },
  {
    mcpName: 'sld_live_creative_apply',
    nativeName: 'studio_creative_apply',
    title: 'Apply Creative Center Asset to Live Slide',
    description: 'Apply a Creative Center template or animated effect directly to the pinned slide. Requires documentId and full composite baseRevision from sld_live_deck_read.',
    readOnly: false,
    destructive: false,
    requiresDocumentId: true,
    requiresBaseRevision: true,
  },
];

const PROTOCOL_VERSION = '2026-07-28';
const CLIENT_INFO = { name: 'slide-studio-live-bridge', version: '0.3.0' };

function encodeMcpName(value) {
  const bytes = Buffer.from(value, 'utf8');
  const printableAscii = [...bytes].every(b => b >= 33 && b <= 126);
  const looksSentinel = value.startsWith('=?base64?') && value.endsWith('?=');
  return printableAscii && !looksSentinel ? value : `=?base64?${bytes.toString('base64')}?=`;
}

function assertLoopbackURL(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid Slide Studio live bridge URL.');
  }
  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol !== 'http:' || !['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)) {
    throw new Error('Slide Studio live bridge only permits local loopback (127.0.0.1 / localhost) endpoints.');
  }
  return parsed.toString();
}

export async function discoverLiveBridge(options = {}) {
  const envUrl = options.url ?? process.env.SLIDE_STUDIO_LIVE_URL;
  const envToken = options.token ?? process.env.SLIDE_STUDIO_LIVE_TOKEN;
  if (envUrl && envToken) {
    return { url: assertLoopbackURL(envUrl), token: String(envToken).trim(), source: 'env' };
  }
  const discoveryPath = options.discoveryPath ?? process.env.SLIDE_STUDIO_LIVE_DISCOVERY ?? DEFAULT_DISCOVERY_PATH;
  let raw;
  try {
    raw = await readFile(discoveryPath, 'utf8');
  } catch {
    return null;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed.url !== 'string' || typeof parsed.token !== 'string' || !parsed.token) {
    return null;
  }
  return {
    url: assertLoopbackURL(parsed.url),
    token: parsed.token,
    pid: parsed.pid ?? null,
    startedAt: parsed.startedAt ?? null,
    source: discoveryPath,
  };
}

export async function callLiveBridge(nativeToolName, args = {}, options = {}) {
  const bridge = await discoverLiveBridge(options);
  if (!bridge) {
    throw new Error(
      'Slide Studio Live MCP Bridge is not active. Open Slide Studio on Mac → 外部工具 (External Tools) → turn on「对外实时 MCP 桥接」.'
    );
  }
  const params = {
    name: nativeToolName,
    arguments: args ?? {},
    _meta: {
      'io.modelcontextprotocol/protocolVersion': PROTOCOL_VERSION,
      'io.modelcontextprotocol/clientInfo': CLIENT_INFO,
      'io.modelcontextprotocol/clientCapabilities': {},
    },
  };
  const response = await fetch(bridge.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${bridge.token}`,
      'MCP-Protocol-Version': PROTOCOL_VERSION,
      'Mcp-Method': 'tools/call',
      'Mcp-Name': encodeMcpName(nativeToolName),
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params,
    }),
    signal: AbortSignal.timeout(options.timeoutMs ?? 60_000),
  });
  if (response.status === 401) {
    throw new Error('Slide Studio Live MCP token was rejected (401). The token may have been rotated.');
  }
  if (!response.ok) {
    throw new Error(`Slide Studio Live MCP returned HTTP ${response.status}.`);
  }
  const envelope = await response.json();
  if (envelope.error) {
    throw new Error(envelope.error.message || 'Slide Studio Live MCP error.');
  }
  if (!envelope.result) {
    throw new Error('Slide Studio Live MCP returned an empty JSON-RPC result.');
  }
  return envelope.result;
}

export async function getLiveBridgeStatus(options = {}) {
  const bridge = await discoverLiveBridge(options);
  if (!bridge) {
    return {
      connected: false,
      message: 'Live MCP Bridge is disabled or Slide Studio is not running. Enable「对外实时 MCP 桥接」in Slide Studio → 外部工具.',
    };
  }
  const healthUrl = new URL('/health', bridge.url).toString();
  try {
    const response = await fetch(healthUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${bridge.token}` },
      signal: AbortSignal.timeout(options.timeoutMs ?? 5_000),
    });
    if (!response.ok) {
      return { connected: false, url: bridge.url, status: response.status };
    }
    const body = await response.json();
    return { connected: true, url: bridge.url, ...body };
  } catch (error) {
    return { connected: false, url: bridge.url, error: error?.message || String(error) };
  }
}
