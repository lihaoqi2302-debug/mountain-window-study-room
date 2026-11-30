import assert from 'node:assert/strict'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {dirname, resolve} from 'node:path'
import {chromium, devices} from '@playwright/test'
import {waitScene, enterReading, pressInScene, readHud} from '../../offline/helpers.mjs'
import {createStaticServer} from '../../offline/serve.mjs'

const root = resolve(process.env.STUDY_INTRO_DIST ?? 'dist-public')
const output = resolve(process.env.STUDY_INTRO_REPORT ?? 'test-results/mobile-intro-clock/report.json')
const port = Number(process.env.STUDY_INTRO_PORT ?? 5246)
const {commit, revision} = JSON.parse(await readFile(resolve(root, 'release-info.json'), 'utf8'))
const report = {commit, revision, environment:'desktop Chromium D3D11, 390px touch emulation', scenarios:{}}
const server = await createStaticServer({root, port})
let browser

async function run(kind) {
  const context = await browser.newContext({...devices['iPhone 13'], reducedMotion:'no-preference', serviceWorkers:'block'})
  try {
    await context.addInitScript(mode => {
      if (window === window.top) return
      const evidence = window.__introEvidence = {visibility:[document.visibilityState]}
      document.addEventListener('visibilitychange', () => evidence.visibility.push(document.visibilityState))
      const monitor = setInterval(() => {
        const body = document.body
        if (body?.dataset.entry === 'ready' && evidence.entry === undefined) evidence.entry = performance.now()
        if (evidence.entry !== undefined && window.__debug?.app.state.mode === 'explore' && document.querySelector('#btnRead')?.inert === false) {
          evidence.ready = performance.now()
          clearInterval(monitor)
        }
      }, 30)
      if (mode === 'browser-freeze') return
      const nativeFrame = requestAnimationFrame.bind(window)
      const nativeCancel = cancelAnimationFrame.bind(window)
      const pending = new Map()
      let introPaused = false
      window.requestAnimationFrame = callback => {
        const id = nativeFrame(timestamp => {
          if (window.__debug?.app.state.mode !== 'intro') return callback(timestamp)
          if (mode === 'callback-pause' && introPaused) return callback(timestamp)
          if (mode === 'callback-pause') introPaused = true
          pending.set(id, setTimeout(() => {
            pending.delete(id)
            callback(performance.now())
          }, mode === 'callback-pause' ? 3500 : 1000))
        })
        return id
      }
      window.cancelAnimationFrame = id => {
        if (!pending.has(id)) return nativeCancel(id)
        clearTimeout(pending.get(id))
        pending.delete(id)
      }
    }, kind)
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(server.url, {waitUntil:'domcontentloaded'})
    await page.waitForSelector('iframe[title="山窗书屋正式场景"]')
    const frame = page.frames().find(frame => frame.url().includes('/bookstore/')) ?? await page.waitForEvent('framenavigated', {predicate:f=>f.url().includes('/bookstore/')})
    let sinceResume
    let freezeRequestedInFrame
    let framesAroundFreeze
    if (kind === 'browser-freeze') {
      await frame.waitForFunction(() => window.__debug?.app.state.mode === 'intro')
      const session = await context.newCDPSession(page)
      const before = await frame.evaluate(() => ({at:performance.now(), frames:window.__debug.frameStats().frames}))
      freezeRequestedInFrame = before.at
      await session.send('Page.setWebLifecycleState', {state:'frozen'})
      await new Promise(resolve => setTimeout(resolve, 3500))
      sinceResume = performance.now()
      await session.send('Page.setWebLifecycleState', {state:'active'})
      framesAroundFreeze = [before.frames, await frame.evaluate(() => window.__debug.frameStats().frames)]
    }
    await waitScene(page, {timeout:65000})
    await frame.waitForFunction(() => Number.isFinite(window.__introEvidence?.ready))
    const resumeToReadyMs = sinceResume === undefined ? null : Math.round(performance.now() - sinceResume)
    const marks = await frame.evaluate(() => window.__introEvidence)
    await enterReading(page)
    const before = (await readHud(page)).pages.active
    await pressInScene(page, '#btnNext')
    await frame.waitForFunction(n => window.__debug.book.getPages().active === n + 1, before)
    return {
      entryToReadyMs: Math.round(marks.ready - marks.entry),
      resumeToReadyMs,
      freezeObserved: freezeRequestedInFrame === undefined ? null :
        marks.ready - freezeRequestedInFrame >= 3400 && framesAroundFreeze[1] - framesAroundFreeze[0] <= 3,
      framesAroundFreeze,
      visibility: marks.visibility,
      readingTurn: [before, before + 1],
      errors,
    }
  } finally {
    await context.close()
  }
}

try {
  browser = await chromium.launch({args:['--use-angle=d3d11','--disable-software-rasterizer','--mute-audio']})
  report.scenarios['long-frame'] = await run('long-frame')
  report.scenarios['callback-pause'] = await run('callback-pause')
  report.scenarios['browser-freeze'] = await run('browser-freeze')
  const longFrame = report.scenarios['long-frame']
  assert(longFrame.entryToReadyMs > 1800 && longFrame.entryToReadyMs < 5500,
    '1 s render intervals must preserve the intro and reach explore in under 5.5 s')
  const pause = report.scenarios['callback-pause']
  assert(pause.entryToReadyMs > 3000 && pause.entryToReadyMs < 4900,
    'after the initial callback waits 3.5 s, explore must become ready without a second intro')
  const freeze = report.scenarios['browser-freeze']
  freeze.status = freeze.freezeObserved ? 'OBSERVED' : 'NOT_TESTED'
  if (freeze.freezeObserved) assert(freeze.resumeToReadyMs < 1400,
    'after an observed freeze past the intended duration, explore must be ready within 1.4 s')
  for(const scenario of Object.values(report.scenarios)) assert.deepEqual(scenario.errors, [])
  report.status = 'PASS'
} catch (error) {
  report.status = 'FAIL'
  report.error = String(error)
  process.exitCode = 1
} finally {
  if (browser) await browser.close()
  await server.close()
  await mkdir(dirname(output), {recursive:true})
  await writeFile(output,JSON.stringify(report,null,2)+'\n')
  console.log(JSON.stringify(report))
}
