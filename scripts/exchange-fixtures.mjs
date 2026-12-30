import { readFileSync } from 'node:fs';
import { ChartGlassFinishSchema, ChartThemeSchema, GLASS_CHART_THEMES, worksheetCache } from '../src/schemas.mjs';
import {
  createDeck, addSlide, addText, addShape, setSlideBackground, setSlidePaintOrder, meshGradient, color,
  createCodeComponentAsset, createCodeAnimationAsset, createScene3DAsset, createFlowingBackgroundAsset,
  createTextAsset, createShapeAsset, createChartAsset,
} from '../src/index.mjs';

export function chartLayoutFixture() {
  const example = new URL('../examples/chart-layout.json', import.meta.url);
  return createChartAsset(JSON.parse(readFileSync(example, 'utf8')));
}

export function chartEdits() {
  return JSON.parse(readFileSync(new URL('../examples/chart-edits.json', import.meta.url), 'utf8'));
}

export function chartAppearance(kind, transparent) {
  const bars = kind === 'column' || kind === 'bar';
  return {
    bodyOpacity: transparent ? 0 : 0.65,
    showXTicks: !transparent,
    showYTicks: transparent,
    ...(bars ? { barCornerRadius: transparent ? 0 : 40 } : {}),
    elementStyles: {
      [`${kind}.title.0`]: { color: color('#36AACC', 0.8), fontSize: 24, bold: false, italic: true },
      [`${kind}.xTick.0`]: { strokeColor: color('#EF7800'), lineWidth: 0, lineStyle: 'dotted' },
      [`${kind}.dataMark.0.0`]: {
        opacity: 0, scale: 1.25, lineStyle: 'dashed',
        ...(bars ? { barCornerRadius: transparent ? 12.5 : 0 } : {}),
      },
    },
  };
}

export function appendChartMatrix(deck) {
  const kinds = [
    'radialGauge', 'rose', 'ridge', 'voxel3D', 'auraQuadrant', 'stream', 'column', 'bar',
    'pie', 'doughnut', 'table', 'line',
  ];
  const variants = ChartThemeSchema.options.flatMap(theme => {
    const finishes = GLASS_CHART_THEMES.includes(theme) ? [undefined, ...ChartGlassFinishSchema.options, null] : [undefined];
    return finishes.map(glassFinish => ({ theme, glassFinish }));
  });
  const transparency = [false, true];
  const template = chartLayoutFixture();
  const cases = [];
  for (const { theme, glassFinish } of variants) {
    for (const transparentBackground of transparency) {
      const label = glassFinish === undefined ? 'default' : glassFinish ?? 'reset';
      const page = addSlide(deck, [theme, label, transparentBackground ? 'transparent' : 'opaque'].join(' '));
      for (const [index, kind] of kinds.entries()) {
        const asset = structuredClone(template);
        const { worksheet } = asset.chartData;
        Object.assign(worksheet.design, { kind, theme, transparentBackground });
        if (glassFinish !== undefined) worksheet.design.glassFinish = glassFinish;
        if (GLASS_CHART_THEMES.includes(theme) || kind === 'column' || kind === 'bar') {
          Object.assign(worksheet.design, chartAppearance(kind, transparentBackground));
        }
        if (kind === 'auraQuadrant') {
          const weights = [52, 78, 44, 64];
          worksheet.cells[0].push('权重');
          weights.forEach((weight, row) => worksheet.cells[row + 1].push(String(weight)));
          worksheet.plottedColumns.push(3);
        }
        const cache = worksheetCache(worksheet);
        if (!cache) throw new Error('Invalid matrix worksheet: ' + kind);
        Object.assign(asset.chartData, cache);
        const frame = { x: 40 + index % 4 * 470, y: 40 + Math.floor(index / 4) * 350, width: 430, height: 300 };
        cases.push({ asset, slide: page.id, frame });
      }
    }
  }
  return { cases, count: kinds.length * variants.length * transparency.length };
}

export function exchangeFixtures() {
  const deck = createDeck('SDK v0.2 Conformance');
  const cover = deck.slides[0];
  setSlideBackground(deck, cover.id, { meshPreset: 'aurora', animated: true, flowSpeed: 1.4, grain: 0.08 });
  const shapeItem = addShape(deck, cover.id, 'roundedRectangle', {
    x: 120,
    y: 200,
    width: 720,
    height: 420,
    fill: '#0E172A',
    stroke: '#38BDF8',
    strokeWidth: 2,
    cornerRadius: 28,
    gradient: meshGradient(['#0F172A', '#1E3A8A'], { kind: 'linear', angle: 135 }),
  });
  const textItem = addText(deck, cover.id, 'Slide Studio SDK v0.2', {
    x: 160,
    y: 260,
    width: 640,
    height: 120,
    fontSize: 56,
    alignment: 'right',
    verticalAlignment: 'bottom',
    padding: { top: 4, right: 8, bottom: 12, left: 16 },
    textRuns: [
      { text: 'Slide Studio ', style: { typeface: 'inter', bold: true, italic: false, underline: false, foreground: color('#FFFFFF') } },
      { text: 'SDK v0.2', style: { typeface: 'inter', bold: true, italic: false, underline: false, foreground: color('#38BDF8') } },
    ],
  });
  setSlidePaintOrder(deck, cover.id, [textItem.id, shapeItem.id]);
  const destination = addSlide(deck, 'AI Assets Page', {
    background: '#08101E',
    transition: { preset: 'fade', durationMS: 500, direction: 'left' },
  });
  addText(deck, destination.id, 'Structured AI Assets', { x: 120, y: 80, width: 900, height: 100, fontSize: 52, color: '#FFFFFF', bold: true });

  const compAsset = createCodeComponentAsset({
    title: 'Orbital Starfield',
    language: 'javascript',
    transparentBackground: true,
    source: 'function draw({canvas, width, height, time, parameters}) { const c = canvas.getContext("2d"); c.clearRect(0,0,width,height); c.fillStyle="#38BDF8"; c.beginPath(); c.arc(width/2 + Math.sin(time*(parameters.speed??1))*120, height/2, 40*(parameters.scale??1), 0, Math.PI*2); c.fill(); }',
    parameters: [
      { name: 'speed', minimum: 0.2, maximum: 4.0, value: 1.5, label: '流速' },
      { name: 'scale', minimum: 0.5, maximum: 2.5, value: 1.0, label: '缩放' },
    ],
  });
  const animAsset = createCodeAnimationAsset({
    title: 'Pulse Badge',
    transparentBackground: true,
    markup: '<div class="badge">LIVE</div><svg xmlns="http://www.w3.org/2000/svg"><path id="arc" d="M0 0L20 30" pathLength="20"/><use href="#arc"/></svg>',
    stylesheet: '@keyframes p{0%{opacity:.5}100%{opacity:1}}.badge{color:#38BDF8;font:700 28px sans-serif;animation:p 1.5s infinite alternate}',
  });
  const bgAsset = createFlowingBackgroundAsset({
    title: 'Ocean Drift',
    gradient: meshGradient('ocean', { animated: true, flowSpeed: 1.25 }),
  });
  const sceneAsset = createScene3DAsset({
    title: 'Orbital Core 3D',
    background: '#050814',
    nodes: [
      {
        id: 'core',
        name: 'Core Sphere',
        primitive: 'sphere',
        pose: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1.4, y: 1.4, z: 1.4 } },
        material: { color: '#38BDF8', metallic: 0.6, roughness: 0.2 },
      },
      {
        id: 'ring',
        name: 'Outer Ring',
        primitive: 'torus',
        pose: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 65, y: 0, z: 0 }, scale: { x: 2.1, y: 2.1, z: 2.1 } },
        material: { color: '#A78BFA', metallic: 0.8, roughness: 0.15 },
      },
    ],
    allowsOrbit: false,
    lighting: { direction: { x: 1, y: 2, z: 1 }, intensity: 1.1, ambient: 0.25, color: '#AADDEE' },
    timeline: { durationMS: 5200, mode: 'loop', smooth: true, camera: [], nodes: [] },
    camera: { eye: { x: 0, y: 2.5, z: 7.5 }, target: { x: 0, y: 0, z: 0 }, fov: 42 },
  });
  const chartAsset = createChartAsset({
    title: 'Quarterly data',
    chartData: {
      title: '销量', unit: '件', categories: ['春', '夏'],
      series: [{ name: '数量', values: [12, 23] }],
    },
    recommendedSize: { width: 700, height: 450 },
  });
  const richText = createTextAsset({ title: '多段样式', textItem });
  const vector = createShapeAsset({ title: '渐变图形', shapeItem });
  const items = createDeck('Operation inputs');
  const sourcePage = items.slides[0].id;
  const plainText = createTextAsset({
    title: '文字',
    textItem: addText(items, sourcePage, '支持编辑', { x: 70, y: 40, width: 300, height: 100, fontSize: 30 }),
  });
  const rectangle = createShapeAsset({
    title: '矢量',
    shapeItem: addShape(items, sourcePage, 'rectangle', { x: 40, y: 230, width: 220, height: 80, fill: '#112233' }),
  });
  return {
    deck, destination,
    operationAssets: [bgAsset, compAsset, animAsset, sceneAsset, plainText, rectangle, chartAsset],
    archiveAssets: [bgAsset, compAsset, animAsset, sceneAsset, richText, vector, chartAsset],
  };
}
