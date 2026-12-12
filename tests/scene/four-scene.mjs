import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { createStaticServer } from '../offline/serve.mjs'

const mobile = process.argv.includes('--mobile')
const root = resolve('dist-public')
const output = resolve('test-results',mobile?'four-scene-touch':'four-scene-desktop')
await mkdir(output,{recursive:true})
const server=await createStaticServer({root,port:mobile?47419:47418})
const origin=server.url
const report={viewport:mobile?[390,844]:[1440,900],scenes:{},errors:[]}
let browser, closed=false
const sleep=ms=>new Promise(done=>setTimeout(done,ms))
async function wait(label,fn,ms=30000){
  const end=Date.now()+ms
  while(Date.now()<end){
    if(await fn().catch(()=>false))return
    await sleep(90)
  }
  throw new Error(label)
}
try{
  browser=await chromium.launch({channel:'chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  const context=await browser.newContext({viewport:{width:report.viewport[0],height:report.viewport[1]},hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'})
  // Use a separate test profile. Fixed dusk reproduces the original venue color jump.
  await context.addInitScript(()=>localStorage.setItem('sanctuary-time-mode-v1','dusk'))
  let page=await context.newPage()
  page.on('pageerror',error=>report.errors.push(error.message))
  await page.goto(origin,{waitUntil:'domcontentloaded'})
  let shell=page.frameLocator('iframe[title="山窗书屋正式场景"]')
  const loc=selector=>shell.locator(selector)
  const ready=()=>loc('body').evaluate(body=>body.dataset.entry==='ready')
  await wait('main room must become ready',ready,70000)
  let frame=page.frames().find(frame=>frame.url().includes('/bookstore/'))
  const action=async selector=>mobile?loc(selector).tap({timeout:16000}):loc(selector).click({timeout:16000})
  const shot=async name=>page.screenshot({path:resolve(output,name+'.png'),timeout:24000})
  async function observe(){
    await frame.evaluate(()=>{
      const debug=window.__debug, renderer=debug.renderer, render=renderer.render
      window.__fourSceneAudit={last:null,terrace:null,visits:[]}
      renderer.render=function(scene,camera){
        if(scene!==debug.scene){
          const tea=document.querySelector('#teaRoom')
          const terrace=document.querySelector('#terraceRoom')
          const state=window.__fourSceneAudit
          const local=scene.getObjectByName('local-reading-rig')
          const zone=tea.hidden===false?'tea':terrace.hidden===false ? terrace.hasAttribute('data-snow')?'snow':'terrace' : 'reading'
          const light=scene.children.find(light=>light.isDirectionalLight&&light.position.x===-3.9&&light.position.y===6.5&&light.position.z===-4.6)
          const dir=camera.getWorldDirection(new debug.THREE.Vector3())
          const pose={zone,local:!!local,x:camera.position.x,y:camera.position.y,z:camera.position.z,
            yaw:Math.atan2(-dir.x,-dir.z),pitch:Math.asin(dir.y),light:light?.color.getHexString()}
          state.last=pose
          if(zone==='terrace'||zone==='snow'){
            state.terrace=pose
            if(state.visits.at(-1)!==zone)state.visits.push(zone)
          }
        }
        return render.call(this,scene,camera)
      }
    })
  }
  await observe()
  const observed=()=>frame.evaluate(()=>window.__fourSceneAudit)
  const mode=()=>frame.evaluate(()=>window.__debug.app.state.mode)
  const pageIndex=()=>frame.evaluate(()=>window.__debug.book.getPages().active)
  const openTool=async selector=>{
    if(mobile && !await loc(selector).isVisible())await action('#roomMenu')
    await action(selector)
  }
  const checkClose=async selector=>{
    await action('#btnCloseBook')
    await wait('expected return to venue',async()=>await mode()==='explore'&&await loc(selector).isVisible())
    assert.equal(await frame.evaluate(()=>document.activeElement.id),selector.slice(1))
  }

  report.scenes.main={ready:true}
  const direct=loc('#earthOriginalPdf')
  assert.match(await direct.getAttribute('href'),/\/works\/earth-online-rebuilt\.pdf$/)
  const raw=await context.request.get(await direct.getAttribute('href'))
  assert.equal(raw.status(),200)
  assert.match(raw.headers()['content-type'],/application\/pdf/)

  await openTool('#btnTeaRoom')
  await wait('tea must render',()=>loc('#teaRoom').evaluate(el=>el.dataset.ready==='true'),50000)
  await action('[data-tea-seat] >> nth=0')
  await wait('tea seat selected',async()=>await loc('[data-tea-seat]').first().getAttribute('aria-pressed')==='true')
  const drink=loc('#teaDrink')
  await drink.waitFor()
  await action('#teaDrink')
  await wait('cup pick starts sip',()=>loc('#toast').innerText().then(s=>/茶|杯/.test(s)))
  await action('#teaRead')
  await wait('3D tea reading must render in scene',async()=>await mode()==='reading' && (await observed()).last?.local,35000)
  await shot('01-tea-reading')
  await checkClose('#teaRead')
  assert.equal(await loc('[data-tea-seat]').first().getAttribute('aria-pressed'),'true')
  report.scenes.tea={sipped:true,localReading:true,seatReturned:true}
  console.log('PASS tea: sit, drink, read in scene, restore seat')
  await action('#teaExit')

  await openTool('#btnTerrace')
  await wait('terrace must render',()=>loc('#terraceRoom').evaluate(el=>el.dataset.ready==='true'),50000)
  await action('[data-terrace-view="rail"]')
  await action('#terraceWalk')
  await wait('walking must start',()=>loc('#terraceRoom').evaluate(el=>el.hasAttribute('data-terrace-walking')))
  const cdp=mobile?await context.newCDPSession(page):null
  const outer=await page.locator('iframe[title="山窗书屋正式场景"]').boundingBox()
  const wrap=value=>((value+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI
  async function look(yaw,pitch){
    const box=await loc('#terraceSurface').boundingBox()
    const before=(await observed()).terrace
    const dx=wrap(before.yaw-yaw)/.0039,dy=(before.pitch-pitch)/.0039
    const x=box.x+box.width*.46,y=box.y+box.height*.47
    if(mobile){
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]})
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx,y:y+dy}]})
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    }else{
      await page.mouse.move(x,y)
      await page.mouse.down()
      await page.mouse.move(x+dx,y+dy,{steps:3})
      await page.mouse.up()
    }
    await wait('steer toward clear route',async()=>Math.abs(wrap((await observed()).terrace.yaw-yaw))<.019,9500)
  }
  async function walk(axis,target,tolerance=mobile?.125:.068){
    for(let attempt=0;attempt<3;attempt++){
      const from=(await observed()).terrace[axis]
      if(Math.abs(from-target)<tolerance)return
      const sign=Math.sign(target-from)
      const move=axis==='x'?(sign>0?'right':'left'):(sign>0?'backward':'forward')
      const key={left:'a',right:'d',backward:'s',forward:'w'}[move]
      if(mobile){
        const box=await loc('[data-terrace-move="'+move+'"]').boundingBox()
        assert(box&&outer)
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]})
      }else await page.keyboard.down(key)
      try{await wait('walk '+axis+' '+target,async()=>(target-(await observed()).terrace[axis])*sign<tolerance*.58,14900)}
      finally{
        if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
        else await page.keyboard.up(key)
      }
      await sleep(140)
    }
    assert(Math.abs((await observed()).terrace[axis]-target)<tolerance,'target '+axis+' '+target+' got '+(await observed()).terrace[axis])
  }
  await look(0,0)
  await walk('z',-1.52,mobile?.073:.068)
  await walk('x',-1.12)
  await walk('z',mobile?-2.18:-2.11)
  assert(await loc('#terraceRoom').evaluate(el=>el.hasAttribute('data-snow')))
  await walk('x',-.73)
  await walk('z',-3.18)
  await walk('x',-1.03)
  await look(.0176,-.35)
  await action('#terraceCurtain')
  assert.equal(await loc('#terraceCurtain').getAttribute('aria-pressed'),'true')
  const before=(await observed()).terrace
  await shot('02-snow-window')
  const startingPage=await pageIndex()
  await action('#terraceRead')
  await wait('3D snow reading must render in scene',async()=>await mode()==='reading'&&(await observed()).last?.local,35000)
  assert.equal(before.light,'f2cea7')
  assert.equal((await observed()).last.light,before.light)
  if(!mobile){
    await action('#btnToc')
    await action('#localPageCollection button')
    await loc('#localPageCollection').getByRole('button',{name:'查看收藏第 '+(startingPage+1)+' 页'}).waitFor()
    await action('#btnTocClose')
  }
  await action('#btnNext')
  await wait('turn an actual page',async()=>await pageIndex()>startingPage,25000)
  report.scenes.snow={before,reading:(await observed()).last,page:await pageIndex()}
  await shot('03-snow-reading')
  await checkClose('#terraceRead')
  await wait('snow scene after closing',async()=>(await observed()).last?.zone==='snow')
  const after=(await observed()).terrace
  for(const key of ['x','y','z','yaw','pitch','light'])assert.equal(after[key],before[key])
  assert.equal(await loc('#terraceCurtain').getAttribute('aria-pressed'),'true')
  report.scenes.snow.after=after

  await action('#terraceWalk')
  await look(0,0)
  await walk('x',-.73)
  await walk('z',mobile?-2.17:-2.11)
  await walk('x',-1.12)
  await walk('z',mobile?-1.38:-1.43)
  assert.deepEqual((await observed()).visits,['terrace','snow','terrace'])
  await action('#terraceExit')
  assert.equal(await loc('#terraceRoom').isVisible(),false)
  report.scenes.terrace={roundTrip:true,returnedMain:true}
  console.log('PASS terrace and snow: cross doorway, open screen, read with constant dusk color, turn, return')
  if(!mobile){
    await openTool('#btnStudyCompanions')
    const dialog=page.locator('dialog.formal-controls')
    await dialog.getByRole('button',{name:/保存离线版/}).first().click({timeout:14000})
    await dialog.getByText('已保存离线版',{exact:false}).first().waitFor({timeout:60000})
    await page.close()
    await server.close()
    closed=true
    await context.setOffline(true)
    page=await context.newPage()
    page.on('pageerror',error=>report.errors.push(error.message))
    await page.goto(origin,{waitUntil:'domcontentloaded'})
    shell=page.frameLocator('iframe[title="山窗书屋正式场景"]')
    await wait('cached main room must open offline',ready,65000)
    frame=page.frames().find(frame=>frame.url().includes('/bookstore/'))
    await action('#btnTerrace')
    await wait('cached terrace model renders offline',()=>loc('#terraceRoom').evaluate(el=>el.dataset.ready==='true'),45000)
    await action('#terraceSnowEntry')
    await action('#terraceRead')
    await wait('saved page must resume offline',async()=>await mode()==='reading'&&await pageIndex()===report.scenes.snow.page,35000)
    await action('#btnToc')
    await loc('#localPageCollection').getByRole('button',{name:'查看收藏第 '+(startingPage+1)+' 页'}).click()
    const preview=loc('#pageCollectionPreview[open]')
    await preview.locator('img').waitFor({timeout:16000})
    await wait('saved image loads offline',()=>preview.locator('img').evaluate(img=>img.complete&&img.naturalWidth>0),18000)
    assert.equal(await pageIndex(),report.scenes.snow.page)
    await preview.getByRole('button',{name:'关闭收藏预览'}).click()
    assert.equal(await pageIndex(),report.scenes.snow.page)
    report.offline={savedCore:true,serverClosed:true,offlineBrowser:true,snowPageResumed:await pageIndex(),readOnlySavedPage:startingPage+1}
    console.log('PASS offline: new tab after server shutdown, snow gallery opens and resumes reading')
  }
  assert.deepEqual(report.errors,[])
  report.status='PASS'
}catch(error){
  report.status='FAIL'
  report.failure=String(error)
  const page=browser?.contexts()[0]?.pages()[0]
  if(page) await page.screenshot({path:resolve(output,'failure.png'),timeout:15000}).catch(()=>{})
  throw error
}finally{
  await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2))
  await browser?.close()
  if(!closed)await server.close()
}
