import { mkdir, readFile, writeFile } from 'node:fs/promises';
import {
  addShape, addSlide, addText, createChartAsset, createDeck,
  meshGradient, packAsset, packSLD, renderHTML, setChartCells,
} from '../src/index.mjs';

const layout = JSON.parse(await readFile(new URL('./chart-layout.json', import.meta.url), 'utf8'));
const edits = JSON.parse(await readFile(new URL('./chart-edits.json', import.meta.url), 'utf8'));
const chart = setChartCells(createChartAsset(layout), edits);
const south = chart.chartData.series[0];
const seasons = ['Spring', 'Summer', 'Autumn', 'Winter'];

function verticalGradient(...colors) {
  return meshGradient(colors, { kind: 'linear', angle: 180 });
}

const deck = createDeck('Tidal Harbor', {
  backgroundGradient: verticalGradient('#C7D7FD', '#FFE4D0', '#FFAE79'),
  notes: 'An imaginary port drawn with editable shapes. All visitor counts are synthetic.',
});
const cover = deck.slides[0];

function landscape(kind, left, top, width, height, fill) {
  addShape(deck, cover.id, kind, { x: left, y: top, width, height, fill });
}

const ink = '#122650';
const coral = '#FF5C37';
const paper = '#FFF4D7';
addShape(deck, cover.id, 'ellipse', {
  x: 1220, y: 174, width: 522, height: 522,
  gradient: verticalGradient('#FF503B', '#FF9552', '#FFE59D'),
});
landscape('ellipse', 940, 574, 980, 340, '#A5A6DB');
landscape('ellipse', 0, 545, 1150, 398, '#8085CB');
landscape('ellipse', 720, 672, 650, 144, '#656CB6');
landscape('ellipse', 1580, 636, 340, 216, '#4C5AA9');
landscape('ellipse', 0, 610, 925, 268, '#3B4C9A');
addShape(deck, cover.id, 'rectangle', {
  x: 0, y: 744, width: 1920, height: 336,
  gradient: verticalGradient('#A4BFFF', '#4463BC', '#192F74'),
});
landscape('rectangle', 302, 490, 106, 280, paper);
landscape('rectangle', 302, 552, 106, 60, coral);
landscape('rectangle', 380, 490, 28, 280, '#DA814D');
landscape('rectangle', 380, 552, 28, 60, '#BA383C');
landscape('rectangle', 317, 420, 76, 58, '#FFAF2B');
landscape('rectangle', 278, 470, 154, 26, ink);
landscape('triangle', 274, 350, 162, 91, ink);
landscape('rectangle', 343, 644, 24, 50, ink);
landscape('ellipse', 0, 714, 735, 192, ink);
landscape('ellipse', 445, 794, 462, 116, ink);
landscape('rectangle', 0, 810, 680, 100, ink);
landscape('capsule', 555, 850, 489, 60, ink);
landscape('capsule', 0, 944, 663, 24, ink);
landscape('capsule', 74, 1001, 368, 24, ink);
for (const [index, width] of [472, 314, 222, 116].entries()) {
  landscape('capsule', 1481 - width / 2, 766 + index * 64, width, 24, paper);
}

const eyebrow = {
  x: 110, y: 69, width: 1360, height: 68, fontSize: 42, letterSpacing: 0.15, bold: true,
};
const headline = {
  x: 100, y: 107, width: 1640, height: 240, fontSize: 184,
  typeface: 'georgia', fontWeight: 400, letterSpacing: -0.035,
};
addText(deck, cover.id, 'SEASONAL VISITORS', { ...eyebrow, color: ink });
addText(deck, cover.id, 'Tidal Harbor', { ...headline, color: ink });

const results = addSlide(deck, 'South Harbor', {
  backgroundGradient: verticalGradient('#0C193C', '#1B3472'),
  notes: 'These bars and labels are individual objects. Import ports.sldasset for the two-port worksheet.',
  transition: { preset: 'fade', direction: 'left', durationMS: 450 },
});
addText(deck, results.id, 'VISITORS BY SEASON', { ...eyebrow, color: '#ACC5FF' });
addText(deck, results.id, 'South Harbor', { ...headline, color: paper });
const peak = Math.max(...south.values);
south.values.forEach((value, index) => {
  const left = 110 + index * 434;
  const height = Math.round(value / peak * 410);
  const gradient = value === peak
    ? verticalGradient('#FFD58C', '#FF724B', '#FC4C46')
    : verticalGradient('#CDD9FF', '#879CFF', '#4960C6');
  addShape(deck, results.id, 'rectangle', { x: left, y: 891 - height, width: 394, height, gradient });
  addText(deck, results.id, String(value), {
    x: left, y: 753 - height, width: 394, height: 134, fontSize: 101,
    color: value === peak ? '#FFD58C' : '#FFFFFF', letterSpacing: -0.04,
  });
  addText(deck, results.id, seasons[index], {
    x: left, y: 910, width: 394, height: 106, fontSize: 60, color: '#E5EDFF', fontWeight: 500,
  });
});

await mkdir('tidal-harbor');
await writeFile('tidal-harbor/slides.sld', packSLD(deck), { flag: 'wx' });
await writeFile('tidal-harbor/ports.sldasset', packAsset(chart), { flag: 'wx' });
await writeFile('tidal-harbor/preview.html', renderHTML(deck), { flag: 'wx' });
