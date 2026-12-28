import {
  AssetSchema, DocumentSchema, createDeck, addText, addShape, addImage, inspectSLD, setSlidePaintOrder, setTextBoxLayout,
  createTextAsset, createShapeAsset, createChartAsset, createCodeAnimationAsset, createCodeComponentAsset,
  createFlowingBackgroundAsset, createScene3DAsset, meshGradient, setChartCells, toNativeChartEdit, toNativeOperation,
  packSLD, unpackSLD, packAsset, unpackAsset, nativeOperationReport, compareAssets, type StructuredAsset, type ChartDesign,
  type ChartLayoutOffsets, type NativeChartData,
} from '@slidestudio/sdk';

const deck = createDeck('Layout');
const slide = deck.slides[0].id;
const heading = addText(deck, slide, 'Title', { padding: { left: 8 }, verticalAlignment: 'bottom' });
const shape = addShape(deck, slide, 'ellipse');
setSlidePaintOrder(deck, slide, [shape.id, heading.id]);
setTextBoxLayout(deck, slide, heading.id, { alignment: 'right' });
const opened = unpackSLD(packSLD(DocumentSchema.parse(deck)));
const minimumVersion: number = opened.manifest.formatVersion;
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
const assets: StructuredAsset[] = [
  createTextAsset({ title: 'Title', textItem: heading }),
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
  if (result.asset.kind === 'chart' && result.asset.chartData.worksheet) {
    setChartCells(result.asset, [{ row: 0, column: 0, value: '季度' }]);
  }
}
const chartOp: 'addChart' = toNativeOperation(chart, { slide }).op;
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
function editWorksheet(asset: typeof chart) {
  return toNativeChartEdit(asset, { slide, object: 'sales', offsets: proposalOffsets });
}
const fieldOfView: number | undefined = toNativeOperation(scene, { slide }).camera?.fov;

function embedImage(bytes: Uint8Array): number {
  const image = addImage(deck, slide, bytes, { name: 'local.png', x: 0, y: 0, width: 160, height: 90 });
  setSlidePaintOrder(deck, slide, [image.id, shape.id, heading.id]);
  const matching = deck.mediaAssets?.find(asset => asset.id === image.assetID);
  const kind: 'png' | 'jpeg' | undefined = matching?.kind;
  return inspectSLD(packSLD(deck)).slides[0].imageCount;
}
