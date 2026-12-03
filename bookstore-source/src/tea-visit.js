import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as textures from './textures.js';
import { landscapeTexture } from './scenery.js';

export function installTeaVisit({ renderer, mainScene, getState, canEnter, onEnter, onLeave, onRead, reveal, toast }) {
  const asset = window.__ASSETS__?.teaRoom;
  if (!asset) return null;

  const $ = (selector) => document.querySelector(selector);
  const panel = $('#teaRoom');
  const surface = $('#teaSurface');
  const entry = $('#btnTeaRoom');
  entry.hidden = false;
  const exit = $('#teaExit');
  const seatButtons = [...panel.querySelectorAll('[data-tea-seat]')];
  const shelf = $('#teaShelf');
  shelf.hidden = window.__ASSETS__.edition?.trial !== true;

  const claim = Array.from(crypto.getRandomValues(new Uint32Array(2)), n => n.toString(16).padStart(8, '0')).join('');
  const toward = new THREE.Vector3(), direction = new THREE.Vector3(), aim = new THREE.Vector3(), eye = new THREE.Vector3();
  const dragRotation = new THREE.Euler(0, 0, 0, 'YXZ');
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let room, loading, seat, peers = [], drag, visible = false, frameReady = false;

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
    else drag = null;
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
    $('#teaOverview').setAttribute('aria-pressed', String(!seat));
  }

  function choose(key) {
    const candidate = room.seats.find(item => item.key === key);
    if (candidate && candidate !== seat && occupied(candidate)) {
      toast('这张椅子有人坐了');
      return;
    }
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
    onLeave();
    setVisible(false);
    release();
    room = null;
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
    const view = seat ?? (compact ? room.tightOverview : room.overview);
    eye.fromArray(view.eye);
    aim.fromArray(view.look);
    toward.subVectors(aim, eye).applyEuler(dragRotation);
    const blend = snap || getState().reducedMotion ? 1 : 1 - Math.exp(-9 * dt);
    camera.position.lerp(eye, blend);
    direction.lerp(toward, blend);
    camera.lookAt(aim.copy(camera.position).add(direction));
    const desiredFov = compact ? (seat ? 66 : 69) : 54;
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
    if (!seat) return { space: 'tea', x: 1.47, z: 2.32, y: .025, yaw: Math.PI };
    return { space: 'tea', x: seat.x, z: seat.z, y: .49, yaw: Math.PI, seat: 'armchair', teaClaim: claim };
  }

  entry.addEventListener('click', () => void open());
  exit.addEventListener('click', close);
  $('#teaOverview').addEventListener('click', () => choose(null));
  for (const button of seatButtons) button.addEventListener('click', () => choose(button.dataset.teaSeat));
  $('#teaRead').addEventListener('click', onRead);
  shelf.addEventListener('click', () => reveal('published-shelf'));
  $('#teaCompanions').addEventListener('click', () => reveal('panel'));
  surface.addEventListener('pointerdown', event => {
    if (drag || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 };
    surface.setPointerCapture(event.pointerId);
  });
  surface.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    drag.x = event.clientX; drag.y = event.clientY;
    drag.distance += Math.abs(dx) + Math.abs(dy);
    dragRotation.y = THREE.MathUtils.clamp(dragRotation.y - dx * .004, -.86, .86);
    dragRotation.x = THREE.MathUtils.clamp(dragRotation.x - dy * .004, -.61, .51);
  });
  surface.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    const click = drag.distance < 7;
    drag = null;
    if (!click || !room) return;
    pointer.set(event.clientX / window.innerWidth * 2 - 1, 1 - event.clientY / window.innerHeight * 2);
    ray.setFromCamera(pointer, room.camera);
    let closest, distance = Infinity;
    const hit = new THREE.Vector3();
    for (const candidate of room.bounds) {
      if (candidate.key === seat?.key || !ray.ray.intersectBox(candidate.box, hit)) continue;
      const next = hit.distanceToSquared(ray.ray.origin);
      if (next < distance) { closest = candidate.key; distance = next; }
    }
    if (closest === 'book') onRead();
    else if (closest) choose(closest);
  });
  surface.addEventListener('lostpointercapture', () => { drag = null; });

  return { open, close, render, pose, setPeers, syncVisibility,
    get visible() { return visible; },
    invalidateShadow() { if (room) room.shadow.needsUpdate = true; },
  };
}
