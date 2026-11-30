import assert from 'node:assert/strict'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {dirname, resolve} from 'node:path'
import {chromium, devices} from '@playwright/test'
import {createStaticServer} from '../../tests/offline/serve.mjs'
import {waitScene} from '../../tests/offline/helpers.mjs'
import {summarizeBoot,summarizeRoom,summarizeWarm} from './boot-phase-summary.mjs'

const root = resolve(process.env.STUDY_BOOT_DIST ?? 'dist-public')
const output = resolve(process.env.STUDY_BOOT_REPORT ?? 'test-results/boot-phases/report.json')
const port = Number(process.env.STUDY_BOOT_PORT ?? 5252)
const release = JSON.parse(await readFile(resolve(root,'release-info.json'),'utf8'))
const report = {release, environment:'Windows desktop Chromium, D3D11, touch emulation where stated', records:[]}
const server = await createStaticServer({root,port,cacheControl:'public, max-age=600'})
let browser
try {
  browser = await chromium.launch({args:['--use-angle=d3d11','--disable-software-rasterizer']})
  for(const [profile,options] of [
    ['desktop',{viewport:{width:1280,height:800}}],
    ['touch-390',devices['iPhone 13']],
  ]) {
    for(let attempt=1;attempt<=3;attempt++){
      const context=await browser.newContext({...options,serviceWorkers:'block',reducedMotion:'no-preference'})
      try {
        await context.addInitScript(()=>{window.__studyBootProfile=true})
        const page=await context.newPage()
        const errors=[]
        page.on('pageerror',error=>errors.push(error.message))
        for(const cache of ['cold','http-warm']){
          const began=performance.now()
          await page.goto(server.url,{waitUntil:'domcontentloaded'})
          await waitScene(page)
          const navToExploreMs=Math.round(performance.now()-began)
          const frame=page.frames().find(item=>item.url().includes('/bookstore/'))
          const state=await frame.evaluate(()=>{
            const marks=performance.getEntriesByType('mark').map(({name,startTime})=>({name,startTime}))
            return {
              quality:window.__debug.app.state.quality,
              mode:window.__debug.app.state.mode,
              bookEnabled:!document.querySelector('#btnRead').inert,
              marks:marks.filter(entry=>entry.name.startsWith('study-boot:')),
              roomMarks:marks.filter(entry=>entry.name.startsWith('study-room-build:')),
              warmMarks:marks.filter(entry=>entry.name.startsWith('study-room-warm:')),
            }
          })
          assert.equal(state.mode,'explore')
          assert.equal(state.bookEnabled,true)
          assert.deepEqual(errors,[])
          report.records.push({
            profile,attempt,cache,navToExploreMs,...state,
            summary:summarizeBoot(state.marks),
            room:summarizeRoom(state.roomMarks),
            warm:summarizeWarm(state.warmMarks),
          })
        }
      } finally {await context.close()}
    }
  }
  const plain=await browser.newPage()
  await plain.goto(server.url,{waitUntil:'domcontentloaded'})
  await waitScene(plain)
  const plainFrame=plain.frames().find(item=>item.url().includes('/bookstore/'))
  assert.equal(await plainFrame.evaluate(()=>performance.getEntriesByType('mark').filter(e=>/^study-(boot|room-build|room-warm):/.test(e.name)).length),0)
  report.optOutPassed=true
  report.status='PASS'
} catch(error){
  report.status='FAIL'
  report.error=String(error)
  process.exitCode=1
} finally {
  if(browser)await browser.close()
  await server.close()
  await mkdir(dirname(output),{recursive:true})
  await writeFile(output,JSON.stringify(report,null,2)+'\n')
  console.log(JSON.stringify({status:report.status,runs:report.records.length,optOutPassed:report.optOutPassed,error:report.error,output}))
}
