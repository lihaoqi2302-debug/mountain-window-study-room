import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { createStaticServer } from '../offline/serve.mjs';
import { enterReading, exitReading, readHud, waitScene } from '../offline/helpers.mjs';

const out = 'test-results/room-memory';
await mkdir(out, { recursive: true });
const { revision } = JSON.parse(await readFile('dist-public/release-info.json', 'utf8'));
const report = { revision, errors: [] };
const server = await createStaticServer({ root: 'dist-public', port: 5333 });
let browser;
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=d3d11', '--disable-software-rasterizer'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  page.on('pageerror', error => report.errors.push(error.message));
  await page.goto(server.url);
  await waitScene(page);
  const scene = () => page.frames().find(frame => frame.url().includes('/bookstore/'));
  const volumes = () => scene().evaluate(() => window.__debug.shelfInspection.pickRoots.map(volume => ({
    id: volume.userData.interaction, parent: volume.parent.name, position: volume.position.toArray(),
    rotation: volume.quaternion.toArray(),
  })));
  const before = await volumes();
  assert.equal(before.length, 5);
  await scene().evaluate(() => window.__debug.shelfInspection.take('shelf-volume-2'));
  await scene().waitForFunction(() => window.__debug.shelfInspection.phase === 'held');
  await scene().locator('#returnShelfVolume').click();
  await scene().waitForFunction(() => !window.__debug.shelfInspection.active);
  const after = await volumes();
  const changed = after[2];
  const delta = Math.hypot(...changed.position.map((value, index) => value - before[2].position[index]));
  assert(Math.abs(delta - .003) < 1e-8);
  assert.equal(changed.parent, before[2].parent);
  assert.deepEqual(changed.rotation, before[2].rotation);
  assert.deepEqual(after.filter((_, i) => i !== 2), before.filter((_, i) => i !== 2));
  report.shelf = { restored: true, delta };

  const bookmark = () => scene().evaluate(() => window.__debug.book.closedGroup.getObjectByName('book-ribbon').position.z);
  const freshBookmark = await bookmark();
  await enterReading(page);
  const initial = (await readHud(page)).pages.active;
  await scene().locator('#btnNext').click();
  await scene().waitForFunction(index => window.__debug.book.getPages().active > index
    && !window.__debug.book.isTurning(), initial);
  await exitReading(page);
  const expandedBookmark = await bookmark();
  assert(expandedBookmark < freshBookmark);
  await page.reload();
  await waitScene(page);
  assert.deepEqual(await volumes(), after);
  assert.equal(await bookmark(), expandedBookmark);
  report.bookmark = { before: freshBookmark, after: expandedBookmark, restored: true };

  const plant = () => scene().evaluate(() => {
    const mesh = window.__debug.room.root.getObjectByName('window-focus-plant');
    if (!mesh) return null;
    const leaves = mesh.getObjectByName('plant-foliage');
    return { scale: mesh.scale.x, growth: leaves.scale.x, position: mesh.position.toArray(), visible: mesh.visible };
  });
  assert.equal(await plant(), null);
  async function seedTimer(totalMinutes, phase) {
    await page.evaluate(({ totalMinutes, phase }) => {
      const key = 'mountain-window-study-room-v1';
      const saved = JSON.parse(localStorage.getItem(key) || '{"version":0,"state":{}}');
      const day = { day: '', rounds: 0, minutes: 0 };
      saved.state.focus = { phase: phase ?? 'focus', focus: 1, rest: 1, remaining: null, notice: '', today: day,
        totalMinutes, endAt: phase ? Date.now() - 2000 : null };
      localStorage.setItem(key, JSON.stringify(saved));
    }, { totalMinutes, phase });
    await page.reload();
    await waitScene(page);
  }
  const savedMinutes = () => page.evaluate(() => JSON.parse(localStorage.getItem('mountain-window-study-room-v1'))?.state?.focus?.totalMinutes);
  await seedTimer(599, 'rest');
  assert.equal(await savedMinutes(), 599);
  assert.equal(await plant(), null);
  await seedTimer(599, 'focus');
  await scene().waitForFunction(() => window.__debug.room.root.getObjectByName('window-focus-plant')?.visible);
  assert.equal(await savedMinutes(), 600);
  const seedling = await plant();
  assert.equal(seedling.growth, .58);
  await page.reload();
  await waitScene(page);
  assert.equal(await savedMinutes(), 600);
  assert.deepEqual(await plant(), seedling);
  await seedTimer(3000, null);
  const mature = await plant();
  assert.equal(mature.growth, 1);
  assert.equal(seedling.scale, mature.scale);
  assert.deepEqual(seedling.position, mature.position);
  report.plant = { seedling, mature, restMinutesCounted: 0, restored: true };
  assert.deepEqual(report.errors, []);
  report.status = 'PASS';
  console.log(JSON.stringify(report));
} catch (error) {
  report.status = 'FAIL';
  report.error = error.stack;
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2) + '\n');
}
