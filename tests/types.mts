import {
  AssetSchema, DocumentSchema, createDeck, addText, addShape, addImage, addChart, inspectSLD, setSlidePaintOrder, setTextBoxLayout,
  createTextAsset, createShapeAsset, createChartAsset, createCodeAnimationAsset, createCodeComponentAsset,
  createFlowingBackgroundAsset, createScene3DAsset, meshGradient, setChartCells, toNativeChartEdit, toNativeOperation,
  packSLD, unpackSLD, packAsset, unpackAsset, nativeOperationReport, compareAssets, type StructuredAsset, type ChartDesign,
  ASSET_SCHEMA_VERSION, SCHEMA_VERSION, createReactReferenceAsset,
  type AssetBorderDash, type AssetManifest, type AssetSchemaVersion, type AssetTextItem, type TextBoxStyle,
  type ReactReference, type ReactReferenceAsset, type CreativeImageItem, type TextAsset,
  setElementStyle, type ChartLayoutOffsets, type NativeChartData, type ChartElementStyle, type ChartLineStyle, type ChartItem,
  effectiveGlassFinish, type ChartDesignChanges, type ChartGlassFinish, type ChartTheme,
} from '@slidestudio/sdk';

const deck = createDeck('Layout');
const slide = deck.slides[0].id;
const heading = addText(deck, slide, 'Title', { padding: { left: 8 }, verticalAlignment: 'bottom' });
const shape = addShape(deck, slide, 'ellipse');
setSlidePaintOrder(deck, slide, [shape.id, heading.id]);
setTextBoxLayout(deck, slide, heading.id, { alignment: 'right', borderWidth: 2, borderDash: 'shortDash' });
setTextBoxLayout(deck, slide, heading.id, { borderDash: null });
addText(deck, slide, 'Caption', { boxStyle: { borderDash: 'dotted', borderWidth: 3 } });
const opened = unpackSLD(packSLD(DocumentSchema.parse(deck)));
const minimumVersion: number = opened.manifest.formatVersion;
const latestAssetVersion: '0.3' = ASSET_SCHEMA_VERSION;
const documentVersion: '0.3' = SCHEMA_VERSION;
const plainText = createTextAsset({ title: 'Title', textItem: heading });
const plainVersion: '0.3' = plainText.schemaVersion;
const dashStyles: AssetBorderDash[] = ['shortDash', 'longDash', 'dotted', 'dashDot'];
const dashedText = createTextAsset({
  title: 'Dashed title', author: 'Studio', license: 'CC0',
  textItem: { ...heading, boxStyle: { alignment: 'left', borderWidth: 2, borderDash: dashStyles[0] } },
});
const dashedVersion: '0.3' = dashedText.schemaVersion;
const dash: AssetBorderDash = dashedText.textItem.boxStyle.borderDash;
type ExpectNever<Value extends never> = Value;
const documentDash: TextBoxStyle['borderDash'] = dash;
type NoSolidDash = ExpectNever<Extract<AssetBorderDash, 'solid'>>;
type OldText = Extract<TextAsset, { schemaVersion: '0.2' }>;
type NoDashOnOldText = ExpectNever<NonNullable<NonNullable<OldText['textItem']['boxStyle']>['borderDash']>>;
type NoProgramInReference = ExpectNever<Extract<keyof ReactReference, 'program' | 'source' | 'url' | 'files'>>;
type NoOldReactReference = ExpectNever<Extract<ReactReferenceAsset['schemaVersion'], '0.2'>>;
type NoMissingImageInput = ExpectNever<Extract<{ id: string }, CreativeImageItem>>;

function checkVersions(item: AssetTextItem, manifest: AssetManifest) {
  const version: AssetSchemaVersion = createTextAsset({ title: 'Caption', textItem: item }).schemaVersion;
  if (manifest.kind === 'react_reference') {
    const current: '0.3' = manifest.schemaVersion;
  }
  return version;
}
const origin = { x: 0, y: 0, z: 0 };
const scene = createScene3DAsset({
  title: 'Orbit',
  nodes: [{
    id: 'orb', name: 'Orb', primitive: 'sphere',
    pose: { position: origin, rotation: origin, scale: { x: 1, y: 1, z: 1 } },
    material: { color: '#4455AA' },
  }],
  camera: { eye: { x: 0, y: 0, z: 4 }, target: origin },
});
const chart = createChartAsset({
  title: 'Volume',
  chartData: { title: 'Volume', categories: ['Q1'], series: [{ name: 'Units', values: [5] }] },
});
const reference = createReactReferenceAsset({
  title: 'Local reference', transparentBackground: false,
  reactReference: {
    name: 'CardStack', revision: 'b'.repeat(40), variant: 'TS-TW', text: 'Header',
    textParameters: { 'p:title': 'Title' }, creativeTrigger: 'click',
    creativeImages: { cards: [
      { id: 'first', originalIndex: 0, aspect: 1, isIcon: false },
      { id: 'second', replacement: {
        name: 'local.png', bytes: 'base64',
        crop: { focusX: 0.5, focusY: 0.5, zoom: 1, selection: [[0, 0], [1, 1]] },
      } },
    ] },
  },
});
const referenceReport = nativeOperationReport(reference, { slide });
const referencePath: 'reactReference' = referenceReport.blockedField;
const requiresImport: true = referenceReport.requiresImport;
const noOperation: null = referenceReport.operation;
const assets: StructuredAsset[] = [
  plainText, dashedText, reference,
  createShapeAsset({ title: 'Ellipse', shapeItem: shape }),
  createFlowingBackgroundAsset({ title: 'Ocean', gradient: meshGradient('ocean') }),
  createCodeAnimationAsset({ title: 'Badge', markup: '<p>Live</p>' }),
  createCodeComponentAsset({ title: 'Canvas', source: 'function draw() {}' }),
  scene,
  chart,
];
for (const asset of assets) {
  const result = unpackAsset(packAsset(AssetSchema.parse(asset)));
  const kind: StructuredAsset['kind'] = result.manifest.kind;
  if (result.asset.kind === 'react_reference') {
    const version: '0.3' = result.asset.schemaVersion;
    const image: CreativeImageItem | undefined = result.asset.reactReference.creativeImages?.cards?.[0];
  }
  if (result.asset.kind === 'chart' && result.asset.chartData.worksheet) {
    setChartCells(result.asset, [{ row: 0, column: 0, value: '季度' }]);
  }
}
const chartOp: 'addChart' = toNativeOperation(chart, { slide }).op;
const chartVersion: '0.3' = chart.schemaVersion;
const report = nativeOperationReport(chart, { slide });
if (!report.requiresImport) {
  const chartCommand: 'addChart' = report.operation.op;
}
const changes: string[] = compareAssets(chart, unpackAsset(packAsset(chart)).asset).changed;
const chartOffsets: Pick<ChartDesign, keyof ChartLayoutOffsets> = {
  titleOffsetX: -0.125, titleOffsetY: 0, legendOffsetX: 0.0625, legendOffsetY: null,
};
type ProposalDesign = Extract<NativeChartData, { table: string }>['design'];
const proposalOffsets: Pick<ProposalDesign, keyof ChartLayoutOffsets> = chartOffsets;
const themes: ChartTheme[] = ['clearGlass', 'frostedGlass'];
const finish: ChartGlassFinish = effectiveGlassFinish({ kind: 'pie', theme: 'clearGlass', glassFinish: null });
const reset: ChartDesignChanges = { glassFinish: null };
const segmented: ChartDesignChanges = { glassFinish: 'segmented' };
const engraved: ChartDesignChanges = { glassFinish: 'engraved' };
const shapeOnly: ChartGlassFinish = 'shapeOnly';
const silhouette: ChartDesignChanges = { glassFinish: shapeOnly, bodyOpacity: 0, showXTicks: false };
const exportedFinish: ChartGlassFinish | null | undefined = toNativeChartEdit(chart, {
  slide, object: 'chart', design: silhouette,
}).changes.design?.glassFinish;
type RejectStyle<Invalid extends false> = Invalid;
type EmptyStyleRejected = RejectStyle<{} extends ChartElementStyle ? true : false>;
type NullRadiusRejected = RejectStyle<{ bold: true; barCornerRadius: null } extends ChartElementStyle ? true : false>;
type HexStrokeRejected = RejectStyle<{ strokeColor: string } extends ChartElementStyle ? true : false>;
const lineStyle: ChartLineStyle = 'dotted';
const pointStyle: ChartElementStyle = {
  color: { red: 1, green: 0, blue: 0.25, opacity: 0.8 }, strokeColor: { red: 0, green: 0, blue: 0, opacity: 1 },
  barCornerRadius: 0, opacity: 0, lineWidth: 0, scale: 0.25, fontSize: 8, lineStyle, bold: false, italic: true,
};
const appearance: ChartDesignChanges = {
  theme: themes[0], glassFinish: finish, bodyOpacity: 0, barCornerRadius: null, showXTicks: false, showYTicks: null,
  elementStyles: { 'column.dataMark.0.0': pointStyle },
};
const savedChart: ChartItem = addChart(deck, slide, chart.chartData, { x: 0, keepsOriginalPalette: false });
const chartCount: number = inspectSLD(packSLD(deck)).slides[0].chartCount;
const radius: number | null | undefined = savedChart.data.worksheet?.design.barCornerRadius;
const storedRadius: number | undefined = opened.document.slides[0].chartItems?.[0].data.worksheet
  ?.design.elementStyles?.['column.dataMark.0.0'].barCornerRadius;
function editWorksheet(asset: typeof chart) {
  if (asset.chartData.worksheet) {
    setElementStyle(asset.chartData.worksheet.design, pointStyle, 'column.dataMark.0.0');
    setElementStyle(asset.chartData.worksheet.design, null, 'column.dataMark.0.0');
  }
  return toNativeChartEdit(asset, { slide, object: 'sales', offsets: proposalOffsets, design: appearance });
}
const fieldOfView: number | undefined = toNativeOperation(scene, { slide }).camera?.fov;

function embedImage(bytes: Uint8Array): number {
  const image = addImage(deck, slide, bytes, { name: 'local.png', x: 0, y: 0, width: 160, height: 90 });
  setSlidePaintOrder(deck, slide, [image.id, shape.id, heading.id]);
  const matching = deck.mediaAssets?.find(asset => asset.id === image.assetID);
  const kind: 'png' | 'jpeg' | undefined = matching?.kind;
  return inspectSLD(packSLD(deck)).slides[0].imageCount;
}
