// SPDX-License-Identifier: Apache-2.0
import { lstat, realpath } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  AssetSchema,
  createReactReferenceAsset,
  validateDocument,
  packSLD,
  unpackSLD,
  inspectSLD,
  validateAsset,
  packAsset,
  unpackAsset,
  getJSONSchemas,
} from '@slidestudio/sdk';
import {
  buildAsset,
  buildDeck,
  nativeOperation,
} from '@slidestudio/sdk/cli/authoring';
import {
  ASSET_LIMIT,
  DOCUMENT_LIMIT,
  INLINE_LIMIT,
  assetSummary,
  errorText,
  formattedJSON,
  inspectAsset,
  jsonText,
  readArchive,
  readAsset,
  readDocument,
  writeOutput,
} from '@slidestudio/sdk/cli/local-files';
import {
  LIVE_TOOL_SPECS,
  callLiveBridge,
  getLiveBridgeStatus,
} from './lib/live-bridge.mjs';

export const name = 'slide-studio';
export const inject = { optional: ['tools'] };

const assetKinds = AssetSchema.options.map(variant => variant.shape.kind.value);

async function resolveSafeRoot(rawRoot) {
  const root = resolve(rawRoot || process.cwd());
  const canonical = await realpath(root);
  if (dirname(canonical) === canonical || !(await lstat(root)).isDirectory()) {
    throw new Error('Slide Studio workspaceRoot must be an existing non-root directory.');
  }
  return root;
}

function buildAssetSpec(spec) {
  if (spec.kind !== 'react_reference' || spec.id !== undefined || spec.schemaVersion !== undefined) {
    return buildAsset(spec);
  }
  jsonText(spec, ASSET_LIMIT, 'Asset specification');
  return createReactReferenceAsset(spec);
}

/**
 * Builds the declarative tool descriptors for DeepSeek Harness (Cordis) `ctx.tools`.
 */
export function createSlideStudioTools(config = {}) {
  const workspaceRootInput = config.workspaceRoot || process.env.SLIDE_STUDIO_WORKSPACE || process.cwd();
  const enableLiveBridge = config.enableLiveBridge !== false;
  const liveOptions = {
    url: config.liveUrl,
    token: config.liveToken,
    discoveryPath: config.liveDiscoveryPath,
  };

  let verifiedRootPromise = null;
  function getRoot() {
    if (!verifiedRootPromise) {
      verifiedRootPromise = resolveSafeRoot(workspaceRootInput);
    }
    return verifiedRootPromise;
  }

  async function save(outputPath, data, extension, summary) {
    const root = await getRoot();
    const payload = {
      ok: true,
      outputPath: resolve(root, outputPath),
      bytes: Buffer.byteLength(data),
      ...summary,
    };
    jsonText(payload, INLINE_LIMIT, 'Inline response');
    await writeOutput(outputPath, data, extension, root);
    return payload;
  }

  const tools = [
    {
      name: 'slide_studio_get_schemas',
      description: 'Return Slide Studio SDK JSON Schemas for .sld documents and .sldasset packages.',
      parameters: {
        type: 'object',
        properties: {
          target: { type: 'string', enum: ['document', 'asset', 'both'], default: 'both' },
        },
        additionalProperties: false,
      },
      async execute({ target = 'both' } = {}) {
        const schemas = getJSONSchemas();
        return target === 'both' ? schemas : { [target]: schemas[target] };
      },
    },
    {
      name: 'slide_studio_inspect',
      description: 'Verify checksum and inspect an exchange .sld presentation file inside the workspace.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Workspace .sld path' } },
        required: ['path'],
        additionalProperties: false,
      },
      async execute({ path }) {
        const root = await getRoot();
        return inspectSLD(await readArchive(path, '.sld', root));
      },
    },
    {
      name: 'slide_studio_inspect_asset',
      description: 'Verify checksum and inspect a .sldasset package inside the workspace.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Workspace .sldasset path' } },
        required: ['path'],
        additionalProperties: false,
      },
      async execute({ path }) {
        const root = await getRoot();
        return inspectAsset(await readArchive(path, '.sldasset', root));
      },
    },
    {
      name: 'slide_studio_validate_document',
      description: 'Validate a Slide Studio document object or workspace .json/.sld path.',
      parameters: {
        type: 'object',
        properties: {
          document: { type: 'object' },
          path: { type: 'string' },
        },
        additionalProperties: false,
      },
      async execute({ document, path } = {}) {
        if ((document === undefined) === (path === undefined)) {
          throw new Error('Supply exactly one of document or path');
        }
        const root = await getRoot();
        const doc = path !== undefined ? await readDocument(path, root) : validateDocument(document);
        return { valid: true, slides: doc.slides.length };
      },
    },
    {
      name: 'slide_studio_create_deck',
      description: 'Create and pack a portable editable .sld presentation in the workspace.',
      parameters: {
        type: 'object',
        properties: {
          outputPath: { type: 'string', description: 'New workspace .sld file path' },
          slides: { type: 'array', items: { type: 'object' } },
          document: { type: 'object' },
          path: { type: 'string' },
        },
        required: ['outputPath'],
        additionalProperties: false,
      },
      async execute({ outputPath, slides, document, path }) {
        const root = await getRoot();
        const deck = slides
          ? buildDeck(slides)
          : path !== undefined
            ? await readDocument(path, root)
            : validateDocument(document);
        const bytes = packSLD(deck);
        return save(outputPath, bytes, '.sld', { summary: inspectSLD(bytes) });
      },
    },
    {
      name: 'slide_studio_create_asset',
      description: `Create and pack a structured .sldasset package. Supported kinds: ${assetKinds.join(', ')}.`,
      parameters: {
        type: 'object',
        properties: {
          outputPath: { type: 'string', description: 'New workspace .sldasset file path' },
          kind: { type: 'string', enum: assetKinds },
          title: { type: 'string' },
          asset: { type: 'object' },
          path: { type: 'string' },
        },
        required: ['outputPath'],
        additionalProperties: true,
      },
      async execute({ outputPath, asset, path, ...spec }) {
        const root = await getRoot();
        const hasSpec = Object.keys(spec).length > 0;
        const value = hasSpec
          ? buildAssetSpec(spec)
          : path !== undefined
            ? await readAsset(path, root)
            : validateAsset(asset);
        return save(outputPath, packAsset(value), '.sldasset', assetSummary(value));
      },
    },
    {
      name: 'slide_studio_unpack_deck',
      description: 'Unpack an exchange .sld presentation to inline JSON or an outputPath .json file.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string' },
          outputPath: { type: 'string' },
        },
        required: ['path'],
        additionalProperties: false,
      },
      async execute({ path, outputPath }) {
        const root = await getRoot();
        const { document } = unpackSLD(await readArchive(path, '.sld', root));
        if (!outputPath) return { document };
        return save(outputPath, formattedJSON(document, DOCUMENT_LIMIT), '.json', { slides: document.slides.length });
      },
    },
    {
      name: 'slide_studio_unpack_asset',
      description: 'Unpack a .sldasset package to inline JSON or an outputPath .json file.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string' },
          outputPath: { type: 'string' },
        },
        required: ['path'],
        additionalProperties: false,
      },
      async execute({ path, outputPath }) {
        const root = await getRoot();
        const { asset } = unpackAsset(await readArchive(path, '.sldasset', root));
        if (!outputPath) return { asset };
        return save(outputPath, formattedJSON(asset, ASSET_LIMIT), '.json', assetSummary(asset));
      },
    },
    {
      name: 'slide_studio_to_native_operation',
      description: 'Preview one studio_deck_apply native operation for an asset and slide ID.',
      parameters: {
        type: 'object',
        properties: {
          asset: { type: 'object' },
          path: { type: 'string' },
          slide: { type: 'string' },
          report: { type: 'boolean' },
        },
        required: ['slide'],
        additionalProperties: true,
      },
      async execute({ asset, path, report, ...options }) {
        const root = await getRoot();
        const loaded = path !== undefined ? await readAsset(path, root) : validateAsset(asset);
        return nativeOperation(loaded, options, report);
      },
    },
  ];

  if (enableLiveBridge) {
    tools.push({
      name: 'slide_studio_live_status',
      description: 'Check whether Slide Studio Mac has Live MCP Bridge enabled and which deck is attached.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      async execute() {
        return getLiveBridgeStatus(liveOptions);
      },
    });

    for (const spec of LIVE_TOOL_SPECS) {
      const properties = {
        arguments: {
          type: 'object',
          description: 'Native Slide Studio tool arguments object.',
        },
      };
      const required = [];
      if (spec.requiresDocumentId) {
        properties.documentId = {
          type: 'string',
          minLength: 1,
          description: 'Required pinned documentId returned by slide_studio_live_deck_read (or slide_studio_live_status).',
        };
        properties.idempotencyKey = {
          type: 'string',
          minLength: 1,
          maxLength: 128,
          description: 'Optional idempotency key (1-128 chars) for concurrent deduplication and safe retries.',
        };
        required.push('documentId');
      }
      if (spec.requiresBaseRevision) {
        properties.baseRevision = {
          type: 'string',
          minLength: 1,
          description: 'Required full composite baseRevision (<64-hex-visual>.<16-hex-notes>) returned by slide_studio_live_deck_read.',
        };
        required.push('baseRevision');
      } else if (spec.nativeName === 'studio_run_command') {
        properties.baseRevision = {
          type: 'string',
          minLength: 1,
          description: 'Full composite baseRevision (<64-hex-visual>.<16-hex-notes>); required for deck-mutating commands.',
        };
      }
      tools.push({
        name: spec.mcpName.replace(/^sld_/, 'slide_studio_'),
        description: spec.description,
        parameters: {
          type: 'object',
          properties,
          ...(required.length ? { required } : {}),
          additionalProperties: true,
        },
        async execute(input = {}) {
          const { arguments: nestedArgs, ...topLevel } = input ?? {};
          const forwarded = (nestedArgs && typeof nestedArgs === 'object' && !Array.isArray(nestedArgs))
            ? { ...nestedArgs }
            : {};
          for (const [k, v] of Object.entries(topLevel)) {
            if (v === undefined) continue;
            if ((k === 'documentId' || k === 'baseRevision' || k === 'idempotencyKey') &&
                forwarded[k] !== undefined && forwarded[k] !== v) {
              throw new Error(`Conflicting ${k} between top-level input and arguments object.`);
            }
            forwarded[k] = v;
          }
          return callLiveBridge(spec.nativeName, forwarded, liveOptions);
        },
      });
    }
  }

  return tools;
}

/**
 * Cordis plugin entrypoint for DeepSeek Harness (`dsh`).
 */
export function apply(ctx, config = {}) {
  const tools = createSlideStudioTools(config);
  const disposers = [];
  const registry = ctx?.tools;

  if (registry) {
    for (const tool of tools) {
      const wrapped = {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
        inputSchema: tool.parameters,
        execute: async input => {
          try {
            return await tool.execute(input ?? {});
          } catch (err) {
            return { ok: false, error: errorText(err) };
          }
        },
      };
      if (typeof registry.register === 'function') {
        const dispose = registry.register(wrapped);
        if (typeof dispose === 'function') disposers.push(dispose);
      } else if (typeof registry.add === 'function') {
        const dispose = registry.add(wrapped);
        if (typeof dispose === 'function') disposers.push(dispose);
      }
    }
  }

  if (typeof ctx?.on === 'function') {
    ctx.on('dispose', () => {
      for (const dispose of disposers) {
        try { dispose(); } catch { /* ignore */ }
      }
    });
  }
}

export default { name, inject, apply, createSlideStudioTools };
