#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Auto-generates JSON Schema 2020-12 files directly from Zod v4 Single Source of Truth.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import {
  ASSET_SCHEMA_VERSION, SCHEMA_VERSION, AssetSchema, ChartKindSchema, ChartThemeSchema, ChartLayoutOffsetsSchema,
  ChartAppearanceSchema, ChartGlassFinishSchema, ENGRAVED_CHART_KINDS, GLASS_CHART_THEMES, DETAILED_CHART_VERSION,
  NATIVE_ASSET_SIZES, NATIVE_OMITTED_FIELDS, assetGuideMetadata,
} from '../src/schemas.mjs';
import { ANIMATION_DIAGNOSTICS, ANIMATION_LIMITS, ANIMATION_PATTERNS } from '../src/animation-source.mjs';
import { getJSONSchemas, toNativeOperation, validateAsset } from '../src/index.mjs';
import { chartAppearance, chartLayoutFixture, exchangeFixtures } from './exchange-fixtures.mjs';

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
    en: 'Preserve the worksheet, series, omissions, null, zero and false. For clearGlass and frostedGlass, worksheet.design.glassFinish selects an engraved panel (engraved), separate pieces (segmented), or one shared highlight clipped to the chart silhouette without a rectangular backing (shapeOnly). Keep an explicit choice across kind changes. Null resets it to the kind default. Never put it in elementStyles. Tick switches affect marks, not labels. barCornerRadius: 0 for square corners, null for the chart default; omit a local radius to inherit.',
    zh: '保持工作表和系列一致，区分省略、null、0 和 false。透明和磨砂玻璃主题用 worksheet.design.glassFinish 选择整块激光雕刻（engraved）、分件（segmented）或仅主体轮廓（shapeOnly）。仅主体轮廓不含矩形底板，整张图共享一道光泽。切换图型保留显式选择，null 恢复图型默认。不得写入 elementStyles。刻度开关只控制短线，不改文字。柱角半径 0 为直角，图表级 null 恢复默认；元素级省略则继承。',
  },
  shape: {
    preserve: ['shapeItem'],
    en: 'Use the package for paths, rotation, gradients and other styles a single operation cannot represent.',
    zh: '路径、旋转、渐变等单条操作无法保留的样式应使用完整素材包。',
  },
  text: {
    preserve: ['textItem'],
    en: 'Keep line breaks and text runs in sync. Set borderDash only with a positive borderWidth. Use the package to preserve rich styles and insets.',
    zh: '保留换行，分段文字与全文须一致。只有边框宽度大于零时才设置 borderDash。复杂样式和内边距应使用完整素材包。',
  },
  vector_drawing: {
    preserve: ['vectorPDF'],
    en: 'Supply one self-contained PDF page as canonical base64. Import the package in Slide Studio.',
    zh: '单页 PDF 使用规范的 base64 编码，通过素材包导入，预览图由客户端生成。',
  },
  react_reference: {
    preserve: ['reactReference', 'transparentBackground'],
    en: 'Reference the installed React Bits name, revision and variant. Include only the adjustments and replacement images. Use import-asset, never inline source or a remote URL.',
    zh: '指定本机 React Bits 组件名称、修订版本和变体，仅携带调整值和替换图片。使用素材导入，不写入组件代码或远程脚本地址。',
  },
};

const examples = exchangeFixtures().operationAssets;
examples.push({
  schemaVersion: ASSET_SCHEMA_VERSION,
  kind: 'react_reference',
  title: 'Accordion Gallery',
  author: 'David Haz',
  license: 'MIT + Commons Clause License Condition v1.0',
  transparentBackground: true,
  reactReference: {
    name: 'AccordionGallery',
    revision: 'f6ca0448b525380bf8ee724df0dbe368cf3aaaac',
    variant: 'JS-CSS',
  },
});
// A generated, self-contained example with a single blue pen stroke.
function strokePDF() {
  const stroke = '0.1 0.4 0.9 RG 3 w 8 8 m 12 50 52 14 56 56 c S\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 64 64] /Resources << >> /Contents 4 0 R >>',
    '<< /Length ' + stroke.length + ' >>\nstream\n' + stroke + 'endstream',
  ];
  let pdf = '%PDF-1.4\n';
  let xref = 'xref\n0 5\n0000000000 65535 f \n';
  for (const [i, object] of objects.entries()) {
    xref += String(pdf.length).padStart(10, '0') + ' 00000 n \n';
    pdf += String(i + 1) + ' 0 obj\n' + object + '\nendobj\n';
  }
  pdf += xref + 'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n' + pdf.length + '\n%%EOF\n';
  return Buffer.from(pdf, 'ascii').toString('base64');
}
examples.push({ schemaVersion: ASSET_SCHEMA_VERSION, kind: 'vector_drawing', title: 'Stroke',
  recommendedSize: { width: 64, height: 64 }, vectorPDF: strokePDF() });
const guideSchema = z.toJSONSchema(AssetSchema, { io: 'input', metadata: assetGuideMetadata });
for (const [index, variant] of guideSchema.oneOf.entries()) {
  const fields = variant.properties;
  const kind = fields.kind.const;
  const example = kind === 'chart' ? chartLayoutFixture() : examples.find(item => item.kind === kind);
  if (kind === 'chart') {
    Object.assign(example.chartData.worksheet.design, {
      kind: 'column', theme: 'frostedGlass', glassFinish: 'shapeOnly', transparentBackground: false,
      ...chartAppearance('column', false),
    });
  }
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
  const operation = ['react_reference', 'vector_drawing'].includes(kind) ? null : toNativeOperation(example, { slide: 'page' });
  const defaults = {};
  for (const [name, field] of Object.entries(fields)) {
    if (Object.hasOwn(field, 'default')) defaults[name] = field.default;
  }
  guide.kinds[kind] = {
    fields, required: variant.required, defaults, example: validateAsset(example),
    native: operation === null ? {
      operation: null, defaultSize: null, placement: 'center', omittedFields, requiresImport: true,
    } : {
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
const glassFinishes = ChartGlassFinishSchema.options;
if (new Set(ENGRAVED_CHART_KINDS).size !== ENGRAVED_CHART_KINDS.length ||
    !ENGRAVED_CHART_KINDS.every(kind => kinds.includes(kind))) {
  throw new Error('Invalid default engraved chart kind');
}
const appearance = z.toJSONSchema(ChartAppearanceSchema, { io: 'input' }).properties;
const styleMap = appearance.elementStyles.anyOf.find(field => field.type === 'object');
const styles = styleMap.additionalProperties.properties;
const styleFields = Object.entries(styles);
const lineStyles = styles.lineStyle.enum;
const appearanceNumbers = Object.entries(appearance).flatMap(([name, field]) => {
  const bounds = field.anyOf?.find(variant => variant.type === 'number');
  return bounds ? [[name, bounds]] : [];
});
const tickFlags = Object.keys(appearance).filter(name => appearance[name].type?.includes('boolean'));
const elementFields = type => styleFields.filter(([, field]) => field.type === type).map(([name]) => name);
const pythonTuple = values => '(' + values.map(value => JSON.stringify(value)).join(', ') + ',)';
const pythonBounds = entries => entries.map(([name, field]) =>
  `    "${name}": (${field.minimum}, ${field.maximum}),`);
const chartTypes = [
  "import type { RGBA } from './index.js';",
  'export type ChartKind =',
  kinds.map(kind => `  | '${kind}'`).join('\n') + ';',
  'export type ChartTheme =',
  themes.map(theme => `  | '${theme}'`).join('\n') + ';',
  `export type ChartGlassFinish = ${glassFinishes.map(value => `'${value}'`).join(' | ')};`,
  'export interface ChartLayoutOffsets {',
  ...offsets.map(({ name }) => `  ${name}?: number | null;`),
  '}',
  `export type ChartLineStyle = ${lineStyles.map(value => `'${value}'`).join(' | ')};`,
  'interface ChartElementFields {',
  ...styleFields.map(([name, field]) => {
    const type = field.enum ? 'ChartLineStyle' : field.type === 'object' ? 'RGBA' : field.type;
    return `  ${name}: ${type};`;
  }),
  '}',
  'export type ChartElementStyle = {',
  '  [Key in keyof ChartElementFields]: Pick<ChartElementFields, Key> & Partial<ChartElementFields>',
  '}[keyof ChartElementFields];',
  'export interface ChartAppearance {',
  '  glassFinish?: ChartGlassFinish | null;',
  ...appearanceNumbers.map(([name]) => `  ${name}?: number | null;`),
  ...tickFlags.map(name => `  ${name}?: boolean | null;`),
  '  elementStyles?: Record<string, ChartElementStyle> | null;',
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
  'GLASS_CHART_THEMES = ' + pythonTuple(GLASS_CHART_THEMES),
  'CHART_GLASS_FINISHES = ' + pythonTuple(glassFinishes),
  'ENGRAVED_CHART_KINDS = ' + pythonTuple(ENGRAVED_CHART_KINDS),
  'DETAILED_CHART_VERSION = ' + DETAILED_CHART_VERSION,
  'CHART_APPEARANCE_BOUNDS = {',
  ...pythonBounds(appearanceNumbers),
  '}',
  'CHART_TICK_FLAGS = ' + pythonTuple(tickFlags),
  'CHART_ELEMENT_LIMIT = ' + styleMap.maxProperties,
  'CHART_ELEMENT_ID_PATTERN = ' + JSON.stringify(styleMap.propertyNames.pattern),
  'CHART_ELEMENT_COLORS = ' + pythonTuple(elementFields('object')),
  'CHART_ELEMENT_FLAGS = ' + pythonTuple(elementFields('boolean')),
  'CHART_LINE_STYLES = ' + pythonTuple(lineStyles),
  'CHART_ELEMENT_BOUNDS = {',
  ...pythonBounds(styleFields.filter(([, field]) => field.type === 'number')),
  '}',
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
  [`schemas/document-v${SCHEMA_VERSION}.schema.json`]: JSON.stringify(document, null, 2) + '\n',
  [`schemas/asset-v${ASSET_SCHEMA_VERSION}.schema.json`]: assetJSON,
  [`schemas/asset-v${ASSET_SCHEMA_VERSION}.guide.json`]: JSON.stringify(guide, null, 2) + '\n',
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
