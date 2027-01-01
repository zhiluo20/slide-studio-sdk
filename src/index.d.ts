// SPDX-License-Identifier: Apache-2.0
import type { ChartKind, ChartTheme, ChartGlassFinish, ChartLayoutOffsets, ChartAppearance, ChartElementStyle } from './chart-contract.js';

export interface RGBA { red: number; green: number; blue: number; opacity: number }
export type Typeface = 'system' | 'serif' | 'monospaced' | 'sourceHanSansCN' | 'inter' | 'helveticaNeue' | 'arial' | 'avenirNext' | 'georgia' | 'menlo';
export type MeshPreset = 'sunrise' | 'forest' | 'ocean' | 'sunset' | 'aurora' | 'lavender' | 'amber' | 'obsidian';
export type ShapeKind = 'rectangle' | 'roundedRectangle' | 'ellipse' | 'capsule' | 'triangle' | 'diamond' | 'hexagon' | 'pentagon' | 'blob' | 'arrow';
export type Scene3DPrimitive = 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus' | 'plane' | 'arch' | 'roundedBox';

export interface GradientStop { offset: number; color: RGBA }
export interface LinearAxis { fromX: number; fromY: number; toX: number; toY: number }
export interface Gradient {
  kind: 'linear' | 'radial' | 'mesh';
  angle: number;
  centerX: number;
  centerY: number;
  radiusX: number;
  radiusY: number;
  stops: GradientStop[];
  axis?: LinearAxis;
  meshPreset?: MeshPreset;
  grain?: number;
  animated?: boolean;
  flowSpeed?: number;
}

export interface Transition { preset: 'none' | 'fade' | 'morph' | 'push'; durationMS: number; direction: 'left' | 'right' | 'up' | 'down' }
export interface TextStyle {
  typeface: Typeface;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  foreground?: RGBA;
  pointSize?: number;
  letterSpacing?: number;
  fontWeight?: number;
}
export interface TextRun { text: string; style: TextStyle }
export type TextAlignment = 'left' | 'center' | 'right' | 'justify';
export type VerticalAlignment = 'top' | 'center' | 'bottom';
export interface LineHeight { unit: 'multiple' | 'points'; value: number }
export interface TextInsets { top: number; right: number; bottom: number; left: number }
export interface TextContentLayout extends TextInsets {
  verticalAlignment: VerticalAlignment;
}
export type TextBorderDash = 'shortDash' | 'longDash' | 'dotted' | 'dashDot';
export interface TextBoxStyle {
  alignment: TextAlignment;
  background?: RGBA;
  border?: RGBA;
  borderWidth: number;
  borderDash?: TextBorderDash;
  typingStyle?: TextStyle;
  lineHeight?: LineHeight;
  balancedWrap?: boolean;
  contentLayout?: TextContentLayout;
}
export interface TextItem {
  id: string;
  morphID?: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  rotationDegrees?: number;
  textRuns?: TextRun[];
  boxStyle?: TextBoxStyle;
}

export interface ShapeStyle {
  fill: RGBA;
  stroke: RGBA;
  strokeWidth: number;
  gradient?: Gradient;
}

export interface ShapeItem {
  id: string;
  matchID: string;
  kind: ShapeKind;
  style: ShapeStyle;
  cornerRadius?: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rotationDegrees?: number;
}

export interface MediaAsset {
  id: string;
  name: string;
  kind: 'png' | 'jpeg';
  bytes: string;
}

export interface MediaItem {
  id: string;
  matchID: string;
  assetID: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotationDegrees?: number;
}

export interface Slide {
  id: string;
  title: string;
  items: TextItem[];
  shapeItems?: ShapeItem[];
  chartItems?: ChartItem[];
  mediaItems?: MediaItem[];
  layerOrder?: string[];
  notes?: string;
  backgroundColor?: RGBA;
  backgroundGradient?: Gradient;
  incomingTransition?: Transition;
}

export interface Document {
  slides: Slide[];
  mediaAssets?: MediaAsset[];
}
export const DocumentSchema: import('zod').ZodType<Document>;

export interface SlideOptions {
  notes?: string;
  background?: string | RGBA;
  backgroundGradient?: Gradient;
  transition?: Transition;
}

export interface BackgroundOptions {
  color?: string | RGBA | null;
  gradient?: Gradient | null;
  meshPreset?: MeshPreset;
  angle?: number;
  grain?: number;
  animated?: boolean;
  flowSpeed?: number;
}

export interface TextLayoutOptions {
  alignment?: TextAlignment;
  verticalAlignment?: VerticalAlignment;
  padding?: number | Partial<TextInsets>;
  contentLayout?: Partial<TextContentLayout>;
  lineHeight?: LineHeight;
  balancedWrap?: boolean;
  background?: string | RGBA;
  border?: string | RGBA;
  borderWidth?: number;
  borderDash?: TextBorderDash;
}

export interface TextLayoutChanges extends Pick<TextLayoutOptions, 'alignment' | 'verticalAlignment' | 'padding' | 'borderWidth'> {
  contentLayout?: Partial<TextContentLayout> | null;
  lineHeight?: LineHeight | null;
  balancedWrap?: boolean | null;
  background?: string | RGBA | null;
  border?: string | RGBA | null;
  borderDash?: TextBorderDash | null;
}

export interface TextOptions extends TextLayoutOptions {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fontSize?: number;
  rotationDegrees?: number;
  morphID?: string;
  boxStyle?: TextLayoutOptions & { typingStyle?: TextStyle };
  color?: string | RGBA;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  typeface?: Typeface;
  pointSize?: number;
  letterSpacing?: number;
  fontWeight?: number;
  textRuns?: TextRun[];
}

export interface ShapeOptions {
  matchID?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string | RGBA;
  fillOpacity?: number;
  stroke?: string | RGBA;
  strokeOpacity?: number;
  strokeWidth?: number;
  gradient?: Gradient;
  cornerRadius?: number;
  rotationDegrees?: number;
}

export interface ImageOptions {
  name: string;
  matchID?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotationDegrees?: number;
}

export interface CodeParameter {
  name: string;
  minimum: number;
  maximum: number;
  value: number;
  label?: string;
}

export interface EditableTextSlot {
  selector: string;
  label: string;
  defaultText: string;
}

export interface Scene3DVector { x: number; y: number; z: number }
export interface Scene3DPose { position: Scene3DVector; rotation: Scene3DVector; scale: Scene3DVector }
export interface Scene3DMaterial { color: string; metallic: number; roughness: number }
export interface Scene3DNode { id: string; name: string; primitive: Scene3DPrimitive; pose: Scene3DPose; material: Scene3DMaterial }
export interface Scene3DCamera { eye: Scene3DVector; target: Scene3DVector; fov: number }
export interface Scene3DLighting {
  direction: Scene3DVector;
  color: string;
  intensity: number;
  ambient: number;
}
export interface Scene3DKeyframe<Value> { at: number; value: Value }
export interface Scene3DNodeTrack { node: string; keys: Scene3DKeyframe<Scene3DPose>[] }
export interface Scene3DTimeline<Camera = Scene3DCamera> {
  durationMS: number;
  mode: 'once' | 'loop' | 'pingPong';
  smooth: boolean;
  camera: Scene3DKeyframe<Camera>[];
  nodes: Scene3DNodeTrack[];
}
export type Scene3DCameraInput = Omit<Scene3DCamera, 'fov'> & { fov?: number };
export type Scene3DNodeInput = Omit<Scene3DNode, 'material'> & {
  material: { color: string; metallic?: number; roughness?: number };
};

export type AssetSchemaVersion = '0.2' | typeof ASSET_SCHEMA_VERSION;
export interface AssetMetadata<Version extends AssetSchemaVersion = AssetSchemaVersion> {
  schemaVersion: Version;
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  author?: string;
  license?: string;
  recommendedSize?: { width: number; height: number };
}

type CurrentAsset<Asset extends AssetMetadata> = Asset & { schemaVersion: typeof ASSET_SCHEMA_VERSION };

export interface CodeComponentAsset extends AssetMetadata {
  kind: 'code_component';
  language: 'javascript' | 'glsl';
  source: string;
  transparentBackground: boolean;
  parameters: CodeParameter[];
}

export interface CodeAnimationAsset extends AssetMetadata {
  kind: 'code_animation';
  markup: string;
  stylesheet: string;
  transparentBackground: boolean;
  editableTextSlots: EditableTextSlot[];
}

export interface Scene3DAsset extends AssetMetadata {
  kind: 'scene_3d';
  background?: string;
  nodes: Scene3DNode[];
  allowsOrbit: boolean;
  camera?: Scene3DCamera;
  lighting?: Scene3DLighting;
  timeline?: Scene3DTimeline;
}

export interface FlowingBackgroundAsset extends AssetMetadata {
  kind: 'flowing_background';
  gradient: Gradient;
}

export interface AssetTextStyle extends TextStyle {
  referenceFontID?: string;
  installedFontPostScriptName?: string;
}
export interface FluidTypographyRule {
  minimum: number;
  percent: number;
  maximum: number;
  axis: 'vw' | 'vh';
}
export type AssetBorderDash = TextBorderDash;
export interface AssetTextBoxStyle extends TextBoxStyle {
  typingStyle?: AssetTextStyle;
  fluidTypography?: {
    standard: FluidTypographyRule;
    portrait?: FluidTypographyRule;
    shortLandscape?: { maximumHeight: number; rule: FluidTypographyRule };
  };
}
export interface AssetTextItem extends TextItem {
  themeInk?: 'foreground' | 'secondary' | 'link' | 'accent' | 'accentSecondary';
  textRuns?: Array<{ text: string; style: AssetTextStyle }>;
  boxStyle?: AssetTextBoxStyle;
}
type LegacyTextAsset = AssetMetadata<'0.2'> & {
  kind: 'text';
  textItem: AssetTextItem & { boxStyle?: AssetTextBoxStyle & { borderDash?: never } };
};
type CurrentTextAsset = AssetMetadata<typeof ASSET_SCHEMA_VERSION> & {
  kind: 'text';
  textItem: AssetTextItem;
};
type DashedTextAsset = CurrentTextAsset & {
  textItem: AssetTextItem & { boxStyle: AssetTextBoxStyle & { borderDash: AssetBorderDash } };
};
export type TextAsset = LegacyTextAsset | CurrentTextAsset;

export interface CreativeImageCrop {
  focusX: number;
  focusY: number;
  zoom: number;
  selection?: [[number, number], [number, number]];
}
export interface CreativeImage {
  name: string;
  origin?: string;
  bytes: string;
  crop: CreativeImageCrop;
}
export type CreativeImageItem = {
  id: string;
  aspect?: number;
  isIcon?: boolean;
} & (
  | { originalIndex: number; replacement?: CreativeImage }
  | { originalIndex?: number; replacement: CreativeImage }
);
export interface ReactReference {
  name: string;
  revision: string;
  variant: 'JS-CSS' | 'JS-TW' | 'TS-CSS' | 'TS-TW';
  text?: string;
  textParameters?: Record<string, string>;
  creativeTrigger?: 'click' | 'hover';
  creativeImages?: Record<string, CreativeImageItem[]>;
}
export interface VectorDrawingAsset extends AssetMetadata<typeof ASSET_SCHEMA_VERSION> {
  kind: 'vector_drawing';
  vectorPDF: string;
}

export interface ReactReferenceAsset extends AssetMetadata<typeof ASSET_SCHEMA_VERSION> {
  kind: 'react_reference';
  transparentBackground?: boolean;
  reactReference: ReactReference;
}

export interface ShapeShadow { color: RGBA; x: number; y: number; blur: number; spread: number }
export interface AssetShapeStyle extends ShapeStyle {
  svgAppearance?: {
    rule: 'nonzero' | 'evenodd';
    cap: 'butt' | 'round' | 'square';
    join: 'miter' | 'round' | 'bevel';
    miterLimit: number;
  };
  insetShadows?: ShapeShadow[];
  outerShadows?: ShapeShadow[];
  backdropGlass?: { blur: number; saturation: number };
  rimLight?: {
    softSideAngle: number;
    lineWidth: number;
    blur: number;
    tint: number;
    halo: number;
    grain: number;
    movement: number;
    haloColor: RGBA;
    lineColor: RGBA;
    topColor?: RGBA;
    bottomColor?: RGBA;
  };
}
export interface AssetShapeItem extends ShapeItem {
  followsTheme?: boolean;
  style: AssetShapeStyle;
  contour?: { segments: Array<{ command: 'M' | 'L' | 'Q' | 'C' | 'Z'; values: number[] }> };
}
export interface ShapeAsset extends AssetMetadata {
  kind: 'shape';
  shapeItem: AssetShapeItem;
}

export type { ChartKind, ChartTheme, ChartGlassFinish, ChartLayoutOffsets, ChartAppearance };
export type { ChartElementStyle, ChartLineStyle } from './chart-contract.js';
export type ChartDesignChanges = ChartAppearance & { theme?: ChartTheme | null };
export type ChartFormat = 'general' | 'integer' | 'decimal' | 'percent' | 'currency';
export type ChartAlignment = 'leading' | 'center' | 'trailing';
export type ChartPlot = 'column' | 'line' | 'area';
export interface ChartDesign extends ChartLayoutOffsets, ChartAppearance {
  kind: ChartKind;
  previousChart?: ChartKind;
  chartTitleVisible?: boolean;
  stack: 'grouped' | 'stacked' | 'percent';
  motion: 'none' | 'grow' | 'categories' | 'series' | 'sweep';
  duration: number;
  interactive: boolean;
  playbackInterval?: number;
  showTitle: boolean;
  showLegend: boolean;
  legendPosition?: 'top' | 'bottom' | 'leading' | 'trailing';
  showLabels: boolean;
  grid: boolean;
  showAxis: boolean;
  points: boolean;
  curve: 'none' | 'straight' | 'smooth';
  fillRadar: boolean;
  depth: boolean;
  wireframe: boolean;
  contour: boolean;
  explode: boolean;
  pieSplit: 'none' | 'pie' | 'bar';
  hole: number;
  lineWidth: number;
  gap: number;
  bins: number;
  showTotal: boolean;
  volume: boolean;
  xTitle: string;
  yTitle: string;
  minimum?: number;
  maximum?: number;
  format: ChartFormat;
  decimals: number;
  fontSize: number;
  fontName: string;
  colors: RGBA[];
  theme?: ChartTheme | null;
  foreground?: RGBA;
  background?: RGBA;
  transparentBackground: boolean;
  fillHeader: boolean;
  plots: Record<number, ChartPlot>;
  secondary: number[];
  firstRowHeader: boolean;
  firstColumnHeader: boolean;
  banded: boolean;
  borders: boolean;
  alignment: ChartAlignment;
  borderWidth: number;
  borderColor?: RGBA;
  selectedSeries: number;
  pairedX: boolean;
}
export interface ChartCellStyle {
  fill?: RGBA;
  ink?: RGBA;
  bold?: boolean;
  italic?: boolean;
  alignment?: ChartAlignment;
  fontSize?: number;
  format?: ChartFormat;
}
export interface ChartSpan { row: number; column: number; rows: number; columns: number }
export interface ChartCellEdit { row: number; column: number; value: string }
export interface NativeChartEdit {
  op: 'setChartData';
  slide: string;
  object: string;
  changes: {
    grid?: (ChartCellEdit & { action: 'setCell' })[];
    design?: ChartLayoutOffsets & ChartDesignChanges;
  };
}
export interface ChartWorksheet {
  cells: string[][];
  design: ChartDesign;
  styles: Record<number, ChartCellStyle>;
  spans: ChartSpan[];
  columnWidths: Record<number, number>;
  rowHeights: Record<number, number>;
  categoryColumn: number;
  plottedColumns: number[];
}
export interface ChartPalette { surface: RGBA; foreground: RGBA; series: RGBA[] }
export interface ChartSeries { name: string; values: number[] }
export interface WorksheetChartSeries extends ChartSeries {
  column: number;
  x?: number[];
  sizes?: number[];
  missing?: number[];
}
type ChartSource =
  | { series: ChartSeries[]; worksheet?: never }
  | { series: WorksheetChartSeries[]; worksheet: ChartWorksheet };
export type ChartData = ChartSource & {
  title: string;
  unit: string;
  categories: string[];
  palette?: ChartPalette;
};
export type ChartDataInput = ChartSource & Pick<ChartData, 'title' | 'categories' | 'palette'> & { unit?: string };
export interface ChartItem {
  id: string;
  matchID: string;
  data: ChartData;
  keepsOriginalPalette?: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  rotationDegrees?: number;
}
export type ChartOptions = Partial<Omit<ChartItem, 'id' | 'data'>>;
export interface ChartAsset extends AssetMetadata {
  kind: 'chart';
  chartData: ChartData;
}

export type StructuredAsset =
  | CodeComponentAsset | CodeAnimationAsset | Scene3DAsset | FlowingBackgroundAsset
  | TextAsset | ShapeAsset | ChartAsset | ReactReferenceAsset | VectorDrawingAsset;
export const AssetSchema: import('zod').ZodType<StructuredAsset>;

type NativeFrame = { slide: string; x: number; y: number; width: number; height: number };
export type NativeOperationOptions = { slide: string } & Partial<Omit<NativeFrame, 'slide'>>;
export interface NativeTextStyle {
  typeface?: Typeface;
  weight?: number;
  color?: string;
  letterSpacing?: number;
  alignment?: TextAlignment;
}
type NativeChartGridStep =
  | { action: 'columnWidth'; column: number; value: number }
  | { action: 'rowHeight'; row: number; value: number }
  | (ChartSpan & { action: 'style'; style: ChartCellStyle })
  | (ChartSpan & { action: 'merge' });
type NativeChartDesign = Omit<ChartDesign,
  'kind' | 'motion' | 'transparentBackground' | 'theme' | 'previousChart' |
  'chartTitleVisible' | 'plots' | 'background' | 'foreground'
> & {
  plots: ChartPlot[];
  theme: ChartTheme | null;
  background: RGBA | null;
  foreground: RGBA | null;
  categoryColumn: number;
  plottedColumns: number[];
};
export type NativeChartData = { title: string; unit: string } & (
  | { categories: string[]; series: ChartSeries[] }
  | {
      table: string;
      kind: ChartKind;
      motion: ChartDesign['motion'];
      transparentBackground: boolean;
      design: NativeChartDesign;
      grid?: NativeChartGridStep[];
    }
);
type NativeOperations = {
  react_reference: never;
  vector_drawing: never;
  text: NativeFrame & { op: 'addText'; text: string; fontSize: number; textStyle?: NativeTextStyle };
  shape: NativeFrame & { op: 'addShape'; kind: ShapeKind; fill: string };
  chart: NativeFrame & { op: 'addChart'; data: NativeChartData };
  code_component: NativeFrame & Pick<CodeComponentAsset, 'title' | 'language' | 'source' | 'transparentBackground'> & {
    op: 'addCodeComponent';
    parameters: Omit<CodeParameter, 'label'>[];
  };
  code_animation: NativeFrame & Pick<CodeAnimationAsset, 'title' | 'markup' | 'stylesheet' | 'transparentBackground'> & {
    op: 'addCodeAnimation';
  };
  scene_3d: NativeFrame & Pick<Scene3DAsset, 'title' | 'background' | 'nodes' | 'allowsOrbit' | 'camera' | 'lighting' | 'timeline'> & {
    op: 'addScene3D';
  };
  flowing_background: { op: 'setSlideBackground'; slide: string; gradient: Gradient; animated?: boolean; flowSpeed?: number };
};
export type NativeOperation = NativeOperations[StructuredAsset['kind']] | NativeChartEdit;

export const CANVAS: Readonly<{ width: 1920; height: 1080 }>;
export const SCHEMA_VERSION: '0.3';
export const ASSET_SCHEMA_VERSION: '0.3';

export function color(hex: string, opacity?: number): RGBA;
export function meshGradient(presetOrColors?: MeshPreset | Array<string | RGBA>, options?: Partial<Omit<Gradient, 'stops'>>): Gradient;
export function createDeck(title?: string, options?: Omit<SlideOptions, 'transition'>): Document;
export function addSlide(deck: Document, title: string, options?: SlideOptions): Slide;
export function setSlideBackground(deck: Document, slideId: string, options?: BackgroundOptions): Slide;
export function getSlidePaintOrder(slide: Slide): string[];
export function setSlidePaintOrder(deck: Document, slideId: string, order: readonly string[] | null): Slide;
export function addText(deck: Document, slideId: string, text: string, options?: TextOptions): TextItem;
export function setTextBoxLayout(deck: Document, slideId: string, textId: string, changes: TextLayoutChanges): TextItem;
export function addShape(deck: Document, slideId: string, kind?: ShapeKind, options?: ShapeOptions): ShapeItem;
export function addChart(deck: Document, slideId: string, data: ChartDataInput, options?: ChartOptions): ChartItem;
export function effectiveGlassFinish(design: Pick<ChartDesign, 'kind' | 'theme' | 'glassFinish'>): ChartGlassFinish;
export function setElementStyle(design: ChartDesign, style: ChartElementStyle | Record<string, never> | null, elementID: string): ChartDesign;
export function addImage(deck: Document, slideId: string, bytes: Uint8Array | ArrayBuffer, options: ImageOptions): MediaItem;
export function validateDocument(doc: unknown): Document;
export function resolveFormatVersion(doc: Document): number;
export function createDemo(): Document;
export function renderHTML(doc: Document): string;
export function packSLD(doc: Document): Uint8Array;
export type DocumentManifest = {
  format: 'studio.slide.document';
  formatVersion: number;
  document: 'document.json';
  documentSHA256: string;
};
export function unpackSLD(archiveBytes: Uint8Array | ArrayBuffer): { manifest: DocumentManifest; document: Document };
export function inspectSLD(archiveBytes: Uint8Array | ArrayBuffer): {
  formatVersion: number;
  documentSHA256: string;
  slideCount: number;
  slides: Array<{
    index: number;
    id: string;
    title: string;
    textCount: number;
    shapeCount: number;
    chartCount: number;
    imageCount: number;
    hasBackgroundColor: boolean;
    hasBackgroundGradient: boolean;
    hasFlowingBackground: boolean;
    transition: string | null;
  }>;
};

export function validateAsset(asset: unknown): StructuredAsset;
type AssetInput = Omit<AssetMetadata, 'schemaVersion' | 'id'>;
export function createCodeComponentAsset(input: AssetInput & {
  source: string;
  language?: CodeComponentAsset['language'];
  transparentBackground?: boolean;
  parameters?: CodeParameter[];
}): CurrentAsset<CodeComponentAsset>;
export function createCodeAnimationAsset(input: AssetInput & {
  markup: string;
  stylesheet?: string;
  preserveCreditPosition?: boolean;
  transparentBackground?: boolean;
  editableTextSlots?: EditableTextSlot[];
}): CurrentAsset<CodeAnimationAsset>;
export function createScene3DAsset(input: AssetInput & {
  background?: string;
  nodes: Scene3DNodeInput[];
  allowsOrbit?: boolean;
  camera?: Scene3DCameraInput;
  lighting?: Scene3DLighting;
  timeline?: Scene3DTimeline<Scene3DCameraInput>;
}): CurrentAsset<Scene3DAsset>;
export function createFlowingBackgroundAsset(input: AssetInput & { gradient: Gradient }): CurrentAsset<FlowingBackgroundAsset>;
export function createTextAsset(input: AssetInput & { textItem: DashedTextAsset['textItem'] }): DashedTextAsset;
export function createTextAsset(input: AssetInput & { textItem: AssetTextItem }): CurrentTextAsset;
export function createVectorDrawingAsset(input: AssetInput & { vectorPDF: string }): VectorDrawingAsset;
export function createReactReferenceAsset(input: AssetInput & {
  reactReference: ReactReference;
  transparentBackground?: boolean;
}): ReactReferenceAsset;
export function createShapeAsset(input: AssetInput & { shapeItem: AssetShapeItem }): CurrentAsset<ShapeAsset>;
export function createChartAsset(input: AssetInput & { chartData: ChartDataInput }): CurrentAsset<ChartAsset>;
export function setChartCells(asset: ChartAsset, changes: readonly ChartCellEdit[]): ChartAsset;
export function toNativeChartEdit(asset: ChartAsset, options: {
  slide: string;
  object: string;
  cells?: readonly ChartCellEdit[];
  offsets?: ChartLayoutOffsets;
  design?: ChartDesignChanges;
}): NativeChartEdit;
export function packAsset(asset: StructuredAsset): Uint8Array;
export type AssetManifest = {
  format: 'studio.slide.asset';
  asset: 'asset.json';
  assetSHA256: string;
} & (
  | { schemaVersion: '0.2'; kind: Exclude<StructuredAsset['kind'], 'react_reference' | 'vector_drawing'> }
  | { schemaVersion: typeof ASSET_SCHEMA_VERSION; kind: StructuredAsset['kind'] }
);
export function unpackAsset(archiveBytes: Uint8Array | ArrayBuffer): { manifest: AssetManifest; asset: StructuredAsset };
export function toNativeOperation<Asset extends StructuredAsset>(
  asset: Asset,
  options: NativeOperationOptions
): NativeOperations[Asset['kind']];
export type NativeOperationReport<Asset extends StructuredAsset = StructuredAsset> =
  Asset extends VectorDrawingAsset
    ? { omittedFields: []; requiresImport: true; blockedField: 'vectorPDF'; operation: null }
    : Asset extends ReactReferenceAsset
    ? { omittedFields: []; requiresImport: true; blockedField: 'reactReference'; operation: null }
    : { omittedFields: string[] } & (
      | { requiresImport: false; blockedField: null; operation: NativeOperations[Asset['kind']] }
      | { requiresImport: true; blockedField: string; operation: null }
    );
export function nativeOperationReport(asset: VectorDrawingAsset, options?: NativeOperationOptions): NativeOperationReport<VectorDrawingAsset>;
export function nativeOperationReport(asset: ReactReferenceAsset, options?: NativeOperationOptions): NativeOperationReport<ReactReferenceAsset>;
export function nativeOperationReport<Asset extends StructuredAsset>(
  asset: Asset,
  options: NativeOperationOptions
): NativeOperationReport<Asset>;
export function compareAssets(original: StructuredAsset, returned: StructuredAsset): {
  missing: string[];
  changed: string[];
  added: string[];
};
export function getJSONSchemas(): { document: Record<string, unknown>; asset: Record<string, unknown> };
