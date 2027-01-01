import { z } from 'zod';
import * as sdk from '../src/index.mjs';
import { MAX_IMAGE_BASE64 } from '../src/image.mjs';
import {
  ChartDataSchema,
  ChartOptionsSchema,
  GradientSchema,
  MeshPresetSchema,
  ShapeItemSchema,
  ShapeStyleSchema,
  SlideSchema,
  TextItemSchema,
  TypefaceSchema,
} from '../src/schemas.mjs';
import { ASSET_LIMIT, DOCUMENT_LIMIT, jsonText } from './local-files.mjs';

const hexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const text = TextItemSchema.shape;
const shape = ShapeItemSchema.shape;
const frameFields = {
  x: shape.x.optional(),
  y: shape.y.optional(),
  width: shape.width.optional(),
  height: shape.height.optional(),
};
const opacity = z.number().min(0).max(1);
const slideSpec = z.strictObject({
  title: SlideSchema.shape.title,
  notes: SlideSchema.shape.notes,
  backgroundColor: hexColor.optional(),
  meshPreset: MeshPresetSchema.optional(),
  animatedBackground: z.boolean().optional(),
  flowSpeed: GradientSchema.shape.flowSpeed,
  grain: GradientSchema.shape.grain,
  transition: SlideSchema.shape.incomingTransition,
  charts: z.array(ChartOptionsSchema.extend({ data: ChartDataSchema })).optional(),
  images: z.array(z.strictObject({
    name: z.string().min(1).max(120),
    bytes: z.string().min(1).max(MAX_IMAGE_BASE64)
      .describe('Canonical base64 of an already approved, single-frame PNG or JPEG. No path or URL.'),
    matchID: shape.matchID.optional(),
    ...frameFields,
    rotationDegrees: shape.rotationDegrees,
  })).optional(),
  shapes: z.array(z.strictObject({
    kind: shape.kind.default('roundedRectangle'),
    matchID: shape.matchID.optional(),
    ...frameFields,
    fill: hexColor.optional(),
    fillOpacity: opacity.optional(),
    stroke: hexColor.optional(),
    strokeOpacity: opacity.optional(),
    strokeWidth: ShapeStyleSchema.shape.strokeWidth.optional(),
    gradient: ShapeStyleSchema.shape.gradient,
    cornerRadius: shape.cornerRadius,
    rotationDegrees: shape.rotationDegrees,
  })).optional(),
  texts: z.array(z.strictObject({
    text: text.text,
    ...frameFields,
    fontSize: text.fontSize.optional(),
    morphID: text.morphID,
    rotationDegrees: text.rotationDegrees,
    textRuns: text.textRuns,
    boxStyle: text.boxStyle,
    color: hexColor.optional(),
    bold: z.boolean().optional(),
    italic: z.boolean().optional(),
    underline: z.boolean().optional(),
    typeface: TypefaceSchema.optional(),
  })).optional(),
});

export const slideSpecs = z.array(slideSpec).min(1).max(500);

export function buildDeck(slides) {
  jsonText({ slides }, DOCUMENT_LIMIT, 'Slide specifications');
  const objectCount = slides.reduce((total, page) =>
    total + (page.images?.length ?? 0) + (page.shapes?.length ?? 0) +
    (page.charts?.length ?? 0) + (page.texts?.length ?? 0), 0);
  if (objectCount > 10000) throw new RangeError('Deck object limit (10000) exceeded');
  const pages = slides.map(spec => {
    const deck = sdk.createDeck(spec.title, { notes: spec.notes });
    const [slide] = deck.slides;
    if (spec.meshPreset || spec.animatedBackground !== undefined || spec.flowSpeed !== undefined || spec.grain !== undefined) {
      sdk.setSlideBackground(deck, slide.id, {
        color: spec.backgroundColor,
        meshPreset: spec.meshPreset ?? 'ocean',
        animated: spec.animatedBackground,
        flowSpeed: spec.flowSpeed,
        grain: spec.grain,
      });
    } else if (spec.backgroundColor) {
      sdk.setSlideBackground(deck, slide.id, { color: spec.backgroundColor });
    }
    const emptyPage = () => ({ slides: [{ ...slide, items: [], shapeItems: [], chartItems: [] }] });
    if (spec.shapes?.length) {
      slide.shapeItems = spec.shapes.map(item => sdk.addShape(emptyPage(), slide.id, item.kind, item));
    }
    if (spec.charts?.length) {
      slide.chartItems = spec.charts.map(({ data, ...options }) => sdk.addChart(emptyPage(), slide.id, data, options));
    }
    for (const item of spec.texts ?? []) {
      slide.items.push(sdk.addText(emptyPage(), slide.id, item.text, item));
    }
    if (spec.transition) slide.incomingTransition = spec.transition;
    return slide;
  });
  const deck = { slides: pages };
  for (const [index, spec] of slides.entries()) {
    if (!spec.images?.length) continue;
    const page = pages[index];
    for (const { bytes, ...options } of spec.images) {
      const data = Buffer.from(bytes, 'base64');
      if (data.toString('base64') !== bytes) throw new TypeError('Expected canonical base64 image bytes');
      sdk.addImage(deck, page.id, data, options);
    }
    sdk.setSlidePaintOrder(deck, page.id, null);
  }
  return sdk.validateDocument(deck);
}

const builders = {
  code_component: sdk.createCodeComponentAsset,
  code_animation: sdk.createCodeAnimationAsset,
  scene_3d: sdk.createScene3DAsset,
  flowing_background: sdk.createFlowingBackgroundAsset,
  text: sdk.createTextAsset,
  shape: sdk.createShapeAsset,
  chart: sdk.createChartAsset,
  vector_drawing: sdk.createVectorDrawingAsset,
};

export const assetKinds = Object.keys(builders);
export const assetFields = {
  kind: z.enum(assetKinds).optional(),
  title: z.string().min(1).optional(),
  markup: z.string().optional(),
  stylesheet: z.string().optional(),
  preserveCreditPosition: z.boolean().optional(),
  meshPreset: MeshPresetSchema.optional(),
  colors: z.array(hexColor).min(2).max(8).optional(),
  animated: GradientSchema.shape.animated,
  flowSpeed: GradientSchema.shape.flowSpeed,
  grain: GradientSchema.shape.grain,
};
for (const variant of sdk.AssetSchema.options) {
  for (const [name, field] of Object.entries(variant.shape)) {
    if (Object.hasOwn(assetFields, name)) continue;
    const input = field.type === 'default' ? field.removeDefault() : field;
    assetFields[name] = input.optional();
  }
}

export function buildAsset(spec) {
  jsonText(spec, ASSET_LIMIT, 'Asset specification');
  if (spec.id !== undefined || spec.schemaVersion !== undefined) return sdk.validateAsset(spec);
  const { kind, ...fields } = spec;
  if (!Object.hasOwn(builders, kind)) throw new TypeError('Specify an asset kind: ' + assetKinds.join(', '));
  let options = fields;
  if (kind === 'flowing_background') {
    const { gradient, meshPreset, colors, animated, flowSpeed, grain, ...metadata } = fields;
    if (gradient && [meshPreset, colors, animated, flowSpeed, grain].some(value => value !== undefined)) {
      throw new TypeError('Use gradient or mesh options, not both');
    }
    options = {
      ...metadata,
      gradient: gradient ?? sdk.meshGradient(colors ?? meshPreset ?? 'ocean', {
        meshPreset,
        animated: animated ?? true,
        flowSpeed: flowSpeed ?? 1,
        grain: grain ?? 0.08,
      }),
    };
  }
  const asset = builders[kind](options);
  if (kind === 'code_animation') return asset;
  return sdk.validateAsset({ ...asset, ...options });
}

export const operationFields = {
  slide: z.string().min(1).max(512).describe('Target slide UUID or alias'),
  ...frameFields,
};

export function nativeOperation(asset, options, report = false) {
  if (asset.kind === 'flowing_background' && Object.keys(frameFields).some(field => options[field] !== undefined)) {
    throw new TypeError('A flowing background applies to the entire slide; omit frame coordinates');
  }
  const target = z.strictObject(operationFields).parse(options);
  return report ? sdk.nativeOperationReport(asset, target) : sdk.toNativeOperation(asset, target);
}
