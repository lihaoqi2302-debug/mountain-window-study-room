import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { createStaticServer } from '../offline/serve.mjs'

const input = process.argv[2]
if (!input) throw new Error('Usage: node tests/scene/native-pdf.mjs PATH_TO_PUBLIC_BUILD')
const root = resolve(input)
const published = JSON.parse(await readFile(new URL('../../bookstore-source/src/published-works.json', import.meta.url), 'utf8'))
const pdfs = published.filter(work => work.pages !== null)
const server = await createStaticServer({ root, port: 47416 })
const origin = new URL(server.url)
let browser
async function waitFor(read, label, limit = 45_000) {
  const end = Date.now() + limit
  while (Date.now() < end) {
    if (await read().catch(() => false)) return
    await new Promise(done => setTimeout(done, 150))
  }
  throw new Error(label)
}
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(origin.href, { waitUntil: 'domcontentloaded' })
  const locator = page.frameLocator('iframe[title="山窗书屋正式场景"]')
  await waitFor(() => locator.locator('body').evaluate(el => el.dataset.entry === 'ready'), 'The bookhouse failed to load', 65_000)
  const frame = page.frames().find(frame => frame.url().includes('/bookstore/'))
  assert(frame)
  await locator.locator('#btnPublishedShelf').click({ timeout: 12_000 })
  const shelf = page.getByRole('dialog', { name: '新作书架' })
  await shelf.waitFor()
  const directLinks = shelf.getByRole('link', { name: /原版 PDF/ })
  assert.equal(await directLinks.count(), pdfs.length, 'Every published PDF needs a direct option in the works shelf')
  for (const work of pdfs) {
    const link = shelf.getByRole('link', { name: '阅读《' + work.title + '》原版 PDF（新标签页）' })
    assert.equal(await link.getAttribute('target'), '_blank')
    const url = new URL(await link.getAttribute('href'), origin)
    const response = await context.request.get(url.href)
    assert.equal(response.status(), 200)
    assert.match(response.headers()['content-type'], /application\/pdf/)
    const pdf = await response.body()
    assert.equal(createHash('sha256').update(pdf).digest('hex'), work.sha256)
  }
  await shelf.getByRole('button', { name: '关闭新作书架' }).click()
  await locator.locator('#btnShelfSample').click()
  await waitFor(() => frame.evaluate(() => window.__debug.app.state.mode === 'explore'
    && Math.abs(window.__debug.camera.fov - 50) < .1), 'Shelf camera did not settle')
  const boxes = await frame.evaluate(() => {
    const { shelfInspection, camera, renderer, THREE } = window.__debug
    return { items: shelfInspection.pickRoots.map(book => {
      const box = new THREE.Box3().setFromObject(book, true)
      const pos = box.getCenter(new THREE.Vector3())
      pos.z = box.max.z - .003
      pos.project(camera)
      const rect = renderer.domElement.getBoundingClientRect()
      return { title: book.userData.title, workId: book.userData.publishedWorkId,
        x: rect.left + rect.width * (pos.x + 1) / 2,
        y: rect.top + rect.height * (1 - pos.y) / 2 }
    }) }
  })
  assert(boxes.items.filter(item => !item.workId).length >= 5, 'The five existing inspection models are preserved')
  assert.equal(boxes.items.filter(item => item.workId).length, pdfs.length)
  const original = locator.locator('#heldOriginalPdf')
  const inspect = locator.locator('#shelfInspection')
  const selected = boxes.items.find(item => item.workId === 'earth-rebuilt')
  const target = await page.locator('iframe[title="山窗书屋正式场景"]').boundingBox()
  await page.mouse.move(target.x + selected.x, target.y + selected.y)
  await page.mouse.click(target.x + selected.x, target.y + selected.y)
  await inspect.waitFor({ timeout: 12_000 })
  await original.waitFor({ timeout: 14_000 })
  assert.match(await inspect.locator('h2').innerText(), /地球 Online/)
  await inspect.getByRole('button', { name: '查看 3D 书模' }).click()
  assert(await original.isVisible(), 'Both modes stay available while holding the book')
  await original.focus()
  const popupPromise = context.waitForEvent('page', { timeout: 20_000 })
  await page.keyboard.press('Enter')
  const popup = await popupPromise
  await popup.waitForURL(url => url.pathname.endsWith('/works/earth-online-rebuilt.pdf'))
  await popup.close()
  assert(await inspect.isVisible(), 'Closing the native reader preserves the held book')
  await page.keyboard.press('Escape')
  await inspect.waitFor({ state: 'hidden' })
  assert.equal(await original.getAttribute('href'), null)
  const old = boxes.items.find(item => !item.workId)
  await page.mouse.click(target.x + old.x, target.y + old.y)
  await inspect.waitFor({ timeout: 14_000 })
  assert.equal(await original.isVisible(), false)
  await locator.locator('#returnShelfVolume').click()
  await inspect.waitFor({ state: 'hidden' })
  const tableOriginal = locator.locator('#earthOriginalPdf')
  await tableOriginal.waitFor()
  assert.match(await tableOriginal.getAttribute('href'), /\/works\/earth-online-rebuilt\.pdf$/)
  await locator.locator('#btnRead').click()
  const readerOriginal = locator.locator('#readOriginalPdf')
  await readerOriginal.waitFor({ timeout: 25_000 })
  assert.equal(await readerOriginal.getAttribute('href'), await tableOriginal.getAttribute('href'))
  assert.deepEqual(errors, [])
  console.log('PASS: Three original PDF files verified; native keyboard open, 3D inspection, return and old volume fallback pass.')
} finally {
  await browser?.close()
  await server.close()
}
