import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium, devices, expect } from '@playwright/test';
import { closeCompanion, saveOffline, waitControlled, waitScene } from '../offline/helpers.mjs';
import { createStaticServer } from '../offline/serve.mjs';

const output = 'test-results/solar-term-decor';
await mkdir(output, { recursive: true });
const { revision } = JSON.parse(await readFile('dist-public/release-info.json', 'utf8'));
const report = { revision, errors: [] };
const server = await createStaticServer({ root: 'dist-public', port: 5334 });
let browser;
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=d3d11', '--disable-software-rasterizer'] });
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await desktop.newPage();
  const attach = tab => tab.on('pageerror', error => report.errors.push(error.message));
  attach(page);
  const scene = async (tab, date) => {
    await tab.clock.setFixedTime(new Date(date));
    await tab.goto(server.url, { waitUntil: 'domcontentloaded' });
    await waitScene(tab);
    return tab.frames().find(f => f.url().includes('/bookstore/'));
  };
  const setDate = async (tab, frame, value) => {
    await tab.clock.setFixedTime(new Date(value));
    await frame.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  };
  const inspect = frame => frame.evaluate(() => {
    const { room, THREE } = window.__debug;
    room.root.updateWorldMatrix(true, true);
    const objects = room.root.children.filter(child => child.name.startsWith('term-')).map(child => {
      const bounds = new THREE.Box3();
      for (const part of child.children) {
        if (!part.isPoints) bounds.union(new THREE.Box3().setFromObject(part));
      }
      return { name: child.name, visible: child.visible, min: bounds.min.toArray(), max: bounds.max.toArray() };
    });
    return {
      objects, visible: objects.filter(object => object.visible).map(object => object.name),
      steam: room.root.getObjectByName('term-winter-steam')?.visible ?? false,
      scenery: window.__debug.scenery.current,
    };
  });
  const shot = async (tab, frame, name, position, target) => {
    await frame.evaluate(({ position, target }) => {
      const { camera, controls } = window.__debug;
      controls.enabled = false;
      camera.position.fromArray(position);
      camera.fov = 40;
      camera.lookAt(...target);
      camera.updateProjectionMatrix();
    }, { position, target });
    await tab.screenshot({ path: `${output}/${name}.png` });
  };

  let frame = await scene(page, '2026-12-20T12:00:00+08:00');
  const initial = await inspect(frame);
  assert.equal(initial.scenery, 'mountain');
  assert.equal(initial.objects.length, 0, 'Ordinary days do not allocate term props');
  await setDate(page, frame, '2026-12-22T12:00:00+08:00');
  const winter = await inspect(frame);
  report.desktop = winter;
  assert.deepEqual(winter.visible, ['term-winter-bowl']);
  assert.equal(winter.steam, true);
  assert.equal(winter.scenery, initial.scenery);
  const bowl = winter.objects.find(object => object.name === 'term-winter-bowl');
  assert(Math.abs(bowl.min[1] - .357) < .001);
  assert(bowl.min[0] > .27 && bowl.max[0] < .75, 'Bowl fits the right side of the table');
  assert(bowl.max[2] < .08 && bowl.min[2] > -.76, 'Bowl fits the table depth');
  assert(await frame.evaluate(({ min, max }) => {
    const { room, THREE } = window.__debug;
    const guide = new THREE.Box3().setFromObject(room.root.getObjectByName('book_undergrad_guide'));
    const bowl = new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max));
    return !guide.intersectsBox(bowl);
  }, bowl), 'Term bowl must clear the neighbouring physical book');
  await shot(page, frame, 'winter-bowl', [1.10, .95, .59], [.37, .42, -.065]);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await frame.waitForFunction(() => !window.__debug.room.root.getObjectByName('term-winter-steam').visible);
  await setDate(page, frame, '2026-12-25T00:00:00+08:00');
  assert.deepEqual((await inspect(frame)).visible, []);
  await setDate(page, frame, '2027-08-08T12:00:00+08:00');
  const autumn = await inspect(frame);
  report.autumn = autumn;
  assert.deepEqual(autumn.visible, ['term-autumn-leaf']);
  assert.equal(autumn.scenery, initial.scenery);
  const leaf = autumn.objects.find(object => object.name === 'term-autumn-leaf');
  assert(leaf.min[0] > -.17 && leaf.max[0] < -.04, 'Leaf fits the notebook right page');
  assert(leaf.min[2] >= -.55 && leaf.max[2] < -.42);
  assert(leaf.min[1] > .375 && leaf.max[1] < .386);
  await shot(page, frame, 'autumn-bookmark', [-.37, .78, -.15], [-.10, .38, -.50]);
  await setDate(page, frame, '2027-08-11T00:00:00+08:00');
  assert.deepEqual((await inspect(frame)).visible, []);
  await desktop.close();

  const mobile = await browser.newContext({ ...devices['iPhone 13'], reducedMotion: 'reduce' });
  let tab = await mobile.newPage();
  attach(tab);
  await scene(tab, '2027-02-02T12:00:00+08:00');
  await waitControlled(tab);
  await saveOffline(tab);
  await closeCompanion(tab);
  await tab.close();
  await mobile.setOffline(true);
  tab = await mobile.newPage();
  attach(tab);
  frame = await scene(tab, '2027-02-04T12:00:00+08:00');
  assert.equal(await tab.evaluate(() => navigator.onLine), false);
  assert.equal(await tab.evaluate(() => Boolean(navigator.serviceWorker.controller)), true);
  const spring = await inspect(frame);
  assert.deepEqual(spring.visible, ['term-spring-branch']);
  const branch = spring.objects.find(object => object.name === 'term-spring-branch');
  assert(Math.abs(branch.min[1] - .065) < .001);
  assert(branch.min[0] > -4.27 && branch.max[0] < -3.91, 'Vase and branch stay inside sill depth');
  await frame.evaluate(() => window.__debug.room.setFocusPlant(.58));
  assert(await frame.evaluate(() => {
    const { room, THREE } = window.__debug;
    const box = name => new THREE.Box3().setFromObject(room.root.getObjectByName(name));
    return !box('term-spring-branch').intersectsBox(box('window-focus-plant'));
  }));
  await frame.locator('#roomMenu').click();
  await frame.locator('#btnScenery').click();
  const toggle = frame.getByRole('checkbox', { name: '节气陈设' });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  assert.deepEqual((await inspect(frame)).visible, []);
  await tab.reload({ waitUntil: 'domcontentloaded' });
  await waitScene(tab);
  frame = tab.frames().find(f => f.url().includes('/bookstore/'));
  assert.equal((await inspect(frame)).objects.length, 0, 'Opt-out persists without allocating the spring prop');
  await frame.locator('#roomMenu').click();
  await frame.locator('#btnScenery').click();
  await frame.getByRole('checkbox', { name: '节气陈设' }).check();
  assert.deepEqual((await inspect(frame)).visible, ['term-spring-branch']);
  await frame.locator('#sceneryClose').click();
  await shot(tab, frame, 'spring-branch', [-3.35, .54, .75], [-4.00, .255, .34]);
  await mobile.close();
  report.mobile = { ...spring, offline: true, optOutPersists: true };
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
  await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2) + '\n');
}
