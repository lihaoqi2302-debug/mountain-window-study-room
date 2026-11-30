import { readTimeMode, sampleLighting, writeTimeMode } from '/time-of-day/index.mjs';
import { createLightingBinding } from '/time-preview-lighting.mjs';

const frame = document.querySelector('#scene');
const modeSelect = document.querySelector('#mode');
const windowHourSelect = document.querySelector('#windowHour');
const momentSlider = document.querySelector('#moment');
const clockOutput = document.querySelector('#clock');
const statusEl = document.querySelector('#state');

const nightBaseline = sampleLighting(undefined, { mode: 'night' }).params;

let overrideDate = null;
let overrideReducedMotion = false;

modeSelect.value = readTimeMode(window.localStorage);

function currentSampleDate() {
  if (overrideDate instanceof Date) return overrideDate;
  const hour = Number(windowHourSelect.value);
  const minute = Number(momentSlider.value);
  return new Date(2026, 0, 15, hour, minute, 0, 0);
}

function syncControls() {
  const isAuto = modeSelect.value === 'auto';
  windowHourSelect.disabled = !isAuto;
  momentSlider.disabled = !isAuto;
  clockOutput.hidden = !isAuto;
  if (isAuto) {
    const date = currentSampleDate();
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    clockOutput.value = `${hh}:${mm}`;
  } else {
    clockOutput.value = '';
  }
}

modeSelect.addEventListener('change', () => {
  overrideDate = null;
  writeTimeMode(window.localStorage, modeSelect.value);
  syncControls();
});

windowHourSelect.addEventListener('change', () => {
  overrideDate = null;
  syncControls();
});

momentSlider.addEventListener('input', () => {
  overrideDate = null;
  syncControls();
});

syncControls();

let attempts = 0;
let fx = null;
let rendered = null;

function connect() {
  const debug = frame.contentWindow?.__debug;
  if (!debug?.fx || debug.app.state.mode !== 'explore') return;
  if (fx === debug.fx) return;

  fx = debug.fx;
  const draw = fx.render;
  const lighting = createLightingBinding(debug, nightBaseline);
  const { room, renderer, scene } = debug;

  const snapshotFrame = (sample, sceneMode) => ({
    mode: modeSelect.value,
    slot: sample.slot,
    from: sample.from,
    progress: sample.progress,
    applied: sample.params !== null,
    sceneMode,
    quality: debug.app.state.quality,
    dpr: renderer.getPixelRatio(),
    windowNight: room.windowPane.uniforms.night.value,
    windowLight: room.windowLight.intensity,
    sun: room.sun.intensity,
    hemi: room.hemi.intensity,
    ibl: scene.environmentIntensity,
    fire: room.fireLight.intensity,
    lamp: room.lampSpot.intensity,
    exposure: renderer.toneMappingExposure,
  });

  const initialSample = sampleLighting(currentSampleDate(), {
    mode: modeSelect.value,
    reducedMotion: overrideReducedMotion,
  });
  rendered = snapshotFrame(initialSample, debug.app.state.mode);

  fx.render = function renderWithPreviewLighting(...args) {
    const sceneMode = debug.app.state.mode;
    const sample =
      sceneMode === 'explore'
        ? sampleLighting(currentSampleDate(), {
            mode: modeSelect.value,
            reducedMotion: overrideReducedMotion,
          })
        : { slot: 'legacy', from: 'legacy', progress: 1, params: null };

    const shouldApply = sceneMode === 'explore' && sample.params !== null;
    if (shouldApply) lighting.apply(sample.params);
    try {
      rendered = snapshotFrame(sample, sceneMode);
      return draw.apply(this, args);
    } finally {
      if (shouldApply) lighting.restore();
    }
  };

  statusEl.textContent = '书屋已就绪';
  statusEl.dataset.ready = 'true';
}

const poll = setInterval(() => {
  connect();
  if (!fx && ++attempts > 450) {
    clearInterval(poll);
    statusEl.textContent = '场景启动超时';
    statusEl.dataset.ready = 'false';
  }
}, 200);

window.__timePreview = {
  getState: () => ({
    ready: statusEl.dataset.ready === 'true',
    mode: modeSelect.value,
    rendered,
    debug: frame.contentWindow?.__debug
      ? {
          sceneMode: frame.contentWindow.__debug.app.state.mode,
          quality: frame.contentWindow.__debug.app.state.quality,
          scenery: frame.contentWindow.__debug.scenery?.current ?? null,
          sceneryChanging: Boolean(frame.contentWindow.__debug.scenery?.changing),
          dpr: frame.contentWindow.__debug.renderer.getPixelRatio(),
        }
      : null,
  }),
  setControl: ({ mode, hour, minute, dateIso, reducedMotion } = {}) => {
    if (typeof mode === 'string') {
      modeSelect.value = mode;
      writeTimeMode(window.localStorage, mode);
    }
    if (typeof reducedMotion === 'boolean') {
      overrideReducedMotion = reducedMotion;
    }
    if (typeof dateIso === 'string') {
      overrideDate = new Date(dateIso);
    } else if (typeof hour === 'number' || typeof minute === 'number') {
      overrideDate = null;
      if (typeof hour === 'number') windowHourSelect.value = String(hour);
      if (typeof minute === 'number') momentSlider.value = String(minute);
    }
    syncControls();
    return {
      mode: modeSelect.value,
      date: currentSampleDate().toISOString(),
      reducedMotion: overrideReducedMotion,
    };
  },
  getCamera: () => {
    const dbg = frame.contentWindow?.__debug;
    if (!dbg) return null;
    return {
      position: dbg.camera.position.toArray(),
      target: dbg.controls.target.toArray(),
      fov: dbg.camera.fov,
    };
  },
  setCamera: (position, target, fov) => {
    const dbg = frame.contentWindow?.__debug;
    if (!dbg) return false;
    if (Array.isArray(position)) dbg.camera.position.fromArray(position);
    if (Array.isArray(target)) dbg.controls.target.fromArray(target);
    if (typeof fov === 'number') {
      dbg.camera.fov = fov;
      dbg.camera.updateProjectionMatrix();
    }
    dbg.controls.update();
    return true;
  },
};
