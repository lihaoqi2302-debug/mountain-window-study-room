import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startPreviewServer } from './preview-server.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../..');
const OUT_DIR = resolve(REPO_ROOT, 'test-results/gemini-time-of-day');

const DESKTOP_SHOTS = [
  { name: 'legacy', control: { mode: 'legacy', reducedMotion: false } },
  { name: 'dawn', control: { mode: 'dawn', reducedMotion: false } },
  { name: 'morning', control: { mode: 'morning', reducedMotion: false } },
  { name: 'afternoon', control: { mode: 'afternoon', reducedMotion: false } },
  { name: 'dusk', control: { mode: 'dusk', reducedMotion: false } },
  { name: 'night', control: { mode: 'night', reducedMotion: false } },
  { name: 'late', control: { mode: 'late', reducedMotion: false } },
  { name: 'afternoon-to-dusk-start-1700', control: { mode: 'auto', hour: 17, minute: 0, reducedMotion: false } },
  { name: 'afternoon-to-dusk-mid-1710', control: { mode: 'auto', hour: 17, minute: 10, reducedMotion: false } },
  { name: 'afternoon-to-dusk-end-1720', control: { mode: 'auto', hour: 17, minute: 20, reducedMotion: false } },
  { name: 'dusk-to-night-start-1900', control: { mode: 'auto', hour: 19, minute: 0, reducedMotion: false } },
  { name: 'dusk-to-night-mid-1910', control: { mode: 'auto', hour: 19, minute: 10, reducedMotion: false } },
  { name: 'dusk-to-night-end-1920', control: { mode: 'auto', hour: 19, minute: 20, reducedMotion: false } },
  { name: 'window-morning', control: { mode: 'morning', reducedMotion: false }, camera: { position: [2.2, 1.45, 2.8], target: [-2.6, 1.25, -0.1], fov: 50 } },
  { name: 'window-dusk', control: { mode: 'dusk', reducedMotion: false }, camera: { position: [2.2, 1.45, 2.8], target: [-2.6, 1.25, -0.1], fov: 50 } },
  { name: 'window-late', control: { mode: 'late', reducedMotion: false }, camera: { position: [2.2, 1.45, 2.8], target: [-2.6, 1.25, -0.1], fov: 50 } },
];

const MOBILE_SHOTS = [
  { name: 'legacy', control: { mode: 'legacy', reducedMotion: false } },
  { name: 'dawn', control: { mode: 'dawn', reducedMotion: false } },
  { name: 'morning', control: { mode: 'morning', reducedMotion: false } },
  { name: 'afternoon', control: { mode: 'afternoon', reducedMotion: false } },
  { name: 'dusk', control: { mode: 'dusk', reducedMotion: false } },
  { name: 'night', control: { mode: 'night', reducedMotion: false } },
  { name: 'late', control: { mode: 'late', reducedMotion: false } },
  { name: 'dusk-to-night-start-1900', control: { mode: 'auto', hour: 19, minute: 0, reducedMotion: false } },
  { name: 'dusk-to-night-mid-1910', control: { mode: 'auto', hour: 19, minute: 10, reducedMotion: false } },
  { name: 'dusk-to-night-end-1920', control: { mode: 'auto', hour: 19, minute: 20, reducedMotion: false } },
  { name: 'window-morning', control: { mode: 'morning', reducedMotion: false }, camera: { position: [2.2, 1.45, 2.8], target: [-2.6, 1.25, -0.1], fov: 50 } },
  { name: 'window-dusk', control: { mode: 'dusk', reducedMotion: false }, camera: { position: [2.2, 1.45, 2.8], target: [-2.6, 1.25, -0.1], fov: 50 } },
  { name: 'window-late', control: { mode: 'late', reducedMotion: false }, camera: { position: [2.2, 1.45, 2.8], target: [-2.6, 1.25, -0.1], fov: 50 } },
];

async function loadPlaywright() {
  if (process.env.PLAYWRIGHT_MODULE) {
    return import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href);
  }
  return import('playwright');
}

async function waitForPreviewReady(page) {
  await page.waitForFunction(
    () => {
      const state = window.__timePreview?.getState();
      return (
        state?.ready === true &&
        state?.debug?.sceneMode === 'explore' &&
        state?.debug?.sceneryChanging === false &&
        state?.rendered?.exposure >= 1.07
      );
    },
    null,
    { timeout: 90_000 },
  );
  // Wait for worldInteractionHint banner to auto-dismiss cleanly.
  await page.waitForTimeout(2700);
}

async function settleFrames(page, frames = 3) {
  await page.evaluate(
    (count) =>
      new Promise((resolveFrames) => {
        const win = document.querySelector('#scene')?.contentWindow ?? window;
        let left = count;
        const step = () => {
          if (--left <= 0) resolveFrames();
          else win.requestAnimationFrame(step);
        };
        win.requestAnimationFrame(step);
      }),
    frames,
  );
}

async function captureProfile(browser, devices, previewUrl, profile) {
  const profileDir = resolve(OUT_DIR, profile.id);
  await mkdir(profileDir, { recursive: true });

  const contextOptions = {
    viewport: profile.viewport,
    deviceScaleFactor: profile.deviceScaleFactor,
    hasTouch: profile.hasTouch,
    isMobile: profile.isMobile,
    serviceWorkers: 'block',
    ...(profile.userAgent ? { userAgent: devices[profile.userAgent].userAgent } : {}),
  };

  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  await page.addInitScript((qualityChoice) => {
    if (qualityChoice) localStorage.setItem('sanctuary-quality', qualityChoice);
    else localStorage.removeItem('sanctuary-quality');
  }, profile.qualityChoice);

  await page.goto(previewUrl, { waitUntil: 'domcontentloaded' });
  await waitForPreviewReady(page);
  const initialModeCheck = await page.evaluate(() => ({
    storageValue: localStorage.getItem('sanctuary-time-mode-v1'),
    state: window.__timePreview.getState().rendered,
  }));

  const env = await page.evaluate(() => {
    const frame = document.querySelector('#scene');
    const dbg = frame?.contentWindow?.__debug;
    const gl = dbg?.renderer?.getContext?.();
    const ext = gl?.getExtension?.('WEBGL_debug_renderer_info');
    return {
      userAgent: navigator.userAgent,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      devicePixelRatio: window.devicePixelRatio,
      rendererDpr: dbg?.renderer?.getPixelRatio?.() ?? null,
      quality: dbg?.app?.state?.quality ?? null,
      scenery: dbg?.scenery?.current ?? null,
      glRenderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl?.getParameter?.(gl.RENDERER) ?? null,
    };
  });

  if (profile.expectedQuality && env.quality !== profile.expectedQuality) {
    throw new Error(`Profile ${profile.id}: expected quality=${profile.expectedQuality}, got ${env.quality}`);
  }
  if (profile.maxDpr && env.rendererDpr > profile.maxDpr) {
    throw new Error(`Profile ${profile.id}: expected dpr<=${profile.maxDpr}, got ${env.rendererDpr}`);
  }

  // Lock the exact hero explore camera pose for every shot in this profile.
  const lockedCamera = await page.evaluate(() => window.__timePreview.getCamera());
  const sceneBox = await page.locator('#scene').boundingBox();
  if (!sceneBox) throw new Error(`Profile ${profile.id}: #scene boundingBox not found`);

  const shots = [];
  for (const shot of profile.shots) {
    const cam = shot.camera ?? lockedCamera;
    await page.evaluate(
      ({ control, targetCam }) => {
        window.__timePreview.setControl(control);
        window.__timePreview.setCamera(targetCam.position, targetCam.target, targetCam.fov);
      },
      { control: shot.control, targetCam: cam },
    );
    await settleFrames(page, 6);

    const state = await page.evaluate(() => window.__timePreview.getState());
    const filePath = resolve(profileDir, `${shot.name}.png`);
    await page.screenshot({ path: filePath, clip: sceneBox });

    shots.push({
      name: shot.name,
      file: `${profile.id}/${shot.name}.png`,
      control: shot.control,
      rendered: state.rendered,
    });
  }

  // Verify reducedMotion snaps mid-transition and persistence survives reload.
  await page.evaluate(() =>
    window.__timePreview.setControl({ mode: 'auto', hour: 19, minute: 10, reducedMotion: true }),
  );
  await settleFrames(page, 4);
  const reducedMotionCheck = await page.evaluate(() => window.__timePreview.getState().rendered);

  await page.evaluate(() => window.__timePreview.setControl({ mode: 'dusk', reducedMotion: false }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForPreviewReady(page);
  const reloadPersistenceCheck = await page.evaluate(() => ({
    storageValue: localStorage.getItem('sanctuary-time-mode-v1'),
    state: window.__timePreview.getState().rendered,
  }));

  await context.close();
  return {
    id: profile.id,
    env,
    lockedCamera,
    shots,
    initialModeCheck,
    reducedMotionCheck,
    reloadPersistenceCheck,
    pageErrors,
    consoleErrors,
  };
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const { chromium, devices } = await loadPlaywright();
  const server = await startPreviewServer();

  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'],
  });

  try {
    const desktopHigh = await captureProfile(browser, devices, server.previewUrl, {
      id: 'desktop-high',
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
      hasTouch: false,
      isMobile: false,
      qualityChoice: 'high',
      expectedQuality: 'high',
      shots: DESKTOP_SHOTS,
    });

    const mobileLow = await captureProfile(browser, devices, server.previewUrl, {
      id: 'mobile-390-low',
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      hasTouch: true,
      isMobile: true,
      userAgent: 'iPhone 13',
      qualityChoice: null,
      expectedQuality: 'low',
      maxDpr: 1.25,
      shots: MOBILE_SHOTS,
    });

    const summary = {
      capturedAt: new Date().toISOString(),
      port: server.port,
      previewUrl: server.previewUrl,
      distRoot: server.root,
      releaseInfo: server.releaseInfo,
      profiles: [desktopHigh, mobileLow],
    };

    const jsonPath = resolve(OUT_DIR, 'capture-results.json');
    await writeFile(jsonPath, JSON.stringify(summary, null, 2), 'utf8');
    console.log(`Captured ${desktopHigh.shots.length} desktop + ${mobileLow.shots.length} mobile shots -> ${jsonPath}`);
  } finally {
    await browser.close();
    await server.close();
  }
}

await main();
