import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium, devices, expect } from '@playwright/test';
import { seasonalScenery } from '../../bookstore-source/src/scenery-catalog.mjs';
import { createStaticServer } from '../offline/serve.mjs';
import { closeCompanion, openOfflineControls, saveOffline, waitControlled, waitScene } from '../offline/helpers.mjs';

const output = 'test-results/seasonal-scenery';
await mkdir(output, { recursive: true });
const release = JSON.parse(await readFile('dist-public/release-info.json', 'utf8'));
const report = { revision: release.revision, profiles: {} };
const server = await createStaticServer({ root: 'dist-public', port: 5331 });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=d3d11', '--disable-software-rasterizer'] });

async function ready(page) {
  await page.goto(server.url, { waitUntil: 'domcontentloaded' });
  await waitScene(page);
  return page.frames().find(frame => frame.url().includes('/bookstore/'));
}

async function showScenery(frame, mobile) {
  if (mobile) await frame.locator('#roomMenu').click();
  await frame.locator('#btnScenery').click();
}

async function visibleScenery(frame, key) {
  await frame.waitForFunction(expected => {
    const { room, scenery } = window.__debug;
    return room.sky.material.map?.name === `photographic-panorama:${expected}` && !scenery.changing;
  }, key, { timeout: 18000 });
  const resident = await frame.evaluate(() => window.__debug.room.textures.scenery.length);
  assert.equal(resident, 1, 'Only the visible panorama should remain once the switch has settled');
}

try {
  assert.deepEqual(Array.from({ length: 12 }, (_, month) => seasonalScenery(new Date(2026, month, 1))),
    ['snow', 'snow', 'forest', 'forest', 'forest', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'snow']);

  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const page = await desktop.newPage();
  const coldNewViews = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (/\/media\/(summer|autumn)-/.test(request.url())) coldNewViews.push(request.url());
  });
  const frame = await ready(page);
  await visibleScenery(frame, 'mountain');
  await showScenery(frame, false);
  assert.equal(await frame.locator('[data-scenery]').count(), 6);
  assert.deepEqual(coldNewViews, [], 'Opening the panel must not fetch new panoramas');

  let releaseRequest;
  let notifyRequest;
  const canContinue = new Promise(resolve => { releaseRequest = resolve; });
  const summerRequested = new Promise(resolve => { notifyRequest = resolve; });
  await page.route('**/summer-*.webp', async route => {
    notifyRequest();
    await canContinue;
    await route.abort();
  }, { times: 1 });
  try {
    await frame.locator('[data-scenery="summer"]').click();
    await Promise.race([summerRequested, page.waitForTimeout(10000).then(() => { throw new Error('Summer request not observed'); })]);
    await frame.locator('[data-scenery="autumn"]').click();
    await visibleScenery(frame, 'autumn');
  } finally { releaseRequest(); }
  await expect(frame.locator('[data-scenery="autumn"]')).toHaveAttribute('aria-pressed', 'true');
  await visibleScenery(frame, 'autumn');
  for (const key of ['forest', 'summer', 'autumn', 'snow']) {
    await frame.locator(`[data-scenery="${key}"]`).click();
    await visibleScenery(frame, key);
    await frame.locator('#sceneryClose').click();
    await frame.evaluate(() => {
      const { camera, controls } = window.__debug;
      camera.position.set(2.2, 1.45, 2.8);
      camera.fov = 50;
      camera.updateProjectionMatrix();
      controls.target.set(-2.6, 1.25, -.1);
      controls.update();
    });
    await page.screenshot({ path: `${output}/desktop-${key}.png` });
    if (key !== 'snow') await showScenery(frame, false);
  }
  assert.deepEqual(errors, []);
  report.profiles.desktop = { status: 'PASS', coldNewViews: 0, staleFailure: true, resident: 1, errors };
  await desktop.close();

  const mobile = await browser.newContext({ ...devices['iPhone 13'], reducedMotion: 'reduce' });
  let tab = await mobile.newPage();
  await tab.clock.setFixedTime(new Date(2026, 5, 20, 12));
  let phone = await ready(tab);
  await showScenery(phone, true);
  const toggle = phone.getByRole('checkbox', { name: '跟随本地季节' });
  assert.equal(await toggle.isChecked(), false);
  await toggle.check();
  await visibleScenery(phone, 'summer');
  const expectedMobile = await phone.evaluate(() => window.__ASSETS__.sceneryMobile.summer);
  assert((await phone.evaluate(() => window.__debug.room.sky.material.map.image.src)).endsWith(expectedMobile.slice(2)));
  await phone.locator('#sceneryClose').click();
  await waitControlled(tab);
  await saveOffline(tab);
  await closeCompanion(tab);
  await tab.close();

  await mobile.setOffline(true);
  tab = await mobile.newPage();
  await tab.clock.setFixedTime(new Date(2026, 5, 20, 12));
  phone = await ready(tab);
  await visibleScenery(phone, 'mountain');
  assert.equal(await phone.evaluate(() => localStorage.getItem('sanctuary-scenery')), 'season');
  await assertOffline(tab);
  await showScenery(phone, true);
  await expect(phone.locator('#sceneryPhotoStatus')).toContainText('已显示阿尔卑斯雪山');
  await phone.locator('[data-scenery="autumn"]').click();
  await expect(phone.locator('#sceneryPhotoStatus')).toHaveText('实景载入失败，请重试');
  await visibleScenery(phone, 'mountain');
  assert.equal(await phone.evaluate(() => localStorage.getItem('sanctuary-scenery')), 'season');
  await phone.locator('#sceneryClose').click();

  await mobile.setOffline(false);
  await visibleScenery(phone, 'summer');
  const controls = await openOfflineControls(tab);
  await controls.getByRole('checkbox', { name: /四季与其他窗景/ }).check();
  await controls.getByRole('button', { name: '保存所选扩展' }).click();
  await expect(controls.getByRole('checkbox', { name: /四季与其他窗景/ })).toBeDisabled();
  await expect(controls.getByRole('button', { name: '保存所选扩展' })).toHaveCount(0, { timeout: 90000 });
  await closeCompanion(tab);
  await tab.close();

  await mobile.setOffline(true);
  tab = await mobile.newPage();
  await tab.clock.setFixedTime(new Date(2026, 8, 20, 12));
  phone = await ready(tab);
  await assertOffline(tab);
  await visibleScenery(phone, 'autumn');
  await tab.clock.setFixedTime(new Date(2026, 11, 1, 12));
  await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await visibleScenery(phone, 'snow');
  await showScenery(phone, true);
  await expect(phone.getByRole('checkbox', { name: '跟随本地季节' })).toBeChecked();
  await phone.locator('[data-scenery="autumn"]').click();
  await visibleScenery(phone, 'autumn');
  await expect(phone.getByRole('checkbox', { name: '跟随本地季节' })).not.toBeChecked();
  await phone.locator('#sceneryClose').click();
  await tab.screenshot({ path: `${output}/mobile-offline-autumn.png` });
  assert.equal(await phone.evaluate(() => localStorage.getItem('sanctuary-scenery')), 'autumn');
  report.profiles.mobile = { status: 'PASS', mobileVariant: expectedMobile, coreFallback: true, cachedSeason: 'autumn', calendarChangedTo: 'snow', manualSeason: 'autumn' };
  await mobile.close();
  report.status = 'PASS';
  console.log(JSON.stringify(report));
} catch (error) {
  report.status = 'FAIL';
  report.error = error.stack;
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
  await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2) + '\n');
}

async function assertOffline(page) {
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  assert(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)));
}
