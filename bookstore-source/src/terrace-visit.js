import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as textures from './textures.js';
import { landscapeTexture } from './scenery.js';
import { placeOnTerrace, slideOnTerrace, snowDuskMix, terraceRegion } from './terrace-layout.mjs';
import { sampleLighting } from './time-of-day/index.mjs';

const duskColor = new THREE.Color().setRGB(...sampleLighting(null,{mode:'dusk'}).params.windowColor);
const eyeHeight=1.55;

export function installTerraceVisit({renderer, mainScene, cover, getState, canEnter, onEnter, onLeave, onRead, toast, walkKeys}) {
  const asset=window.__ASSETS__?.solitaryTerrace;
  if(!asset) return null;
  const find=id=>document.getElementById(id);
  const panel=find('terraceRoom'), surface=find('terraceSurface'), entry=find('btnTerrace');
  const walkingButton=find('terraceWalk'), curtainButton=find('terraceCurtain'), readButton=find('terraceRead');
  const keyLightBackup=new THREE.Color(), direction=new THREE.Vector3(), ray=new THREE.Raycaster();
  const ndc=new THREE.Vector2(), keys=new Map(), points=new Map();
  let room, loading=false, visible=false, view='eave', pose, walking=false, curtain=false, drag, keyLight;
  let lastTerraceView='eave';

  entry.hidden=false;

  function resetInput(){
    keys.clear();
    points.clear();
    drag=null;
  }

  function syncVisibility(){
    const show=!!room && getState().mode==='explore';
    if(visible===show) return;
    visible=show;
    panel.hidden=!show;
    document.body.toggleAttribute('data-terrace-room',show);
    renderer.domElement.setAttribute('aria-label',show ? (view==='snow'?'雪窗小廊 3D 场景':'檐下露台 3D 场景') : '3D 温馨书屋场景');
    if(!show) resetInput();
  }

  function updateControls(){
    const snow=view==='snow';
    panel.toggleAttribute('data-snow',snow);
    panel.toggleAttribute('data-terrace-walking',walking);
    find('terraceName').textContent=snow?'雪窗小廊':'檐下露台';
    find('terracePosition').textContent=snow?'窗前可坐下或原地读书。':'沿木栏走到门洞，可以步行进入雪窗。';
    find('terraceSnowEntry').hidden=snow;
    find('terraceSnowBack').hidden=!snow;
    curtainButton.hidden=!snow;
    find('terraceViews').hidden=snow;
    find('terraceSnowSeat').hidden=!snow || (!walking && !pose);
    find('terraceSteps').hidden=!walking;
    walkingButton.textContent=walking?'停下':'自由行走';
    walkingButton.setAttribute('aria-pressed',String(walking));
  }

  function updateCamera(){
    const camera=room.camera;
    const aspect=window.innerWidth / Math.max(1,window.innerHeight);
    const preset=(aspect<.91?room.narrow:room.views)[view];
    if(pose){
      camera.position.set(pose.x,eyeHeight,pose.z);
      const vertical=Math.cos(pose.pitch);
      direction.set(-Math.sin(pose.yaw)*vertical,Math.sin(pose.pitch),-Math.cos(pose.yaw)*vertical);
      camera.lookAt(direction.add(camera.position));
    }else{
      camera.position.fromArray(preset.eye);
      direction.fromArray(preset.look).sub(camera.position).applyEuler(baseLook);
      camera.lookAt(direction.add(camera.position));
    }
    if(camera.fov!==preset.fov || camera.aspect!==aspect){
      camera.aspect=aspect;
      camera.fov=preset.fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld(true);
  }

  const baseLook=new THREE.Euler(0,0,0,'YXZ');
  function choose(next){
    if(view!=='snow' && next==='snow') lastTerraceView=view;
    view=next;
    pose=null;
    walking=false;
    resetInput();
    baseLook.set(0,0,0);
    updateCamera();
    updateControls();
  }

  async function open(){
    if(room || loading || !canEnter()) return;
    loading=true;
    entry.setAttribute('aria-busy','true');
    toast('正在打开檐下露台…',1700);
    let panorama;
    try {
      const {buildTerrace}=await import(new URL(asset,location.href).href);
      panorama=await landscapeTexture('mountain',getState().quality==='low'?'low':'medium').catch(()=>null);
      if(!canEnter()){ panorama?.dispose(); return; }
      room=buildTerrace({THREE,RoundedBoxGeometry,mergeGeometries,textures,
        environment:mainScene.environment,panorama,cover,low:getState().quality==='low'});
      keyLight=room.scene.children.find(light=>light.isDirectionalLight
        && light.position.x===-3.9 && light.position.y===6.5 && light.position.z===-4.6);
      curtain=false;
      curtainButton.setAttribute('aria-pressed','false');
      curtainButton.textContent='拉开木格帘';
      choose('eave');
      onEnter(room.scene);
      syncVisibility();
      find('terraceExit').focus({preventScroll:true});
    } catch(error){
      if(room){onLeave();room.dispose();room=null;syncVisibility();}
      else panorama?.dispose();
      toast('露台暂时无法打开，可稍后重试');
      console.warn('Could not open terrace',error);
    } finally {
      loading=false;
      entry.removeAttribute('aria-busy');
    }
  }

  function close(){
    if(!room) return;
    const previous=room;
    room=null;
    delete panel.dataset.ready;
    syncVisibility();
    pose=null;
    keyLight=null;
    onLeave();
    previous.dispose();
    (matchMedia('(max-width: 880px)').matches?find('roomMenu'):entry).focus({preventScroll:true});
  }

  function stop(){
    walking=false;
    resetInput();
    updateControls();
  }

  function toggleWalk(){
    if(walking){stop();return;}
    const camera=room.camera;
    const spot=placeOnTerrace(camera.position.x,camera.position.z);
    if(!spot){toast('这里不便起身，请先切换视角。');return;}
    camera.getWorldDirection(direction);
    pose={...spot,yaw:Math.atan2(-direction.x,-direction.z),pitch:Math.asin(direction.y)};
    walking=true;
    updateControls();
  }

  function step(active,distance){
    if(!walking || !pose) return;
    const forward=Number(active.has('forward'))-Number(active.has('backward'));
    const side=Number(active.has('right'))-Number(active.has('left'));
    const length=Math.hypot(forward,side);
    if(!length) return;
    const yaw=pose.yaw;
    const next=slideOnTerrace(pose,(side*Math.cos(yaw)-forward*Math.sin(yaw))*distance/length,
      (-forward*Math.cos(yaw)-side*Math.sin(yaw))*distance/length);
    Object.assign(pose,next);
    const snow=terraceRegion(pose.z)==='snow';
    if(snow!==(view==='snow')){
      view=snow?'snow':'eave';
      updateControls();
    }
  }

  function draw(time,originZ,paint){
    const mix=keyLight ? snowDuskMix(time,originZ) : 0;
    if(!mix) return paint();
    keyLightBackup.copy(keyLight.color);
    keyLight.color.lerp(duskColor,mix);
    try { return paint(); }
    finally { keyLight.color.copy(keyLightBackup); }
  }

  function render(dt,time){
    if(!visible) return;
    step(new Set([...keys.values(),...[...points.values()].map(point=>point.direction)]),Math.min(.05,dt)*1.27);
    updateCamera();
    room.snowPorch.advance(dt,getState().reducedMotion);
    draw(time,room.camera.position.z,()=>renderer.render(room.scene,room.camera));
    if(!panel.dataset.ready) panel.dataset.ready='true';
  }

  function readingVenue(){
    if(!visible) return null;
    stop();
    updateCamera();
    const camera=room.camera, eye=camera.position.clone();
    const originZ=eye.z;
    if(view==='snow' && eye.z<-3.0){
      // Ease the reading viewpoint away from the hanging lantern;
      // the physical walking pose still owns the return and lighting.
      eye.x=Math.min(-.63,eye.x+.25);
      eye.z+=.17;
    }
    return {scene:room.scene,eye,forward:camera.getWorldDirection(new THREE.Vector3()),
      draw:(time,paint)=>draw(time,originZ,paint),returnFocus:readButton};
  }

  function getPose(){
    if(!room) return null;
    const camera=room.camera;
    const spot=pose ?? placeOnTerrace(camera.position.x,camera.position.z)
      ?? (view==='snow' ? {x:-.79,z:-2.72} : {x:.72,z:1.43});
    camera.getWorldDirection(direction);
    return {x:spot.x,y:.05,z:spot.z,yaw:Math.atan2(direction.x,direction.z),space:'terrace'};
  }

  function toggleCurtain(){
    curtain=!curtain;
    room.snowPorch.setOpen(curtain);
    curtainButton.setAttribute('aria-pressed',String(curtain));
    curtainButton.textContent=curtain?'拉回木格帘':'拉开木格帘';
  }

  entry.addEventListener('click',open);
  find('terraceExit').addEventListener('click',close);
  find('terraceSnowBack').addEventListener('click',()=>{choose(lastTerraceView);find('terraceSnowEntry').focus();});
  find('terraceSnowEntry').addEventListener('click',()=>{choose('snow');curtainButton.focus();});
  find('terraceSnowSeat').addEventListener('click',()=>{choose('snow');readButton.focus();});
  walkingButton.addEventListener('click',toggleWalk);
  curtainButton.addEventListener('click',toggleCurtain);
  readButton.addEventListener('click',onRead);
  for(const button of panel.querySelectorAll('[data-terrace-view]')){
    button.addEventListener('click',()=>choose(button.dataset.terraceView));
  }
  for(const button of panel.querySelectorAll('[data-terrace-move]')){
    const direction=button.dataset.terraceMove;
    button.addEventListener('pointerdown',event=>{
      if(!walking || event.button!==0) return;
      points.set(event.pointerId,{direction,x:pose.x,z:pose.z});
      button.setPointerCapture(event.pointerId);
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture']){
      button.addEventListener(type,event=>{
        const before=points.get(event.pointerId);
        points.delete(event.pointerId);
        if(type==='pointerup' && before && walking && Math.hypot(pose.x-before.x,pose.z-before.z)<.035){
          step(new Set([direction]),.12);
        }
      });
    }
    button.addEventListener('click',event=>{if(event.detail===0) step(new Set([direction]),.12);});
  }

  surface.addEventListener('pointerdown',event=>{
    if(drag || event.button!==0) return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,distance:0};
    surface.setPointerCapture(event.pointerId);
  });
  surface.addEventListener('pointermove',event=>{
    if(drag?.id!==event.pointerId) return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    drag.distance+=Math.abs(dx)+Math.abs(dy);
    drag.x=event.clientX;drag.y=event.clientY;
    if(pose){
      pose.yaw-=dx*.0039;
      pose.pitch=THREE.MathUtils.clamp(pose.pitch-dy*.0039,-.72,.64);
    }else{
      baseLook.y=THREE.MathUtils.clamp(baseLook.y-dx*.0039,-1,1);
      baseLook.x=THREE.MathUtils.clamp(baseLook.x-dy*.0039,-.36,.30);
    }
  });
  function endDrag(event){
    if(drag?.id!==event.pointerId) return;
    const click=event.type==='pointerup' && drag.distance<7;
    drag=null;
    if(click && view==='snow'){
      const rect=surface.getBoundingClientRect();
      ndc.set(2*(event.clientX-rect.x)/rect.width-1,1-2*(event.clientY-rect.y)/rect.height);
      ray.setFromCamera(ndc,room.camera);
      if(room.snowPorch.hits(ray)) toggleCurtain();
    }
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture']) surface.addEventListener(type,endDrag);
  window.addEventListener('keyup',event=>keys.delete(event.code));
  window.addEventListener('blur',resetInput);
  document.addEventListener('visibilitychange',()=>{if(document.hidden) resetInput();});
  renderer.domElement.addEventListener('webglcontextrestored',()=>{
    if(room) room.scene.environment=mainScene.environment;
  });
  function keydown(event){
    if(event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    if(event.code==='KeyV'){event.preventDefault();if(!event.repeat) toggleWalk();}
    else if(event.key==='Escape'){
      event.preventDefault();
      if(event.repeat) return;
      if(walking) {stop();walkingButton.focus();}
      else if(view==='snow'){choose(lastTerraceView);find('terraceSnowEntry').focus();}
      else close();
    }else if(walking && ['forward','backward','left','right'].includes(walkKeys[event.code])){
      event.preventDefault();
      if(!event.repeat) keys.set(event.code,walkKeys[event.code]);
    }
  }

  return {open,render,syncVisibility,readingVenue,getPose,keydown,resetInput,
    get visible(){return visible;},get active(){return !!room;},get loading(){return loading;}};
}
