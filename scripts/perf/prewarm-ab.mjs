import assert from 'node:assert/strict'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {chromium,devices} from '@playwright/test'
import sharp from 'sharp'
import {waitScene} from '../../tests/offline/helpers.mjs'
import {createStaticServer} from '../../tests/offline/serve.mjs'
import {summarizeBoot,summarizeWarm} from './boot-phase-summary.mjs'

const root=resolve('dist-public')
const direction=process.argv.includes('--reverse')?-1:1
const targetSize=process.argv.includes('--small-target')
const baseVariant=targetSize?'48px':'four'
const testVariant=targetSize?'16px':'one'
const out=resolve('test-results/prewarm-ab'+(targetSize?'-target':'')+(direction===1?'':'-reverse'))
await mkdir(out,{recursive:true})
const html=await readFile(resolve(root,'bookstore/index.html'),'utf8')
const original=targetSize?'(48,48,{type:':'[[1,0],[0,1],[-1,0],[0,-1]]'
const replacement=targetSize?'(16,16,{type:':'[[0,-1]]'
assert.equal(html.split(original).length,2,'Require a unique prewarm expression in the built scene')
const candidate=html.replace(original,replacement)
const release=JSON.parse(await readFile(resolve(root,'release-info.json'),'utf8'))
const report={release,direction:direction===1?'left':'right',variants:[baseVariant,testVariant],environment:'Desktop Windows Chromium D3D11. Fresh contexts, no SW. Desktop mouse and simulated mobile touch.',records:[]}
const servers=[]
let browser
const stats=rows=>Object.fromEntries(['warmMs','readyMs','turnP95Ms','turnMaxMs'].map(key=>{
  const values=rows.map(r=>r[key]).sort((a,b)=>a-b)
  return [key,values[Math.floor(values.length/2)]]
}))

async function run(profile, pair, variant, server){
  const desktop=profile==='desktop'
  const viewport=desktop?{width:1280,height:800}:{width:390,height:844}
  const context=await browser.newContext({...(desktop?{}:devices['iPhone 13']),viewport,serviceWorkers:'block'})
  try{
    await context.addInitScript(()=>{window.__studyBootProfile=true})
    const page=await context.newPage()
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error'&&/webgl|shader/i.test(m.text())) errors.push(m.text())})
    const began=performance.now()
    await page.goto(server.url,{waitUntil:'domcontentloaded'})
    await waitScene(page)
    const readyMs=Math.round(performance.now()-began)
    const frame=page.frames().find(f=>f.url().includes('/bookstore/'))
    const initial=await frame.evaluate(()=>({
      camera:window.__debug.camera.quaternion.toArray(),
      marks:performance.getEntriesByType('mark').filter(e=>e.name.startsWith('study-boot:')).map(({name,startTime})=>({name,startTime})),
      warmMarks:performance.getEntriesByType('mark').filter(e=>e.name.startsWith('study-room-warm:')).map(({name,startTime})=>({name,startTime})),
    }))
    const warmMs=Math.round(summarizeBoot(initial.marks).stagesMs['warm-ready'])
    await frame.evaluate(()=>{
      const capture=window.__prewarmTurnFrames=[]
      let previous=performance.now()
      const tick=now=>{
        capture.push(now-previous)
        previous=now
        if(capture.length<70&&!window.__prewarmTurnDone)requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    const [x,y]=desktop?[direction===1?850:250,365]:[direction===1?330:55,370]
    const distance=desktop?600:275
    if(desktop) {
      await page.mouse.move(x,y)
      await page.mouse.down()
      await page.mouse.move(x-direction*distance,y,{steps:12})
      await page.mouse.up()
    } else {
      const session=await context.newCDPSession(page)
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]})
      for(let i=1;i<=12;i++){
        await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:Math.round(x-direction*distance*i/12),y,id:1}]})
      }
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    }
    await page.waitForTimeout(190)
    const result=await frame.evaluate(()=>{
      window.__prewarmTurnDone=true
      const d=window.__debug
      return {camera:d.camera.quaternion.toArray(),mode:d.app.state.mode,quality:d.app.state.quality,intervals:window.__prewarmTurnFrames.slice(1)}
    })
    const dot=initial.camera.reduce((sum,v,i)=>sum+v*result.camera[i],0)
    const turnDegrees=2*Math.acos(Math.min(1,Math.abs(dot)))*180/Math.PI
    assert(turnDegrees>15, 'Orbit input must move the view')
    assert.equal(result.mode,'explore')
    assert(result.intervals.length>=5)
    assert.deepEqual(errors,[])
    const sorted=result.intervals.sort((a,b)=>a-b)
    const png=await page.screenshot({clip:{x:0,y:150,width:viewport.width,height:Math.min(500,viewport.height-150)}})
    await writeFile(resolve(out,profile+'-'+pair+'-'+variant+'.png'),png)
    const pixels=await sharp(png).removeAlpha().resize(160,100).raw().toBuffer()
    let white=0,black=0
    for(let i=0;i<pixels.length;i+=3) {
      if(Math.min(...pixels.subarray(i,i+3))>=245) white++
      if(Math.max(...pixels.subarray(i,i+3))<=8) black++
    }
    assert(white/16000<.85&&black/16000<.85,'Sampled first-turn view must be visible')
    const warmStages=targetSize?summarizeWarm(initial.warmMarks).stagesMs:undefined
    return {profile,pair,variant,quality:result.quality,warmMs,warmStages,readyMs,turnDegrees:+turnDegrees.toFixed(1),
      turnSamples:sorted.length,turnP95Ms:+sorted[Math.ceil(sorted.length*.95)-1].toFixed(1),
      turnMaxMs:+sorted.at(-1).toFixed(1),sampledWhiteRatio:white/16000,sampledBlackRatio:black/16000,errors}
  } finally {await context.close()}
}

try {
  servers.push(await createStaticServer({root,port:5255}))
  servers.push(await createStaticServer({root,port:5256,extras:new Map([['/bookstore/',{type:'text/html; charset=utf-8',body:candidate}]])}))
  for(const [i,expected] of [html,candidate].entries()) {
    assert.equal(await (await fetch(new URL('bookstore/',servers[i].url))).text(),expected)
  }
  browser=await chromium.launch({args:['--use-angle=d3d11','--disable-software-rasterizer']})
  for(const profile of ['desktop','touch-390']){
    for(let pair=1;pair<=3;pair++){
      for(const i of pair%2?[0,1]:[1,0]){
        const row=await run(profile,pair,report.variants[i],servers[i])
        report.records.push(row)
        console.log(JSON.stringify(row))
      }
    }
  }
  report.medians=Object.fromEntries(['desktop','touch-390'].map(p=>[p,Object.fromEntries(report.variants.map(v=>[v,stats(report.records.filter(r=>r.profile===p&&r.variant===v))]))]))
  report.status='PASS'
} catch(e) {
  report.status='FAIL'
  report.error=String(e)
  process.exitCode=1
} finally {
  if(browser)await browser.close()
  for(const server of servers)await server.close()
  await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2)+'\n')
  console.log(JSON.stringify({status:report.status,error:report.error,medians:report.medians}))
}
