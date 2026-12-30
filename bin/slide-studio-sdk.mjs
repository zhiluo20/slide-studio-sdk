#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
import { z } from 'zod';
import {
  createDeck,
  createDemo,
  packSLD,
  unpackSLD,
  inspectSLD,
  renderHTML,
  packAsset,
  setChartCells,
  unpackAsset,
  getJSONSchemas,
} from '../src/index.mjs';
import { assetFields, assetKinds, buildAsset, buildDeck, nativeOperation, slideSpecs } from './authoring.mjs';
import {
  ASSET_LIMIT,
  DOCUMENT_LIMIT,
  assetSummary,
  errorText,
  formattedJSON,
  inspectAsset,
  readArchive,
  readAsset,
  readDocument,
  readJSON,
  writeOutput,
} from './local-files.mjs';

const [command, ...args] = process.argv.slice(2);
const usage = [
  'slide-studio-sdk init <output.json> [title]',
  'slide-studio-sdk demo <output.json>',
  'slide-studio-sdk create-deck <spec.json|-> <output.sld>',
  'slide-studio-sdk validate <input.json|input.sld|->',
  'slide-studio-sdk pack <input.json|-> <output.sld>',
  'slide-studio-sdk unpack <input.sld> <output.json>',
  'slide-studio-sdk inspect <input.sld>',
  'slide-studio-sdk html <input.json|input.sld|-> <output.html>',
  'slide-studio-sdk create-asset <spec.json|-> <output.sldasset>',
  'slide-studio-sdk validate-asset <asset.json|input.sldasset|->',
  'slide-studio-sdk inspect-asset <input.sldasset>',
  'slide-studio-sdk pack-asset <asset.json|-> <output.sldasset>',
  'slide-studio-sdk unpack-asset <input.sldasset> <output.json>',
  'slide-studio-sdk edit-chart-cells <input.sldasset> <edits.json|-> <output.sldasset>',
  'slide-studio-sdk to-op <asset.json|input.sldasset|-> <slide-id> [x y width height] [--report]',
  'slide-studio-sdk schema [document|asset|both]',
  '',
  'Use - for UTF-8 JSON on stdin. Outputs are new local files only; no overwrites.',
  'pack and pack-asset take complete SDK objects. create-deck example: {"slides":[{"title":"Start","texts":[{"text":"Hello"}]}]}',
  'Slide specs accept images with name, base64 bytes and optional frame, behind shapes, charts and text.',
  'Each charts entry takes data (the same object as chartData) and optional x, y, width, height, rotationDegrees or matchID.',
  'Set worksheet.design.glassFinish to engraved, segmented or shapeOnly (one silhouette, no rectangular backing); null resets it.',
  'create-asset takes kind, title and matching source, markup, nodes, gradient/meshPreset, textItem, shapeItem or chartData.',
  'Asset kinds: ' + assetKinds.join(', ') + '.',
  'edit-chart-cells takes a JSON array of {row, column, value} with zero-based indices including headers and string values.',
  'Limits: document JSON 6 MiB, asset JSON 2 MiB, .sld 8 MiB, .sldasset 4 MiB.',
  'to-op prints a proposed native operation; it does not apply it or run authored code.',
  'Append --report to see omitted fields and whether full package import is required.',
  'Omit the frame for backgrounds. Use the .sldasset file if a single operation cannot preserve the asset.',
  'html creates a local preview, not native playback.',
].join('\n');

async function save(path, data, extension) {
  await writeOutput(path, data, extension);
  console.log(path);
}

try {
  if (command === 'init' && (args.length === 1 || args.length === 2)) {
    await save(args[0], formattedJSON(createDeck(args[1]), DOCUMENT_LIMIT), '.json');
  } else if (command === 'demo' && args.length === 1) {
    await save(args[0], formattedJSON(createDemo(), DOCUMENT_LIMIT), '.json');
  } else if (command === 'create-deck' && args.length === 2) {
    const input = await readJSON(args[0], DOCUMENT_LIMIT);
    const { slides } = z.strictObject({ slides: slideSpecs }).parse(input);
    await save(args[1], packSLD(buildDeck(slides)), '.sld');
  } else if (command === 'validate' && args.length === 1) {
    const document = await readDocument(args[0]);
    console.log(JSON.stringify({ valid: true, slides: document.slides.length }));
  } else if (command === 'pack' && args.length === 2) {
    await save(args[1], packSLD(await readJSON(args[0], DOCUMENT_LIMIT)), '.sld');
  } else if (command === 'unpack' && args.length === 2) {
    const { document } = unpackSLD(await readArchive(args[0], '.sld'));
    await save(args[1], formattedJSON(document, DOCUMENT_LIMIT), '.json');
  } else if (command === 'inspect' && args.length === 1) {
    process.stdout.write(formattedJSON(inspectSLD(await readArchive(args[0], '.sld')), DOCUMENT_LIMIT));
  } else if (command === 'html' && args.length === 2) {
    await save(args[1], renderHTML(await readDocument(args[0])), '.html');
  } else if (command === 'create-asset' && args.length === 2) {
    const input = await readJSON(args[0], ASSET_LIMIT);
    const spec = z.strictObject(assetFields).parse(input);
    await save(args[1], packAsset(buildAsset(spec)), '.sldasset');
  } else if (command === 'validate-asset' && args.length === 1) {
    console.log(JSON.stringify({ valid: true, ...assetSummary(await readAsset(args[0])) }));
  } else if (command === 'inspect-asset' && args.length === 1) {
    process.stdout.write(formattedJSON(inspectAsset(await readArchive(args[0], '.sldasset')), ASSET_LIMIT));
  } else if (command === 'pack-asset' && args.length === 2) {
    await save(args[1], packAsset(await readJSON(args[0], ASSET_LIMIT)), '.sldasset');
  } else if (command === 'unpack-asset' && args.length === 2) {
    const { asset } = unpackAsset(await readArchive(args[0], '.sldasset'));
    await save(args[1], formattedJSON(asset, ASSET_LIMIT), '.json');
  } else if (command === 'edit-chart-cells' && args.length === 3) {
    const { asset } = unpackAsset(await readArchive(args[0], '.sldasset'));
    setChartCells(asset, await readJSON(args[1], ASSET_LIMIT));
    await save(args[2], packAsset(asset), '.sldasset');
  } else if (command === 'to-op') {
    const report = [3, 7].includes(args.length) && args.at(-1) === '--report';
    if (report) args.pop();
    if (args.length !== 2 && args.length !== 6) throw new TypeError(usage);
    const options = { slide: args[1] };
    if (args.length === 6) {
      if (args.slice(2).some(value => !value.trim())) throw new TypeError('Expected numeric x y width height');
      [options.x, options.y, options.width, options.height] = args.slice(2).map(Number);
    }
    const operation = nativeOperation(await readAsset(args[0]), options, report);
    process.stdout.write(formattedJSON(operation, ASSET_LIMIT));
  } else if (command === 'schema' && args.length <= 1) {
    const target = args[0] ?? 'document';
    if (!['document', 'asset', 'both'].includes(target)) throw new Error('Expected schema document, asset or both');
    const schemas = getJSONSchemas();
    process.stdout.write(formattedJSON(target === 'both' ? schemas : schemas[target], DOCUMENT_LIMIT));
  } else if (['--help', '-h', 'help'].includes(command) && args.length === 0) {
    console.log(usage);
  } else {
    throw Error(usage);
  }
} catch (error) {
  console.error(errorText(error));
  process.exitCode = 1;
}
