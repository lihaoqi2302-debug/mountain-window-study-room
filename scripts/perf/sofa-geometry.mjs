import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {dirname,posix,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {chromium} from '@playwright/test'
import {build} from 'esbuild'
import {createStaticServer} from '../../tests/offline/serve.mjs'

const root=fileURLToPath(new URL('../../',import.meta.url))
const bookstore=resolve(root,'bookstore-source')
const out=resolve(root,'test-results/room-build-phase')
const baseline='6659e85a6be8cf499a98434f5513d2bbd0221896'
const git=promisify(execFile)
await mkdir(out,{recursive:true})
const hearth=process.argv.includes('--hearth')
const subjects=hearth?['fireplace','firewood-basket']:['sofa']
const basePath=resolve(out,hearth?'hearth-reference.mjs':'room-reference.mjs')
const useCapture=hearth || process.argv.includes('--captured-baseline')
const binsOption=process.argv.find(arg=>arg.startsWith('--bins='))
const binsCount=binsOption ? Number(binsOption.slice('--bins='.length)) : null
if(binsCount!==null && ![16,32,64].includes(binsCount)) throw Error('Expected --bins=16, --bins=32 or --bins=64')
if(hearth && binsCount!==null) throw Error('The bin-count experiment only applies to the sofa')
if(useCapture && binsCount!==null) throw Error('The bin-count experiment uses the working tree at 32 bins as its reference')

const source=entry=>`
import { Scene, CanvasTexture } from 'three';
import { buildRoom } from '${entry}';
export function build(quality) {
  const scene=new Scene();
  const painting=document.createElement('canvas');
  const gallery={'starry-night':new CanvasTexture(painting),'water-lilies':new CanvasTexture(painting)};
  const started=performance.now();
  const marks={};
  const room=buildRoom(scene,{quality,reducedMotion:true,gallery,markBuild(name){marks[name]=performance.now()-started}});
  return {room, marks, elapsed:performance.now()-started};
}`

// Resolve relative imports within the pinned Git tree; esbuild resolves package
// imports from the same local bookstore directory used by the working tree.
const gitSources={
  name:'git-room-sources',
  setup(builder){
    const namespace='git-room'
    builder.onResolve({filter:/^git:room$/},()=>({path:'src/room.js',namespace}))
    builder.onResolve({filter:/^\.\.?\//,namespace},({importer,path})=>({
      path:posix.join(posix.dirname(importer),path),namespace,
    }))
    builder.onLoad({filter:/.*/,namespace},async({path})=>{
      const {stdout}=await git('git',['show',baseline+':bookstore-source/'+path],{cwd:root})
      return {contents:stdout,resolveDir:resolve(bookstore,posix.dirname(path))}
    })
  },
}

function sofaBins(count) {
  return {
    name:'sofa-bin-count',
    setup(builder){
      builder.onLoad({filter:/room-accents\.js$/},async({path})=>{
        const code=await readFile(path,'utf8')
        const needle='  const count = 32;'
        assert.equal(code.split(needle).length,2)
        return {contents:code.replace(needle,'  const count = '+count+';'),resolveDir:dirname(path)}
      })
    },
  }
}

const bundle=async(entry,plugins=[])=>(await build({
  stdin:{contents:source(entry),resolveDir:bookstore},write:false,bundle:true,format:'esm',plugins,
})).outputFiles[0].text
const workingRoom='./src/room.js'
if(process.argv.includes('--capture-baseline')) {
  assert.equal(binsCount,null,'Capture the reference from the original implementation')
  await writeFile(basePath,await bundle(workingRoom))
  console.log('Captured '+basePath+'. Replay with '+(hearth?'--hearth':'--captured-baseline')+'.')
  process.exit(0)
}
const referenceKind=binsCount!==null?'working-tree-32-bins':useCapture?'captured-bundle':baseline
const reference=binsCount!==null?await bundle(workingRoom,[sofaBins(32)])
  :useCapture?await readFile(basePath,'utf8'):await bundle('git:room',[gitSources])
const candidate=await bundle(workingRoom,binsCount===null?[]:[sofaBins(binsCount)])
const staticFiles=new Map([
  ['/geometry-check.html',{type:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8">'}],
  ['/reference.mjs',{type:'text/javascript; charset=utf-8',body:reference}],
  ['/candidate.mjs',{type:'text/javascript; charset=utf-8',body:candidate}],
])
const server=await createStaticServer({root:out,port:5257,extras:staticFiles})
const result={reference:referenceKind,bins:binsCount,runs:[]}
let browser
try {
  browser=await chromium.launch()
  const page=await browser.newPage()
  await page.goto(server.url+'geometry-check.html')
  const sample=(variant,quality)=>page.evaluate(async ({variant,quality,subjects})=>{
    const {build}=await import('/'+variant+'.mjs')
    const {room,elapsed,marks}=build(quality)
    const attrs={}
    try {
      for(const name of subjects) {
        const group=room.root.getObjectByName(name)
        if(!group)throw new Error('Missing group '+name)
        let verifiedArrays=0
        for(const [index,mesh] of group.children.entries()){
          const geometry=mesh.geometry
          if(!geometry)continue
          const attributes=Object.entries(geometry.attributes)
          if(geometry.index)attributes.push(['index',geometry.index])
          for(const [key,attribute] of attributes){
            const array=attribute.array
            if(!array.byteLength)throw new Error('Empty geometry array '+name+' '+index+' '+key)
            const bytes=await crypto.subtle.digest('SHA-256',new Uint8Array(array.buffer,array.byteOffset,array.byteLength))
            const hex=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('')
            const label=name+' '+index+' '+mesh.name+' '+key
            attrs[label]=hex
            verifiedArrays++
          }
        }
        if(!verifiedArrays)throw new Error('Missing geometry arrays for '+name+' at '+quality)
      }
    } finally {room.dispose()}
    return {elapsed,marks,attrs}
  },{variant,quality,subjects})
  for(const quality of ['high','medium','low']) {
    for(let pair=1;pair<=3;pair++){
      const order=pair%2?['reference','candidate']:['candidate','reference']
      const data={}
      for(const variant of order)data[variant]=await sample(variant,quality)
      assert.deepEqual(data.candidate.attrs,data.reference.attrs,`Mesh attributes changed at ${quality}`)
      result.runs.push({quality,pair,reference:data.reference.elapsed,candidate:data.candidate.elapsed,referenceMarks:data.reference.marks,candidateMarks:data.candidate.marks,verifiedArrays:Object.keys(data.reference.attrs).length})
      console.log(quality,pair,Math.round(data.reference.elapsed),Math.round(data.candidate.elapsed))
    }
  }
  result.status='PASS'
} catch(error) {
  result.status='FAIL'
  result.error=String(error)
  console.error(result.error)
  process.exitCode=1
} finally {
  await browser?.close()
  await server.close()
  const reportName=hearth?'hearth-geometry.json':binsCount===null?'sofa-geometry.json':'sofa-bins-'+binsCount+'.json'
  await writeFile(resolve(out,reportName),JSON.stringify(result,null,2)+'\n')
}
