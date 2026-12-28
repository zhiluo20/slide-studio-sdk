import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import {
  addShape, addSlide, addText, createDeck, createCodeAnimationAsset, createCodeComponentAsset,
  createTextAsset, packAsset, packSLD, toNativeOperation, unpackAsset,
} from '../src/index.mjs';
import { exchangeFixtures } from './exchange-fixtures.mjs';

if (process.argv.length !== 3 || !process.env.STUDIO_SLD_BIN) {
  throw new Error('Set STUDIO_SLD_BIN and provide a new output directory.');
}
const exec = promisify(execFile);
async function native(...args) {
  const { stdout } = await exec(process.env.STUDIO_SLD_BIN, args);
  return stdout;
}

const directory = resolve(process.argv[2]);
const output = join(directory, 'SDK-Harbor.sld');
const assets = new Map(exchangeFixtures().archiveAssets.map(asset => [asset.kind, asset]));
const deck = createDeck('潮汐港', { background: '#0D2034', notes: '双击标题改字，撤销一次。放映时观众屏不应出现本段讲稿。' });
const cover = deck.slides[0];
addShape(deck, cover.id, 'roundedRectangle', {
  x: 138, y: 254, width: 34, height: 470, cornerRadius: 17, fill: '#8AF3CE',
});
addText(deck, cover.id, 'TIDAL HARBOR', {
  x: 221, y: 257, width: 1100, height: 76, fontSize: 42, color: '#8AF3CE', letterSpacing: 0.09,
});
const heading = addText(deck, cover.id, '潮汐港的四季', {
  x: 213, y: 350, width: 1494, height: 162, fontSize: 119, bold: true, color: '#FFFFFF',
  padding: { top: 6, right: 24, bottom: 10, left: 8 }, verticalAlignment: 'bottom',
});
assets.set('text', createTextAsset({ title: '港口标题', textItem: heading }));
addText(deck, cover.id, '海风与客流，随着季节一起涨潮', {
  x: 221, y: 568, width: 1410, height: 122, fontSize: 54, color: '#BDCEDA', verticalAlignment: 'top',
});

function page(title, notes) {
  const slide = addSlide(deck, title, {
    notes, background: '#0D2034', transition: { preset: 'fade', direction: 'left', durationMS: 480 },
  });
  addText(deck, slide.id, title, { x: 134, y: 74, width: 1600, height: 105, fontSize: 64, bold: true, color: '#FFFFFF' });
  return slide.id;
}

const chartPage = page('夏季的客流最高', '点按数据点，再滑动图表外空白区域换页。');
const motionPage = page('潮水穿过航标', '对比两个时点，确认光点与标记都在运动。');
const scenePage = page('环形浮标', '初始镜头已锁定。先启用环绕，再拖动模型观察角度；在模型外换页。');
const backgroundPage = page('夜色中的港湾', '导入单件素材，再从选区菜单导出。');
const orbit = createCodeComponentAsset({
  title: '航标光点',
  recommendedSize: { width: 1100, height: 650 },
  parameters: [{ name: 'speed', minimum: 0.2, maximum: 3, value: 0.85 }],
  source: `function draw({ canvas, width, height, time, parameters }) {
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, width, height);
    const radius = Math.min(width, height) * 0.39;
    const phase = time * parameters.speed;
    context.beginPath();
    context.ellipse(width / 2, height / 2, radius * 1.42, radius, 0, 0, Math.PI * 2);
    context.strokeStyle = "#376579";
    context.lineWidth = 5;
    context.stroke();
    context.beginPath();
    context.arc(width / 2 + Math.cos(phase) * radius * 1.42, height / 2 + Math.sin(phase) * radius, 32, 0, Math.PI * 2);
    context.fillStyle = "#8AF3CE";
    context.fill();
  }`,
});
assets.set(orbit.kind, orbit);
const pulse = createCodeAnimationAsset({
  title: '灯塔信号', markup: '<div class="signal">潮</div>',
  stylesheet: 'body{display:grid;place-items:center;margin:0;height:100vh}.signal{font:800 36vmin sans-serif;color:#FFC97C;animation:pulse 1.4s ease-in-out infinite alternate}@keyframes pulse{from{opacity:.35;transform:scale(.76)}to{opacity:1;transform:scale(1)}}',
  transparentBackground: true, recommendedSize: { width: 300, height: 300 },
});
assets.set(pulse.kind, pulse);
const operations = [
  {
    op: 'addChart', slide: chartPage, x: 134, y: 216, width: 1652, height: 728,
    data: {
      title: '访客人数', kind: 'column', unit: '人', table: '季节,南港,北港\n春,28,24\n夏,81,66\n秋,64,51\n冬,39,32',
      design: { theme: 'neonAurora', interactive: true, showLabels: true },
    },
  },
  toNativeOperation(orbit, { slide: motionPage, x: 132, y: 260, width: 956, height: 630 }),
  toNativeOperation(pulse, { slide: motionPage, x: 1200, y: 335, width: 480, height: 480 }),
  toNativeOperation(assets.get('scene_3d'), { slide: scenePage, x: 266, y: 215, width: 1388, height: 775 }),
  toNativeOperation(assets.get('flowing_background'), { slide: backgroundPage }),
];
await mkdir(directory);
const work = await mkdtemp(join(tmpdir(), 'sld-device-'));
try {
  const input = join(work, 'exchange.sld');
  const proposal = join(work, 'proposal.json');
  const reopened = join(work, 'reopened.json');
  await writeFile(input, packSLD(deck), { flag: 'wx' });
  const { baseRevision } = JSON.parse(await native('context', input));
  await writeFile(proposal, JSON.stringify({ version: 1, baseRevision, operations }));
  await native('apply', input, proposal, output);
  await native('decode', output, reopened);
  const { slides } = JSON.parse(await readFile(reopened, 'utf8'));
  assert.equal(slides.length, 5);
  assert.equal(slides[0].items[1].boxStyle.contentLayout.verticalAlignment, 'bottom');
  const design = slides[1].chartItems[0].data.worksheet.design;
  assert.equal(design.theme, 'neonAurora');
  assert.equal(design.kind, 'column');
  assert.equal(slides[2].mediaItems.length, 2);
  const [canvas, signal] = slides[2].mediaItems;
  assert.ok(canvas.x + canvas.width < signal.x, 'The iPad preview label must not cover the animated signal');
  assert.equal(slides[3].mediaItems.length, 1);
  assert.equal(slides[4].backgroundGradient.animated, true);
  for (const [kind, asset] of assets) {
    const filename = join(directory, kind + '.sldasset');
    if (kind === 'chart') {
      await native('export-asset', output, chartPage, slides[1].chartItems[0].id, filename);
    } else {
      await writeFile(filename, packAsset(asset), { flag: 'wx' });
    }
    assert.equal(unpackAsset(await readFile(filename)).asset.kind, kind);
  }
  for (const name of (await readdir(directory)).sort()) {
    const bytes = await readFile(join(directory, name));
    console.log(name, bytes.length, createHash('sha256').update(bytes).digest('hex'));
  }
} finally {
  await rm(work, { recursive: true, force: true });
}
