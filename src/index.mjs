// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zhi Luo
import { randomUUID, createHash } from 'node:crypto';
import { zipSync, unzipSync } from 'fflate';
import { z } from 'zod';
import { encodeImage } from './image.mjs';
import { prepareAnimation } from './animation-source.mjs';
import {
  CANVAS,
  SCHEMA_VERSION,
  ASSET_SCHEMA_VERSION,
  ASSET_PAYLOAD_LIMIT,
  AssetVersionSchema,
  NATIVE_ASSET_SIZES,
  NATIVE_OMITTED_FIELDS,
  ChartCellEditsSchema,
  ChartEditSchema,
  ChartOptionsSchema,
  ChartDataSchema,
  ChartDesignSchema,
  GLASS_CHART_THEMES,
  ENGRAVED_CHART_KINDS,
  ChartElementIDSchema,
  ChartElementStyleSchema,
  DETAILED_CHART_VERSION,
  usesDetailedChartAppearance,
  defaultSlideObjects,
  worksheetCache,
  DocumentSchema,
  AssetSchema,
  GradientSchema,
  ShapeItemSchema,
  ImageNameSchema,
} from './schemas.mjs';

export { CANVAS, SCHEMA_VERSION, ASSET_SCHEMA_VERSION, DocumentSchema, AssetSchema };

const id = () => randomUUID().toUpperCase();
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const DETERMINISTIC_DATE = new Date('2001-01-01T00:00:00Z');

const MESH_PRESET_COLORS = Object.freeze({
  sunrise: ['#4CA0D2', '#F7BE7C', '#D94B2B'],
  forest: ['#82C23E', '#24B395', '#EEF3EB'],
  ocean: ['#0B61F4', '#35B6E9', '#202C68'],
  sunset: ['#FF7A18', '#FF1E7A', '#360B22'],
  aurora: ['#0E334A', '#1DE9B6', '#7C4DFF'],
  lavender: ['#2C2268', '#C7A6E2', '#FF92A8'],
  amber: ['#2B1910', '#F4A236', '#FFF1D4'],
  obsidian: ['#0B101D', '#3B4F6B', '#C7D5E8'],
});

function formatZodError(err) {
  const issues = err?.issues ?? [];
  if (!issues.length) return String(err?.message ?? err);
  return issues
    .map((issue) => {
      const path = issue.path?.length ? issue.path.join('.') : 'document';
      return `${path}: ${issue.message}`;
    })
    .join('; ');
}

export function color(hex, opacity = 1) {
  if (typeof hex !== 'string' || !HEX_COLOR.test(hex)) {
    throw new TypeError('color: expected #RRGGBB');
  }
  if (typeof opacity !== 'number' || !Number.isFinite(opacity) || opacity < 0 || opacity > 1) {
    throw new TypeError('color: opacity must be between 0 and 1');
  }
  return {
    red: parseInt(hex.slice(1, 3), 16) / 255,
    green: parseInt(hex.slice(3, 5), 16) / 255,
    blue: parseInt(hex.slice(5, 7), 16) / 255,
    opacity,
  };
}

function parseInput(schema, input) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new TypeError(formatZodError(parsed.error));
  return parsed.data;
}

const gradientOptions = z.strictObject(GradientSchema.shape).omit({ stops: true }).partial();

export function meshGradient(presetOrColors = 'ocean', options = {}) {
  const settings = parseInput(gradientOptions, options);
  const kind = settings.kind ?? 'mesh';
  if (settings.meshPreset !== undefined && kind !== 'mesh') {
    throw new TypeError('meshPreset requires a mesh gradient');
  }
  let preset;
  let hexStops;
  if (typeof presetOrColors === 'string') {
    if (settings.meshPreset !== undefined && settings.meshPreset !== presetOrColors) {
      throw new TypeError('Conflicting mesh presets');
    }
    if (!Object.hasOwn(MESH_PRESET_COLORS, presetOrColors)) {
      throw new TypeError(`meshGradient: unknown preset "${presetOrColors}"`);
    }
    preset = presetOrColors;
    hexStops = MESH_PRESET_COLORS[preset];
  } else if (Array.isArray(presetOrColors) && presetOrColors.length >= 2 && presetOrColors.length <= 8) {
    hexStops = presetOrColors;
    preset = settings.meshPreset ?? 'ocean';
  } else {
    throw new TypeError('meshGradient: expected preset name or array of 2–8 #RRGGBB colors');
  }

  const stops = hexStops.map((stop, index) => ({
    offset: index / (hexStops.length - 1),
    color: typeof stop === 'string' ? color(stop) : stop,
  }));

  return parseInput(GradientSchema, {
    kind,
    angle: settings.angle ?? (kind === 'mesh' ? 0 : 90),
    centerX: settings.centerX ?? 0.5,
    centerY: settings.centerY ?? 0.5,
    radiusX: settings.radiusX ?? 0.7071067812,
    radiusY: settings.radiusY ?? 0.7071067812,
    stops,
    ...(kind === 'mesh' ? { meshPreset: preset, grain: 0.08 } : {}),
    ...(settings.axis !== undefined ? { axis: settings.axis } : {}),
    ...(settings.grain !== undefined ? { grain: settings.grain } : {}),
    ...(settings.animated !== undefined ? { animated: settings.animated } : {}),
    ...(settings.flowSpeed !== undefined ? { flowSpeed: settings.flowSpeed } : {}),
  });
}

export function validateDocument(doc) {
  const parsed = DocumentSchema.safeParse(doc);
  if (!parsed.success) {
    throw new TypeError(formatZodError(parsed.error));
  }
  return doc;
}

const DASHED_TEXT_BORDER_VERSION = 177;

export function resolveFormatVersion(doc) {
  validateDocument(doc);
  const { slides } = doc;
  const charts = slides.flatMap(slide => slide.chartItems ?? []);
  const worksheets = charts.map(chart => chart.data.worksheet).filter(Boolean);
  if (worksheets.some(sheet => usesDetailedChartAppearance(sheet.design))) return DETAILED_CHART_VERSION;
  const texts = slides.flatMap((slide) => slide.items);
  if (texts.some((item) => item.boxStyle?.borderDash !== undefined)) return DASHED_TEXT_BORDER_VERSION;
  if (worksheets.length) return 169;
  const shapes = slides.flatMap((slide) => slide.shapeItems ?? []);
  const anyStyle = (matches) => texts.some((item) =>
    (item.boxStyle?.typingStyle && matches(item.boxStyle.typingStyle)) ||
    item.textRuns?.some((run) => matches(run.style))
  );
  if (texts.some((item) => item.fontSize < 10) || anyStyle((style) => style.pointSize < 10)) return 117;
  if (texts.some((item) => item.boxStyle?.alignment === 'justify')) return 116;
  if (anyStyle((style) => style.typeface === 'arial')) return 115;
  if (texts.some((item) => item.boxStyle?.contentLayout !== undefined)) return 110;
  if (texts.some((item) => item.boxStyle?.balancedWrap === true)) return 105;
  if (anyStyle((style) => style.fontWeight !== undefined)) return 103;
  if (texts.some((item) => item.boxStyle?.lineHeight !== undefined)) return 101;
  if (anyStyle((style) => style.letterSpacing !== undefined)) return 97;
  if (shapes.some((shape) => shape.style.gradient?.axis !== undefined)) return 87;
  if (shapes.some((shape) => shape.style.gradient !== undefined)) return 85;
  if (shapes.some((shape) => shape.cornerRadius !== undefined)) return 75;
  if (charts.some(chart => chart.data.palette !== undefined || chart.keepsOriginalPalette !== undefined)) return 39;
  if (slides.some((slide) => slide.backgroundColor !== undefined) ||
      texts.some((item) => item.boxStyle !== undefined) ||
      anyStyle((style) => !['system', 'serif', 'monospaced'].includes(style.typeface))) return 28;
  if (charts.length) return 21;
  if (texts.some((item) => item.textRuns !== undefined)) return 7;
  if (shapes.length > 0) return 6;
  if (slides.some((slide) => slide.layerOrder !== undefined || slide.mediaItems?.some((item) => item.rotationDegrees)) ||
      texts.some((item) => item.rotationDegrees)) return 5;
  if (doc.mediaAssets?.length || slides.some((slide) => slide.notes !== undefined)) return 2;
  return 1;
}

const slideFields = DocumentSchema.shape.slides.element.shape;
const colorInput = z.union([z.string().regex(HEX_COLOR), slideFields.backgroundColor.unwrap()]);
const slideOptions = z.strictObject({
  notes: slideFields.notes,
  background: colorInput.optional(),
  backgroundGradient: slideFields.backgroundGradient,
  transition: slideFields.incomingTransition,
});
const backgroundOptions = z.strictObject({
  color: colorInput.nullish(),
  gradient: GradientSchema.nullish(),
  meshPreset: gradientOptions.shape.meshPreset,
  angle: gradientOptions.shape.angle,
  grain: gradientOptions.shape.grain,
  animated: gradientOptions.shape.animated,
  flowSpeed: gradientOptions.shape.flowSpeed,
});

function asColor(value) {
  return typeof value === 'string' ? color(value) : value;
}

function flowingMesh(base) {
  const blend = (red, green, blue, fraction) => ({
    red: base.red + (red - base.red) * fraction,
    green: base.green + (green - base.green) * fraction,
    blue: base.blue + (blue - base.blue) * fraction,
    opacity: base.opacity + (1 - base.opacity) * fraction,
  });
  return meshGradient([base, blend(0.21, 0.71, 0.91, 0.45), blend(0.04, 0.06, 0.14, 0.35)]);
}

function requireSlide(deck, slideId) {
  const slide = deck.slides.find((page) => page.id.toLowerCase() === slideId.toLowerCase());
  if (!slide) throw new TypeError('slideId: unknown slide');
  return slide;
}

function validateSlideUpdate(deck, slide, updated) {
  validateDocument({ ...deck, slides: deck.slides.map((page) => page === slide ? updated : page) });
}

function defaultPaintOrder(slide) {
  return defaultSlideObjects(slide).map(item => item.id);
}

export function getSlidePaintOrder(slide) {
  return slide.layerOrder?.slice() ?? defaultPaintOrder(slide);
}

export function setSlidePaintOrder(deck, slideId, order) {
  const slide = requireSlide(deck, slideId);
  const updated = { ...slide };
  if (order === null) {
    delete updated.layerOrder;
  } else {
    const requested = parseInput(slideFields.layerOrder.unwrap(), order);
    const standard = defaultPaintOrder(slide);
    if (requested.length === standard.length &&
        requested.every((objectID, index) => objectID.toLowerCase() === standard[index].toLowerCase())) {
      delete updated.layerOrder;
    } else {
      updated.layerOrder = requested;
    }
  }
  validateSlideUpdate(deck, slide, updated);
  if (updated.layerOrder === undefined) delete slide.layerOrder;
  else slide.layerOrder = updated.layerOrder;
  return slide;
}

export function createDeck(title = 'Untitled', options = {}) {
  const deck = { slides: [] };
  addSlide(deck, title, options);
  return deck;
}

export function addSlide(deck, title, options = {}) {
  const settings = parseInput(slideOptions, options);
  if (settings.background !== undefined && settings.backgroundGradient !== undefined) {
    throw new TypeError('Specify either background or backgroundGradient');
  }
  const slide = { id: id(), title, items: [] };
  if (settings.notes !== undefined) slide.notes = settings.notes;
  if (settings.background !== undefined) slide.backgroundColor = asColor(settings.background);
  if (settings.backgroundGradient !== undefined) slide.backgroundGradient = settings.backgroundGradient;
  if (settings.transition !== undefined) slide.incomingTransition = settings.transition;
  const next = { ...deck, slides: [...deck.slides, slide] };
  validateDocument(next);
  deck.slides.push(slide);
  return slide;
}

export function setSlideBackground(deck, slideId, options = {}) {
  const slide = requireSlide(deck, slideId);
  const { color: fill, gradient, meshPreset, ...adjustments } = definedFields(parseInput(backgroundOptions, options));
  if (gradient !== undefined && meshPreset !== undefined) throw new TypeError('Specify gradient or meshPreset, not both');
  if (gradient === null && Object.keys(adjustments).length) throw new TypeError('Cannot adjust a cleared gradient');
  const updated = { ...slide };
  if (gradient || meshPreset || Object.keys(adjustments).length) {
    let next = gradient;
    if (!next && meshPreset) {
      next = meshGradient(meshPreset);
      if (slide.backgroundGradient) {
        Object.assign(next, definedFields(slide.backgroundGradient, { grain: true, animated: true, flowSpeed: true }));
      }
    }
    if (!next) {
      const base = asColor(fill) ?? slide.backgroundColor ?? { red: 0.04, green: 0.06, blue: 0.13, opacity: 1 };
      next = slide.backgroundGradient ?? flowingMesh(base);
    }
    const result = { ...next, ...adjustments };
    if (adjustments.animated === false) delete result.animated;
    if (adjustments.animated === true && result.flowSpeed === undefined) result.flowSpeed = 1;
    updated.backgroundGradient = result;
    delete updated.backgroundColor;
  } else if (fill !== undefined) {
    if (fill === null) delete updated.backgroundColor;
    else updated.backgroundColor = asColor(fill);
    delete updated.backgroundGradient;
  } else if (gradient === null) {
    delete updated.backgroundGradient;
  }
  validateSlideUpdate(deck, slide, updated);
  if (updated.backgroundColor === undefined) delete slide.backgroundColor;
  if (updated.backgroundGradient === undefined) delete slide.backgroundGradient;
  Object.assign(slide, updated);
  return slide;
}

const textFields = slideFields.items.element.shape;
const boxFields = textFields.boxStyle.unwrap().shape;
const contentLayout = boxFields.contentLayout.unwrap();
const frameOptions = {
  x: textFields.x.optional(),
  y: textFields.y.optional(),
  width: textFields.width.optional(),
  height: textFields.height.optional(),
  rotationDegrees: textFields.rotationDegrees,
};
const layoutOptions = z.strictObject({
  alignment: boxFields.alignment.optional(),
  contentLayout: contentLayout.partial().optional(),
  verticalAlignment: contentLayout.shape.verticalAlignment.optional(),
  padding: z.union([contentLayout.shape.top, contentLayout.omit({ verticalAlignment: true }).partial()]).optional(),
  lineHeight: boxFields.lineHeight,
  balancedWrap: boxFields.balancedWrap,
  background: colorInput.optional(),
  border: colorInput.optional(),
  borderWidth: boxFields.borderWidth.optional(),
  borderDash: boxFields.borderDash,
});
const layoutChanges = layoutOptions.extend({
  contentLayout: layoutOptions.shape.contentLayout.nullable(),
  lineHeight: boxFields.lineHeight.nullable(),
  balancedWrap: boxFields.balancedWrap.nullable(),
  background: colorInput.nullish(),
  border: colorInput.nullish(),
  borderDash: boxFields.borderDash.nullable(),
});
const runOptions = boxFields.typingStyle.unwrap().omit({ foreground: true }).partial().extend({
  color: colorInput.optional(),
});
const textOptions = z.strictObject({
  ...frameOptions,
  ...runOptions.shape,
  ...layoutOptions.shape,
  text: textFields.text.optional(),
  fontSize: textFields.fontSize.optional(),
  morphID: textFields.morphID,
  textRuns: textFields.textRuns,
  boxStyle: layoutOptions.extend({ typingStyle: boxFields.typingStyle }).optional(),
});

function definedFields(input, fields = input) {
  return Object.fromEntries(Object.keys(fields)
    .filter((key) => input[key] !== undefined)
    .map((key) => [key, input[key]]));
}

function editedBoxStyle(original, changes) {
  const style = { alignment: 'left', borderWidth: 0, ...original };
  const { contentLayout: layout, verticalAlignment, padding } = changes;
  if (layout !== undefined && (padding !== undefined || verticalAlignment !== undefined)) {
    throw new TypeError('Specify contentLayout or padding and verticalAlignment, not both');
  }
  if (layout === null) {
    delete style.contentLayout;
  } else if (layout !== undefined || padding !== undefined || verticalAlignment !== undefined) {
    const insets = typeof padding === 'number'
      ? { top: padding, right: padding, bottom: padding, left: padding }
      : definedFields(layout ?? padding ?? {});
    if (verticalAlignment !== undefined) insets.verticalAlignment = verticalAlignment;
    if (!Object.keys(insets).length) throw new TypeError('Empty contentLayout or padding');
    const merged = {
      verticalAlignment: 'center', top: 0, right: 0, bottom: 0, left: 0,
      ...style.contentLayout, ...insets,
    };
    if (merged.verticalAlignment === 'center' && !merged.top && !merged.right && !merged.bottom && !merged.left) {
      delete style.contentLayout;
    } else {
      style.contentLayout = merged;
    }
  }
  if (changes.alignment !== undefined) style.alignment = changes.alignment;
  if (changes.typingStyle !== undefined) style.typingStyle = changes.typingStyle;
  if (changes.lineHeight === null) delete style.lineHeight;
  else if (changes.lineHeight !== undefined) style.lineHeight = changes.lineHeight;
  if (changes.balancedWrap === true) style.balancedWrap = true;
  else if (changes.balancedWrap !== undefined) delete style.balancedWrap;
  if (changes.background === null) delete style.background;
  else if (changes.background !== undefined) style.background = asColor(changes.background);
  if (changes.border === null) {
    delete style.border;
    style.borderWidth = 0;
  } else if (changes.border !== undefined) {
    style.border = asColor(changes.border);
    if (style.borderWidth === 0) style.borderWidth = 2;
  }
  if (changes.borderWidth !== undefined) style.borderWidth = changes.borderWidth;
  if (changes.borderDash === null || (style.borderWidth === 0 && changes.borderDash === undefined)) {
    delete style.borderDash;
  } else if (changes.borderDash !== undefined) {
    style.borderDash = changes.borderDash;
  }
  if (style.borderWidth === 0) delete style.border;
  if (style.alignment === 'left' && style.borderWidth === 0 && Object.keys(style).length === 2) return undefined;
  return style;
}

export function setTextBoxLayout(deck, slideId, textId, changes) {
  const slide = requireSlide(deck, slideId);
  const item = slide.items.find((text) => text.id.toLowerCase() === textId.toLowerCase());
  if (!item) throw new TypeError('textId: unknown text item');
  const patch = definedFields(parseInput(layoutChanges, changes));
  if (!Object.keys(patch).length) throw new TypeError('Expected at least one text layout change');
  const updated = { ...item };
  const style = editedBoxStyle(item.boxStyle, patch);
  if (style === undefined) delete updated.boxStyle;
  else updated.boxStyle = style;
  const items = slide.items.map((text) => text === item ? updated : text);
  validateSlideUpdate(deck, slide, { ...slide, items });
  if (style === undefined) delete item.boxStyle;
  else item.boxStyle = style;
  return item;
}

export function addText(deck, slideId, text, options = {}) {
  const slide = requireSlide(deck, slideId);
  const settings = parseInput(textOptions, options);
  if (settings.text !== undefined && settings.text !== text) throw new TypeError('Conflicting text values');
  const layout = definedFields(settings, layoutOptions.shape);
  if (settings.boxStyle !== undefined && Object.keys(layout).length) {
    throw new TypeError('Specify boxStyle or individual layout options, not both');
  }
  const item = {
    id: id(),
    text,
    x: settings.x ?? 120,
    y: settings.y ?? 120,
    width: settings.width ?? 1680,
    height: settings.height ?? 200,
    fontSize: settings.fontSize ?? 64,
  };
  if (settings.morphID !== undefined) item.morphID = settings.morphID;
  if (settings.rotationDegrees) item.rotationDegrees = settings.rotationDegrees;
  const boxStyle = editedBoxStyle(undefined, settings.boxStyle ?? layout);
  if (boxStyle) item.boxStyle = boxStyle;
  const formatting = definedFields(settings, runOptions.shape);
  if (settings.textRuns !== undefined) {
    if (Object.keys(formatting).length) throw new TypeError('Specify textRuns or individual run styles, not both');
    item.textRuns = settings.textRuns;
  } else if (Object.values(formatting).some((value) => value !== false)) {
    const { color: foreground, ...attributes } = formatting;
    const style = { typeface: 'system', bold: false, italic: false, underline: false, ...attributes };
    if (foreground !== undefined) style.foreground = asColor(foreground);
    item.textRuns = [{ text, style }];
  }
  const updated = { ...slide, items: [...slide.items, item] };
  if (slide.layerOrder) updated.layerOrder = [...slide.layerOrder, item.id];
  validateSlideUpdate(deck, slide, updated);
  slide.items.push(item);
  if (updated.layerOrder) slide.layerOrder = updated.layerOrder;
  return item;
}

const shapeFields = ShapeItemSchema.shape;
const shapeOptions = z.strictObject({
  ...frameOptions,
  kind: shapeFields.kind.optional(),
  matchID: shapeFields.matchID.optional(),
  fill: colorInput.optional(),
  fillOpacity: shapeFields.style.shape.fill.shape.opacity.optional(),
  stroke: colorInput.optional(),
  strokeOpacity: shapeFields.style.shape.stroke.shape.opacity.optional(),
  strokeWidth: shapeFields.style.shape.strokeWidth.optional(),
  gradient: shapeFields.style.shape.gradient,
  cornerRadius: shapeFields.cornerRadius,
});

function shapeColor(value, opacity) {
  const base = asColor(value);
  return opacity === undefined ? base : { ...base, opacity };
}

export function addShape(deck, slideId, kind = 'roundedRectangle', options = {}) {
  const slide = requireSlide(deck, slideId);
  const settings = parseInput(shapeOptions, options);
  if (settings.kind !== undefined && settings.kind !== kind) throw new TypeError('Conflicting shape kinds');
  const shape = {
    id: id(),
    matchID: settings.matchID ?? id(),
    kind,
    style: {
      fill: shapeColor(settings.fill ?? '#17ADA0', settings.fillOpacity),
      stroke: shapeColor(settings.stroke ?? '#BAFAF0', settings.strokeOpacity),
      strokeWidth: settings.strokeWidth ?? 0,
      ...(settings.gradient !== undefined ? { gradient: settings.gradient } : {}),
    },
    x: settings.x ?? 160,
    y: settings.y ?? 160,
    width: settings.width ?? 420,
    height: settings.height ?? 240,
    ...(settings.cornerRadius !== undefined ? { cornerRadius: settings.cornerRadius } : {}),
    ...(settings.rotationDegrees ? { rotationDegrees: settings.rotationDegrees } : {}),
  };
  const updated = { ...slide, shapeItems: [...(slide.shapeItems ?? []), shape] };
  if (slide.layerOrder || slide.items.length || slide.chartItems?.length) {
    updated.layerOrder = [...getSlidePaintOrder(slide), shape.id];
  }
  validateSlideUpdate(deck, slide, updated);
  slide.shapeItems = updated.shapeItems;
  if (updated.layerOrder) slide.layerOrder = updated.layerOrder;
  return shape;
}

const glassSettings = z.object({
  kind: ChartDesignSchema.shape.kind,
  theme: ChartDesignSchema.shape.theme,
  glassFinish: ChartDesignSchema.shape.glassFinish,
});

export function effectiveGlassFinish(design) {
  const { kind, theme, glassFinish } = parseInput(glassSettings, design);
  if (glassFinish != null) return glassFinish;
  return GLASS_CHART_THEMES.includes(theme) && ENGRAVED_CHART_KINDS.includes(kind) ? 'engraved' : 'segmented';
}

export function setElementStyle(design, style, elementID) {
  parseInput(ChartElementIDSchema, elementID);
  const styles = parseInput(ChartDesignSchema, design).elementStyles ?? {};
  const empty = style && typeof style === 'object' &&
    (Object.getPrototypeOf(style) === Object.prototype || Object.getPrototypeOf(style) === null) &&
    Object.keys(style).length === 0;
  if (style === null || empty) {
    delete styles[elementID];
  } else {
    styles[elementID] = parseInput(ChartElementStyleSchema, style);
    parseInput(ChartDesignSchema.shape.elementStyles, styles);
  }
  if (Object.keys(styles).length) design.elementStyles = styles;
  else delete design.elementStyles;
  return design;
}

export function addChart(deck, slideId, data, options = {}) {
  const slide = requireSlide(deck, slideId);
  const settings = parseInput(ChartOptionsSchema, options);
  const item = {
    id: id(),
    matchID: settings.matchID ?? id(),
    data: parseInput(ChartDataSchema, data),
    x: settings.x ?? 410,
    y: settings.y ?? 200,
    width: settings.width ?? 1100,
    height: settings.height ?? 650,
  };
  if (settings.rotationDegrees) item.rotationDegrees = settings.rotationDegrees;
  if (settings.keepsOriginalPalette !== undefined) item.keepsOriginalPalette = settings.keepsOriginalPalette;
  const updated = { ...slide, chartItems: [...(slide.chartItems ?? []), item] };
  if (slide.layerOrder || slide.items.length) updated.layerOrder = [...getSlidePaintOrder(slide), item.id];
  validateSlideUpdate(deck, slide, updated);
  slide.chartItems = updated.chartItems;
  if (updated.layerOrder) slide.layerOrder = updated.layerOrder;
  return item;
}

const imageOptions = z.strictObject({
  ...frameOptions,
  name: ImageNameSchema,
  matchID: shapeFields.matchID.optional(),
});

export function addImage(deck, slideId, bytes, options) {
  const slide = requireSlide(deck, slideId);
  const settings = parseInput(imageOptions, options);
  const image = encodeImage(bytes);
  const assets = deck.mediaAssets ?? [];
  const existing = assets.find((asset) => asset.name === settings.name && asset.bytes === image.bytes);
  const asset = existing ?? { id: id(), name: settings.name, ...image };
  const mediaAssets = existing ? assets : [...assets, asset];
  const item = {
    id: id(),
    matchID: settings.matchID ?? id(),
    assetID: asset.id,
    x: settings.x ?? 120,
    y: settings.y ?? 120,
    width: settings.width ?? 720,
    height: settings.height ?? 405,
  };
  if (settings.rotationDegrees) item.rotationDegrees = settings.rotationDegrees;
  const updated = { ...slide, mediaItems: [...(slide.mediaItems ?? []), item] };
  if (slide.layerOrder) updated.layerOrder = [...slide.layerOrder, item.id];
  validateSlideUpdate({ ...deck, mediaAssets }, slide, updated);
  if (!existing) deck.mediaAssets = mediaAssets;
  slide.mediaItems = updated.mediaItems;
  if (updated.layerOrder) slide.layerOrder = updated.layerOrder;
  return item;
}

export function createDemo() {
  const deck = createDeck('Make ideas move');
  deck.slides[0].backgroundColor = color('#F4F0EA');
  deck.slides[0].notes = 'An original synthetic presentation generated by the public SDK.';
  const anchor = id();
  addText(deck, deck.slides[0].id, 'SLIDE STUDIO  /  SDK', {
    x: 144,
    y: 132,
    width: 1600,
    height: 65,
    fontSize: 28,
    color: '#B95B42',
    bold: true,
  });
  addText(deck, deck.slides[0].id, 'Make ideas\nmove.', {
    x: 144,
    y: 300,
    width: 1632,
    height: 360,
    fontSize: 136,
    color: '#252A30',
    bold: true,
    morphID: anchor,
  });
  addText(deck, deck.slides[0].id, 'An open format for programmable presentations.', {
    x: 144,
    y: 845,
    width: 1632,
    height: 100,
    fontSize: 42,
    color: '#53636A',
  });
  const next = addSlide(deck, 'From code to canvas', {
    background: '#F4F0EA',
    notes: 'Two slides, one original example. No third-party assets.',
    transition: { preset: 'morph', durationMS: 800, direction: 'left' },
  });
  addText(deck, next.id, 'Make ideas\nmove.', {
    x: 144,
    y: 110,
    width: 920,
    height: 210,
    fontSize: 74,
    color: '#252A30',
    bold: true,
    morphID: anchor,
  });
  addText(deck, next.id, '01  Generate structured JSON\n02  Validate locally\n03  Open the SLD exchange file', {
    x: 144,
    y: 400,
    width: 1632,
    height: 350,
    fontSize: 70,
    color: '#B95B42',
    bold: true,
  });
  addText(deck, next.id, 'Compatible with the tested Slide Studio local reader.', {
    x: 144,
    y: 900,
    width: 1632,
    height: 100,
    fontSize: 36,
    color: '#53636A',
  });
  return validateDocument(deck);
}

const escapeHTML = (value) =>
  value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

function cssColor(value) {
  const channels = [value.red, value.green, value.blue].map((channel) => Math.round(channel * 255));
  return `rgba(${channels.join(',')},${value.opacity})`;
}

const cssLength = (points) => `${Number((points * 100 / CANVAS.width).toFixed(6))}cqw`;
const cssPercent = (fraction) => `${Number((fraction * 100).toFixed(6))}%`;

function cssGradient(gradient, width, height) {
  let angle = gradient.angle;
  let start = 0;
  let length = 1;
  if (gradient.axis) {
    const { fromX, fromY, toX, toY } = gradient.axis;
    const deltaX = (toX - fromX) * width;
    const deltaY = (toY - fromY) * height;
    const projection = Math.abs(deltaX) * width + Math.abs(deltaY) * height;
    angle = (Math.atan2(deltaX, -deltaY) * 180 / Math.PI + 360) % 360;
    start = 0.5 + ((fromX - 0.5) * width * deltaX + (fromY - 0.5) * height * deltaY) / projection;
    length = (deltaX ** 2 + deltaY ** 2) / projection;
  }
  const stops = gradient.stops.map((stop) =>
    `${cssColor(stop.color)} ${cssPercent(start + stop.offset * length)}`
  ).join(', ');
  if (gradient.kind === 'radial') {
    const radii = `${cssPercent(gradient.radiusX)} ${cssPercent(gradient.radiusY)}`;
    const center = `${cssPercent(gradient.centerX)} ${cssPercent(gradient.centerY)}`;
    return `radial-gradient(ellipse ${radii} at ${center}, ${stops})`;
  }
  const base = `linear-gradient(${angle}deg, ${stops})`;
  if (gradient.kind !== 'mesh') return base;
  const first = cssColor(gradient.stops[0].color);
  const last = cssColor(gradient.stops.at(-1).color);
  return `radial-gradient(ellipse at 12% 17%, ${first}, transparent 68%), radial-gradient(ellipse at 85% 82%, ${last}, transparent 72%), ${base}`;
}

function cssBackground(gradient, fill, bounds) {
  if (!gradient) return `background:${cssColor(fill)}`;
  const background = `background:${cssGradient(gradient, bounds.width, bounds.height)}`;
  if (!gradient.animated) return background;
  const duration = (12 / (gradient.flowSpeed ?? 1)).toFixed(2);
  return `${background};background-size:200% 200%;animation:sldFlow ${duration}s ease-in-out infinite`;
}

function cssFrame(item) {
  const frame = [
    `left:${cssPercent(item.x / CANVAS.width)}`,
    `top:${cssPercent(item.y / CANVAS.height)}`,
    `width:${cssPercent(item.width / CANVAS.width)}`,
    `height:${cssPercent(item.height / CANVAS.height)}`,
  ];
  if (item.rotationDegrees) frame.push(`transform:rotate(${item.rotationDegrees}deg)`);
  return frame.join(';');
}

const shapeClips = {
  triangle: '50% 4%,98% 94%,2% 94%',
  diamond: '50% 0,100% 50%,50% 100%,0 50%',
  hexagon: '50% 1%,92.435% 25.5%,92.435% 74.5%,50% 99%,7.565% 74.5%,7.565% 25.5%',
  pentagon: '50% 1%,96.602% 34.858%,78.801% 89.642%,21.199% 89.642%,3.398% 34.858%',
  arrow: '0 28%,62% 28%,62% 0,100% 50%,62% 100%,62% 72%,0 72%',
};

function renderShape(shape) {
  const { style, kind } = shape;
  const rules = [cssFrame(shape), cssBackground(style.gradient, style.fill, shape)];
  if (kind === 'ellipse') rules.push('border-radius:50%');
  if (kind === 'capsule') rules.push('border-radius:9999px');
  if (kind === 'blob') rules.push('border-radius:54% 46% 37% 63% / 52% 44% 56% 48%');
  if (kind === 'roundedRectangle') {
    const side = Math.min(shape.width, shape.height);
    rules.push(`border-radius:${cssLength(Math.min(shape.cornerRadius ?? side * 0.22, side / 2))}`);
  }
  if (shapeClips[kind]) rules.push(`clip-path:polygon(${shapeClips[kind]})`);
  if (style.strokeWidth > 0) rules.push(`border:${cssLength(style.strokeWidth)} solid ${cssColor(style.stroke)}`);
  return `<div class="shape" data-id="${shape.id}" style="${rules.join(';')}"></div>`;
}

const fontFamilies = {
  system: 'system-ui,sans-serif',
  serif: 'serif',
  monospaced: 'monospace',
  sourceHanSansCN: "'Source Han Sans CN',sans-serif",
  inter: 'Inter,sans-serif',
  helveticaNeue: "'Helvetica Neue',sans-serif",
  arial: 'Arial,sans-serif',
  avenirNext: "'Avenir Next',sans-serif",
  georgia: 'Georgia,serif',
  menlo: 'Menlo,monospace',
};

function renderRun(run) {
  const { style } = run;
  const rules = [
    `font-family:${fontFamilies[style.typeface]}`,
    `font-weight:${style.fontWeight ?? (style.bold ? 700 : 600)}`,
    `font-style:${style.italic ? 'italic' : 'normal'}`,
    `text-decoration:${style.underline ? 'underline' : 'none'}`,
  ];
  if (style.foreground) rules.push(`color:${cssColor(style.foreground)}`);
  if (style.pointSize !== undefined) rules.push(`font-size:${cssLength(style.pointSize)}`);
  if (style.letterSpacing !== undefined) rules.push(`letter-spacing:${style.letterSpacing}em`);
  return `<span style="${rules.join(';')}">${escapeHTML(run.text)}</span>`;
}

const dashLengths = { shortDash: [3, 2], longDash: [8, 3], dotted: [1, 2], dashDot: [5, 2, 1, 2] };

function renderDashedBorder({ width, height, boxStyle }) {
  const { border, borderDash, borderWidth } = boxStyle;
  const spacing = dashLengths[borderDash].map((length) => length * borderWidth).join(' ');
  const inset = borderWidth / 2;
  let path;
  if (borderWidth < Math.min(width, height)) {
    path = `M${inset} ${inset}H${width - inset}V${height - inset}H${inset}Z`;
  } else {
    path = width >= height ? `M0 ${height / 2}H${width}` : `M${width / 2} 0V${height}`;
  }
  return `<svg aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none" ` +
    `viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"><path fill="none" d="${path}" ` +
    `stroke="${border ? cssColor(border) : '#fff'}" stroke-width="${borderWidth}" stroke-dasharray="${spacing}"/></svg>`;
}

function renderText(item) {
  const box = item.boxStyle ?? {};
  const layout = box.contentLayout;
  const rules = [cssFrame(item), `font-size:${cssLength(item.fontSize)}`, `text-align:${box.alignment ?? 'left'}`];
  if (box.background) rules.push(`background-color:${cssColor(box.background)}`);
  if (box.borderWidth > 0 && !box.borderDash) {
    rules.push(`box-shadow:inset 0 0 0 ${cssLength(box.borderWidth)} ${box.border ? cssColor(box.border) : '#fff'}`);
  }
  if (box.lineHeight) {
    const { value, unit } = box.lineHeight;
    rules.push(`line-height:${cssLength(unit === 'multiple' ? value * item.fontSize : value)}`);
  } else if (box.balancedWrap || box.alignment === 'justify') {
    rules.push(`line-height:${cssLength(item.fontSize * 1.2)}`);
  }
  const inset = layout ? [layout.top, layout.right, layout.bottom, layout.left].map(cssLength).join(' ') : '0';
  const verticalAlignment = layout?.verticalAlignment ?? 'center';
  const lines = ['width:100%', 'flex:none'];
  if (verticalAlignment !== 'top') lines.push('margin-top:auto');
  if (verticalAlignment === 'center') lines.push('margin-bottom:auto');
  if (box.balancedWrap) lines.push('text-wrap:balance');
  const content = item.textRuns ? item.textRuns.map(renderRun).join('') : escapeHTML(item.text);
  return `<div class="text" data-id="${item.id}" style="${rules.join(';')}">` +
    (box.borderDash ? renderDashedBorder(item) : '') +
    `<div class="text-rect" style="inset:${inset}"><div style="${lines.join(';')}">${content}</div></div></div>`;
}

function renderImage(item, image) {
  const label = escapeHTML(image.name);
  const frame = `class="image" data-id="${item.id}"`;
  if (image.references > 1) {
    return `<div ${frame} role="img" aria-label="${label}" style="${cssFrame(item)};background-image:var(--image-${image.index})"></div>`;
  }
  return `<img ${frame} alt="${label}" src="${image.source}" style="${cssFrame(item)}">`;
}

function renderChartData(item) {
  const { title, unit, worksheet, categories, series } = item.data;
  const heading = [title, unit].filter(Boolean).join(' · ');
  const rows = worksheet?.design.kind === 'table' ? worksheet.cells : [
    ['', ...series.map(entry => entry.name)],
    ...categories.map((category, index) => [category, ...series.map(entry => {
      if (entry.missing?.includes(index)) return '—';
      return [entry.x?.[index], entry.values[index], entry.sizes?.[index]]
        .filter(value => value !== undefined).join(', ');
    })]),
  ];
  const content = rows.map(row => '<tr>' + row.map(cell => '<td>' + escapeHTML(cell) + '</td>').join('') + '</tr>');
  return `<div class="chart-data" data-id="${item.id}" style="${cssFrame(item)}"><table>` +
    `<caption>${escapeHTML(heading)}</caption><tbody>${content.join('')}</tbody></table></div>`;
}

export function renderHTML(doc) {
  const document = parseInput(DocumentSchema, doc);
  const images = new Map();
  for (const [index, asset] of (document.mediaAssets ?? []).entries()) {
    const source = `data:image/${asset.kind};base64,${asset.bytes}`;
    images.set(asset.id.toLowerCase(), { name: asset.name, source, index, references: 0 });
  }
  for (const slide of document.slides) {
    for (const item of slide.mediaItems ?? []) images.get(item.assetID.toLowerCase()).references++;
  }
  const sharedImages = [...images.values()]
    .filter((image) => image.references > 1)
    .map((image) => `--image-${image.index}:url("${image.source}")`)
    .join(';');
  const slides = document.slides
    .map((slide, index) => {
      const background = cssBackground(slide.backgroundGradient, slide.backgroundColor ?? color('#FFFFFF'), CANVAS);
      const objects = new Map();
      for (const item of slide.mediaItems ?? []) {
        objects.set(item.id.toLowerCase(), renderImage(item, images.get(item.assetID.toLowerCase())));
      }
      for (const shape of slide.shapeItems ?? []) objects.set(shape.id.toLowerCase(), renderShape(shape));
      for (const chart of slide.chartItems ?? []) objects.set(chart.id.toLowerCase(), renderChartData(chart));
      for (const item of slide.items) objects.set(item.id.toLowerCase(), renderText(item));
      const content = getSlidePaintOrder(slide).map((objectID) => objects.get(objectID.toLowerCase())).join('');
      return `<section class="slide${index === 0 ? ' active' : ''}" aria-label="${escapeHTML(slide.title)}" style="${background}">${content}</section>`;
    })
    .join('');

  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Slide Studio SDK preview</title>' +
    '<style>' +
    '@keyframes sldFlow{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}' +
    '@media(prefers-reduced-motion:reduce){.slide,.shape{animation:none!important}}' +
    'body{margin:0;background:#17191b;color:white;font-family:system-ui;display:grid;place-items:center;min-height:100dvh}' +
    '.stage{width:min(100vw,calc((100dvh - 56px)*16/9));aspect-ratio:16/9;position:relative;container-type:inline-size}' +
    '.slide{position:absolute;inset:0;display:none;overflow:hidden;container-type:inline-size}.slide.active{display:block}' +
    (sharedImages ? `:root{${sharedImages}}` : '') +
    '.image{position:absolute;object-fit:contain;background-size:contain;background-repeat:no-repeat;background-position:center}' +
    '.shape{position:absolute;box-sizing:border-box}' +
    '.chart-data{position:absolute;overflow:auto;color:#202124;background:#fff;font-size:1.1cqw}' +
    '.chart-data table{border-collapse:collapse;width:100%}.chart-data caption{font-weight:600}' +
    '.chart-data td,.chart-data caption{padding:.4em;border-bottom:1px solid #ddd;text-align:start}' +
    '.text{position:absolute;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.13;color:#202124}' +
    '.text-rect{position:absolute;overflow:hidden;display:flex;flex-direction:column}' +
    'nav{position:fixed;bottom:8px;display:flex;align-items:center;gap:12px}' +
    'button{color:white;background:#303236;border:1px solid #666;border-radius:8px;padding:7px 14px;font:inherit}' +
    'button:disabled{opacity:.35}</style>' +
    '</head><body><main class="stage">' +
    slides +
    '</main><nav aria-label="Slide navigation"><button id="back">Previous</button><span id="count"></span><button id="next">Next</button></nav>' +
    '<script>(()=>{const s=[...document.querySelectorAll(".slide")];let i=0;const back=document.getElementById("back"),next=document.getElementById("next"),count=document.getElementById("count");function show(n){i=Math.max(0,Math.min(s.length-1,n));s.forEach((x,j)=>x.classList.toggle("active",i===j));count.textContent=(i+1)+" / "+s.length;back.disabled=i===0;next.disabled=i===s.length-1}back.onclick=()=>show(i-1);next.onclick=()=>show(i+1);document.addEventListener("keydown",e=>{if(e.key==="ArrowRight")show(i+1);if(e.key==="ArrowLeft")show(i-1)});show(0)})();</script></body></html>'
  );
}

const MEBIBYTE = 1024 * 1024;
const MANIFEST_LIMIT = 16 * 1024;
const LEGACY_FORMAT_MAX = 173;
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

function readPackage(bytes, manifestName, payloadName, payloadLimit, archiveLimit) {
  if (!(bytes instanceof Uint8Array || bytes instanceof ArrayBuffer) || bytes.byteLength > archiveLimit) {
    throw new TypeError('Expected a bounded binary exchange archive');
  }
  const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const limits = new Map([[manifestName, MANIFEST_LIMIT], [payloadName, payloadLimit]]);
  const sizes = new Map();
  let files;
  try {
    files = unzipSync(input, {
      filter(entry) {
        const limit = limits.get(entry.name);
        if (!limit || sizes.has(entry.name) || entry.originalSize > limit ||
            (entry.compression === 0 && entry.size !== entry.originalSize)) {
          throw new TypeError('Unexpected, duplicate or oversized archive member');
        }
        sizes.set(entry.name, entry.originalSize);
        return true;
      },
    });
  } catch (error) {
    throw new TypeError('Invalid or unsupported archive; expected an unencrypted exchange package', { cause: error });
  }
  for (const name of limits.keys()) {
    if (!Object.hasOwn(files, name) || files[name].byteLength !== sizes.get(name)) {
      throw new TypeError('Missing or incomplete ' + name);
    }
  }
  const manifest = JSON.parse(utf8Decoder.decode(files[manifestName]));
  return { manifest, payload: files[payloadName] };
}

function readPayload(payload, expectedHash) {
  const actualHash = createHash('sha256').update(payload).digest('hex');
  if (actualHash !== expectedHash) throw new TypeError('SHA-256 checksum mismatch');
  return JSON.parse(utf8Decoder.decode(payload));
}

export function packSLD(doc) {
  const version = resolveFormatVersion(doc);
  const bytes = Buffer.from(JSON.stringify(doc), 'utf8');
  const manifest = Buffer.from(
    JSON.stringify({
      format: 'studio.slide.document',
      formatVersion: version,
      document: 'document.json',
      documentSHA256: createHash('sha256').update(bytes).digest('hex'),
    }),
    'utf8'
  );
  const zipped = zipSync(
    {
      'manifest.json': [manifest, { level: 0, mtime: DETERMINISTIC_DATE }],
      'document.json': [bytes, { level: 0, mtime: DETERMINISTIC_DATE }],
    },
    { level: 0 }
  );
  return Buffer.from(zipped);
}

export function unpackSLD(archiveBytes) {
  const { manifest, payload } = readPackage(archiveBytes, 'manifest.json', 'document.json', 6 * MEBIBYTE, 8 * MEBIBYTE);
  if (manifest?.format !== 'studio.slide.document' || manifest.document !== 'document.json' ||
      !Number.isInteger(manifest.formatVersion) || manifest.formatVersion < 1 ||
      (manifest.formatVersion > LEGACY_FORMAT_MAX &&
        ![DASHED_TEXT_BORDER_VERSION, DETAILED_CHART_VERSION].includes(manifest.formatVersion)) ||
      Object.keys(manifest).length !== 4) {
    throw new TypeError('unpackSLD: invalid manifest format');
  }
  const document = readPayload(payload, manifest.documentSHA256);
  const required = resolveFormatVersion(document);
  if (required > manifest.formatVersion) {
    throw new TypeError('unpackSLD: formatVersion too low for document features');
  }
  if (manifest.formatVersion > LEGACY_FORMAT_MAX && required !== manifest.formatVersion) {
    throw new TypeError('unpackSLD: formatVersion does not match the document features');
  }
  return { manifest, document };
}

export function inspectSLD(archiveBytes) {
  const { manifest, document } = unpackSLD(archiveBytes);
  return {
    formatVersion: manifest.formatVersion,
    documentSHA256: manifest.documentSHA256,
    slideCount: document.slides.length,
    slides: document.slides.map((slide, index) => ({
      index,
      id: slide.id,
      title: slide.title,
      textCount: slide.items.length,
      shapeCount: slide.shapeItems?.length ?? 0,
      chartCount: slide.chartItems?.length ?? 0,
      imageCount: slide.mediaItems?.length ?? 0,
      hasBackgroundColor: slide.backgroundColor !== undefined,
      hasBackgroundGradient: slide.backgroundGradient !== undefined,
      hasFlowingBackground: slide.backgroundGradient?.animated === true,
      transition: slide.incomingTransition?.preset ?? null,
    })),
  };
}

// ============================================================================
// Layer 2: Structured AI Asset / Component Contract (.sldasset)
// ============================================================================

export function validateAsset(asset) {
  const parsed = AssetSchema.safeParse(asset);
  if (!parsed.success) {
    const issues = parsed.error.issues.flatMap((issue) => {
      if (issue.code !== 'invalid_union' || issue.path.length !== 1 || issue.path[0] !== 'chartData') return [issue];
      const branch = asset.chartData?.worksheet === undefined ? 0 : 1;
      return issue.errors[branch].map((detail) => ({ ...detail, path: [...issue.path, ...detail.path] }));
    });
    throw new TypeError(formatZodError({ issues }));
  }
  return parsed.data;
}

function createAsset(kind, input) {
  if (Object.hasOwn(input, 'schemaVersion') && input.schemaVersion !== ASSET_SCHEMA_VERSION) {
    throw new TypeError(`schemaVersion: new assets require ${ASSET_SCHEMA_VERSION}`);
  }
  if (Object.hasOwn(input, 'kind') && input.kind !== kind) {
    throw new TypeError('kind: expected ' + kind);
  }
  return validateAsset({ ...input, schemaVersion: ASSET_SCHEMA_VERSION, id: id(), kind });
}

export function createCodeComponentAsset({
  title,
  language = 'javascript',
  source,
  transparentBackground = true,
  parameters = [],
  description,
  tags,
  author,
  license,
  recommendedSize,
  ...extra
}) {
  return createAsset('code_component', {
    ...extra,
    title,
    language,
    source,
    transparentBackground,
    parameters,
    ...(description !== undefined ? { description } : {}),
    ...(tags !== undefined ? { tags } : {}),
    ...(author !== undefined ? { author } : {}),
    ...(license !== undefined ? { license } : {}),
    ...(recommendedSize !== undefined ? { recommendedSize } : {}),
  });
}

export function createCodeAnimationAsset({
  title,
  markup,
  stylesheet = '',
  preserveCreditPosition = false,
  transparentBackground = true,
  editableTextSlots = [],
  description,
  tags,
  author,
  license,
  recommendedSize,
  ...extra
}) {
  return createAsset('code_animation', prepareAnimation({
    ...extra,
    title,
    markup,
    stylesheet,
    transparentBackground,
    editableTextSlots,
    ...(description !== undefined ? { description } : {}),
    ...(tags !== undefined ? { tags } : {}),
    ...(author !== undefined ? { author } : {}),
    ...(license !== undefined ? { license } : {}),
    ...(recommendedSize !== undefined ? { recommendedSize } : {}),
  }, preserveCreditPosition));
}

export function createScene3DAsset({
  title,
  nodes,
  background,
  camera,
  lighting,
  timeline,
  allowsOrbit = true,
  description,
  tags,
  author,
  license,
  recommendedSize,
  ...extra
}) {
  return createAsset('scene_3d', {
    ...extra,
    title,
    nodes,
    allowsOrbit,
    ...(background !== undefined ? { background } : {}),
    ...(camera !== undefined ? { camera } : {}),
    ...(lighting !== undefined ? { lighting } : {}),
    ...(timeline !== undefined ? { timeline } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(tags !== undefined ? { tags } : {}),
    ...(author !== undefined ? { author } : {}),
    ...(license !== undefined ? { license } : {}),
    ...(recommendedSize !== undefined ? { recommendedSize } : {}),
  });
}

export function createFlowingBackgroundAsset({
  title,
  gradient,
  description,
  tags,
  author,
  license,
  recommendedSize,
  ...extra
}) {
  return createAsset('flowing_background', {
    ...extra,
    title,
    gradient,
    ...(description !== undefined ? { description } : {}),
    ...(tags !== undefined ? { tags } : {}),
    ...(author !== undefined ? { author } : {}),
    ...(license !== undefined ? { license } : {}),
    ...(recommendedSize !== undefined ? { recommendedSize } : {}),
  });
}

export function createTextAsset(input) {
  return createAsset('text', input);
}

export function createShapeAsset(input) {
  return createAsset('shape', input);
}

export function createChartAsset(input) {
  return createAsset('chart', input);
}

export function createVectorDrawingAsset(input) {
  return createAsset('vector_drawing', input);
}

export function createReactReferenceAsset(input) {
  return createAsset('react_reference', input);
}

function editableChart(asset) {
  const updated = validateAsset(asset);
  if (!updated.chartData?.worksheet) throw new TypeError('Expected a chart asset with a worksheet');
  return updated;
}

function applyChartCells(chartData, changes) {
  const worksheet = chartData.worksheet;
  const visited = new Set();
  for (const { row, column, value } of changes) {
    if (row >= worksheet.cells.length || column >= worksheet.cells[row].length) {
      throw new RangeError(`Cell [${row}, ${column}] is outside the worksheet`);
    }
    const position = row * 64 + column;
    if (visited.has(position)) throw new TypeError(`Duplicate cell [${row}, ${column}]`);
    visited.add(position);
    worksheet.cells[row][column] = value;
  }
  const cache = worksheetCache(worksheet);
  if (!cache) throw new TypeError('Invalid worksheet data for ' + worksheet.design.kind);
  Object.assign(chartData, cache);
}

export function setChartCells(asset, changes) {
  const updated = editableChart(asset);
  applyChartCells(updated.chartData, parseInput(ChartCellEditsSchema, changes));
  asset.chartData = assetPayload(updated).valid.chartData;
  return asset;
}

export function toNativeChartEdit(asset, options) {
  const updated = editableChart(asset);
  const { slide, object, cells, offsets, design } = parseInput(ChartEditSchema, options);
  const changes = {};
  if (cells) {
    applyChartCells(updated.chartData, cells);
    changes.grid = cells.map(({ row, column, value }) => ({ action: 'setCell', row: row + 1, column: column + 1, value }));
  }
  if (offsets || design) {
    if (offsets && !Object.keys(definedFields(offsets)).length) throw new TypeError('Expected at least one chart offset');
    if (design && !Object.keys(definedFields(design)).length) throw new TypeError('Expected at least one design change');
    changes.design = definedFields({ ...offsets, ...design });
    Object.assign(updated.chartData.worksheet.design, changes.design);
  }
  if (!cells && !changes.design) throw new TypeError('Expected chart cells, offsets or design changes');
  assetPayload(updated);
  const operation = { op: 'setChartData', slide, object, changes };
  if (Buffer.byteLength(JSON.stringify(operation)) > MEBIBYTE) {
    throw new RangeError('setChartData exceeds 1 MiB; split the edits into smaller batches');
  }
  return operation;
}

function assetPayload(asset) {
  const valid = validateAsset(asset);
  const bytes = Buffer.from(JSON.stringify(valid), 'utf8');
  if (bytes.byteLength > ASSET_PAYLOAD_LIMIT) {
    throw new TypeError('packAsset: asset exceeds 2 MiB limit');
  }
  return { valid, bytes };
}

export function packAsset(asset) {
  const { valid, bytes } = assetPayload(asset);
  const manifest = Buffer.from(
    JSON.stringify({
      format: 'studio.slide.asset',
      schemaVersion: valid.schemaVersion,
      kind: valid.kind,
      asset: 'asset.json',
      assetSHA256: createHash('sha256').update(bytes).digest('hex'),
    }),
    'utf8'
  );
  const zipped = zipSync(
    {
      'asset-manifest.json': [manifest, { level: 0, mtime: DETERMINISTIC_DATE }],
      'asset.json': [bytes, { level: 0, mtime: DETERMINISTIC_DATE }],
    },
    { level: 0 }
  );
  return Buffer.from(zipped);
}

export function unpackAsset(archiveBytes) {
  if ((archiveBytes instanceof Uint8Array || archiveBytes instanceof ArrayBuffer) &&
      Buffer.from(archiveBytes instanceof Uint8Array ? archiveBytes.subarray(0, 8) : archiveBytes.slice(0, 8))
        .toString('latin1') === 'SLAENC01') {
    throw new TypeError('Protected asset. Open the original in Slide Studio to verify it.');
  }
  const { manifest, payload } = readPackage(archiveBytes, 'asset-manifest.json', 'asset.json', ASSET_PAYLOAD_LIMIT, 4 * MEBIBYTE);
  if (manifest?.format !== 'studio.slide.asset' || manifest.asset !== 'asset.json' ||
      !AssetVersionSchema.safeParse(manifest.schemaVersion).success || Object.keys(manifest).length !== 5) {
    throw new TypeError('unpackAsset: invalid asset manifest format');
  }
  const asset = validateAsset(readPayload(payload, manifest.assetSHA256));
  if (asset.schemaVersion !== manifest.schemaVersion) throw new TypeError('unpackAsset: manifest schemaVersion mismatch');
  if (asset.kind !== manifest.kind) throw new TypeError('unpackAsset: manifest kind mismatch');
  return { manifest, asset };
}

class AssetImportRequired extends TypeError {
  constructor(operation, field, reason) {
    super(`toNativeOperation: ${operation} cannot preserve ${reason} in one operation; use import-asset with the .sldasset file`);
    this.field = field;
  }
}

function requireAssetImport(operation, field, reason = field) {
  throw new AssetImportRequired(operation, field, reason);
}

function nativeHexColor(color, operation, field) {
  const channels = [color.red, color.green, color.blue];
  const bytes = channels.map((channel) => Math.round(channel * 255));
  if (color.opacity !== 1 || bytes.some((byte, index) => byte / 255 !== channels[index])) {
    requireAssetImport(operation, field, `${field} (requires opaque #RRGGBB)`);
  }
  return '#' + bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function nativeTextStyle(item) {
  if (item.boxStyle?.borderDash !== undefined) requireAssetImport('addText', 'textItem.boxStyle.borderDash');
  if (!item.text) requireAssetImport('addText', 'textItem.text', 'empty text boxes');
  if (item.rotationDegrees) requireAssetImport('addText', 'textItem.rotationDegrees');
  if (item.themeInk && item.themeInk !== 'foreground') requireAssetImport('addText', 'textItem.themeInk');
  if (item.textRuns?.length > 1) requireAssetImport('addText', 'textItem.textRuns', 'multiple textRuns');
  const style = item.textRuns?.[0].style;
  const box = item.boxStyle;
  const result = {};
  if (box) {
    for (const key of ['background', 'border', 'borderWidth', 'lineHeight', 'balancedWrap', 'fluidTypography', 'contentLayout']) {
      if (box[key]) requireAssetImport('addText', 'textItem.boxStyle.' + key);
    }
    if (box.typingStyle && JSON.stringify(box.typingStyle) !== JSON.stringify(style)) {
      requireAssetImport('addText', 'textItem.boxStyle.typingStyle');
    }
    result.alignment = box.alignment;
  }
  if (style) {
    if (style.italic || style.underline || style.referenceFontID || style.installedFontPostScriptName ||
        (style.pointSize !== undefined && style.pointSize !== item.fontSize)) {
      requireAssetImport('addText', 'textItem.textRuns[0].style');
    }
    result.typeface = style.typeface;
    if (style.foreground) result.color = nativeHexColor(style.foreground, 'addText', 'textItem.textRuns[0].style.foreground');
    if (style.letterSpacing !== undefined) result.letterSpacing = style.letterSpacing;
    if (style.fontWeight !== undefined || style.bold) {
      result.weight = style.fontWeight ?? 700;
      if (result.weight % 100 !== 0 || result.weight > 900) requireAssetImport('addText', 'textItem.textRuns[0].style.fontWeight');
    }
  }
  return result;
}

function nativeShapeFill(item) {
  const { style } = item;
  if (item.rotationDegrees) requireAssetImport('addShape', 'shapeItem.rotationDegrees');
  if (item.cornerRadius !== undefined) requireAssetImport('addShape', 'shapeItem.cornerRadius');
  if (item.contour) requireAssetImport('addShape', 'shapeItem.contour');
  if (item.followsTheme) requireAssetImport('addShape', 'shapeItem.followsTheme');
  for (const key of ['strokeWidth', 'gradient', 'svgAppearance', 'insetShadows', 'outerShadows', 'backdropGlass', 'rimLight']) {
    if (style[key]) requireAssetImport('addShape', 'shapeItem.style.' + key);
  }
  return nativeHexColor(style.fill, 'addShape', 'shapeItem.style.fill');
}

function worksheetTable(cells) {
  const firstLine = cells[0].join(',').split('\n', 1)[0];
  let separator = ',';
  if (firstLine.includes('\t')) separator = '\t';
  else if (firstLine.includes(';') && !firstLine.includes(',')) separator = ';';
  const lines = cells.map((row) => row.map((value) => {
    if (value.includes('\r')) requireAssetImport('addChart', 'chartData.worksheet.cells', 'carriage returns in worksheet cells');
    if (!value.includes(separator) && !/["\n\ufeff]/u.test(value)) return value;
    return '"' + value.replaceAll('"', '""') + '"';
  }).join(separator));
  const table = lines.join('\n') + (lines.at(-1) === '' ? '\n' : '');
  if (Array.from(table).length > 65536) {
    requireAssetImport('addChart', 'chartData.worksheet.cells', 'tables longer than 65536 characters');
  }
  return table;
}

function worksheetGrid(sheet) {
  const grid = [];
  for (const [key, value] of Object.entries(sheet.columnWidths)) {
    grid.push({ action: 'columnWidth', column: Number(key) + 1, value });
  }
  for (const [key, value] of Object.entries(sheet.rowHeights)) {
    grid.push({ action: 'rowHeight', row: Number(key) + 1, value });
  }
  for (const [key, style] of Object.entries(sheet.styles)) {
    if (!Object.keys(style).length) requireAssetImport('addChart', 'chartData.worksheet.styles', 'empty worksheet style records');
    const row = Math.floor(Number(key) / 64) + 1;
    const column = Number(key) % 64 + 1;
    grid.push({ action: 'style', row, column, rows: 1, columns: 1, style });
  }
  for (const { row, column, rows, columns } of sheet.spans) {
    if (rows === 1 && columns === 1) requireAssetImport('addChart', 'chartData.worksheet.spans', 'single-cell spans');
    grid.push({ action: 'merge', row: row + 1, column: column + 1, rows, columns });
  }
  if (grid.length > 128) requireAssetImport('addChart', 'chartData.worksheet', 'more than 128 grid edits');
  return grid;
}

function nativeChartData({ title, unit, categories, series, palette, worksheet }) {
  if (palette) requireAssetImport('addChart', 'chartData.palette');
  if (!worksheet) {
    if (title !== title.trim()) requireAssetImport('addChart', 'chartData.title', 'title whitespace');
    if (unit !== unit.trim()) requireAssetImport('addChart', 'chartData.unit', 'unit whitespace');
    return { title, unit, categories, series };
  }
  if (Array.from(title).length > 128) requireAssetImport('addChart', 'chartData.title', 'long title');
  if (Array.from(unit).length > 24) requireAssetImport('addChart', 'chartData.unit', 'long unit');
  const { kind, previousChart, chartTitleVisible, motion, transparentBackground, ...design } = worksheet.design;
  if (previousChart) requireAssetImport('addChart', 'chartData.worksheet.design.previousChart');
  if (chartTitleVisible !== undefined) requireAssetImport('addChart', 'chartData.worksheet.design.chartTitleVisible');
  const plotKeys = Object.keys(design.plots);
  if (plotKeys.some((key, index) => Number(key) !== index)) {
    requireAssetImport('addChart', 'chartData.worksheet.design.plots', 'sparse plots');
  }
  if (new Set(design.secondary).size !== design.secondary.length ||
      (kind !== 'table' && (design.selectedSeries >= series.length || plotKeys.length > series.length ||
        design.secondary.some((index) => index >= series.length)))) {
    requireAssetImport('addChart', 'chartData.worksheet.design', 'worksheet series indices');
  }
  design.plots = Object.values(design.plots);
  design.secondary = design.secondary.map((index) => index + 1);
  design.selectedSeries += 1;
  design.categoryColumn = worksheet.categoryColumn + 1;
  design.plottedColumns = worksheet.plottedColumns.map((index) => index + 1);
  design.theme ??= null;
  design.background ??= null;
  design.foreground ??= null;
  const grid = worksheetGrid(worksheet);
  const table = worksheetTable(worksheet.cells);
  return { title, unit, kind, table, motion, transparentBackground, design, ...(grid.length ? { grid } : {}) };
}

export function toNativeOperation(asset, options = {}) {
  return compileNativeOperation(validateAsset(asset), options);
}

export function nativeOperationReport(asset, options = {}) {
  const valid = validateAsset(asset);
  const omittedFields = [];
  for (const path of NATIVE_OMITTED_FIELDS[valid.kind]) {
    if (path === 'parameters[].label') {
      valid.parameters.forEach((parameter, index) => {
        if (parameter.label !== undefined) omittedFields.push(`parameters[${index}].label`);
      });
    } else if (path === 'editableTextSlots') {
      if (valid.editableTextSlots.length) omittedFields.push(path);
    } else if (path.split('.').reduce((value, key) => value?.[key], valid) !== undefined) {
      omittedFields.push(path);
    }
  }
  try {
    const operation = compileNativeOperation(valid, options);
    return { operation, omittedFields, requiresImport: false, blockedField: null };
  } catch (error) {
    if (!(error instanceof AssetImportRequired)) throw error;
    return { operation: null, omittedFields, requiresImport: true, blockedField: error.field };
  }
}

export function compareAssets(original, returned) {
  const before = validateAsset(original);
  const after = validateAsset(returned);
  if (before.kind !== after.kind) throw new TypeError('kind: expected the same asset kind');
  const diff = { missing: [], changed: [], added: [] };
  function compare(left, right, path) {
    if (left === right) return;
    if (left === undefined) diff.added.push(path);
    else if (right === undefined) diff.missing.push(path);
    else if (Array.isArray(left) && Array.isArray(right)) {
      for (let index = 0; index < Math.max(left.length, right.length); index++) {
        compare(left[index], right[index], path + '[' + index + ']');
      }
    } else if (left && right && typeof left === 'object' && typeof right === 'object') {
      const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
      for (const key of [...keys].sort()) {
        compare(left[key], right[key], path ? path + '.' + key : key);
      }
    } else {
      diff.changed.push(path);
    }
  }
  compare(before, after, '');
  return diff;
}

function compileNativeOperation(valid, options) {
  if (valid.kind === 'react_reference') requireAssetImport('react_reference', 'reactReference');
  if (valid.kind === 'vector_drawing') requireAssetImport('vector_drawing', 'vectorPDF');
  const slide = options?.slide;
  if (typeof slide !== 'string' || !slide.trim() || slide !== slide.trim()) {
    throw new TypeError('toNativeOperation: options.slide (slide UUID or alias) is required');
  }
  const item = valid.textItem ?? valid.shapeItem;
  const size = valid.recommendedSize ?? item ?? NATIVE_ASSET_SIZES[valid.kind] ?? CANVAS;
  const {
    x: originX = item?.x ?? 0,
    y: originY = item?.y ?? 0,
    width = size.width,
    height = size.height,
  } = options;
  const frame = { x: originX, y: originY, width, height };
  for (const key of Object.keys(options)) {
    if (key === 'slide' || options[key] === undefined) continue;
    if (!Object.hasOwn(frame, key)) throw new TypeError(`toNativeOperation: unsupported option ${key}`);
    if (valid.kind === 'flowing_background') {
      throw new TypeError('toNativeOperation: a background applies to the entire slide; omit frame coordinates');
    }
  }
  if (valid.kind !== 'flowing_background') {
    const minimumWidth = valid.kind === 'chart' ? 320 : 24;
    const minimumHeight = valid.kind === 'chart' ? 220 : 24;
    if (!Object.values(frame).every(Number.isFinite) || frame.x < 0 || frame.y < 0 ||
        frame.width < minimumWidth || frame.height < minimumHeight ||
        frame.x + frame.width > CANVAS.width || frame.y + frame.height > CANVAS.height) {
      throw new TypeError(
        `toNativeOperation: frame must be at least ${minimumWidth}x${minimumHeight} and fit the 1920x1080 canvas; ` +
        'specify a valid frame or use import-asset with the .sldasset file'
      );
    }
    if (!item && options.x === undefined) frame.x = (CANVAS.width - width) / 2;
    if (!item && options.y === undefined) frame.y = (CANVAS.height - height) / 2;
  }

  switch (valid.kind) {
    case 'text': {
      const textStyle = nativeTextStyle(valid.textItem);
      return {
        op: 'addText', slide, text: valid.textItem.text, fontSize: valid.textItem.fontSize,
        ...(Object.keys(textStyle).length ? { textStyle } : {}),
        ...frame,
      };
    }
    case 'shape':
      return { op: 'addShape', slide, kind: valid.shapeItem.kind, fill: nativeShapeFill(valid.shapeItem), ...frame };
    case 'chart':
      return { op: 'addChart', slide, data: nativeChartData(valid.chartData), ...frame };
    case 'code_component':
      return {
        op: 'addCodeComponent',
        slide,
        title: valid.title,
        language: valid.language,
        source: valid.source,
        transparentBackground: valid.transparentBackground,
        parameters: valid.parameters.map(({ name, minimum, maximum, value }) => ({
          name,
          minimum,
          maximum,
          value,
        })),
        ...frame,
      };
    case 'code_animation':
      return {
        op: 'addCodeAnimation',
        slide,
        title: valid.title,
        markup: valid.markup,
        stylesheet: valid.stylesheet,
        transparentBackground: valid.transparentBackground,
        ...frame,
      };
    case 'scene_3d':
      return {
        op: 'addScene3D',
        slide,
        title: valid.title,
        ...(valid.background ? { background: valid.background } : {}),
        nodes: valid.nodes,
        allowsOrbit: valid.allowsOrbit,
        ...(valid.camera ? { camera: valid.camera } : {}),
        ...(valid.lighting ? { lighting: valid.lighting } : {}),
        ...(valid.timeline ? { timeline: valid.timeline } : {}),
        ...frame,
      };
    case 'flowing_background':
      return {
        op: 'setSlideBackground',
        slide,
        gradient: valid.gradient,
        ...(valid.gradient.animated !== undefined ? { animated: valid.gradient.animated } : {}),
        ...(valid.gradient.flowSpeed !== undefined ? { flowSpeed: valid.gradient.flowSpeed } : {}),
      };
    default:
      throw new TypeError(`toNativeOperation: unsupported asset kind ${valid.kind}`);
  }
}

export function getJSONSchemas() {
  return {
    document: {
      $id: `https://www.mecury.co.uk/slide-studio/sdk/schemas/document-v${SCHEMA_VERSION}.schema.json`,
      title: `Slide Studio exchange profile ${SCHEMA_VERSION}`,
      ...z.toJSONSchema(DocumentSchema, { target: 'draft-2020-12', io: 'input' }),
    },
    asset: {
      $id: `https://www.mecury.co.uk/slide-studio/sdk/schemas/asset-v${ASSET_SCHEMA_VERSION}.schema.json`,
      title: `Slide Studio structured AI asset contract ${ASSET_SCHEMA_VERSION}`,
      ...z.toJSONSchema(AssetSchema, { target: 'draft-2020-12', io: 'input' }),
    },
  };
}
