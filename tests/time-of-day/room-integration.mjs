import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';
import { createStaticServer } from '../offline/serve.mjs';
import { enterReading, waitScene, waitControlled, saveOffline, closeCompanion } from '../offline/helpers.mjs';
import { sampleLighting, TIME_SLOTS } from '../../bookstore-source/src/time-of-day/index.mjs';

const root = 'dist-public';
const out = 'test-results/room-time-lighting';
await mkdir(out, { recursive: true });
const { revision } = JSON.parse(await readFile(`${root}/release-info.json`, 'utf8'));
const server = await createStaticServer({ root, port: 5328 });
let browser;
const report = { revision, profiles: [] };

try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=d3d11', '--disable-software-rasterizer'] });
  for (const mobile of [false, true]) {
    const name = mobile ? 'mobile-390' : 'desktop-1280';
    const context = await browser.newContext({
      ...(mobile ? devices['iPhone 13'] : { viewport: { width: 1280, height: 800 } }),
      reducedMotion: 'reduce',
    });
    const errors = [];
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.url, { waitUntil: 'domcontentloaded' });
    const controls = await waitScene(page);
    const frame = page.frames().find(item => item.url().includes('/bookstore/'));
    const select = controls.getByLabel('书屋时光');
    const row = { name, frames: {}, errors };
    report.profiles.push(row);

    // Observe light values inside the production draw and again after restoration.
    await frame.evaluate(() => {
      const { renderer, scene, room } = window.__debug;
      const render = renderer.render;
      renderer.render = function (object, camera) {
        if (object === scene) window.__timeDraw = [renderer.toneMappingExposure,
          room.windowLight.intensity, room.sun.intensity, room.lampSpot.intensity, room.fireLight.intensity];
        return render.call(this, object, camera);
      };
    });
    const draw = () => frame.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(resolve));
      await new Promise(resolve => requestAnimationFrame(resolve));
      return { drawn: window.__timeDraw, base: window.__debug.room.windowLight.intensity };
    });
    const showPanel = async () => {
      if (mobile) await controls.locator('#roomMenu').click();
      await controls.locator('#btnScenery').click();
    };
    await showPanel();
    assert.equal(await select.inputValue(), 'legacy');
    const bounds = await select.boundingBox();
    assert(bounds && bounds.height >= 44 && bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width);
    await controls.locator('#sceneryClose').click();

    for (const mode of ['legacy', ...TIME_SLOTS, 'legacy']) {
      await showPanel();
      await select.selectOption(mode);
      await controls.locator('#sceneryClose').click();
      const state = await draw();
      if (mode === 'legacy' && row.frames.legacy) assert.deepEqual(state.drawn.slice(0, 4), row.frames.legacy.drawn.slice(0, 4));
      row.frames[mode] = state;
      await page.screenshot({ path: `${out}/${name}-${mode}.png`, timeout: 10000 });
    }
    assert.deepEqual(row.frames.night.drawn.slice(0, 4), row.frames.legacy.drawn.slice(0, 4));
    assert.equal(new Set(TIME_SLOTS.map(mode => JSON.stringify(row.frames[mode].drawn.slice(0, 4)))).size, 6);
    assert(TIME_SLOTS.every(mode => row.frames[mode].base === row.frames.legacy.base));
    if (!mobile) {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.clock.setFixedTime(new Date(2026, 10, 30, 19, 0));
      await showPanel();
      await select.selectOption('auto');
      await controls.locator('#sceneryClose').click();
      row.auto = [];
      for (const minute of [0, 10, 20]) {
        const date = new Date(2026, 10, 30, 19, minute);
        await page.clock.setFixedTime(date);
        const expected = sampleLighting(date, { mode: 'auto' }).params.exposure;
        await frame.waitForFunction(value => Math.abs(window.__timeDraw?.[0] - value) < 0.0001, expected);
        row.auto.push({ minute, exposure: (await draw()).drawn[0] });
        await page.screenshot({ path: `${out}/${name}-auto-19-${minute}.png`, timeout: 10000 });
      }
      await page.emulateMedia({ reducedMotion: 'reduce' });
    }
    await showPanel();
    await select.selectOption('morning');
    await controls.locator('#sceneryClose').click();
    await enterReading(page);
    const reading = await draw();
    assert.deepEqual(reading.drawn.slice(0, 4), row.frames.legacy.drawn.slice(0, 4));
    assert.equal(await frame.evaluate(() => localStorage.getItem('sanctuary-time-mode-v1')), 'morning');

    if (mobile) {
      await waitControlled(page);
      await saveOffline(page);
      await closeCompanion(page);
      await page.close();
      await context.setOffline(true);
      const reopened = await context.newPage();
      await reopened.goto(server.url, { waitUntil: 'domcontentloaded' });
      const offlineScene = await waitScene(reopened);
      assert.equal(await reopened.evaluate(() => navigator.onLine), false);
      assert.equal(await offlineScene.getByLabel('书屋时光').inputValue(), 'morning');
      row.offline = true;
    }
    assert.deepEqual(errors, []);
    row.status = 'PASS';
    await context.close();
    console.log(name, row.status);
  }
  report.status = 'PASS';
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
