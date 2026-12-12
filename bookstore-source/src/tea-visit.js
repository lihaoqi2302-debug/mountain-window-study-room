import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as textures from './textures.js';
import { landscapeTexture } from './scenery.js';
import { createWalker } from './walking.js';

export function installTeaVisit({ renderer, mainScene, getState, canEnter, onEnter, onLeave, onRead, reveal, toast, walkKeys }) {
  const asset = window.__ASSETS__?.teaRoom;
  if (!asset) return null;

  const $ = (selector) => document.querySelector(selector);
  const panel = $('#teaRoom');
  const surface = $('#teaSurface');
  const entry = $('#btnTeaRoom');
  entry.hidden = false;
  const exit = $('#teaExit');
  const walkButton = $('#teaWalk');
  const drinkButton = $('#teaDrink');
  const seatButtons = [...panel.querySelectorAll('[data-tea-seat]')];
  const shelf = $('#teaShelf');
  shelf.hidden = window.__ASSETS__.edition?.trial !== true;

  const claim = Array.from(crypto.getRandomValues(new Uint32Array(2)), n => n.toString(16).padStart(8, '0')).join('');
  const toward = new THREE.Vector3(), direction = new THREE.Vector3(), aim = new THREE.Vector3(), eye = new THREE.Vector3();
  const dragRotation = new THREE.Euler(0, 0, 0, 'YXZ');
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const contact = new THREE.Vector3();
  const pickHits = [];
  const held = new Map();
  const playhead = new THREE.Vector3(), sipTilt = new THREE.Quaternion();
  const sipOrientation = new THREE.Quaternion();
  const sipEuler = new THREE.Euler();
  const inverseCup = new THREE.Quaternion(), upInCup = new THREE.Vector3();
  const flatLiquid = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0), -Math.PI/2);
  const liquidPoint = new THREE.Vector3();
  const reach = 1.36;
  let room, loading, seat, peers = [], drag, visible = false, frameReady = false;
  let walker, walking = false, standingView, locked = false, firstLockedMotion = false;
  let serving, pendingSip, sipTime = 0;

  function focusEntry() {
    const tool = window.matchMedia('(max-width: 880px)').matches ? $('#roomMenu') : entry;
    tool.focus({ preventScroll: true });
  }

  function setVisible(value) {
    if (visible === value) return;
    visible = value;
    panel.hidden = !value;
    document.body.toggleAttribute('data-tea-room', value);
    renderer.domElement.setAttribute('aria-label', value ? '山窗茶室 3D 场景' : '3D 温馨书屋场景');
    if (value) exit.focus({ preventScroll: true });
    else {
      resetInput();
      cancelSip();
      unlockPointer();
    }
  }

  function occupied(candidate, otherThanClaim = false) {
    return peers.some(pose => Math.abs(pose.x - candidate.x) < .2 && Math.abs(pose.z - candidate.z) < .2
      && (!otherThanClaim || !pose.teaClaim || pose.teaClaim < claim));
  }

  function syncSeats() {
    for (const [i, button] of seatButtons.entries()) {
      const item = room.seats[i];
      const taken = item !== seat && occupied(item);
      button.disabled = taken;
      button.setAttribute('aria-pressed', String(item === seat));
      button.textContent = taken ? button.dataset.label + ' · 有人' : button.dataset.label;
    }
    $('#teaOverview').setAttribute('aria-pressed', String(!seat && !walking && !standingView));
  }

  function choose(key) {
    const candidate = room.seats.find(item => item.key === key);
    if (candidate && candidate !== seat && occupied(candidate)) {
      toast('这张椅子有人坐了');
      return;
    }
    stopWalking(false);
    cancelSip();
    standingView = null;
    seat = candidate;
    dragRotation.set(0, 0, 0, 'YXZ');
    syncSeats();
  }

  // All geometry, canvases and the panorama belong to the visit. The shared
  // environment map is supplied by the main room and lives independently.
  function release() {
    const materials = new Set(), maps = new Set();
    room.shadow.map?.dispose();
    room.scene.traverse(object => {
      if (!object.isMesh) return;
      object.geometry.dispose();
      materials.add(object.material);
    });
    for (const material of materials) {
      for (const value of Object.values(material)) if (value?.isTexture) maps.add(value);
      material.dispose();
    }
    maps.forEach(map => map.dispose());
  }

  async function open() {
    if (loading || room || !canEnter()) return;
    loading = true;
    entry.setAttribute('aria-busy', 'true');
    toast('正在打开山窗茶室…', 1500);
    let panorama;
    try {
      const mod = await import(new URL(asset, location.href).href);
      panorama = await landscapeTexture('mountain', getState().quality === 'low' ? 'low' : 'medium').catch(() => null);
      if (!canEnter()) { panorama?.dispose(); return; }
      room = mod.buildTeaRoom({ THREE, RoundedBoxGeometry, mergeGeometries, textures,
        environment: mainScene.environment, panorama, low: getState().quality === 'low' });
      walker = createWalker(room.walking);
      onEnter(room.scene);
      frameReady = false;
      choose(null);
      updateCamera(0, true);
      setVisible(true);
    } catch (error) {
      if (room) {
        onLeave();
        setVisible(false);
        release();
        room = null;
      }
      else panorama?.dispose();
      toast('茶室暂时无法打开，可以留在书屋或稍后重试');
      console.warn('Could not open the tea room', error);
    } finally {
      loading = false;
      entry.removeAttribute('aria-busy');
    }
  }

  function close() {
    if (!room) return;
    stopWalking(false);
    onLeave();
    setVisible(false);
    release();
    room = null;
    walker = null;
    standingView = null;
    seat = null;
    frameReady = false;
    drag = null;
    delete panel.dataset.ready;
    focusEntry();
  }

  function syncVisibility() {
    if (room) setVisible(getState().mode === 'explore');
  }

  function updateCamera(dt, snap = false) {
    const camera = room.camera, aspect = window.innerWidth / window.innerHeight;
    const compact = aspect < .9;
    const blend = snap || getState().reducedMotion ? 1 : 1 - Math.exp(-9 * dt);
    if (walking) {
      const input = {};
      for (const action of held.values()) input[action] = true;
      const body = walker.update(dt, input);
      camera.position.copy(body.position);
      camera.quaternion.copy(body.quaternion);
    } else {
      const view = seat ?? standingView ?? (compact ? room.tightOverview : room.overview);
      eye.fromArray(view.eye);
      aim.fromArray(view.look);
      toward.subVectors(aim, eye).applyEuler(dragRotation);
      camera.position.lerp(eye, blend);
      direction.lerp(toward, blend);
      camera.lookAt(aim.copy(camera.position).add(direction));
    }
    const desiredFov = walking ? 62 : compact ? (seat ? 66 : 69) : 54;
    const fov = snap || getState().reducedMotion ? desiredFov : THREE.MathUtils.damp(camera.fov, desiredFov, 10, dt);
    if (camera.aspect !== aspect || Math.abs(camera.fov - fov) > .002) {
      camera.aspect = aspect;
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  function render(dt) {
    if (!room || !visible) return false;
    updateCamera(dt);
    advanceSip(dt);
    if (room.shadow.needsUpdate) renderer.shadowMap.needsUpdate = true;
    renderer.render(room.scene, room.camera);
    if (!frameReady) {
      frameReady = true;
      panel.dataset.ready = 'true';
    }
    return true;
  }

  function setPeers(poses) {
    peers = poses;
    if (!room) return;
    if (seat && occupied(seat, true)) {
      const free = room.seats.find(item => item !== seat && !occupied(item));
      choose(free?.key);
      toast(free ? '这张椅子已有人，换到了旁边的座位' : '两张椅子都有人，你可以在门边看书');
    } else syncSeats();
  }

  function pose() {
    if (!room) return null;
    if (walking || standingView) {
      const { x, y, z } = walker.position;
      const { x: dx, z: dz } = walker.direction;
      return { space: 'tea', x, y: Math.max(.05, y - 1.60), z, yaw: Math.atan2(dx, dz) };
    }
    if (!seat) return { space: 'tea', x: 1.47, z: 2.32, y: .025, yaw: Math.PI };
    return { space: 'tea', x: seat.x, z: seat.z, y: .49, yaw: Math.PI, seat: 'armchair', teaClaim: claim };
  }

  function resetInput() {
    held.clear();
    drag = null;
    walker?.stop();
  }

  function unlockPointer() {
    locked = false;
    if (document.pointerLockElement === surface) document.exitPointerLock();
  }

  function setWalking(value) {
    walking = value;
    panel.toggleAttribute('data-walking', value);
    walkButton.setAttribute('aria-pressed', String(value));
    walkButton.textContent = value ? '停下' : '行走';
  }

  function stopWalking(keepView = true) {
    if (!walking) return;
    if (keepView) {
      const camera = room.camera;
      standingView = { eye: camera.position.toArray(), look: camera.getWorldDirection(new THREE.Vector3()).add(camera.position).toArray() };
      dragRotation.set(0, 0, 0, 'YXZ');
      camera.getWorldDirection(direction);
    }
    resetInput();
    setWalking(false);
    unlockPointer();
    syncSeats();
  }

  function toggleWalking() {
    if (walking) {
      stopWalking();
      walkButton.focus({ preventScroll: true });
      return;
    }
    cancelSip();
    resetInput();
    walker.place(room.camera.position, room.camera.quaternion);
    seat = null;
    standingView = null;
    setWalking(true);
    syncSeats();
    surface.focus({ preventScroll: true });
    if (matchMedia('(pointer: coarse)').matches) {
      toast('按住方向键行走，拖动画面环视', 2400);
      return;
    }
    try {
      surface.requestPointerLock?.()?.catch?.(() => {});
    } catch { /* Drag-look is available without pointer lock. */ }
    toast('WASD 移动 · 对准茶杯按 E · Esc 停下', 3000);
  }

  function reachCup(cup) {
    if (seat) return true;
    const from = walking ? walker.position : room.camera.position;
    return Math.hypot(cup.rest.x - from.x, cup.rest.z - from.z) < reach;
  }

  function changeLiquid(item, sips) {
    item.sips = sips;
    updateLiquid(item);
  }

  function updateLiquid({ cup, liquid, liquidRim, sips }) {
    inverseCup.copy(cup.quaternion).invert();
    upInCup.set(0,1,0).applyQuaternion(inverseCup);
    const upright = Math.max(.1, upInCup.y);
    // A free surface stays level with the room and recedes below the low side of the rim.
    const lip = .053 - (.047 * Math.hypot(upInCup.x, upInCup.z) + .002) / upright;
    const level = Math.min(.044 - sips * .007, lip);
    liquid.visible = sips < 4 && level > .014;
    if (!liquid.visible) return;
    liquid.position.y = level;
    liquid.quaternion.copy(inverseCup).multiply(flatLiquid);
    const positions = liquid.geometry.getAttribute('position');
    for (let i = 1; i < positions.count; i++) {
      const x = liquidRim[3*i], y = liquidRim[3*i+1];
      liquidPoint.set(x,y,0).applyQuaternion(liquid.quaternion);
      let inner = 0, outer = 1.10;
      for (let step = 0; step < 7; step++) {
        const k = (inner+outer)/2;
        const h = level + k * liquidPoint.y;
        const radius = h < .030 ? .028 + (h - .012) * .83 : .043 + (h - .030) * .23;
        if (h >= .012 && h <= .050 && Math.hypot(liquidPoint.x, liquidPoint.z) * k <= radius - .0008) inner = k;
        else outer = k;
      }
      positions.setXYZ(i,x*inner,y*inner,0);
    }
    positions.needsUpdate = true;
  }

  function cancelSip() {
    pendingSip = null;
    if (!serving) return;
    serving.cup.position.copy(serving.rest);
    serving.cup.quaternion.identity();
    updateLiquid(serving);
    serving.vessel.castShadow = true;
    room.shadow.needsUpdate = true;
    serving = null;
    sipTime = 0;
  }

  function startSip(item) {
    if (item.sips >= 4) {
      changeLiquid(item, 0);
      toast('已添上一杯茶', 1700);
      return;
    }
    if (getState().reducedMotion) {
      changeLiquid(item, item.sips + 1);
      toast('喝了一口茶', 1700);
      return;
    }
    resetInput();
    serving = item;
    serving.vessel.castShadow = false;
    room.shadow.needsUpdate = true;
  }

  function advanceSip(dt) {
    if (pendingSip && room.camera.position.distanceTo(eye.fromArray(seat.eye)) < .09) {
      const item = pendingSip;
      pendingSip = null;
      startSip(item);
    }
    if (!serving) return;
    sipTime += dt;
    const ease = THREE.MathUtils.smoothstep;
    const blend = ease(sipTime, 0, .64) * (1 - ease(sipTime, 1.19, 1.94));
    const tilt = ease(sipTime, .55, .93) * (1 - ease(sipTime, 1.04, 1.56));
    const camera = room.camera;
    playhead.set(.10, -.19 + tilt * .065, -.40 + tilt * .08)
      .applyQuaternion(camera.quaternion).add(camera.position);
    serving.cup.position.lerpVectors(serving.rest, playhead, blend);
    serving.cup.position.y += Math.sin(Math.PI * blend) * .09;
    sipTilt.setFromEuler(sipEuler.set(-tilt * .74, 0, tilt * .10));
    serving.cup.quaternion.identity().slerp(sipOrientation.copy(camera.quaternion).multiply(sipTilt), blend);
    updateLiquid(serving);
    if (sipTime >= 1.94) {
      changeLiquid(serving, serving.sips + 1);
      cancelSip();
      toast('喝了一口茶', 1700);
    }
  }

  function sip(key) {
    if (serving || pendingSip) return;
    if (!seat && !walking && !standingView) {
      const free = room.seats.find(candidate => !occupied(candidate));
      if (free) {
        choose(free.key);
        pendingSip = room.cups.find(item => item.key === key) ?? room.cups[room.seats.indexOf(seat)];
        return;
      }
    }
    const item = room.cups.find(item => item.key === key) ?? (seat
      ? room.cups[room.seats.indexOf(seat)] : room.cups.reduce((a, b) =>
        a.rest.distanceToSquared(room.camera.position) < b.rest.distanceToSquared(room.camera.position) ? a : b));
    if (reachCup(item)) startSip(item);
    else toast('走近茶桌，就能端起杯子', 2200);
  }

  function interact(x, y) {
    pointer.set(x, y);
    ray.setFromCamera(pointer, room.camera);
    ray.far = walking ? 1.65 : Infinity;
    const nearTarget = room.bounds.some(candidate => candidate.key !== seat?.key
      && ray.ray.intersectBox(candidate.box, contact)
      && contact.distanceToSquared(ray.ray.origin) <= ray.far ** 2);
    if (!nearTarget) return;
    pickHits.length = 0;
    ray.intersectObjects(room.pickSurfaces, false, pickHits);
    const hit = pickHits[0];
    if (!hit) return;
    const { teaPick, teaPickSpans } = hit.object.userData;
    const closest = teaPick ?? teaPickSpans?.find(({start,end}) => hit.faceIndex >= start && hit.faceIndex < end)?.key;
    if (closest === 'book') onRead();
    else if (closest?.startsWith('tea-cup-')) sip(closest);
    else if (closest) choose(closest);
  }

  function keydown(event) {
    if (event.altKey || event.metaKey || event.ctrlKey || event.isComposing) return;
    if (event.key === 'Escape' && !event.repeat) {
      event.preventDefault();
      if (walking) {
        stopWalking();
        walkButton.focus({ preventScroll: true });
      } else close();
    } else if (event.code === 'KeyV' && !event.repeat) {
      event.preventDefault();
      toggleWalking();
    } else if (walking && event.code === 'KeyE' && !event.repeat) {
      event.preventDefault();
      interact(0, 0);
    } else if (walking && walkKeys[event.code] && walkKeys[event.code] !== 'jump') {
      event.preventDefault();
      if (!event.repeat && !serving) held.set(event.code, walkKeys[event.code]);
    }
  }

  function openOverlay(type) {
    stopWalking();
    resetInput();
    cancelSip();
    reveal(type);
  }

  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === surface) {
      if (!walking || !visible) { unlockPointer(); return; }
      locked = true;
      firstLockedMotion = true;
    } else if (locked) {
      stopWalking();
      walkButton.focus({ preventScroll: true });
    }
  });
  document.addEventListener('mousemove', event => {
    if (!locked || !visible) return;
    const { movementX, movementY } = event;
    if (firstLockedMotion) {
      firstLockedMotion = false;
      if (Math.abs(movementX) + Math.abs(movementY) > 90) return;
    }
    walker.look(movementX, movementY);
  });
  window.addEventListener('keyup', event => { held.delete(event.code); });
  window.addEventListener('blur', resetInput);
  document.addEventListener('visibilitychange', () => { if (document.hidden) resetInput(); });
  for (const button of panel.querySelectorAll('[data-tea-move]')) {
    button.addEventListener('pointerdown', event => {
      if (!walking || serving || event.button !== 0) return;
      event.preventDefault();
      held.set(event.pointerId, button.dataset.teaMove);
      button.setPointerCapture(event.pointerId);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, event => held.delete(event.pointerId));
    }
  }

  entry.addEventListener('click', () => void open());
  exit.addEventListener('click', close);
  walkButton.addEventListener('click', toggleWalking);
  drinkButton.addEventListener('click', () => sip());
  $('#teaOverview').addEventListener('click', () => choose(null));
  for (const button of seatButtons) button.addEventListener('click', () => choose(button.dataset.teaSeat));
  $('#teaRead').addEventListener('click', onRead);
  shelf.addEventListener('click', () => openOverlay('published-shelf'));
  $('#teaCompanions').addEventListener('click', () => openOverlay('panel'));
  surface.addEventListener('pointerdown', event => {
    if (locked) return;
    if (drag || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 };
    surface.setPointerCapture(event.pointerId);
  });
  surface.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    drag.x = event.clientX; drag.y = event.clientY;
    drag.distance += Math.abs(dx) + Math.abs(dy);
    if (walking) walker.look(dx, dy);
    else {
      dragRotation.y = THREE.MathUtils.clamp(dragRotation.y - dx * .004, -.86, .86);
      dragRotation.x = THREE.MathUtils.clamp(dragRotation.x - dy * .004, -.61, .51);
    }
  });
  surface.addEventListener('pointerup', event => {
    if (locked && event.button === 0) { interact(0, 0); return; }
    if (drag?.id !== event.pointerId) return;
    const click = drag.distance + Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y) < 7;
    drag = null;
    if (!click || !room) return;
    interact(event.clientX / window.innerWidth * 2 - 1, 1 - event.clientY / window.innerHeight * 2);
  });
  surface.addEventListener('lostpointercapture', () => { drag = null; });

  function readingVenue() {
    if (!room || !visible) return null;
    stopWalking();
    updateCamera(0,true);
    const {camera,scene}=room;
    return {scene,eye:camera.position.clone(),forward:camera.getWorldDirection(new THREE.Vector3()),
      returnFocus:$('#teaRead'),draw(_time,paint) {
        if (room.shadow.needsUpdate) renderer.shadowMap.needsUpdate=true;
        paint();
      }};
  }

  return { open, close, render, pose, setPeers, syncVisibility, keydown, resetInput, readingVenue,
    get active() { return !!room; },
    get loading() { return loading; },
    get visible() { return visible; },
    invalidateShadow() { if (room) room.shadow.needsUpdate = true; },
  };
}
