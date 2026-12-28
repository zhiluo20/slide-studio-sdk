#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Auto-generates JSON Schema 2020-12 files directly from Zod v4 Single Source of Truth.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import {
  ASSET_SCHEMA_VERSION, AssetSchema, ChartKindSchema, ChartThemeSchema, ChartLayoutOffsetsSchema,
  NATIVE_ASSET_SIZES, NATIVE_OMITTED_FIELDS, assetGuideMetadata,
} from '../src/schemas.mjs';
import { ANIMATION_DIAGNOSTICS, ANIMATION_LIMITS, ANIMATION_PATTERNS } from '../src/animation-source.mjs';
import { getJSONSchemas, toNativeOperation, validateAsset } from '../src/index.mjs';
import { exchangeFixtures } from './exchange-fixtures.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const { document, asset } = getJSONSchemas();
const assetJSON = JSON.stringify(asset, null, 2) + '\n';
const digest = text => createHash('sha256').update(text).digest('hex');
const packageInfo = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const source = await readFile(join(root, 'src/schemas.mjs'), 'utf8');
const guide = {
  schemaVersion: ASSET_SCHEMA_VERSION,
  sdkVersion: packageInfo.version,
  schemaSHA256: digest(assetJSON),
  sourceSHA256: digest(source.replaceAll('\r\n', '\n')),
  credits: { limits: ANIMATION_LIMITS, patterns: ANIMATION_PATTERNS, diagnostics: ANIMATION_DIAGNOSTICS },
  kinds: {},
};

const fidelity = {
  code_component: {
    preserve: ['language', 'source', 'transparentBackground', 'parameters'],
    en: 'Bind labels by parameter name. Keep values including zero. No external textures.',
    zh: '按参数名保存显示名，数值 0 不省略。外部纹理不能随包交付。',
  },
  code_animation: {
    preserve: ['markup', 'stylesheet', 'transparentBackground', 'editableTextSlots'],
    en: 'Keep offline markup, CSS and real text slots. Retain credits verbatim in description.',
    zh: '保留离线片段、样式和真实文字槽位。署名原文放入 description。无文字时无需槽位。',
  },
  scene_3d: {
    preserve: ['nodes', 'camera', 'lighting', 'timeline', 'background', 'allowsOrbit'],
    en: 'Preserve node identities and timeline targets. Validate camera and track references.',
    zh: '保留节点身份和时间轴目标，检查相机与轨道引用。',
  },
  flowing_background: {
    preserve: ['gradient'],
    en: 'Bind to the slide background, not an object. Keep stops, animation and flow speed.',
    zh: '绑定页面背景而非对象，保留色标、动画与流速。',
  },
  chart: {
    preserve: ['chartData'],
    en: 'Keep worksheet, design and series consistent. Distinguish missing offsets, zero and null.',
    zh: '工作表、设计和系列须一致，偏移缺省、零和 null 语义不同。',
  },
  shape: {
    preserve: ['shapeItem'],
    en: 'Use the package for paths, rotation, gradients and other styles a single operation cannot represent.',
    zh: '路径、旋转、渐变等单条操作无法保留的样式应使用完整素材包。',
  },
  text: {
    preserve: ['textItem'],
    en: 'Keep line breaks and text runs in sync. Use the package for rich styles and insets.',
    zh: '保留换行，分段文字与全文须一致。复杂样式和内边距应使用完整素材包。',
  },
};

const examples = exchangeFixtures().operationAssets;
const guideSchema = z.toJSONSchema(AssetSchema, { io: 'input', metadata: assetGuideMetadata });
for (const [index, variant] of guideSchema.oneOf.entries()) {
  const fields = variant.properties;
  const kind = fields.kind.const;
  const example = examples.find(item => item.kind === kind);
  const omittedFields = NATIVE_OMITTED_FIELDS[kind];
  if (!example || !omittedFields || !fidelity[kind] || !fidelity[kind].preserve.every(key => fields[key])) {
    throw new Error('Incomplete native guide for ' + kind);
  }
  const placeholder = suffix => '00000000-0000-4000-8000-' + String(10 * (index + 1) + suffix).padStart(12, '0');
  example.id = placeholder(0);
  if (example.textItem) example.textItem.id = placeholder(1);
  if (example.shapeItem) {
    example.shapeItem.id = placeholder(1);
    example.shapeItem.matchID = placeholder(2);
  }
  const operation = toNativeOperation(example, { slide: 'page' });
  const defaults = {};
  for (const [name, field] of Object.entries(fields)) {
    if (Object.hasOwn(field, 'default')) defaults[name] = field.default;
  }
  guide.kinds[kind] = {
    fields, required: variant.required, defaults, example: validateAsset(example),
    native: {
      operation: operation.op, defaultSize: NATIVE_ASSET_SIZES[kind] ?? null,
      placement: example.textItem || example.shapeItem ? 'item' : 'width' in operation ? 'center' : 'background',
      omittedFields,
    },
    fidelity: fidelity[kind],
  };
}

const layoutSchema = z.toJSONSchema(ChartLayoutOffsetsSchema, { io: 'input' });
const offsets = Object.entries(layoutSchema.properties).map(([name, field]) => {
  const bounds = field.anyOf.find(variant => variant.type === 'number');
  if (!bounds || !field.anyOf.some(variant => variant.type === 'null') || layoutSchema.required?.includes(name)) {
    throw new Error('Expected optional nullable numeric chart offset: ' + name);
  }
  return { name, minimum: bounds.minimum, maximum: bounds.maximum };
});
const kinds = ChartKindSchema.options;
const themes = ChartThemeSchema.options;
const chartTypes = [
  'export type ChartKind =',
  kinds.map(kind => `  | '${kind}'`).join('\n') + ';',
  'export type ChartTheme =',
  themes.map(theme => `  | '${theme}'`).join('\n') + ';',
  'export interface ChartLayoutOffsets {',
  ...offsets.map(({ name }) => `  ${name}?: number | null;`),
  '}',
  '',
].join('\n');

const pythonContract = [
  'CHART_KINDS = (',
  ...kinds.map(kind => `    "${kind}",`),
  ')',
  'CHART_THEMES = (',
  ...themes.map(theme => `    "${theme}",`),
  ')',
  'CHART_LAYOUT_BOUNDS = {',
  ...offsets.map(({ name, minimum, maximum }) => `    "${name}": (${minimum}, ${maximum}),`),
  '}',
  'NATIVE_ASSET_SIZES = {',
  ...Object.entries(NATIVE_ASSET_SIZES).map(([kind, size]) =>
    `    "${kind}": {"width": ${size.width}, "height": ${size.height}},`),
  '}',
  'NATIVE_OMITTED_FIELDS = ' + JSON.stringify(NATIVE_OMITTED_FIELDS, null, 4),
  'ANIMATION_LIMITS = ' + JSON.stringify(ANIMATION_LIMITS, null, 4),
  'ANIMATION_PATTERNS = ' + JSON.stringify(ANIMATION_PATTERNS, null, 4),
  'ANIMATION_DIAGNOSTICS = ' + JSON.stringify(ANIMATION_DIAGNOSTICS, null, 4),
  '',
].join('\n');

const check = process.argv.includes('--check');
const files = {
  'schemas/document-v0.2.schema.json': JSON.stringify(document, null, 2) + '\n',
  'schemas/asset-v0.2.schema.json': assetJSON,
  'schemas/asset-v0.2.guide.json': JSON.stringify(guide, null, 2) + '\n',
  'src/chart-contract.d.ts': chartTypes,
  'python/slidestudio_sdk/_asset_contract.py': pythonContract,
};
for (const [file, expected] of Object.entries(files)) {
  const path = join(root, file);
  if (check) {
    const actual = await readFile(path, 'utf8');
    if (actual.replaceAll('\r\n', '\n') !== expected) {
      throw new Error('Outdated ' + file + '; run npm run build:schema');
    }
  } else {
    await writeFile(path, expected, 'utf8');
  }
  console.log((check ? 'Verified ' : 'Generated ') + file);
}
