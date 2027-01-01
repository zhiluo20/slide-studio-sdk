// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zhi Luo
import { z } from 'zod';
import { validAnimationMarkup } from './animation.mjs';
import { ANIMATION_DIAGNOSTICS, ANIMATION_LIMITS, offlineCSS } from './animation-source.mjs';
import { imageError, MAX_IMAGE_BASE64 } from './image.mjs';

export const CANVAS = Object.freeze({ width: 1920, height: 1080 });
export const SCHEMA_VERSION = '0.3';
export const ASSET_SCHEMA_VERSION = '0.3';
export const AssetVersionSchema = z.enum(['0.2', ASSET_SCHEMA_VERSION]);
export const ASSET_PAYLOAD_LIMIT = 2 * 1024 * 1024;
export const assetGuideMetadata = z.registry();

const nativeWideSize = Object.freeze({ width: 1280, height: 720 });
export const NATIVE_ASSET_SIZES = Object.freeze({
  code_animation: Object.freeze({ width: 960, height: 540 }),
  code_component: nativeWideSize,
  scene_3d: nativeWideSize,
  chart: nativeWideSize,
});

const UUID_REGEX = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/;
const SINGLE_LINE_REGEX = /^[^\r\n\v\f\u0085\u2028\u2029]+$/;
const PARAM_NAME_REGEX = /^[a-z][a-z0-9_]{0,23}$/;
const SCENE_NODE_ID_REGEX = /^[a-z][a-z0-9-]{0,31}$/;
const RESERVED_PARAM_NAMES = new Set(['time', 'resolution', 'pointer']);
const EXTERNAL_URL_REGEX = /https?:\/\//i;

export const utf8Bytes = (s) => Buffer.byteLength(s, 'utf8');

const utf8String = (maxBytes, { nonempty = true, singleLine = false } = {}) =>
  z
    .string()
    .refine((s) => !s.includes('\0'), 'Must not contain NUL characters')
    .refine((s) => (!nonempty || s.length > 0), 'Must not be empty')
    .refine((s) => utf8Bytes(s) <= maxBytes, `Exceeds ${maxBytes} UTF-8 byte limit`)
    .refine(
      (s) => !singleLine || (s.trim() === s && s.trim().length > 0 && SINGLE_LINE_REGEX.test(s)),
      'Expected a single non-empty trimmed line'
    )
    .register(assetGuideMetadata, { maxUtf8Bytes: maxBytes, nonempty, singleLine });

export const UUIDSchema = z.string().regex(UUID_REGEX, 'Expected UUID');

export const RGBASchema = z
  .object({
    red: z.number().finite().min(0).max(1),
    green: z.number().finite().min(0).max(1),
    blue: z.number().finite().min(0).max(1),
    opacity: z.number().finite().min(0).max(1),
  })
  .strict();

export const TypefaceSchema = z.enum([
  'system',
  'serif',
  'monospaced',
  'sourceHanSansCN',
  'inter',
  'helveticaNeue',
  'arial',
  'avenirNext',
  'georgia',
  'menlo',
]);

const FontSizeSchema = z.number().finite().min(2).max(240);
const RotationSchema = z.number().finite().min(-180).lt(180);
const documentString = (maxBytes, options) => utf8String(maxBytes, options)
  .refine((value) => !/[\uD800-\uDFFF]/u.test(value), 'Unpaired UTF-16 surrogate');

export const TextStyleSchema = z
  .object({
    typeface: TypefaceSchema,
    bold: z.boolean(),
    italic: z.boolean(),
    underline: z.boolean(),
    foreground: RGBASchema.optional(),
    pointSize: FontSizeSchema.optional(),
    letterSpacing: z.number().finite().min(-0.25).max(1).optional(),
    fontWeight: z.number().int().min(1).max(1000).optional(),
  })
  .strict();

export const TextRunSchema = z
  .object({
    text: documentString(131072),
    style: TextStyleSchema,
  })
  .strict();

const TextInsetSchema = z.number().finite().min(0).max(256);

export const TextContentLayoutSchema = z.strictObject({
  verticalAlignment: z.enum(['top', 'center', 'bottom']),
  top: TextInsetSchema,
  right: TextInsetSchema,
  bottom: TextInsetSchema,
  left: TextInsetSchema,
});

export const LineHeightSchema = z.discriminatedUnion('unit', [
  z.strictObject({ unit: z.literal('multiple'), value: z.number().finite().min(0.6).max(3) }),
  z.strictObject({ unit: z.literal('points'), value: z.number().finite().min(6).max(720) }),
]);

const dashWidthMinimum = 0;
const hasBorderDash = { type: 'object', required: ['borderDash'], properties: { borderDash: true } };
const dashWidthCondition = {
  if: hasBorderDash,
  then: { properties: { borderWidth: { type: 'number', exclusiveMinimum: dashWidthMinimum } } },
};

export const TextBoxStyleSchema = z.strictObject({
  alignment: z.enum(['left', 'center', 'right', 'justify']),
  background: RGBASchema.optional(),
  border: RGBASchema.optional(),
  borderWidth: z.number().finite().min(0).max(32),
  borderDash: z.enum(['shortDash', 'longDash', 'dotted', 'dashDot']).optional(),
  typingStyle: TextStyleSchema.optional(),
  lineHeight: LineHeightSchema.optional(),
  balancedWrap: z.boolean().optional(),
  contentLayout: TextContentLayoutSchema.optional(),
}).refine((box) => box.borderDash === undefined || box.borderWidth > dashWidthMinimum, {
  path: ['borderWidth'], message: 'borderWidth must be positive when borderDash is set',
}).meta(dashWidthCondition);

export const TextItemSchema = z
  .object({
    id: UUIDSchema,
    morphID: UUIDSchema.optional(),
    text: documentString(131072),
    x: z.number().finite().min(0).max(CANVAS.width),
    y: z.number().finite().min(0).max(CANVAS.height),
    width: z.number().finite().min(24).max(CANVAS.width),
    height: z.number().finite().min(24).max(CANVAS.height),
    fontSize: FontSizeSchema,
    rotationDegrees: RotationSchema.optional(),
    textRuns: z.array(TextRunSchema).min(1).max(2048).optional(),
    boxStyle: TextBoxStyleSchema.optional(),
  })
  .strict()
  .superRefine((item, ctx) => {
    if (item.x + item.width > CANVAS.width || item.y + item.height > CANVAS.height) {
      ctx.addIssue({ code: 'custom', message: 'Text item must fit within 1920x1080 canvas' });
    }
    if (item.textRuns) {
      const joined = item.textRuns.map((r) => r.text).join('');
      if (joined !== item.text) {
        ctx.addIssue({
          code: 'custom',
          path: ['textRuns'],
          message: 'Concatenated textRuns text must exactly match item text',
        });
      }
    }
  });

export const MeshPresetSchema = z.enum([
  'sunrise',
  'forest',
  'ocean',
  'sunset',
  'aurora',
  'lavender',
  'amber',
  'obsidian',
]);

export const GradientStopSchema = z
  .object({
    offset: z.number().finite().min(0).max(1),
    color: RGBASchema,
  })
  .strict();

export const LinearAxisSchema = z
  .object({
    fromX: z.number().finite().min(-8).max(8),
    fromY: z.number().finite().min(-8).max(8),
    toX: z.number().finite().min(-8).max(8),
    toY: z.number().finite().min(-8).max(8),
  })
  .strict()
  .refine((a) => Math.hypot(a.toX - a.fromX, a.toY - a.fromY) > 1e-6, 'Linear gradient axis must have non-zero length');

export const GradientSchema = z
  .object({
    kind: z.enum(['linear', 'radial', 'mesh']),
    angle: z.number().finite().min(0).max(360),
    centerX: z.number().finite().min(0).max(1),
    centerY: z.number().finite().min(0).max(1),
    radiusX: z.number().finite().min(0.02).max(2.0),
    radiusY: z.number().finite().min(0.02).max(2.0),
    stops: z.array(GradientStopSchema).min(2).max(8),
    axis: LinearAxisSchema.optional(),
    meshPreset: MeshPresetSchema.optional(),
    grain: z.number().finite().min(0).max(0.25).optional(),
    animated: z.boolean().optional(),
    flowSpeed: z.number().finite().min(0.1).max(5.0).optional(),
  })
  .strict()
  .superRefine((g, ctx) => {
    for (let i = 1; i < g.stops.length; i++) {
      if (g.stops[i].offset <= g.stops[i - 1].offset) {
        ctx.addIssue({
          code: 'custom',
          path: ['stops', i, 'offset'],
          message: 'Gradient stop offsets must be strictly ascending',
        });
      }
    }
    if (g.axis && g.kind !== 'linear') {
      ctx.addIssue({ code: 'custom', path: ['axis'], message: 'axis is only valid for linear gradients' });
    }
  });

export const ShapeKindSchema = z.enum([
  'rectangle',
  'roundedRectangle',
  'ellipse',
  'capsule',
  'triangle',
  'diamond',
  'hexagon',
  'pentagon',
  'blob',
  'arrow',
]);

export const ShapeStyleSchema = z
  .object({
    fill: RGBASchema,
    stroke: RGBASchema,
    strokeWidth: z.number().finite().min(0).max(96),
    gradient: GradientSchema.optional(),
  })
  .strict();

export const ShapeItemSchema = z
  .object({
    id: UUIDSchema,
    matchID: UUIDSchema,
    kind: ShapeKindSchema,
    style: ShapeStyleSchema,
    cornerRadius: z.number().finite().min(0).max(540).optional(),
    x: z.number().finite().min(0).max(CANVAS.width),
    y: z.number().finite().min(0).max(CANVAS.height),
    width: z.number().finite().min(24).max(CANVAS.width),
    height: z.number().finite().min(24).max(CANVAS.height),
    rotationDegrees: RotationSchema.optional(),
  })
  .strict()
  .superRefine((shape, ctx) => {
    if (shape.x + shape.width > CANVAS.width || shape.y + shape.height > CANVAS.height) {
      ctx.addIssue({ code: 'custom', message: 'Shape item must fit within 1920x1080 canvas' });
    }
    if (shape.cornerRadius !== undefined && shape.kind !== 'roundedRectangle') {
      ctx.addIssue({
        code: 'custom',
        path: ['cornerRadius'],
        message: 'cornerRadius is only supported on roundedRectangle shapes',
      });
    }
  });

export const ImageNameSchema = documentString(120, { singleLine: true })
  .min(1).max(120)
  .refine((name) => name !== '.' && name !== '..' && !/[\\/:\p{Cc}\p{Cf}]/u.test(name),
    'Expected a local image name without path separators, colons or control characters');

const MediaAssetSchema = z.strictObject({
  id: UUIDSchema,
  name: ImageNameSchema,
  kind: z.enum(['png', 'jpeg']),
  bytes: z.string().min(4).max(MAX_IMAGE_BASE64).meta({ contentEncoding: 'base64' }),
});

export const MediaItemSchema = z.strictObject({
  id: UUIDSchema,
  matchID: UUIDSchema,
  assetID: UUIDSchema,
  x: ShapeItemSchema.shape.x,
  y: ShapeItemSchema.shape.y,
  width: ShapeItemSchema.shape.width,
  height: ShapeItemSchema.shape.height,
  rotationDegrees: ShapeItemSchema.shape.rotationDegrees,
}).refine((item) => item.x + item.width <= CANVAS.width && item.y + item.height <= CANVAS.height,
  'Image item must fit within 1920x1080 canvas');

export const TransitionSchema = z
  .object({
    preset: z.enum(['none', 'fade', 'morph', 'push']),
    durationMS: z.number().int().min(0).max(10000),
    direction: z.enum(['left', 'right', 'up', 'down']),
  })
  .strict()
  .superRefine((t, ctx) => {
    if (t.preset === 'none' && t.durationMS !== 0) {
      ctx.addIssue({ code: 'custom', path: ['durationMS'], message: 'durationMS must be 0 when preset is none' });
    }
    if (t.preset !== 'none' && t.durationMS < 100) {
      ctx.addIssue({ code: 'custom', path: ['durationMS'], message: 'durationMS must be >= 100 for animated transitions' });
    }
  });

export function defaultSlideObjects(slide) {
  return [...(slide.mediaItems ?? []), ...(slide.shapeItems ?? []), ...(slide.chartItems ?? []), ...slide.items];
}

export const SlideSchema = z
  .object({
    id: UUIDSchema,
    title: documentString(512, { nonempty: true, singleLine: true }),
    items: z.array(TextItemSchema).max(10000),
    shapeItems: z.array(ShapeItemSchema).max(10000).optional(),
    chartItems: z.array(z.lazy(() => ChartItemSchema)).max(10000).optional(),
    mediaItems: z.array(MediaItemSchema).max(10000).optional(),
    layerOrder: z.array(UUIDSchema).max(10000).meta({ uniqueItems: true }).optional(),
    notes: documentString(16384, { nonempty: false }).optional(),
    backgroundColor: RGBASchema.optional(),
    backgroundGradient: GradientSchema.optional(),
    incomingTransition: TransitionSchema.optional(),
  })
  .strict()
  .superRefine((slide, ctx) => {
    if (slide.layerOrder === undefined) return;
    const objects = defaultSlideObjects(slide);
    if (slide.layerOrder.length !== objects.length) {
      ctx.addIssue({ code: 'custom', path: ['layerOrder'], message: 'layerOrder must include every object exactly once' });
      return;
    }
    const remaining = new Set(objects.map((item) => item.id.toLowerCase()));
    slide.layerOrder.forEach((objectID, index) => {
      if (!remaining.delete(objectID.toLowerCase())) {
        ctx.addIssue({ code: 'custom', path: ['layerOrder', index], message: 'Unknown or duplicate object ID in layerOrder' });
      }
    });
  });

export const DocumentSchema = z
  .object({
    slides: z.array(SlideSchema).min(1).max(500),
    mediaAssets: z.array(MediaAssetSchema).max(10000).optional(),
  })
  .strict()
  .superRefine((doc, ctx) => {
    const assets = doc.mediaAssets ?? [];
    const documentLimit = 6 * 1024 * 1024;
    if (assets.reduce((total, asset) => total + asset.bytes.length, 0) > documentLimit ||
        utf8Bytes(JSON.stringify(doc)) > documentLimit) {
      ctx.addIssue({ code: 'custom', message: '6 MiB document byte limit exceeded' });
      return;
    }
    const ids = new Set();
    const imageIDs = new Set();
    const referenced = new Set();
    let totalObjects = 0;

    const claimID = (value, path) => {
      const key = value.toLowerCase();
      if (ids.has(key)) {
        ctx.addIssue({ code: 'custom', path, message: `duplicate instance ID: ${value}` });
      }
      ids.add(key);
    };

    assets.forEach((asset, index) => {
      claimID(asset.id, ['mediaAssets', index, 'id']);
      imageIDs.add(asset.id.toLowerCase());
      const error = imageError(asset.kind, asset.bytes);
      if (error) ctx.addIssue({ code: 'custom', path: ['mediaAssets', index, 'bytes'], message: error });
    });

    doc.slides.forEach((slide, slideIndex) => {
      claimID(slide.id, ['slides', slideIndex, 'id']);
      if (slideIndex === 0 && slide.incomingTransition !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['slides', 0, 'incomingTransition'],
          message: 'first slide cannot have an incoming transition in this profile',
        });
      }
      const matches = new Set();
      for (const collection of ['items', 'shapeItems', 'chartItems', 'mediaItems']) {
        const objects = slide[collection] ?? [];
        totalObjects += objects.length;
        objects.forEach((item, index) => {
          const path = ['slides', slideIndex, collection, index];
          claimID(item.id, [...path, 'id']);
          const matchField = collection === 'items' ? 'morphID' : 'matchID';
          const match = (item[matchField] ?? item.id).toLowerCase();
          if (matches.has(match)) {
            const message = collection === 'items' ? 'duplicate morph match in slide' : 'duplicate matchID in slide';
            ctx.addIssue({ code: 'custom', path: [...path, matchField], message });
          }
          matches.add(match);
          if (collection !== 'mediaItems') return;
          const assetID = item.assetID.toLowerCase();
          if (!imageIDs.has(assetID)) {
            ctx.addIssue({ code: 'custom', path: [...path, 'assetID'], message: 'Unknown image assetID' });
          }
          referenced.add(assetID);
        });
      }
    });

    assets.forEach((asset, index) => {
      if (!referenced.has(asset.id.toLowerCase())) {
        ctx.addIssue({ code: 'custom', path: ['mediaAssets', index, 'id'], message: 'Unreferenced image asset' });
      }
    });
    if (totalObjects > 10000) {
      ctx.addIssue({ code: 'custom', path: ['slides'], message: 'deck object limit (10000) exceeded' });
    }
  });

// ============================================================================
// Layer 2: Structured AI Asset / Component Contract (.sldasset)
// Designed to empower AI Agents to generate parameterizable, editable, offline-
// safe, reusable Slide Studio assets without restricting creative freedom.
// ============================================================================

export const CodeParameterSchema = z
  .object({
    name: z
      .string()
      .regex(PARAM_NAME_REGEX, 'Parameter name must be lowercase alphanumeric/underscore identifier')
      .refine((n) => !RESERVED_PARAM_NAMES.has(n) && !n.startsWith('tex_'), 'Reserved parameter name'),
    minimum: z.number().finite().min(-10000).max(10000),
    maximum: z.number().finite().min(-10000).max(10000),
    value: z.number().finite(),
    label: utf8String(80, { nonempty: true, singleLine: true }).optional(),
  })
  .strict()
  .superRefine((p, ctx) => {
    if (p.minimum >= p.maximum) {
      ctx.addIssue({ code: 'custom', path: ['maximum'], message: 'maximum must be greater than minimum' });
    }
    if (p.value < p.minimum || p.value > p.maximum) {
      ctx.addIssue({ code: 'custom', path: ['value'], message: 'value must be within [minimum, maximum]' });
    }
  });

const nativeName = (maxBytes) => utf8String(maxBytes).refine(
  (name) => name.trim().length > 0 && !/[\p{Cc}\p{Cf}]/u.test(name),
  'Names cannot be blank or contain control characters'
);

const AssetCommonFields = {
  schemaVersion: AssetVersionSchema,
  id: UUIDSchema,
  title: utf8String(120, { nonempty: true, singleLine: true })
    .refine((title) => !/[\p{Cc}\p{Cf}]/u.test(title), 'Title must not contain control characters'),
  description: documentString(ANIMATION_LIMITS.description, { nonempty: false }).optional(),
  tags: z.array(utf8String(48, { nonempty: true, singleLine: true })).max(16).optional(),
  author: documentString(ANIMATION_LIMITS.author, { singleLine: true }).optional(),
  license: documentString(ANIMATION_LIMITS.license, { singleLine: true }).optional(),
  recommendedSize: z
    .object({
      width: z.number().finite().min(24).max(CANVAS.width),
      height: z.number().finite().min(24).max(CANVAS.height),
    })
    .strict()
    .optional(),
};

export const CodeComponentAssetSchema = z
  .object({
    ...AssetCommonFields,
    kind: z.literal('code_component'),
    language: z.enum(['javascript', 'glsl']),
    source: utf8String(64 * 1024).refine((source) => source.trim().length > 0, 'Source cannot be blank').refine(
      (src) => !EXTERNAL_URL_REGEX.test(src),
      'Code component must be offline self-contained (no external http/https URLs)'
    ),
    transparentBackground: z.boolean().default(true),
    parameters: z.array(CodeParameterSchema).max(12).default([]),
  })
  .strict()
  .superRefine((asset, ctx) => {
    const names = new Set();
    asset.parameters.forEach((p, idx) => {
      if (names.has(p.name)) {
        ctx.addIssue({ code: 'custom', path: ['parameters', idx, 'name'], message: `duplicate parameter: ${p.name}` });
      }
      names.add(p.name);
    });
  });

export const EditableTextSlotSchema = z
  .object({
    selector: utf8String(120, { nonempty: true, singleLine: true }),
    label: utf8String(80, { nonempty: true, singleLine: true }),
    defaultText: utf8String(2048, { nonempty: true }),
  })
  .strict();

export const CodeAnimationAssetSchema = z
  .object({
    ...AssetCommonFields,
    kind: z.literal('code_animation'),
    markup: documentString(ANIMATION_LIMITS.markup).refine(validAnimationMarkup, ANIMATION_DIAGNOSTICS.markup),
    stylesheet: documentString(ANIMATION_LIMITS.stylesheet, { nonempty: false })
      .refine((css) => !css.includes('<'), 'Stylesheet must contain pure CSS without HTML tags')
      .refine(offlineCSS, ANIMATION_DIAGNOSTICS.stylesheet)
      .default(''),
    transparentBackground: z.boolean().default(true),
    editableTextSlots: z.array(EditableTextSlotSchema).max(16).default([]),
  })
  .strict();

export const Scene3DVectorSchema = z
  .object({
    x: z.number().finite(),
    y: z.number().finite(),
    z: z.number().finite(),
  })
  .strict();

export const Scene3DPoseSchema = z
  .object({
    position: z
      .object({
        x: z.number().finite().min(-30).max(30),
        y: z.number().finite().min(-30).max(30),
        z: z.number().finite().min(-30).max(30),
      })
      .strict(),
    rotation: z
      .object({
        x: z.number().finite().min(-7200).max(7200),
        y: z.number().finite().min(-7200).max(7200),
        z: z.number().finite().min(-7200).max(7200),
      })
      .strict(),
    scale: z
      .object({
        x: z.number().finite().min(0.05).max(12),
        y: z.number().finite().min(0.05).max(12),
        z: z.number().finite().min(0.05).max(12),
      })
      .strict(),
  })
  .strict();

export const Scene3DMaterialSchema = z
  .object({
    color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Expected #RRGGBB'),
    metallic: z.number().finite().min(0).max(1).default(0.2),
    roughness: z.number().finite().min(0).max(1).default(0.45),
  })
  .strict();

export const Scene3DNodeSchema = z
  .object({
    id: z.string().regex(SCENE_NODE_ID_REGEX, '3D node id must match ^[a-z][a-z0-9-]{0,31}$'),
    name: nativeName(120),
    primitive: z.enum(['box', 'sphere', 'cylinder', 'cone', 'torus', 'plane', 'arch', 'roundedBox']),
    pose: Scene3DPoseSchema,
    material: Scene3DMaterialSchema,
  })
  .strict();

const Scene3DCameraSchema = z.strictObject({
  eye: z.strictObject({
    x: z.number().min(-60).max(60),
    y: z.number().min(-60).max(60),
    z: z.number().min(-60).max(60),
  }),
  target: Scene3DPoseSchema.shape.position,
  fov: z.number().min(18).max(90).default(40),
}).refine(
  ({ eye, target }) => Math.hypot(eye.x - target.x, eye.y - target.y, eye.z - target.z) >= 0.25,
  'Camera eye must be at least 0.25 units from target'
);

const Scene3DLightingSchema = z.strictObject({
  direction: z.strictObject({
    x: z.number().min(-10).max(10),
    y: z.number().min(-10).max(10),
    z: z.number().min(-10).max(10),
  }).refine((direction) => Math.hypot(direction.x, direction.y, direction.z) > 0.01, 'Invalid light direction'),
  color: Scene3DMaterialSchema.shape.color,
  intensity: z.number().min(0).max(3),
  ambient: z.number().min(0).max(1),
});

function sceneKeyframes(valueSchema, allowEmpty = false) {
  return z.array(z.strictObject({ at: z.number().min(0).max(1), value: valueSchema }))
    .min(allowEmpty ? 0 : 2).max(12)
    .refine((keys) => {
      if (keys.length === 0) return allowEmpty;
      return keys[0].at === 0 && keys.at(-1).at === 1 &&
        keys.every((key, index) => index === 0 || key.at > keys[index - 1].at);
    }, 'Keyframe times must increase strictly from 0 to 1');
}

function cameraSegmentIsSafe(start, end) {
  const axes = ['x', 'y', 'z'];
  const direction = axes.map((axis) => start.target[axis] - start.eye[axis]);
  const delta = axes.map((axis, index) => end.target[axis] - end.eye[axis] - direction[index]);
  const lengthSquared = delta.reduce((total, component) => total + component ** 2, 0);
  if (lengthSquared === 0) return true;
  const projection = direction.reduce((total, component, index) => total + component * delta[index], 0);
  const closest = Math.max(0, Math.min(1, -projection / lengthSquared));
  return Math.hypot(...direction.map((component, index) => component + delta[index] * closest)) >= 0.25;
}

const Scene3DTimelineSchema = z.strictObject({
  durationMS: z.number().int().min(500).max(60000),
  mode: z.enum(['once', 'loop', 'pingPong']),
  smooth: z.boolean(),
  camera: sceneKeyframes(Scene3DCameraSchema, true).refine(
    (keys) => keys.every((key, index) => index === 0 || cameraSegmentIsSafe(keys[index - 1].value, key.value)),
    'Interpolated camera eye must stay at least 0.25 units from target'
  ),
  nodes: z.array(z.strictObject({
    node: Scene3DNodeSchema.shape.id,
    keys: sceneKeyframes(Scene3DPoseSchema),
  })).max(16),
});

export const Scene3DAssetSchema = z
  .object({
    ...AssetCommonFields,
    kind: z.literal('scene_3d'),
    background: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    nodes: z.array(Scene3DNodeSchema).min(1).max(16),
    allowsOrbit: z.boolean().default(true),
    camera: Scene3DCameraSchema.optional(),
    lighting: Scene3DLightingSchema.optional(),
    timeline: Scene3DTimelineSchema.optional(),
  })
  .strict()
  .superRefine((scene, ctx) => {
    const ids = new Set();
    scene.nodes.forEach((node, index) => {
      if (ids.has(node.id)) {
        ctx.addIssue({ code: 'custom', path: ['nodes', index, 'id'], message: `duplicate 3D node id: ${node.id}` });
      }
      ids.add(node.id);
    });
    const tracks = new Set();
    scene.timeline?.nodes.forEach(({ node }, index) => {
      if (!ids.has(node) || tracks.has(node)) {
        ctx.addIssue({
          code: 'custom', path: ['timeline', 'nodes', index, 'node'],
          message: tracks.has(node) ? 'Duplicate node track' : 'Unknown scene node',
        });
      }
      tracks.add(node);
    });
  });

export const FlowingBackgroundAssetSchema = z
  .object({
    ...AssetCommonFields,
    kind: z.literal('flowing_background'),
    gradient: GradientSchema,
  })
  .strict();

export const ChartKindSchema = z.enum([
  'table', 'column', 'bar', 'line', 'area', 'pie', 'doughnut', 'scatter', 'bubble', 'combo', 'radar',
  'stock', 'surface', 'treemap', 'sunburst', 'histogram', 'pareto', 'box', 'waterfall', 'funnel', 'map',
  'radialGauge', 'rose', 'ridge', 'voxel3D', 'auraQuadrant', 'stream',
]);
export const GLASS_CHART_THEMES = Object.freeze(['clearGlass', 'frostedGlass']);
export const ChartGlassFinishSchema = z.enum(['engraved', 'segmented', 'shapeOnly']);
export const ENGRAVED_CHART_KINDS = Object.freeze([
  'table', 'column', 'bar', 'combo', 'histogram', 'pareto', 'waterfall', 'pie',
  'doughnut', 'treemap', 'sunburst', 'funnel', 'rose', 'map', 'area', 'stream',
]);
export const DETAILED_CHART_VERSION = 180;
export const ChartThemeSchema = z.enum([
  'obsidianGlow', 'neonAurora', 'nordicGold', 'acidVolt', 'cyberRose', 'nebulaRidge',
  'frostedCobalt', 'etherealAura', 'arcticVoxel', 'solarThermal', 'opticPrism',
  ...GLASS_CHART_THEMES,
]);
const ChartOffsetSchema = z.number().finite().min(-1.5).max(1.5).nullish();
export const ChartLayoutOffsetsSchema = z.strictObject({
  titleOffsetX: ChartOffsetSchema,
  titleOffsetY: ChartOffsetSchema,
  legendOffsetX: ChartOffsetSchema,
  legendOffsetY: ChartOffsetSchema,
});
const ChartAlignmentSchema = z.enum(['leading', 'center', 'trailing']);
const ChartFormatSchema = z.enum(['general', 'integer', 'decimal', 'percent', 'currency']);
const ChartValueSchema = z.number().min(-1e15).max(1e15);
const ChartIndexSchema = z.number().int().min(0).max(63);
function dictionary(keySchema, valueSchema, maximum) {
  const record = z.record(keySchema, valueSchema);
  return z.preprocess((input, ctx) => {
    if (input && typeof input === 'object') {
      const prototype = Object.getPrototypeOf(input);
      if ((prototype !== Object.prototype && prototype !== null) || Object.hasOwn(input, '__proto__')) {
        ctx.addIssue({ code: 'custom', message: 'Expected a plain dictionary without prototype keys' });
        return z.NEVER;
      }
      if (maximum !== undefined && Object.keys(input).length > maximum) {
        ctx.addIssue({ code: 'custom', message: 'Too many entries; maximum is ' + maximum });
        return z.NEVER;
      }
    }
    return input;
  }, maximum === undefined ? record : record.meta({ maxProperties: maximum }));
}

const ChartKeySchema = z.string().regex(/^(0|[1-9]\d{0,4})$/);
const ChartColorSchema = RGBASchema.safeExtend({ opacity: z.literal(1) });
const ChartPaletteSchema = z.strictObject({
  surface: ChartColorSchema,
  foreground: ChartColorSchema,
  series: z.array(ChartColorSchema).length(4),
});

const chartOpacity = z.number().finite().min(0).max(1);
const barCornerRadius = z.number().finite().min(0).max(40);
const chartFontSize = z.number().finite().min(6).max(100);
const styleRequirements = { minProperties: 1 };
export const ChartElementStyleSchema = z.strictObject({
  color: RGBASchema.optional(),
  strokeColor: RGBASchema.optional(),
  opacity: chartOpacity.optional(),
  fontSize: chartFontSize.optional(),
  lineWidth: z.number().finite().min(0).max(15).optional(),
  scale: z.number().finite().min(0.25).max(3).optional(),
  barCornerRadius: barCornerRadius.optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  lineStyle: z.enum(['solid', 'dashed', 'dotted']).optional(),
}).refine(style => Object.values(style).some(value => value !== undefined),
  'Expected a non-empty chart element style').meta(styleRequirements).register(assetGuideMetadata, styleRequirements);

export const ChartElementIDSchema = z.string().regex(/^(?!__proto__$)[A-Za-z0-9._-]{1,112}$/);
const maximumStyles = 16384;
const chartStyles = dictionary(ChartElementIDSchema, ChartElementStyleSchema, maximumStyles)
  .register(assetGuideMetadata, { maxProperties: maximumStyles });
export const ChartAppearanceSchema = z.strictObject({
  glassFinish: ChartGlassFinishSchema.nullish(),
  bodyOpacity: chartOpacity.nullish(),
  barCornerRadius: barCornerRadius.nullish(),
  showXTicks: z.boolean().nullish(),
  showYTicks: z.boolean().nullish(),
  elementStyles: chartStyles.nullish(),
});
const appearanceKeys = Object.keys(ChartAppearanceSchema.shape);
const chartDesignChanges = ChartAppearanceSchema.extend({ theme: ChartThemeSchema.nullish() });

export function usesDetailedChartAppearance(design) {
  return GLASS_CHART_THEMES.includes(design.theme) || appearanceKeys.some(key => design[key] != null);
}

export const ChartDesignSchema = z.strictObject({
  kind: ChartKindSchema,
  previousChart: ChartKindSchema.optional(),
  chartTitleVisible: z.boolean().optional(),
  stack: z.enum(['grouped', 'stacked', 'percent']),
  motion: z.enum(['none', 'grow', 'categories', 'series', 'sweep']),
  duration: z.number().min(0.1).max(12),
  interactive: z.boolean(),
  playbackInterval: z.number().min(0.25).max(10).optional(),
  showTitle: z.boolean(),
  showLegend: z.boolean(),
  legendPosition: z.enum(['top', 'bottom', 'leading', 'trailing']).optional(),
  ...ChartLayoutOffsetsSchema.shape,
  ...chartDesignChanges.shape,
  showLabels: z.boolean(),
  grid: z.boolean(),
  showAxis: z.boolean(),
  points: z.boolean(),
  curve: z.enum(['none', 'straight', 'smooth']),
  fillRadar: z.boolean(),
  depth: z.boolean(),
  wireframe: z.boolean(),
  contour: z.boolean(),
  explode: z.boolean(),
  pieSplit: z.enum(['none', 'pie', 'bar']),
  hole: z.number().min(0.1).max(0.92),
  lineWidth: z.number().min(0.5).max(15),
  gap: z.number().min(0).max(0.85),
  bins: z.number().int().min(0).max(100),
  showTotal: z.boolean(),
  volume: z.boolean(),
  xTitle: utf8String(256, { nonempty: false }),
  yTitle: utf8String(256, { nonempty: false }),
  minimum: ChartValueSchema.optional(),
  maximum: ChartValueSchema.optional(),
  format: ChartFormatSchema,
  decimals: z.number().int().min(0).max(8),
  fontSize: chartFontSize,
  fontName: utf8String(256, { nonempty: false }),
  colors: z.array(RGBASchema).max(128),
  foreground: RGBASchema.optional(),
  background: RGBASchema.optional(),
  transparentBackground: z.boolean(),
  fillHeader: z.boolean(),
  plots: dictionary(ChartKeySchema.refine((key) => Number(key) < 64), z.enum(['column', 'line', 'area'])),
  secondary: z.array(ChartIndexSchema).max(64),
  firstRowHeader: z.boolean(),
  firstColumnHeader: z.boolean(),
  banded: z.boolean(),
  borders: z.boolean(),
  alignment: ChartAlignmentSchema,
  borderWidth: z.number().min(0).max(12),
  borderColor: RGBASchema.optional(),
  selectedSeries: ChartIndexSchema,
  pairedX: z.boolean(),
}).refine(({ minimum, maximum }) => minimum === undefined || maximum === undefined || minimum < maximum,
  'Chart minimum must be less than maximum');

const CellStyleSchema = z.strictObject({
  fill: RGBASchema.optional(),
  ink: RGBASchema.optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  alignment: ChartAlignmentSchema.optional(),
  fontSize: z.number().min(2).max(256).optional(),
  format: ChartFormatSchema.optional(),
});

const WorksheetCellSchema = documentString(8192, { nonempty: false });
const WorksheetRowSchema = z.number().int().min(0).max(1000);
export const ChartCellEditsSchema = z.array(z.strictObject({
  row: WorksheetRowSchema,
  column: ChartIndexSchema,
  value: WorksheetCellSchema,
})).min(1).max(16384);

const ChartTargetSchema = documentString(512, { singleLine: true }).refine(value => !/[\v\f]/.test(value));
export const ChartEditSchema = z.strictObject({
  slide: ChartTargetSchema,
  object: ChartTargetSchema,
  cells: ChartCellEditsSchema.max(128).optional(),
  offsets: ChartLayoutOffsetsSchema.optional(),
  design: chartDesignChanges.optional(),
});

const WorksheetSchema = z.strictObject({
  cells: z.array(z.array(WorksheetCellSchema).min(1).max(64)).min(1).max(1001),
  design: ChartDesignSchema,
  styles: dictionary(ChartKeySchema, CellStyleSchema),
  spans: z.array(z.strictObject({
    row: WorksheetRowSchema,
    column: ChartIndexSchema,
    rows: z.number().int().min(1).max(1001),
    columns: z.number().int().min(1).max(64),
  })).max(8192),
  columnWidths: dictionary(ChartKeySchema, z.number().min(2).max(5000)),
  rowHeights: dictionary(ChartKeySchema, z.number().min(2).max(5000)),
  categoryColumn: ChartIndexSchema,
  plottedColumns: z.array(ChartIndexSchema).max(63),
}).refine((sheet) => {
  const rows = sheet.cells.length;
  const columns = sheet.cells[0]?.length ?? 0;
  if (rows * columns > 16384 || sheet.cells.some((row) => row.length !== columns)) return false;
  if (sheet.categoryColumn < 0 || sheet.categoryColumn >= columns) return false;
  if (new Set(sheet.plottedColumns).size !== sheet.plottedColumns.length) return false;
  if (sheet.plottedColumns.some((column) => column < 0 || column >= columns || column === sheet.categoryColumn)) return false;
  if (Object.keys(sheet.styles).some((key) => Math.floor(Number(key) / 64) >= rows || Number(key) % 64 >= columns) ||
      Object.keys(sheet.columnWidths).some((key) => Number(key) >= columns) ||
      Object.keys(sheet.rowHeights).some((key) => Number(key) >= rows)) return false;
  let bytes = 0;
  for (const row of sheet.cells) {
    for (const cell of row) bytes += utf8Bytes(cell);
    if (bytes > 2097152) return false;
  }
  const occupied = new Set();
  for (const span of sheet.spans) {
    if (span.row + span.rows > rows || span.column + span.columns > columns) return false;
    for (let row = span.row; row < span.row + span.rows; row++) {
      for (let column = span.column; column < span.column + span.columns; column++) {
        const key = row * 64 + column;
        if (occupied.has(key)) return false;
        occupied.add(key);
      }
    }
  }
  return true;
}, { message: 'Invalid worksheet dimensions, column selection, cell limits or spans', abort: true });

function worksheetNumber(raw) {
  let value = raw.trim();
  if (!value || value === '—' || value === '–') return null;
  const percent = /[%％]$/.test(value);
  if (percent) value = value.slice(0, -1);
  if (value.startsWith('(') && value.endsWith(')')) value = '-' + value.slice(1, -1);
  value = value.replaceAll('−', '-').replace(/^[¥￥$€£]/, '').trim();
  if (value.includes(',')) {
    if (!/^[+-]?\d+(,\d{3})+(\.\d*)?$/.test(value)) return NaN;
    value = value.replaceAll(',', '');
  }
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) return NaN;
  const number = Number(value);
  if (!Number.isFinite(number) || Math.abs(number) > 1e15) return NaN;
  return percent ? number / 100 : number;
}

export function worksheetCache(worksheet) {
  const { cells, categoryColumn, design } = worksheet;
  const { kind, firstRowHeader, pairedX } = design;
  const categories = [];
  const series = [];
  if (kind === 'table') return { categories, series };
  const rows = firstRowHeader ? cells.slice(1) : cells;
  if (!rows.length || (kind === 'radar' && rows.length < 3)) return null;
  const single = cells[0].length === 1;
  const hierarchy = kind === 'treemap' || kind === 'sunburst';
  const bubble = kind === 'bubble';
  const usesX = bubble || kind === 'scatter';
  const positive = hierarchy || ['pie', 'doughnut', 'funnel', 'pareto', 'radialGauge', 'rose'].includes(kind);
  const numbers = rows.map((row) => row.map(worksheetNumber));
  let columns = worksheet.plottedColumns;
  if (usesX && pairedX) {
    columns = [];
    for (let index = 1; index < cells[0].length; index += bubble ? 3 : 2) columns.push(index);
  } else if (!columns.length) {
    columns = cells[0].map((cell, index) => index).filter((column) =>
      (single || column !== categoryColumn) && numbers.some((row) => Number.isFinite(row[column])));
  }
  if (hierarchy) columns = columns.slice(-1);
  if (!columns.length || (hierarchy && columns[0] === 0)) return null;
  for (const [index, row] of rows.entries()) {
    let label = row[categoryColumn];
    if (hierarchy) label = row.slice(0, columns[0]).filter(Boolean).join(' / ');
    else if (single || !label) label = String(index + 1);
    categories.push(label);
  }
  for (const [index, column] of columns.entries()) {
    if (bubble && !pairedX && index % 2 === 1) continue;
    const sizeColumn = pairedX ? column + 1 : columns[index + 1];
    if (bubble && !(sizeColumn < cells[0].length)) return null;
    const missing = [];
    const values = [];
    const coordinates = [];
    const sizes = [];
    for (const [rowIndex, row] of numbers.entries()) {
      const value = row[column];
      const coordinate = single ? rowIndex + 1 : row[pairedX ? column - 1 : categoryColumn];
      const size = row[sizeColumn];
      if (Number.isNaN(value) || (positive && value < 0) || (usesX && Number.isNaN(coordinate)) ||
          (bubble && (Number.isNaN(size) || size < 0))) return null;
      if (value === null || (usesX && coordinate === null) || (bubble && size === null)) missing.push(rowIndex);
      values.push(value ?? 0);
      if (usesX) coordinates.push(coordinate ?? 0);
      if (bubble) sizes.push(size ?? 0);
    }
    if (missing.length === rows.length) continue;
    const prefix = column >= 26 ? String.fromCharCode(64 + Math.floor(column / 26)) : '';
    const label = (firstRowHeader && cells[0][column].trim()) || prefix + String.fromCharCode(65 + column % 26);
    const entry = { name: label, column, values };
    if (usesX) entry.x = coordinates;
    if (bubble) entry.sizes = sizes;
    if (missing.length) entry.missing = missing;
    series.push(entry);
  }
  if (!series.length) return null;
  if (kind === 'stock' && (series.length < 3 || series.length > 5 || series.length !== columns.length ||
      !rows.some((row, index) => series.every((entry) => !entry.missing?.includes(index))))) return null;
  if (kind === 'surface' && (series.length < 2 || rows.length < 2 || series.some((entry) => entry.missing))) return null;
  const active = series[Math.min(design.selectedSeries, series.length - 1)];
  if (positive && !active?.values.some(value => value > 0)) return null;
  return { categories, series };
}

function matchesWorksheet({ worksheet, categories, series }) {
  const cache = worksheetCache(worksheet);
  if (!cache || categories.length !== cache.categories.length || series.length !== cache.series.length) return false;
  if (categories.some((label, index) => label !== cache.categories[index])) return false;
  for (const [index, expected] of cache.series.entries()) {
    const actual = series[index];
    if (actual.column !== expected.column || actual.name !== expected.name) return false;
    for (const key of ['values', 'x', 'sizes', 'missing']) {
      if (actual[key]?.length !== expected[key]?.length) return false;
      if (expected[key]?.some((value, offset) => value !== actual[key][offset])) return false;
    }
  }
  return true;
}

const ChartNameSchema = nativeName(48);
const SimpleChartDataSchema = z.strictObject({
  worksheet: z.never().optional(),
  title: nativeName(128),
  unit: utf8String(24, { nonempty: false }).refine((unit) => !/[\p{Cc}\p{Cf}]/u.test(unit)).default(''),
  categories: z.array(ChartNameSchema).min(2).max(8),
  series: z.array(z.strictObject({
    name: ChartNameSchema,
    values: z.array(z.number().min(0).max(1e9)).min(2).max(8),
  })).min(1).max(4),
  palette: ChartPaletteSchema.optional(),
}).superRefine(({ categories, series }, context) => {
  for (const [key, names] of [['categories', categories], ['series', series.map((entry) => entry.name)]]) {
    if (new Set(names.map((name) => name.normalize())).size !== names.length) {
      context.addIssue({ code: 'custom', path: [key], message: 'Chart names must be unique' });
    }
  }
  series.forEach((entry, index) => {
    if (entry.values.length !== categories.length) {
      context.addIssue({ code: 'custom', path: ['series', index, 'values'], message: 'Expected one value per category' });
    }
  });
});

const WorksheetChartDataSchema = z.strictObject({
  title: utf8String(512, { nonempty: false }),
  unit: utf8String(128, { nonempty: false }).default(''),
  categories: z.array(z.string()).max(1001),
  series: z.array(z.strictObject({
    name: utf8String(8192),
    values: z.array(ChartValueSchema).min(1).max(1001),
    column: ChartIndexSchema,
    x: z.array(ChartValueSchema).max(1001).optional(),
    sizes: z.array(ChartValueSchema.nonnegative()).max(1001).optional(),
    missing: z.array(z.number().int().min(0).max(1000)).max(1001).optional(),
  })).max(63),
  palette: ChartPaletteSchema.optional(),
  worksheet: WorksheetSchema,
}).refine(matchesWorksheet, 'Chart categories and series must match the native worksheet');

export const ChartDataSchema = z.union([SimpleChartDataSchema, WorksheetChartDataSchema]);
export const ChartItemSchema = z.strictObject({
  id: UUIDSchema,
  matchID: UUIDSchema,
  data: z.union(ChartDataSchema.options.map(schema => schema.safeExtend({ unit: schema.shape.unit.removeDefault() }))),
  keepsOriginalPalette: z.boolean().optional(),
  x: ShapeItemSchema.shape.x,
  y: ShapeItemSchema.shape.y,
  width: ShapeItemSchema.shape.width,
  height: z.number().finite().min(18).max(CANVAS.height),
  rotationDegrees: RotationSchema.optional(),
}).refine(item => (item.data.worksheet || (item.width >= 320 && item.height >= 220)) &&
  item.x + item.width <= CANVAS.width && item.y + item.height <= CANVAS.height,
  'Chart must fit the canvas and meet its minimum size');
export const ChartOptionsSchema = z.strictObject(ChartItemSchema.shape).omit({ id: true, data: true }).partial();

const detailedDesign = {
  anyOf: [
    { required: ['theme'], properties: { theme: { enum: GLASS_CHART_THEMES } } },
    ...appearanceKeys.map(key => ({ required: [key] })),
  ],
};
export const ChartAssetSchema = z.strictObject({
  ...AssetCommonFields,
  kind: z.literal('chart'),
  chartData: ChartDataSchema,
}).refine(asset => {
  const design = asset.chartData.worksheet?.design;
  return !design || asset.schemaVersion === ASSET_SCHEMA_VERSION ||
    (!GLASS_CHART_THEMES.includes(design.theme) && !appearanceKeys.some(key => Object.hasOwn(design, key)));
}, { path: ['schemaVersion'], message: 'Detailed chart appearance requires schemaVersion 0.3' })
  .meta({
    if: { properties: { chartData: { required: ['worksheet'], properties: {
      worksheet: { properties: { design: detailedDesign } },
    } } } },
    then: { properties: { schemaVersion: { const: ASSET_SCHEMA_VERSION } } },
  });

const AssetShapeShadowSchema = z.strictObject({
  color: RGBASchema,
  x: z.number().min(-128).max(128),
  y: z.number().min(-128).max(128),
  blur: z.number().min(0).max(128),
  spread: z.number().min(-64).max(64),
});

const AssetGeometryFields = {
  x: z.number().min(-3840),
  y: z.number().min(-2160),
  width: z.number().min(24).max(5760),
  height: z.number().min(24).max(3240),
};

function fitsNativePasteboard(item) {
  return item.x + item.width <= 5760 && item.y + item.height <= 3240;
}

const AssetShapeStyleSchema = ShapeStyleSchema.safeExtend({
  svgAppearance: z.strictObject({
    rule: z.enum(['nonzero', 'evenodd']),
    cap: z.enum(['butt', 'round', 'square']),
    join: z.enum(['miter', 'round', 'bevel']),
    miterLimit: z.number().min(1).max(32),
  }).optional(),
  insetShadows: z.array(AssetShapeShadowSchema).min(1).max(3).optional(),
  outerShadows: z.array(AssetShapeShadowSchema).min(1).max(3).optional(),
  backdropGlass: z.strictObject({
    blur: z.number().min(0).max(64),
    saturation: z.number().min(0).max(3),
  }).optional(),
  rimLight: z.strictObject({
    softSideAngle: z.number().min(0).max(360),
    lineWidth: z.number().min(1).max(40),
    blur: z.number().min(4).max(160),
    tint: z.number().min(0).max(1),
    halo: z.number().min(0).max(1),
    grain: z.number().min(0).max(0.25),
    movement: z.number().min(0).max(100),
    haloColor: RGBASchema,
    lineColor: RGBASchema,
    topColor: RGBASchema.optional(),
    bottomColor: RGBASchema.optional(),
  }).optional(),
});

const AssetContourSchema = z.strictObject({
  segments: z.array(z.strictObject({
    command: z.enum(['M', 'L', 'Q', 'C', 'Z']),
    values: z.array(z.number().min(0).max(1000)).max(6),
  })).min(2).max(384).refine((segments) => {
    const arity = { M: 2, L: 2, Q: 4, C: 6, Z: 0 };
    let open = false;
    let draws = false;
    for (const { command, values } of segments) {
      if (values.length !== arity[command]) return false;
      if (command === 'M') {
        if (open && !draws) return false;
        open = true;
        draws = false;
      } else if (!open) {
        return false;
      } else if (command === 'Z') {
        if (!draws) return false;
        open = false;
      } else {
        draws = true;
      }
    }
    return draws;
  }, 'Invalid shape contour commands or coordinates'),
});

export const ShapeAssetSchema = z
  .object({
    ...AssetCommonFields,
    kind: z.literal('shape'),
    shapeItem: z.strictObject({
      ...ShapeItemSchema.shape,
      ...AssetGeometryFields,
      style: AssetShapeStyleSchema,
      contour: AssetContourSchema.optional(),
      followsTheme: z.boolean().optional(),
    }).refine(fitsNativePasteboard, 'Shape must fit the native pasteboard')
      .refine((item) => item.cornerRadius === undefined || item.kind === 'roundedRectangle', {
        path: ['cornerRadius'], message: 'cornerRadius is only supported on roundedRectangle shapes',
      }),
  })
  .strict();

const AssetTextStyleSchema = TextStyleSchema.safeExtend({
  referenceFontID: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  installedFontPostScriptName: z.string().max(127).regex(/^(?!\.)[A-Za-z0-9_.+-]+$/).optional(),
}).refine((style) => !(style.referenceFontID && style.installedFontPostScriptName),
  'Only one font reference can be supplied');

const FluidRuleSchema = z.strictObject({
  minimum: z.number().min(4).max(480),
  percent: z.number().min(0.1).max(100),
  maximum: z.number().min(4).max(480),
  axis: z.enum(['vw', 'vh']),
}).refine((rule) => rule.minimum <= rule.maximum, 'minimum cannot exceed maximum');

const AssetTextBoxSchema = TextBoxStyleSchema.safeExtend({
  typingStyle: AssetTextStyleSchema.optional(),
  fluidTypography: z.strictObject({
    standard: FluidRuleSchema,
    portrait: FluidRuleSchema.optional(),
    shortLandscape: z.strictObject({
      maximumHeight: z.number().int().min(240).max(1200),
      rule: FluidRuleSchema,
    }).optional(),
  }).optional(),
}).meta(dashWidthCondition);

const dashedTextItem = {
  type: 'object',
  required: ['boxStyle'],
  properties: { boxStyle: hasBorderDash },
};

export const TextAssetSchema = z
  .object({
    ...AssetCommonFields,
    kind: z.literal('text'),
    textItem: z.strictObject({
      ...TextItemSchema.shape,
      ...AssetGeometryFields,
      text: utf8String(131072, { nonempty: false }),
      textRuns: z.array(TextRunSchema.safeExtend({ style: AssetTextStyleSchema })).min(1).max(2048).optional(),
      boxStyle: AssetTextBoxSchema.optional(),
      themeInk: z.enum(['foreground', 'secondary', 'link', 'accent', 'accentSecondary']).optional(),
    }).refine(fitsNativePasteboard, 'Text must fit the native pasteboard')
      .refine((item) => !item.textRuns || item.textRuns.map((run) => run.text).join('') === item.text, {
        path: ['textRuns'], message: 'Concatenated textRuns text must exactly match item text',
      }),
  })
  .strict()
  .refine((asset) => asset.schemaVersion === ASSET_SCHEMA_VERSION || asset.textItem.boxStyle?.borderDash === undefined, {
    path: ['textItem', 'boxStyle', 'borderDash'],
    message: `borderDash requires schemaVersion ${ASSET_SCHEMA_VERSION}`,
  })
  .meta({
    if: { properties: { textItem: dashedTextItem } },
    then: { properties: { schemaVersion: { const: ASSET_SCHEMA_VERSION } } },
  });

const referenceKeyPattern = /^(?!\.{1,2}$)(?!.*(?:^|[.:\[\]])(?:__proto__|prototype|constructor)(?:$|[.:\[\]]))[^/\\\u0000-\u001f\u007f-\u009f]+$/;
const referenceKey = (limit) => documentString(limit).min(1).max(limit)
  .regex(referenceKeyPattern, 'Expected a data key, not a path or prototype property');
const referenceText = documentString(8192, { nonempty: false }).max(8192)
  .regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]*$/, 'Expected plain text')
  .refine((text) => !/\p{Cf}/u.test(text), 'Text must not contain format controls');

const unitFraction = z.number().min(0).max(1);
const positiveFraction = unitFraction.positive();
const cropSelection = z.tuple([
  z.tuple([unitFraction, unitFraction]),
  z.tuple([positiveFraction, positiveFraction]),
]).refine(([[left, top], [width, height]]) => left + width <= 1 && top + height <= 1,
  'Crop selection must fit inside the image');

const CreativeImageSchema = z.strictObject({
  name: documentString(720).min(1).max(720),
  origin: documentString(ASSET_PAYLOAD_LIMIT).regex(/^https?:\/\/[^\s\\/][^\s\\]*$/).refine((origin) => {
    if (/[\p{Cc}\p{Cf}]/u.test(origin)) return false;
    try {
      const url = new URL(origin);
      return Boolean(url.hostname) && (url.protocol === 'https:' || url.protocol === 'http:');
    } catch {
      return false;
    }
  }, 'Expected an HTTP or HTTPS origin').optional(),
  bytes: z.string().min(4).max(ASSET_PAYLOAD_LIMIT).regex(/^(?:iVBORw0KGgo|\/9j\/)[A-Za-z0-9+/]*={0,2}$/).superRefine((bytes, ctx) => {
    const error = imageError(bytes.startsWith('iVBORw0KGgo') ? 'png' : 'jpeg', bytes);
    if (error) ctx.addIssue({ code: 'custom', message: error });
  }).meta({ contentEncoding: 'base64' }),
  crop: z.strictObject({
    focusX: unitFraction,
    focusY: unitFraction,
    zoom: z.number().min(1).max(3),
    selection: cropSelection.optional(),
  }),
});

const CreativeImageItemSchema = z.strictObject({
  id: referenceKey(100),
  originalIndex: z.number().int().min(0).max(159).optional(),
  aspect: z.number().min(0.1).max(10).optional(),
  isIcon: z.boolean().optional(),
  replacement: CreativeImageSchema.optional(),
}).refine((item) => item.originalIndex !== undefined || item.replacement !== undefined,
  'Expected originalIndex or replacement').meta({
  anyOf: [
    { required: ['originalIndex'], properties: { originalIndex: true } },
    { required: ['replacement'], properties: { replacement: true } },
  ],
});

const CreativeImagesSchema = dictionary(referenceKey(96), z.array(CreativeImageItemSchema).max(160), 16)
  .superRefine((groups, ctx) => {
    const ids = new Set();
    let count = 0;
    for (const [group, items] of Object.entries(groups)) {
      count += items.length;
      if (count > 160) {
        ctx.addIssue({ code: 'custom', message: 'At most 160 image items across all groups' });
        return;
      }
      items.forEach((item, index) => {
        const id = item.id.normalize('NFC');
        if (ids.has(id)) ctx.addIssue({ code: 'custom', path: [group, index, 'id'], message: 'Duplicate image item ID' });
        ids.add(id);
      });
    }
  });

export const ReactReferenceAssetSchema = z.strictObject({
  ...AssetCommonFields,
  schemaVersion: z.literal(ASSET_SCHEMA_VERSION),
  kind: z.literal('react_reference'),
  transparentBackground: z.boolean().optional(),
  reactReference: z.strictObject({
    name: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,119}$/),
    revision: z.string().regex(/^[0-9a-f]{40}$/),
    variant: z.enum(['JS-CSS', 'JS-TW', 'TS-CSS', 'TS-TW']),
    text: referenceText.optional(),
    textParameters: dictionary(referenceKey(320), referenceText, 160)
      .refine((values) => Object.values(values).reduce((sum, value) => sum + utf8Bytes(value), 0) <= 131072,
        'Text parameter values exceed 131072 UTF-8 bytes').optional(),
    creativeTrigger: z.enum(['click', 'hover']).optional(),
    creativeImages: CreativeImagesSchema.optional(),
  }),
});

// The SDK transports the PDF as opaque data. The native importer validates
// the page count and dimensions and derives the raster preview locally.
export const VectorDrawingAssetSchema = z.strictObject({
  ...AssetCommonFields,
  schemaVersion: z.literal(ASSET_SCHEMA_VERSION),
  kind: z.literal('vector_drawing'),
  vectorPDF: z.string().min(16).max(ASSET_PAYLOAD_LIMIT).regex(/^JVBERi0[A-Za-z0-9+/]*={0,2}$/)
    .refine(value => {
      if (value.length > ASSET_PAYLOAD_LIMIT || value.length % 4) return false;
      const pdf = Buffer.from(value, 'base64');
      return pdf.toString('base64') === value && pdf.subarray(-1024).toString('latin1').trimEnd().endsWith('%%EOF');
    }, 'Expected canonical base64 PDF data')
    .meta({ contentEncoding: 'base64', contentMediaType: 'application/pdf' }),
});

export const AssetSchema = z.discriminatedUnion('kind', [
  TextAssetSchema,
  CodeComponentAssetSchema,
  CodeAnimationAssetSchema,
  Scene3DAssetSchema,
  FlowingBackgroundAssetSchema,
  ChartAssetSchema,
  ShapeAssetSchema,
  ReactReferenceAssetSchema,
  VectorDrawingAssetSchema,
]);

const catalogFields = ['id', 'author', 'license', 'description', 'tags', 'recommendedSize'];
export const NATIVE_OMITTED_FIELDS = Object.freeze({
  code_component: [...catalogFields, 'parameters[].label'],
  code_animation: [...catalogFields, 'editableTextSlots'],
  scene_3d: [...catalogFields],
  flowing_background: [...catalogFields, 'title'],
  chart: [...catalogFields, 'title'],
  shape: [...catalogFields, 'title', 'shapeItem.id', 'shapeItem.matchID'],
  text: [...catalogFields, 'title', 'textItem.id', 'textItem.morphID'],
  react_reference: [],
  vector_drawing: [],
});
