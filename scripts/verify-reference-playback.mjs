import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: { run: { type: 'string' }, playwright: { type: 'string' }, webkit: { type: 'string' }, sha256: { type: 'string' } },
});
if (!values.run || !values.playwright || !values.webkit) {
  throw new Error('Usage: node scripts/verify-reference-playback.mjs --run <verification-directory> --playwright <playwright-core> --webkit <headless-executable>');
}
const root = resolve(values.run);
const report = JSON.parse(readFileSync(join(root, 'report.json'), 'utf8'));
const result = report.results.find(test => test.name === 'mixed-178');
assert.ok(result?.passed && result.component === 'AccordionGallery' && result.pages === 2);
const path = join(root, 'reference-178.html');
const file = lstatSync(path);
assert.ok(file.isFile() && file.size < 8 * 1024 * 1024);
const html = readFileSync(path);
const digest = createHash('sha256').update(html).digest('hex');
assert.equal(digest, result.htmlSHA256 ?? values.sha256);
const work = mkdtempSync(join(root, 'playback-'));
const environment = { PATH: '/usr/bin:/bin', HOME: work, CFFIXED_USER_HOME: work, TMPDIR: work };
const { webkit } = await import(pathToFileURL(join(resolve(values.playwright), 'index.mjs')).href);
const browser = await webkit.launch({
  executablePath: resolve(values.webkit), headless: true, env: environment, timeout: 15000,
});
try {
  const context = await browser.newContext({
    offline: true, acceptDownloads: false, serviceWorkers: 'block', reducedMotion: 'no-preference',
    viewport: { width: 1280, height: 720 },
  });
  const blocked = [];
  const errors = [];
  await context.route('**/*', route => {
    blocked.push(route.request().resourceType());
    return route.abort();
  });
  await context.routeWebSocket('**/*', socket => {
    blocked.push('websocket');
    return socket.close();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', error => errors.push(error.message.slice(0, 150)));
  await page.setContent(html.toString('utf8'), { waitUntil: 'load' });
  const waitForPage = index => page.locator('#stage[data-phase="ready"][data-page="' + index + '"]').waitFor();
  async function readBorders() {
    const dashes = await page.locator('#layers svg[data-studio-text-border] path').evaluateAll(paths =>
      paths.map(path => [path.getAttribute('stroke-dasharray'), path.getAttribute('stroke-linecap'), path.getTotalLength() > 0]));
    const solid = page.locator('#layers .object').filter({ hasText: /^solid$/ });
    assert.equal(await solid.count(), 1);
    assert.equal(await solid.locator('svg[data-studio-text-border]').count(), 0);
    const solidShadow = await solid.evaluate(node => getComputedStyle(node).boxShadow);
    assert.match(solidShadow, /\binset\b/);
    assert.match(solidShadow, /\b2px\b/);
    return { dashes, solidShadow };
  }
  await waitForPage(0);
  const borders = await readBorders();
  assert.deepEqual(borders.dashes, ['6 4', '16 6', '2 4', '10 4 2 4'].map(pattern => [pattern, 'butt', true]));
  await page.keyboard.press('ArrowRight');
  await waitForPage(1);
  const iframe = page.locator('#layers iframe[data-studio-web-scene][data-studio-web-ready]');
  await iframe.waitFor();
  assert.equal(await iframe.getAttribute('sandbox'), 'allow-scripts');
  const gallery = iframe.contentFrame();
  const panels = gallery.locator('.ag-panel');
  await panels.first().waitFor();
  const count = await panels.count();
  assert.ok(count >= 2);
  const pictures = gallery.locator('.ag-panel img');
  assert.equal(await pictures.count(), count);
  await pictures.evaluateAll(images => Promise.all(images.map(image => image.decode())));
  assert.ok(await pictures.evaluateAll(images => images.every(image => image.naturalWidth && image.naturalHeight)));
  const activePanel = gallery.locator('.ag-panel[aria-current="true"]');
  assert.equal(await activePanel.count(), 1);
  const active = await panels.evaluateAll(nodes => nodes.findIndex(node => node.getAttribute('aria-current') === 'true'));
  assert.ok(active >= 0);
  const next = (active + 1) % count;
  await panels.nth(next).hover();
  await activePanel.and(panels.nth(next)).waitFor();
  assert.equal(await activePanel.count(), 1);
  await page.locator('#prev').click();
  await waitForPage(0);
  const returnedBorders = await readBorders();
  assert.deepEqual(returnedBorders, borders);
  assert.deepEqual(blocked, []);
  assert.deepEqual(errors, []);
  const receipt = {
    engine: browser.version(), htmlSHA256: digest, ...borders, returnedBorders,
    count, active, next, pages: [1, 2, 1], blocked, errors,
  };
  writeFileSync(join(work, 'playback.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ ...receipt, work }));
} finally {
  await browser.close();
}
