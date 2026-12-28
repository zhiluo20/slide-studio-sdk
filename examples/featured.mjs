import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  addShape, addSlide, addText, color, createChartAsset, createDeck,
  meshGradient, packAsset, packSLD, renderHTML,
} from '../src/index.mjs';

const { values: { lang } } = parseArgs({
  options: { lang: { type: 'string', default: 'en' } },
});
if (lang !== 'en' && lang !== 'zh') throw new Error('Usage: node examples/featured.mjs [--lang zh|en]');
const zh = lang === 'zh';
const local = (chinese, english) => zh ? chinese : english;

const blue = '#183DDD';
const lime = '#DEFF4F';
const paper = '#F6F6F1';
const ink = '#111829';
const night = '#190C29';
const ivory = '#FFF5ED';
const peach = '#FFB27A';
const rose = '#FE4386';
const violet = '#AB86FF';
const spectrum = [peach, rose, violet];
const inspiration = 'Organic Mesh Gradients — Tushti Sachdeva (dribbble.com/tushtisachdeva). ' +
  'Rim Light Gradient Mesh — Eugen Eşanu (dribbble.com/shots/28002032-Rim-Light-gradient-mesh).';

function presentation(title, background, notes) {
  const surface = paint => typeof paint === 'string' ? { background: paint } : { backgroundGradient: paint };
  const deck = createDeck(title, { ...surface(background), notes });

  function artwork(slide) {
    function text(value, left, centerY, width, size, foreground, weight = 450, options = {}) {
      const bodyFace = /\p{Script=Han}/u.test(value) && weight <= 550 ? 'sourceHanSansCN' : 'system';
      const { leading = 1.16, alignment = 'left', typeface = bodyFace, tracking } = options;
      const lines = value.split('\n').length;
      const height = Math.ceil(size * (lines * leading + 0.32));
      return addText(deck, slide.id, value, {
        x: left, y: centerY - height / 2, width, height, fontSize: size,
        color: foreground, typeface, fontWeight: weight, bold: weight >= 700,
        letterSpacing: tracking ?? (weight >= 600 ? -0.024 : 0),
        alignment, lineHeight: { unit: 'multiple', value: leading },
      });
    }

    function shape(kind, left, top, width, height, fill, options = {}) {
      return addShape(deck, slide.id, kind, { x: left, y: top, width, height, fill, ...options });
    }

    return { text, shape };
  }

  function page(name, paint, speakerNotes, preset = 'fade') {
    return artwork(addSlide(deck, name, {
      ...surface(paint), notes: speakerNotes,
      transition: { preset, direction: 'left', durationMS: preset === 'morph' ? 800 : 450 },
    }));
  }

  return { deck, cover: artwork(deck.slides[0]), page };
}

function program(page, heading, rows, foreground, accent) {
  page.text(heading, 94, 136, 1732, 104, foreground, 730);
  rows.forEach(([topic, detail, owner], index) => {
    const center = 400 + index * 230;
    page.text(topic, 104, center, 410, 59, accent, 650);
    if (owner) {
      page.text(detail, 526, center, 848, 57, foreground, 590);
      page.text(owner, 1390, center, 426, 43, foreground, 450, { alignment: 'right' });
    } else {
      page.text(detail, 675, center, 1140, 49, foreground);
    }
  });
}

function comparison(page, heading, columns, foreground, accent, size = 120) {
  page.text(heading, 104, 120, 1712, 55, foreground, 580);
  columns.forEach(([title, description], index) => {
    const left = 100 + index * 888;
    page.text(title, left - 6, 440, 842, size, accent, 740);
    page.text(description, left, 744, 840, 54, foreground, 450, { leading: 1.42 });
  });
}

function worksheet(kind, title, unit, cells, width, height, maximum) {
  const table = kind === 'table';
  const line = kind === 'line';
  const vote = kind === 'doughnut';
  const rows = cells.slice(1);
  const design = {
    kind, colors: (vote ? spectrum : [blue]).map(hex => color(hex)),
    background: color(vote ? night : paper), foreground: color(vote ? ivory : ink),
    transparentBackground: !table, showTitle: false, showLegend: vote, legendPosition: 'bottom',
    showLabels: !table, showAxis: line || kind === 'bar', grid: line, points: line,
    curve: 'straight', lineWidth: 6, interactive: true, duration: 0.8,
    motion: table ? 'none' : line ? 'sweep' : 'grow',
    stack: 'grouped', fillRadar: false, depth: false, wireframe: false, contour: false,
    explode: false, pieSplit: 'none', hole: 0.55, gap: 0.26, bins: 0, showTotal: false,
    volume: false, xTitle: '', yTitle: '', format: 'general', decimals: 0,
    fontSize: table ? 18 : 27, fontName: '', fillHeader: false, plots: {}, secondary: [],
    firstRowHeader: true, firstColumnHeader: false, banded: true, borders: false,
    alignment: 'leading', borderWidth: 1, selectedSeries: 0, pairedX: false,
  };
  if (maximum) Object.assign(design, { minimum: 0, maximum });
  return createChartAsset({
    title, recommendedSize: { width, height },
    chartData: {
      title, unit,
      categories: table ? [] : rows.map(row => row[0]),
      series: table ? [] : [{ name: cells[0][1], column: 1, values: rows.map(row => Number(row[1])) }],
      worksheet: {
        cells, design, categoryColumn: 0, plottedColumns: table ? [] : [1],
        rowHeights: {}, columnWidths: {}, styles: {}, spans: [],
      },
    },
  });
}

const trend = worksheet('line', local('季度续约率', 'Quarterly renewal rate'), '%', [
  [local('季度', 'Quarter'), local('续约率', 'Renewal rate')],
  [local('上年三季度', 'Q3'), '47'], [local('上年四季度', 'Q4'), '52'],
  [local('一季度', 'Q1'), '56'], [local('二季度', 'Q2'), '68'],
], 1740, 660, 80);

const breakdown = worksheet('table', local('续约明细', 'Renewal breakdown'), '', [
  [local('客户', 'Accounts'), local('到期', 'Expiring'), local('续约', 'Renewed'), local('续约率', 'Rate')],
  [local('首次续约', 'First renewal'), '100', '60', '60%'],
  [local('再次续约', 'Repeat renewal'), '100', '76', '76%'],
  [local('合计', 'Total'), '200', '136', '68%'],
], 1720, 592);

const needs = worksheet('bar', local('客户最想了解什么？', 'What do customers want to see?'), local('人', 'people'), [
  [local('需求', 'Need'), local('人数', 'Responses')],
  [local('节省时间', 'Time saved'), '48'], [local('团队使用率', 'Adoption'), '32'],
  [local('费用对比', 'Cost comparison'), '20'],
], 1740, 676, 50);

const vote = worksheet('doughnut', local('主视觉偏好', 'Key visual preference'), '%', [
  [local('方向', 'Direction'), local('得票占比', 'Vote share')],
  [local('暖色', 'Warm'), '54'], [local('高对比', 'Bold'), '28'], [local('冷色', 'Cool'), '18'],
], 860, 860);

function gradient(kind, stops, geometry = {}) {
  const paint = meshGradient(stops.map(([, hex, opacity]) => color(hex, opacity)), { kind, ...geometry });
  paint.stops.forEach((stop, index) => { stop.offset = stops[index][0]; });
  return paint;
}

function stroke(page, startX, startY, endX, endY, thickness, hex) {
  const deltaX = endX - startX;
  const deltaY = endY - startY;
  const length = Math.hypot(deltaX, deltaY);
  const edge = (24 - thickness) / 48;
  const band = gradient('linear', [
    [edge - 0.01, hex, 0], [edge, hex], [1 - edge, hex], [1.01 - edge, hex, 0],
  ], { angle: 180 });
  page.shape('rectangle', (startX + endX - length) / 2, (startY + endY) / 2 - 12, length, 24, hex, {
    rotationDegrees: Math.atan2(deltaY, deltaX) * 180 / Math.PI, gradient: band,
  });
}

function plotTrend(page) {
  const { categories, series, worksheet, unit } = trend.chartData;
  const top = 384;
  const base = 844;
  const position = value => base - value * (base - top) / worksheet.design.maximum;
  page.text(unit, 1670, 306, 126, 34, ink, 500, { alignment: 'right' });
  for (let tick = 0; tick <= worksheet.design.maximum; tick += 20) {
    const level = position(tick);
    stroke(page, 278, level, 1788, level, 2, tick ? '#D5D8E1' : '#ADB4C5');
    page.text(String(tick), 114, level, 134, 35, ink, 450, { alignment: 'right' });
  }
  const points = series[0].values.map((value, index) => ({
    left: 468 + 378 * index, level: position(value), value,
  }));
  points.slice(1).forEach((point, index) => {
    const previous = points[index];
    stroke(page, previous.left, previous.level, point.left, point.level, 10, blue);
  });
  points.forEach(({ left, level, value }, index) => {
    page.shape('ellipse', left - 17, level - 17, 34, 34, blue);
    page.text(String(value), left - 90, level - 54, 180, 38, ink, 650, { alignment: 'center' });
    page.text(categories[index], left - 164, 894, 328, 36, ink, 450, { alignment: 'center' });
  });
}

function accountsTable(page) {
  const { cells } = breakdown.chartData.worksheet;
  cells.forEach((row, index) => {
    const top = 272 + index * 148;
    page.shape('rectangle', 100, top, 1720, 148, index % 2 === 0 ? '#E8ECF5' : '#FCFCF9');
    row.forEach((value, column) => {
      page.text(value, 126 + 430 * column, top + 74, 386, 44, ink, index === 0 ? 680 : 470);
    });
  });
}

function plotNeeds(page) {
  const { categories, series, unit, worksheet } = needs.chartData;
  const axis = 436;
  const scale = 1300 / worksheet.design.maximum;
  page.text(unit, 1510, 282, 286, 34, ink, 500, { alignment: 'right' });
  series[0].values.forEach((value, index) => {
    const center = 420 + index * 146;
    const width = value * scale;
    page.text(categories[index], 62, center, 345, 38, ink, 500, { alignment: 'right' });
    page.shape('roundedRectangle', axis, center - 54, width, 108, blue, { cornerRadius: 10 });
    page.text(String(value), axis + width + 18, center, 104, 39, ink, 620);
  });
  stroke(page, axis, 804, axis + 1300, 804, 2, '#ADB4C5');
  for (let tick = 0; tick <= worksheet.design.maximum; tick += 10) {
    page.text(String(tick), axis + tick * scale - 60, 852, 120, 35, ink, 450, { alignment: 'center' });
  }
}

function quarterlyBrief() {
  const team = local('客户增长组', 'Customer growth team');
  const { deck, cover, page } = presentation(local('季度简报', 'Quarterly brief'), blue,
    local('修改季度、标题和团队。荧光黄箭头可以旋转。数据和访谈均为虚构示例。',
      'Edit the quarter, title and team. Rotate the lime arrow independently. The data and interview are fictional.'));
  const arrow = cover.shape('arrow', 1030, 214, 820, 656, lime, { rotationDegrees: -45 });
  const pointer = { rotationDegrees: -45, matchID: arrow.matchID };
  cover.text(local('第二季度', 'Second quarter'), 104, 106, 850, 44, lime, 620);
  cover.text(local('季度\n简报', 'Quarterly\nbrief'), 90, 529, 974, zh ? 240 : 190, paper, 840,
    { leading: 1, tracking: zh ? -0.025 : -0.037 });
  cover.text(team, 104, 970, 1000, 42, paper, 490);

  const agenda = local('本次讨论', 'Today’s decisions');
  program(page(agenda, paper, local('每个议题对应一个需要回答的问题。', 'Pair each topic with a decision.')), agenda, [
    [local('回顾', 'Review'), local('哪些客户选择了续约？', 'Which customers renewed?')],
    [local('分析', 'Analysis'), local('续约前，他们想了解什么？', 'What did they want to know first?')],
    [local('计划', 'Planning'), local('接下来要验证哪种做法？', 'What should we test next?')],
  ], ink, blue);

  const goal = page(local('增长目标', 'Growth target'), blue,
    local('把目标值与截止时间一起更新。', 'Set a threshold and a deadline.'));
  goal.text(local('本季度目标', 'Quarterly target'), 104, 126, 1560, 50, paper, 500);
  goal.text(local('让续约率超过', 'Raise renewals above'), 96, 405, 1720, 114, paper, 720);
  goal.text('60%', 88, 692, 1120, 240, lime, 820, { tracking: -0.055 });
  goal.text(local('截至六月底', 'By the end of June'), 1080, 948, 736, 43, paper, 470, { alignment: 'right' });
  goal.shape('arrow', 1350, 524, 344, 276, lime, pointer);

  const rates = trend.chartData.series[0].values;
  const change = rates.at(-1) - rates.at(-2);
  const result = page(local('关键指标', 'Key metric'), paper,
    local('这里比较连续两个季度，差值用百分点表示。', 'The difference between the two rates is in percentage points.'), 'morph');
  result.shape('arrow', 1600, 82, 180, 144, blue, pointer);
  result.text(local('本季度续约率', 'Quarterly renewal rate'), 104, 120, 1340, 52, ink, 650);
  result.text(rates.at(-1) + '%', 86, 498, 876, 240, blue, 820, { tracking: -0.055 });
  result.text(local('更多客户续约了。', 'More customers\nrenewed.'), 1006, 484, 830, 92, ink, 740, { leading: 1.08 });
  result.text(local(`比上季度提高了 ${change} 个百分点。`, `Up ${change} percentage points from last quarter.`),
    104, 942, 1712, 49, ink);

  const history = page(local('季度趋势', 'Quarterly trend'), paper,
    local('折线、数据点和文字可分别编辑。工作表见 brief-trend.sldasset。',
      'Edit the line, points and labels separately. The worksheet is in brief-trend.sldasset.'));
  history.text(local('续约率连续三个季度上升', 'Renewals rose for three quarters'), 96, 138, 1728, 92, ink, 740);
  plotTrend(history);
  history.text(local('续约客户占到期客户的比例（%）', 'Renewals as a share of expiring contracts (%)'),
    104, 992, 1712, 36, blue, 520);

  const accounts = page(breakdown.title, paper,
    local('每个单元格都是文本框，另附表格工作表 brief-breakdown.sldasset。',
      'Each cell is a text box. Import brief-breakdown.sldasset for the complete table.'));
  accounts.text(breakdown.title, 96, 134, 1728, 100, ink, 720);
  accountsTable(accounts);
  accounts.text(local('按本季度到期的合同统计。', 'Includes contracts expiring this quarter.'), 104, 964, 1712, 40, blue);

  const customers = page(local('客户对比', 'Customer comparison'), blue,
    local('分别描述首次使用和续约时的需求。', 'Compare the first session with the renewal conversation.'));
  comparison(customers, local('不同客户的需求', 'What customers need'), [
    [local('新客户', 'New'), local('第一次使用时，\n希望有人带着走一遍。', 'A guided first session\nhelps them get started.')],
    [local('老客户', 'Returning'), local('续约之前，\n想看过去一年的使用成效。', 'Before renewing, they want\nto see last year’s results.')],
  ], paper, lime, 156);

  const interview = local('客户访谈', 'Customer interview');
  const quote = page(interview, paper, local('虚构引语。发布时请使用获准引用的原话。', 'Use an approved quote in place of this fictional example.'));
  quote.text(interview, 100, 110, 1720, 45, blue, 590, { alignment: 'center' });
  quote.text(local('续约前，我想看见\n团队这一年节省了多少时间。', 'Before I renew, I want to see\nhow much time we saved.'),
    76, 508, 1768, zh ? 130 : 124, ink, 710, { alignment: 'center', leading: 1.17 });
  quote.text(local('来自一次续约回访', 'From a renewal conversation'), 100, 940, 1720, 47, ink, 480, { alignment: 'center' });

  const survey = page(needs.title, paper,
    local('条形和标签按 100 人的示例调查绘制。工作表见 brief-needs.sldasset。',
      'The bars and labels show a fictional survey of 100 people. See brief-needs.sldasset for the worksheet.'));
  survey.text(needs.title, 96, 116, 1728, 91, ink, 720);
  plotNeeds(survey);
  survey.text(local('100 位受访者中，近一半最关心时间成本。', 'Almost half of 100 respondents chose time saved.'),
    104, 974, 1712, 43, ink);

  const pilot = local('试点方案', 'Pilot design');
  comparison(page(pilot, blue, local('对照两种续约沟通方式。', 'Contrast the two renewal approaches.')), pilot, [
    [local('现有流程', 'Today'), local('发送到期提醒，\n附上下一年的报价。', 'Send a renewal reminder\nwith next year’s price.')],
    [local('新流程', 'Pilot'), local('提前提供使用报告，\n再约时间讨论续约。', 'Share a usage report before\nthe renewal conversation.')],
  ], paper, lime);

  const plan = page(local('行动计划', 'Action plan'), paper,
    local('每项计划列出月份、行动和负责人。', 'Set a month, action and owner for each milestone.'), 'push');
  program(plan, local('下季度安排', 'Next quarter'), [
    [local('七月', 'July'), local('邀请客户试用', 'Invite customers to a pilot'), local('客户团队', 'Accounts')],
    [local('八月', 'August'), local('跟进使用反馈', 'Collect feedback'), local('产品团队', 'Product')],
    [local('九月', 'September'), local('复盘续约情况', 'Review renewals'), local('业务团队', 'Operations')],
  ], ink, blue);

  const decision = page(local('待决策事项', 'Decision'), blue,
    local('留下一个具体问题和负责跟进的团队。', 'Close with one decision and the team responsible for it.'));
  decision.text(local('需要讨论', 'For discussion'), 104, 110, 1100, 44, lime, 610);
  decision.text(local('先邀请哪一组客户？', 'Who should we\ninvite first?'),
    90, 520, 1650, zh ? 160 : 176, paper, 780, { leading: 1.04 });
  decision.text(team, 104, 966, 1060, 42, paper);
  decision.shape('arrow', 1500, 754, 268, 214, lime, pointer);
  return deck;
}

const dusk = meshGradient(['#40174E', '#A62C67', night], {
  meshPreset: 'sunset', angle: 30, grain: 0.1, animated: true, flowSpeed: 0.4,
});

function sky(page) {
  const light = gradient('radial', [
    [0, '#351547', 0.59], [0.39, '#BA2766', 0.35], [0.50, '#FDB9EB', 0.28],
    [0.57, '#8D205D', 0.38], [0.645, '#FF8EBE', 0.39], [0.71, '#451039', 0.59],
    [0.80, night, 0.95], [1, '#140A21', 0.94],
  ], { centerX: 0, centerY: 0, radiusX: 0.92, radiusY: 1.53 });
  page.shape('rectangle', 0, 0, 1920, 1080, night, { gradient: light });
  radiance(page, 834, 206, 1220, 272, -54, [
    [0, '#FFE1F9', 0.24], [0.34, '#FFA5CC', 0.15], [1, '#D94586', 0],
  ]);
}

function radiance(page, centerX, centerY, width, height, tilt, stops, matchID) {
  const light = gradient('radial', stops, { radiusX: 0.5, radiusY: 0.5 });
  return page.shape('ellipse', centerX - width / 2, centerY - height / 2, width, height, night, {
    rotationDegrees: tilt, gradient: light, matchID,
  }).matchID;
}

function sun(page, centerX, centerY, diameter, tilt, previous = {}) {
  const drift = -Math.sin(tilt * Math.PI / 180) * diameter;
  const spill = radiance(page, centerX + drift * 0.42, centerY + diameter * 0.32,
    diameter * 1.54, diameter * 1.2, tilt, [
      [0, '#FFF0F9'], [0.35, '#FFC6EF', 0.99], [0.59, '#EC50C3', 0.55],
      [0.82, '#AB1A88', 0.15], [1, '#B61989', 0],
    ], previous.spill);
  const reflection = radiance(page, centerX + drift * 0.22, centerY + diameter * 0.12,
    diameter * 1.24, diameter * 1.24, tilt, [
      [0, '#FFB6E5', 0.3], [0.53, '#FFBBFD', 0.95], [0.70, '#FFF4FD', 0.98],
      [0.82, '#FFB4F1', 0.6], [0.92, '#FF85DB', 0.14], [1, '#FC61DC', 0],
    ], previous.reflection);
  const disc = radiance(page, centerX, centerY, diameter * 1.25, diameter * 1.25, tilt, [
    [0, '#21091F'], [0.58, '#320E2D', 0.98], [0.73, '#430A37', 0.92],
    [0.782, '#C30B7E', 0.8], [0.80, '#FFF9F8'], [0.812, '#FF65D7', 0.78],
    [0.87, '#E822AD', 0.21], [1, '#DA17A6', 0],
  ], previous.disc);
  const glint = radiance(page, centerX + drift * 0.52, centerY + diameter * 0.485,
    diameter * 1.14, diameter * 0.44, tilt, [
      [0, '#FFF7FC', 0.79], [0.38, '#FFE6FB', 0.49], [0.69, '#F68BD0', 0.21], [1, '#FD56C8', 0],
    ], previous.glint);
  return { spill, reflection, disc, glint };
}

function orbit(page, centerX, centerY, width, height, tilt, tint, previous = {}) {
  const angle = tilt * Math.PI / 180;
  const halo = radiance(page, centerX, centerY, width * 1.08, height * 1.08, tilt, [
    [0.72, tint, 0], [0.86, tint, 0.17], [0.912, tint, 0.71], [0.925, ivory],
    [0.939, tint, 0.64], [1, tint, 0],
  ], previous.halo);
  const rim = page.shape('ellipse', centerX - width / 2, centerY - height / 2, width, height, tint, {
    fillOpacity: 0, stroke: ivory, strokeWidth: width > 700 ? 3 : 2,
    rotationDegrees: tilt, matchID: previous.rim,
  }).matchID;
  const flares = Array.from({ length: 17 }, (_, index) => {
    const phase = (index - 8) * Math.PI / 18;
    const strength = Math.cos(phase);
    const along = width * strength / 2;
    const across = height * Math.sin(phase) / 2;
    const tangentX = width * Math.sin(phase);
    const tangentY = -height * strength;
    const tangent = Math.atan2(tangentY, tangentX) * 180 / Math.PI;
    const length = Math.hypot(tangentX, tangentY) * 0.46;
    const blur = height * (0.15 + 0.46 * strength ** 2);
    return radiance(page,
      centerX + along * Math.cos(angle) - across * Math.sin(angle),
      centerY + along * Math.sin(angle) + across * Math.cos(angle),
      length, blur, tilt + (tangent < -90 ? tangent + 180 : tangent), [
        [0, ivory, 0.84 * strength], [0.18, ivory, 0.69 * strength], [0.39, ivory, 0.34 * strength],
        [0.64, tint, 0.13 * strength], [1, tint, 0],
      ], previous.flares?.[index]);
  });
  return { halo, rim, flares };
}

function ribbon(page, kind, left, top, width, height) {
  const mesh = meshGradient([violet, rose, peach], { meshPreset: 'lavender', angle: 42, grain: 0.07 });
  page.shape(kind, left, top, width, height, rose, { gradient: mesh });
  const reflection = gradient('radial', [
    [0, violet, 0.95], [0.36, violet, 0.74], [0.51, rose, 0.44], [0.58, '#FFCEE7', 0.62],
    [0.66, rose, 0.68], [0.81, peach, 0.85], [1, peach],
  ], { centerX: 0, centerY: 1, radiusX: 1.42, radiusY: 0.93 });
  page.shape(kind, left, top, width, height, peach, { gradient: reflection });
}

function plotVote(page) {
  const { categories, series, worksheet } = vote.chartData;
  const shares = series[0].values;
  const [warm, bold, cool] = shares;
  if (shares.length !== 3 || warm <= 50 || warm + bold + cool !== 100) {
    throw new RangeError('This illustration and headline need three percentages with a warm majority.');
  }
  const centerX = 1394;
  const centerY = 500;
  const diameter = 696;
  const hole = diameter * worksheet.design.hole;

  function halfDisc(start, fill, base = null) {
    const split = gradient('linear', [
      [0.4995, base ?? fill, base ? 1 : 0], [0.5005, fill],
    ], { angle: (start + 90) % 360 });
    page.shape('ellipse', centerX - diameter / 2, centerY - diameter / 2, diameter, diameter, fill, { gradient: split });
  }

  const warmAngle = warm * 3.6;
  const coolStart = 360 - cool * 3.6;
  halfDisc(coolStart, violet, rose);
  halfDisc(0, peach);
  halfDisc(warmAngle - 180, peach);
  page.shape('ellipse', centerX - hole / 2, centerY - hole / 2, hole, hole, night);

  let start = 0;
  shares.forEach((share, index) => {
    const angle = (start + share / 2) * Math.PI / 50;
    const radius = (diameter + hole) / 4;
    page.text(share + '%', centerX + Math.sin(angle) * radius - 76, centerY - Math.cos(angle) * radius,
      152, 36, night, 670, { alignment: 'center' });
    start += share;
    const left = 1038 + index * 252;
    page.shape('ellipse', left, 925, 26, 26, spectrum[index]);
    page.text(categories[index], left + 44, 938, 186, 34, ivory, 480);
  });
}

function afterglow() {
  const name = local('余晖', 'Afterglow');
  const festival = local('秋季灯光节', 'Autumn light festival');
  const venue = local('河岸艺术中心', 'Riverside Arts Center');
  const coral = '#FF825F';
  const wordmark = { typeface: zh ? 'system' : 'avenirNext', tracking: -0.031 };
  const { deck, cover, page } = presentation(name, dusk,
    local('太阳和轨迹由多层渐变椭圆构成，可与流动背景分开编辑。设计灵感：',
      'The sun and orbit use layered ellipses, independent of the flowing background. Design inspiration: ') + inspiration);
  sky(cover);
  const disc = sun(cover, 1416, 526, 596, 22);
  const path = orbit(cover, 1416, 526, 914, 270, -37, coral);
  cover.text(festival, 108, 130, 944, 45, ivory, 510);
  cover.text(name, 90, 532, 947, zh ? 240 : 184, ivory, 600, wordmark);
  cover.text(local('视觉设计提案', 'Visual identity proposal'), 108, 942, 980, 42, ivory);

  const concept = page(local('创意主张', 'Creative direction'), night,
    local('缩小并翻转封面的光环，给主张留出空间。', 'The matched ellipses move left to make room for the idea.'), 'morph');
  sun(concept, 292, 537, 296, -24, disc);
  orbit(concept, 292, 537, 420, 150, 31, coral, path);
  concept.text(local('创意主张', 'The idea'), 100, 106, 1400, 41, peach, 540);
  concept.text(local('把日落，\n留到入夜以后。', 'Let the sunset\nstay past dark.'),
    548, 532, 1292, zh ? 156 : 153, ivory, 660, { leading: 1.14 });

  const distance = local('灯光节的两种距离', 'Two viewing distances');
  comparison(page(distance, night, local('从对岸到入口，光的作用如何变化？', 'How does the light change as visitors approach?')),
    distance, [
      [local('远看', 'Across the river'), local('让河对岸的观众\n一眼找到展馆。', 'A beacon that visitors can spot\nfrom the opposite bank.')],
      [local('近看', 'Up close'), local('让入口处的暖光\n引导观众走向展厅。', 'A warm glow that leads visitors\nfrom the door to the gallery.')],
    ], ivory, peach, zh ? 122 : 100);

  const mark = page(local('标志构成', 'Building the mark'), ivory,
    local('左侧是落日，中间是轨迹，右侧示范两种形状叠放后的效果。', 'The disc and orbit combine to form the mark on the right.'));
  mark.text(local('标志的两个元素', 'Building the mark'), 94, 120, 1720, 94, night, 690);
  mark.shape('ellipse', 148, 350, 340, 340, rose);
  radiance(mark, 1000, 600, 704, 344, -33, [
    [0, '#B569FF', 0.51], [0.48, violet, 0.29], [1, violet, 0],
  ]);
  orbit(mark, 954, 522, 520, 166, -33, '#AF59FF');
  mark.shape('ellipse', 1346, 300, 448, 448, night);
  orbit(mark, 1570, 524, 546, 162, -33, coral);
  const captions = [local('落日', 'Sun'), local('轨迹', 'Orbit'), local('组合标志', 'Full mark')];
  captions.forEach((caption, index) => {
    mark.text(caption, [318, 954, 1570][index] - 280, 882, 560, 50, night, 480, { alignment: 'center' });
  });

  const palette = page(local('主色与辅色', 'Color palette'), night,
    local('色块宽度表示用色比例。修改填充后记得更新下方色值。', 'Widths suggest color proportions. Update each hex label with its fill.'));
  palette.text(local('从黄昏到夜色', 'From dusk to dark'), 92, 146, 1720, 110, ivory, 660);
  const swatches = [local('晚霞', 'Apricot'), local('玫红', 'Rose'), local('暮紫', 'Violet')];
  const boundaries = [0, 840, 1472, 1920];
  spectrum.forEach((hex, index) => {
    const left = boundaries[index];
    const width = boundaries[index + 1] - left;
    palette.shape('rectangle', left, 318, width, 536, hex);
    palette.text(swatches[index], left + 62, 734, width - 108, 62, night, 670);
    palette.text(hex, left + 64, 940, width - 108, 37, ivory, 500, { typeface: 'menlo', tracking: 0 });
  });

  const type = page(local('文字规范', 'Type specimen'), peach,
    local('用活动名称与步行指引比较标题和正文。', 'Check the title and navigation copy at their intended sizes.'));
  type.text(local('标题字体', 'Display'), 104, 138, 390, 39, night);
  type.text(name, 514, 286, 1328, 230, night, 600, wordmark);
  type.text(local('正文字体', 'Body'), 104, 678, 390, 39, night);
  type.text(local('灯光沿着河岸亮起，\n从西侧入口步行十分钟即可到达。',
    'Follow the lights along the river.\nIt’s a ten-minute walk from\nthe west entrance.'),
    532, 744, 1260, 63, night, 460, { leading: 1.4 });

  const feedback = page(local('观众反馈', 'Audience feedback'), night,
    local('投票比例为示例。环形图由椭圆叠成，可改表版本见 identity-vote.sldasset。',
      'The sample vote uses overlapping discs. Import identity-vote.sldasset to edit the worksheet.'));
  feedback.text(local('主视觉投票', 'Key visual vote'), 104, 128, 846, 44, ivory, 540);
  feedback.text(vote.chartData.series[0].values[0] + '%', 86, 466, 826, 218, peach, 670, { tracking: -0.055 });
  feedback.text(local('超过一半的观众\n选择了暖色方案。', 'More than half chose\nthe warmer palette.'),
    104, 764, 842, 66, ivory, 450, { leading: 1.32 });
  plotVote(feedback);

  const sign = page(local('入口导视', 'Entrance signage'), night,
    local('胶囊形底板包含 Mesh 和弧形反光。箭头可单独旋转。', 'A mesh and curved reflection form the sign. Rotate the arrow separately.'));
  ribbon(sign, 'capsule', 88, 334, 1744, 356);
  sign.shape('arrow', 1420, 432, 250, 160, night);
  sign.text(local('现场导视', 'Wayfinding'), 100, 128, 1180, 53, ivory, 600);
  sign.text(local('主展厅', 'Main gallery'), 232, 509, 1090, 132, night, 700);
  sign.text(local('西侧入口', 'West entrance'), 104, 926, 840, 42, ivory);
  sign.text(venue, 950, 926, 866, 42, ivory, 450, { alignment: 'right' });

  const ticket = page(local('入场券', 'Admission pass'), night,
    local('票面和票根分别排版，日期和时间可单独替换。', 'The ticket and stub have separate fields for the date and time.'));
  ribbon(ticket, 'rectangle', 120, 202, 1116, 676);
  ticket.shape('rectangle', 1256, 202, 544, 676, peach);
  ticket.text(name, 234, 426, 962, 166, night, 600, wordmark);
  ticket.text(festival, 246, 714, 946, 52, night);
  ticket.text(local('入场券', 'Admit one'), 1280, 368, 496, 58, night, 650, { alignment: 'center' });
  ticket.text('18:30', 1280, 614, 496, 96, night, 680, { alignment: 'center' });
  ticket.text(local('十月十八日', '18 October'), 1280, 736, 496, 42, night, 480, { alignment: 'center' });

  const schedule = local('开幕流程', 'Opening program');
  program(page(schedule, night, local('请与票面时间核对。', 'Check these times against the ticket.')), schedule, [
    ['18:30', local('西侧入口签到', 'Check in at the west entrance')],
    ['19:00', local('河岸亮灯', 'Riverside lights switch on')],
    ['19:30', local('策展人带领夜游', 'A night walk with the curator')],
  ], ivory, peach);

  const timeline = page(local('落地计划', 'Production plan'), night,
    local('三种主色分别对应一个月的交付物。', 'Each color marks one month’s deliverable.'));
  timeline.text(local('从草图到现场', 'From sketch to site'), 94, 136, 1720, 103, ivory, 680);
  timeline.shape('capsule', 110, 560, 1678, 24, ivory);
  const milestones = [
    [local('八月', 'August'), local('标志定稿', 'Finalize the mark')],
    [local('九月', 'September'), local('物料打样', 'Test the prints')],
    [local('十月', 'October'), local('现场布置', 'Install the signs')],
  ];
  milestones.forEach(([month, deliverable], index) => {
    const left = 104 + index * 620;
    timeline.shape('ellipse', left, 526, 92, 92, spectrum[index]);
    timeline.text(month, left, 426, 492, 56, spectrum[index], 500);
    timeline.text(deliverable, left, 748, 538, 57, ivory);
  });

  const invitation = page(local('开幕邀请', 'Invitation'), dusk,
    local('将时间、地点与票面保持一致。', 'Match the invitation to the ticket and venue.'));
  sky(invitation);
  orbit(invitation, 960, 538, 1440, 544, 0, coral, path);
  invitation.text(local('开幕之夜', 'Opening night'), 120, 130, 1680, 52, ivory, 560, { alignment: 'center' });
  invitation.text(local('日落时见', 'See you at dusk'), 260, 532, 1400, zh ? 136 : 114, ivory, 670, { alignment: 'center' });
  invitation.text(local('十月十八日  18:30     ', '18 October, 6:30 pm     ') + venue,
    120, 956, 1680, 42, ivory, 470, { alignment: 'center' });
  return deck;
}

function preview(deck, credit = '') {
  const title = deck.slides[0].title.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  const metadata = credit ? `<meta name="description" content="${credit}">` : '';
  const html = renderHTML(deck).replace('<title>Slide Studio SDK preview</title>',
    () => `<title>${title} · Slide Studio</title>${metadata}`);
  if (!zh) return html;
  return html.replace('<html lang="en">', '<html lang="zh-CN">')
    .replace('aria-label="Slide navigation"', 'aria-label="幻灯片导航"')
    .replace('>Previous</button>', '>上一页</button>')
    .replace('>Next</button>', '>下一页</button>');
}

const brief = quarterlyBrief();
const identity = afterglow();
const files = {
  'brief.sld': packSLD(brief),
  'brief.html': preview(brief),
  'brief-trend.sldasset': packAsset(trend),
  'brief-breakdown.sldasset': packAsset(breakdown),
  'brief-needs.sldasset': packAsset(needs),
  'identity.sld': packSLD(identity),
  'identity.html': preview(identity, inspiration),
  'identity-vote.sldasset': packAsset(vote),
};

await mkdir('featured');
for (const [filename, contents] of Object.entries(files)) {
  await writeFile('featured/' + filename, contents, { flag: 'wx' });
}
