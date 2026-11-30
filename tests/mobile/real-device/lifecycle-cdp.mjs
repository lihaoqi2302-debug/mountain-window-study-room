import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, devices } from '@playwright/test'
import { createStaticServer } from '../../offline/serve.mjs'

const directory = resolve('test-results/mobile-lifecycle-cdp')
await mkdir(directory, { recursive: true })
const root = resolve('dist-public')
const release = JSON.parse(await readFile(join(root, 'release-info.json'), 'utf8'))
const holdReadingMs = Number(process.env.STUDY_LIFECYCLE_READING_HOLD_MS ?? 30_000)
const holdIntroMs = 3500
const widths = process.argv.slice(2).map(Number)
if (!widths.length) widths.push(360, 390)
assert(widths.every(width => [360, 390].includes(width)))
assert(Number.isSafeInteger(holdReadingMs) && holdReadingMs > 0)
const profile = await mkdtemp(join(tmpdir(), 'study-lifecycle-'))
const report = {
  release, widths, holdReadingMs, holdIntroMs,
  environment: 'Desktop Chromium native CDP Page lifecycle, viewport and touch emulation, D3D11',
  realDevice: 'NOT_TESTED', cases: {},
}
const chrome = spawn(chromium.executablePath(), [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run',
  '--no-default-browser-check', '--disable-background-networking',
  '--use-angle=d3d11', '--disable-software-rasterizer', '--mute-audio',
  '--user-data-dir=' + profile, 'about:blank',
], { windowsHide: true, stdio: 'ignore' })
const chromeExit = once(chrome, 'exit').catch(() => {})
let browser

function recordLifecycle() {
  let timers = 0
  const events = []
  let lastFrameAt = 0
  let ready
  function frame(now) {
    lastFrameAt = now
    if (ready === undefined && window.__debug?.app.state.mode === 'explore'
      && document.querySelector('#btnRead')?.inert === false) ready = performance.now()
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  setInterval(() => timers++, 50)
  const snapshot = () => ({
    at: performance.now(),
    timeOrigin: performance.timeOrigin,
    visibility: document.visibilityState,
    mode: window.__debug?.app.state.mode ?? null,
    frames: window.__debug?.frameStats().frames ?? null,
    pages: window.__debug?.book?.getPages() ?? null,
    webglLost: window.__debug?.renderer.getContext().isContextLost() ?? null,
    lastFrameAt, timers, ready,
  })
  window.lifecycleEvidence = () => ({ ...snapshot(), events: [...events] })
  for (const type of ['visibilitychange', 'freeze', 'resume']) {
    document.addEventListener(type, event => events.push({
      type, trusted: event.isTrusted, ...snapshot(),
    }))
  }
}

async function attempt(width, context, other, server) {
  const name = width === 390 ? 'iPhone 13' : 'Pixel 7'
  const height = width === 390 ? 844 : 800
  const started = Date.now()
  const row = report.cases[width] = { port: server.port, width, height, devicePreset: name, errors: [], requestFailures: [], crashes: 0 }
  const page = await context.newPage()
  page.on('pageerror', error => row.errors.push(String(error)))
  page.on('requestfailed', request => row.requestFailures.push({ url: request.url(), error: request.failure()?.errorText }))
  page.on('crash', () => row.crashes++)
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 3, mobile: true })
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await cdp.send('Emulation.setUserAgentOverride', { userAgent: devices[name].userAgent })
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })


  async function cycle(frame, expectedMode, holdMs) {
    const before = await frame.evaluate(() => lifecycleEvidence())
    assert.equal(before.visibility, 'visible')
    assert.equal(before.mode, expectedMode)
    await other.bringToFront()
    await frame.waitForFunction(() => document.hidden, null, { polling: 25, timeout: 4000 })
    await cdp.send('Page.setWebLifecycleState', { state: 'frozen' })
    await delay(holdMs)
    const foregroundRequest = performance.now()
    await cdp.send('Page.setWebLifecycleState', { state: 'active' })
    await page.bringToFront()
    await frame.waitForFunction(() => !document.hidden, null, { polling: 25, timeout: 4000 })
    if (expectedMode === 'intro') {
      await frame.waitForFunction(() => window.__debug?.app.state.mode === 'explore'
        && document.querySelector('#btnRead')?.inert === false, null, { polling: 25, timeout: 4000 })
    }
    const atResponse = performance.now()
    const after = await frame.evaluate(() => lifecycleEvidence())
    const outer = await page.evaluate(() => lifecycleEvidence())
    const events = after.events.slice(before.events.length)
    const trace = { before, after, events, outer, hostForegroundToExpectedModeMs: Math.round(atResponse - foregroundRequest) }
    row[expectedMode] = trace
    const sequence = events.map(event => [event.type, event.visibility, event.trusted])
    assert.deepEqual(sequence, [
      ['visibilitychange', 'hidden', true], ['freeze', 'hidden', true],
      ['resume', 'hidden', true], ['visibilitychange', 'visible', true],
    ])
    assert.deepEqual(outer.events.slice(-4).map(event => [event.type, event.visibility, event.trusted]), sequence)
    const [, frozen, resumed, visible] = events
    trace.observedFrozenMs = Math.round(resumed.at - frozen.at)
    if (expectedMode === 'intro') {
      await frame.waitForFunction(() => Number.isFinite(lifecycleEvidence().ready), null, { polling: 25, timeout: 4000 })
      trace.visibleToReadyMs = await frame.evaluate(at => Math.round(lifecycleEvidence().ready - at), visible.at)
    }
    assert.equal(after.timeOrigin, before.timeOrigin)
    assert.equal(frozen.mode, expectedMode)
    assert.equal(resumed.mode, expectedMode)
    assert.equal(frozen.timers, resumed.timers)
    assert.equal(frozen.frames, resumed.frames)
    assert.equal(frozen.lastFrameAt, resumed.lastFrameAt)
    assert(trace.observedFrozenMs >= holdMs - 75, 'trusted freeze/resume interval shorter than requested hold')
    assert.equal(after.webglLost, false)
    if (expectedMode === 'intro') {
      assert.equal(after.mode, 'explore')
      assert(trace.visibleToReadyMs >= 0 && trace.visibleToReadyMs < 1400,
        'intro did not restore to interactive explore within 1.4 s of becoming visible')
    } else {
      assert.equal(after.mode, 'reading')
      assert.deepEqual(after.pages, before.pages)
    }
    await frame.waitForFunction(prior => window.__debug.frameStats().frames > prior, after.frames,
      { polling: 25, timeout: 4000 })
    trace.renderCountAfterReturn = await frame.evaluate(() => window.__debug.frameStats().frames)
  }

  async function touch(frame, selector, offsetX = 0) {
    const button = frame.locator(selector)
    await button.waitFor({ state: 'visible', timeout: 10_000 })
    const bounds = await button.boundingBox()
    assert(bounds)
    const x = bounds.x + bounds.width / 2 + offsetX
    const y = bounds.y + bounds.height / 2
    const screen = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, visualWidth: visualViewport.width, visualHeight: visualViewport.height, scale: visualViewport.scale, fullscreen: !!document.fullscreenElement }))
    row.touchGeometry ??= []
    row.touchGeometry.push({ selector, bounds, x, y, screen })
    assert.equal(screen.width, width, 'touch interaction no longer uses the requested CSS viewport')
    assert(x >= 0 && x < screen.visualWidth && y >= 0 && y < screen.visualHeight, selector + ' tap is out of bounds')
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    return bounds
  }

  async function screenshot(label) {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, fromSurface: true })
    await writeFile(join(directory, width + '-' + label + '.png'), Buffer.from(data, 'base64'))
  }

  try {
    await page.goto(server.url, { waitUntil: 'domcontentloaded' })
    const shell = await page.locator('iframe[title="山窗书屋正式场景"]').elementHandle({ timeout: 35_000 })
    const frame = await shell.contentFrame()
    assert(frame)
    await frame.waitForURL(url => url.pathname.endsWith('/bookstore/'), { waitUntil: 'commit' })
    await page.evaluate(recordLifecycle)
    await frame.evaluate(recordLifecycle)
    await frame.waitForFunction(() => window.__debug?.app.state.mode === 'intro', null, { polling: 25, timeout: 65_000 })
    await cycle(frame, 'intro', holdIntroMs)
    const viewport = () => ({
      width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      coarsePointer: matchMedia('(pointer: coarse)').matches, touchPoints: navigator.maxTouchPoints,
    })
    row.layout = { shell: await page.evaluate(viewport), scene: await frame.evaluate(viewport) }
    for (const size of Object.values(row.layout)) {
      assert.equal(size.width, width)
      assert(size.scrollWidth <= width, 'horizontal document overflow')
      assert.equal(size.coarsePointer, true)
      assert(size.touchPoints >= 2)
    }
    await screenshot('explore')
    row.readControl = await touch(frame, '#btnRead')
    await frame.waitForFunction(() => window.__debug?.app.state.mode === 'reading'
      && window.__debug.book.getPages().count > 0 && !window.__debug.book.isTurning(),
    null, { polling: 35, timeout: 30_000 })
    row.pageControls = await frame.locator('.read-arrow').evaluateAll(buttons => buttons.map(button => ({
      id: button.id, width: button.offsetWidth, height: button.offsetHeight,
    })))
    assert.deepEqual(row.pageControls.map(control => control.id), ['btnPrev', 'btnNext'])
    for (const { id, width, height } of row.pageControls) {
      assert(width >= 44 && height >= 44, `${id} touch target is only ${width}×${height} CSS px`)
    }
    const companion = page.getByRole('button', { name: '共学房间', exact: true })
    await companion.waitFor({ state: 'visible' })
    row.readingHeader = {
      companion: await companion.boundingBox(),
      metadata: await frame.locator('.read-meta').boundingBox(),
      cameraTools: await frame.locator('#readCameraTools').boundingBox(),
    }
    const { companion: entry, metadata, cameraTools } = row.readingHeader
    assert(entry && metadata && cameraTools, 'Reading header controls must be present')
    assert(entry.width >= 44 && entry.height >= 44, 'Companion entry must remain touchable')
    for (const region of [metadata, cameraTools]) {
      const overlaps = entry.x < region.x + region.width && entry.x + entry.width > region.x
        && entry.y < region.y + region.height && entry.y + entry.height > region.y
      assert(!overlaps, 'Companion entry overlaps the reading header')
    }
    await companion.click()
    const companionPanel = page.getByRole('dialog', { name: '山窗共学' })
    await companionPanel.getByRole('button', { name: '关闭共学面板' }).click()
    await page.waitForFunction(() => document.activeElement?.classList.contains('formal-reading-entry'))
    const turn = async () => {
      const before = await frame.evaluate(() => window.__debug.book.getPages().active)
      // The outer midpoint lies outside the old 38 px control.
      const control = await touch(frame, '#btnNext', 20)
      await frame.waitForFunction(before => window.__debug.book.getPages().active === before + 1
        && !window.__debug.book.isTurning(), before, { polling: 35, timeout: 12_000 })
      const after = await frame.evaluate(() => window.__debug.book.getPages().active)
      return { before, after, control }
    }
    row.turnBeforePause = await turn()
    await cycle(frame, 'reading', holdReadingMs)
    row.turnAfterPause = await turn()
    assert.equal(row.turnBeforePause.after, row.turnAfterPause.before)
    await screenshot('reading')
    assert.deepEqual(row.errors, [])
    assert.deepEqual(row.requestFailures, [])
    assert.equal(row.crashes, 0)
    row.status = 'PASS'
  } catch (error) {
    row.status = 'FAIL'
    row.error = error.stack ?? String(error)
    await Promise.race([screenshot('failure').catch(() => {}), delay(4000)])
    process.exitCode = 1
  } finally {
    row.elapsedMs = Date.now() - started
    await page.close()
    console.log(width, row.status, row.error ?? '', { intro: row.intro?.visibleToReadyMs, reading: row.reading?.observedFrozenMs })
  }
}

try {
  let endpoint
  for (let index = 0; index < 100; index++) {
    const port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')).split(/\r?\n/)[0]
    if (port) {
      endpoint = 'http://127.0.0.1:' + port
      break
    }
    await delay(100)
  }
  assert(endpoint, 'Chromium did not start CDP')
  // Existing default context and noDefaults prevent Playwright focus emulation from masking visibility.
  browser = await chromium.connectOverCDP(endpoint, { noDefaults: true })
  report.browser = browser.version()
  const [context] = browser.contexts()
  const [other] = context.pages()
  for (const width of widths) {
    const server = await createStaticServer({ root, port: width === 360 ? 5261 : 5262 })
    try { await attempt(width, context, other, server) } finally { await server.close() }
  }
  assert.equal(JSON.parse(await readFile(join(root, 'release-info.json'), 'utf8')).revision, release.revision,
    'build changed while the test ran')
  report.status = Object.values(report.cases).every(row => row.status === 'PASS') ? 'PASS' : 'FAIL'
} catch (error) {
  report.status = 'FAIL'
  report.error = String(error)
  process.exitCode = 1
  console.error(error)
} finally {
  if (browser) {
    const control = await browser.newBrowserCDPSession().catch(() => null)
    await control?.send('Browser.close').catch(() => {})
    await browser.close().catch(() => {})
  }
  chrome.kill()
  await Promise.race([chromeExit, delay(3000)])
  if (dirname(profile) === resolve(tmpdir()) && profile.startsWith(join(resolve(tmpdir()), 'study-lifecycle-'))) {
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {})
  }
  await writeFile(join(directory, widths.length === 1 ? 'report-' + widths[0] + '.json' : 'report.json'), JSON.stringify(report, null, 2) + '\n')
}
