#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
import { lstat, realpath } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import adapter from '../package.json' with { type: 'json' };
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
  assetFields,
  buildAsset,
  buildDeck,
  nativeOperation,
  operationFields,
  slideSpecs,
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

const assetKinds = AssetSchema.options.map(variant => variant.shape.kind.value);
const instructions = [
  'Use local paths inside the configured workspace. No hidden paths, symlinks, overwrites or network requests.',
  'File limits: .sld 8 MiB, .sldasset 4 MiB, document JSON 6 MiB, asset JSON 2 MiB.',
  'Use outputPath to unpack objects larger than the 2 MiB inline response limit.',
  'Asset kinds: ' + assetKinds.join(', ') + '. Native operations are proposals only.',
  'For react_reference, use .sldasset import. No component source is fetched or executed.',
].join('\n');
const usage = [
  'slide-studio-mcp [--root <existing-directory>]',
  'Local stdio server. Use a dedicated directory of files you intend to share with the client.',
  'The default workspace is the current directory.',
  instructions,
].join('\n');
const args = process.argv.slice(2);
if (args.length === 1 && ['--help', '-h', 'help'].includes(args[0])) {
  console.log(usage);
  process.exit(0);
}
if (args.length && (args.length !== 2 || args[0] !== '--root' || !args[1].trim())) {
  console.error(usage);
  process.exit(1);
}
const root = resolve(args[1] ?? process.cwd());
try {
  const canonical = await realpath(root);
  if (dirname(canonical) === canonical || !(await lstat(root)).isDirectory()) {
    throw new Error('Choose an existing workspace directory, not a symlink or the filesystem root.');
  }
} catch (error) {
  console.error(errorText(error));
  process.exit(1);
}

const server = new McpServer({
  name: 'slide-studio-sdk',
  version: adapter.version,
}, { instructions, maxToolInputElements: 300000 });

const filePath = z.string().min(1).max(4096).describe('Local path inside the server workspace');
const jsonObject = z.record(z.string(), z.unknown());
const documentInput = {
  document: jsonObject.optional().describe('Complete SDK document, including IDs. See sld_get_schemas.'),
  path: filePath.optional().describe('Workspace .json or unencrypted exchange .sld'),
};
const assetInput = {
  asset: jsonObject.optional().describe('Complete SDK asset, including schemaVersion and id. See sld_get_schemas.'),
  path: filePath.optional().describe('Workspace .json or .sldasset'),
};

function registerTool(name, config, handler) {
  const readOnly = !Object.hasOwn(config.inputSchema, 'outputPath');
  server.registerTool(name, {
    ...config,
    inputSchema: z.strictObject(config.inputSchema),
    annotations: { readOnlyHint: readOnly, destructiveHint: false, openWorldHint: false },
  }, async input => {
    try {
      return await handler(input);
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: errorText(error) }] };
    }
  });
}

function result(payload) {
  const text = jsonText(payload, INLINE_LIMIT, 'Inline response (use outputPath when unpacking)');
  return { content: [{ type: 'text', text }], structuredContent: payload };
}

async function save(outputPath, data, extension, summary) {
  const response = result({
    ok: true,
    outputPath: resolve(root, outputPath),
    bytes: Buffer.byteLength(data),
    ...summary,
  });
  await writeOutput(outputPath, data, extension, root);
  return response;
}

async function getDocument({ document, path }) {
  if ((document === undefined) === (path === undefined)) throw new Error('Supply exactly one of document or path');
  if (path !== undefined) return readDocument(path, root);
  jsonText(document, DOCUMENT_LIMIT, 'Document input');
  return validateDocument(document);
}

async function getAsset({ asset, path }) {
  if ((asset === undefined) === (path === undefined)) throw new Error('Supply exactly one of asset or path');
  if (path !== undefined) return readAsset(path, root);
  jsonText(asset, ASSET_LIMIT, 'Asset input');
  return validateAsset(asset);
}

function buildAssetSpec(spec) {
  if (spec.kind !== 'react_reference' || spec.id !== undefined || spec.schemaVersion !== undefined) {
    return buildAsset(spec);
  }
  jsonText(spec, ASSET_LIMIT, 'Asset specification');
  return createReactReferenceAsset(spec);
}

registerTool(
  'sld_get_schemas',
  {
    title: 'Get Slide Studio SDK JSON Schemas',
    description:
      'Return local SDK JSON Schemas for documents and assets. Use the validation tools for runtime checks such as matching IDs and byte limits.',
    inputSchema: {
      target: z.enum(['document', 'asset', 'both']).default('both'),
    },
  },
  async ({ target }) => {
    const schemas = getJSONSchemas();
    const payload = target === 'both' ? schemas : { [target]: schemas[target] };
    return result(payload);
  }
);

registerTool(
  'sld_inspect',
  {
    title: 'Inspect an Exchange .sld File',
    description: 'Verify an exchange .sld checksum and document; return per-slide IDs, titles, object counts, background flags and transition presets.',
    inputSchema: { path: filePath },
  },
  async ({ path }) => result(inspectSLD(await readArchive(path, '.sld', root)))
);

registerTool(
  'sld_inspect_asset',
  {
    title: 'Inspect a .sldasset Package',
    description: 'Verify the checksum and asset, returning metadata and digest without source code or item contents.',
    inputSchema: { path: filePath },
  },
  async ({ path }) => result(inspectAsset(await readArchive(path, '.sldasset', root)))
);

registerTool(
  'sld_validate_document',
  {
    title: 'Validate a Slide Studio Document',
    description: 'Validate exactly one complete document or local path (.json or .sld); return the slide count.',
    inputSchema: documentInput,
  },
  async input => result({ valid: true, slides: (await getDocument(input)).slides.length })
);

registerTool(
  'sld_validate_asset',
  {
    title: 'Validate a Slide Studio Asset',
    description: 'Validate exactly one complete asset or local path (.json or .sldasset); return metadata only.',
    inputSchema: assetInput,
  },
  async input => result({ valid: true, ...assetSummary(await getAsset(input)) })
);

registerTool(
  'sld_create_deck',
  {
    title: 'Create & Pack an Editable .sld Presentation',
    description:
      'Write a new unencrypted .sld in the workspace. Supply exactly one of slides (high-level), document (complete, IDs preserved), or path (.json or .sld). No overwrites.',
    inputSchema: {
      outputPath: filePath.describe('New workspace .sld file'),
      ...documentInput,
      slides: slideSpecs.optional().describe('Slide specs in paint order: inline PNG/JPEG images, shapes, charts ({data, x, y, width, height}), then text. Only slides after the first may have a transition.'),
    },
  },
  async ({ outputPath, slides, document, path }) => {
    if (slides && (document || path)) throw new Error('Use slides, document or path, not a combination');
    const deck = slides ? buildDeck(slides) : await getDocument({ document, path });
    const bytes = packSLD(deck);
    return save(outputPath, bytes, '.sld', { summary: inspectSLD(bytes) });
  }
);

registerTool(
  'sld_create_asset',
  {
    title: 'Create & Pack a Structured .sldasset Package',
    description:
      'Write a new .sldasset from a complete asset, a workspace path, or kind + title and matching fields. ' +
      'Use source, markup, nodes, gradient/meshPreset, textItem, shapeItem, chartData or reactReference. ' +
      'Worksheet design supports clearGlass, frostedGlass, bodyOpacity, barCornerRadius, showXTicks, showYTicks and elementStyles keyed by native IDs. ' +
      'Use worksheet.design.glassFinish for engraved, segmented or shapeOnly glass (one silhouette, no rectangular backing). Null clears the override. Never set it inside elementStyles. ' +
      'For react_reference supply name, revision and variant inside reactReference and omit slideIdForOp. ' +
      'Optional slideIdForOp previews a native operation before writing. Does not apply it or execute code.',
    inputSchema: {
      outputPath: filePath.describe('New workspace .sldasset file'),
      ...assetInput,
      ...assetFields,
      kind: z.enum(assetKinds).optional(),
      slideIdForOp: operationFields.slide.optional(),
    },
  },
  async ({ outputPath, asset, path, slideIdForOp, ...spec }) => {
    const hasSpec = Object.keys(spec).length > 0;
    if (hasSpec && (asset || path)) throw new Error('Supply an asset, a path or high-level fields, not a combination');
    const value = hasSpec ? buildAssetSpec(spec) : await getAsset({ asset, path });
    const summary = assetSummary(value);
    if (slideIdForOp) {
      const report = nativeOperation(value, { slide: slideIdForOp }, true);
      if (report.requiresImport) throw new Error(report.blockedField + ': use .sldasset import instead of one operation');
      summary.nativeOperation = report.operation;
      summary.omittedFields = report.omittedFields;
    }
    return save(outputPath, packAsset(value), '.sldasset', summary);
  }
);

registerTool(
  'sld_unpack_deck',
  {
    title: 'Unpack an Exchange .sld',
    description: 'Verify and return the complete document (2 MiB inline limit). Set outputPath to write a new .json instead.',
    inputSchema: { path: filePath, outputPath: filePath.optional() },
  },
  async ({ path, outputPath }) => {
    const { document } = unpackSLD(await readArchive(path, '.sld', root));
    if (!outputPath) return result({ document });
    return save(outputPath, formattedJSON(document, DOCUMENT_LIMIT), '.json', { slides: document.slides.length });
  }
);

registerTool(
  'sld_unpack_asset',
  {
    title: 'Unpack a Structured Asset',
    description: 'Verify and return the complete asset including authored code (2 MiB inline limit). Set outputPath to write a new .json instead.',
    inputSchema: { path: filePath, outputPath: filePath.optional() },
  },
  async ({ path, outputPath }) => {
    const { asset } = unpackAsset(await readArchive(path, '.sldasset', root));
    if (!outputPath) return result({ asset });
    return save(outputPath, formattedJSON(asset, ASSET_LIMIT), '.json', assetSummary(asset));
  }
);

registerTool(
  'sld_to_native_operation',
  {
    title: 'Preview a Native Asset Operation',
    description: 'Preview one studio_deck_apply operation for an asset or path and a slide UUID or alias. Omit frame coordinates for backgrounds. Use report: true for react_reference or unsupported styles requiring .sldasset import. No execution or writes.',
    inputSchema: {
      ...assetInput, ...operationFields,
      report: z.boolean().optional().describe('Include omitted fields and full-package import requirements.'),
    },
  },
  async ({ asset, path, report, ...options }) => result(nativeOperation(await getAsset({ asset, path }), options, report))
);

class BoundedStdioTransport extends StdioServerTransport {
  send(message) {
    if (message.result?.isError) {
      const text = errorText(message.result.content[0].text);
      return super.send({ ...message, result: { isError: true, content: [{ type: 'text', text }] } });
    }
    return super.send(message);
  }
}

const transport = new BoundedStdioTransport(process.stdin, process.stdout, {
  maxBufferSize: DOCUMENT_LIMIT + ASSET_LIMIT,
});
await server.connect(transport);
