import assert from 'node:assert/strict';
import test from 'node:test';
import { sampleLighting } from '../../bookstore-source/src/time-of-day/index.mjs';
import { createLightingBinding } from './preview-lighting.mjs';

const night = sampleLighting(undefined, { mode: 'night' }).params;
const dusk = sampleLighting(undefined, { mode: 'dusk' }).params;
const morning = sampleLighting(undefined, { mode: 'morning' }).params;

const color = (r, g, b) => ({
  r,
  g,
  b,
  setRGB(nr, ng, nb) {
    Object.assign(this, { r: nr, g: ng, b: nb });
    return this;
  },
});

const fixture = () => {
  const pendant = { intensity: 14.4 };
  const tableLight = { isPointLight: true, intensity: 0.2 };
  const sideLamp = { children: [tableLight] };
  const pendGlow = {
    isSprite: true,
    position: { x: 0, y: 2.86, z: -0.02 },
    material: { opacity: 0.034 },
  };
  const lampGlow = {
    isSprite: true,
    position: { x: -3.5, y: 1.62, z: -1.25 },
    material: { opacity: 0.115 },
  };
  return {
    room: {
      windowLight: { intensity: 5.6, color: color(0.17, 0.31, 0.55) },
      sun: { intensity: 0.049, color: color(0.45, 0.57, 0.84) },
      hemi: { intensity: 0.25, color: color(0.31, 0.39, 0.58), groundColor: color(0.19, 0.09, 0.05) },
      windowPane: { uniforms: { night: { value: 0.71 }, hearthGlow: { value: 1.0 } } },
      lampSpot: { intensity: 3.25 },
      lampCone: { material: { uniforms: { uOpacity: { value: 0.035 } } } },
      root: {
        children: [pendGlow, lampGlow],
        getObjectByName: (name) => {
          if (name === 'pendant-reading-pool') return pendant;
          if (name === 'side-reading-lamp') return sideLamp;
          return null;
        },
      },
      shelfLights: [{ intensity: 0.54 }, { intensity: 0.38 }, { intensity: 0.3 }],
      fireLight: { intensity: 4.3 },
    },
    scene: { environmentIntensity: 0.25 },
    renderer: { toneMappingExposure: 1.08 },
  };
};

const snapshot = (debug) => JSON.stringify(debug);

test('fixed night preserves exact room values across all 16 parameters', () => {
  const debug = fixture();
  const binding = createLightingBinding(debug, night);
  const before = snapshot(debug);
  binding.apply(night);
  assert.equal(snapshot(debug), before);
  binding.restore();
  assert.equal(snapshot(debug), before);
});

test('morning and dusk changes apply to all room fixtures and restore cleanly', () => {
  const debug = fixture();
  const binding = createLightingBinding(debug, night);
  const before = snapshot(debug);

  binding.apply(dusk);
  assert.ok(Math.abs(debug.room.windowLight.intensity - dusk.windowLight) < 1e-8);
  assert.ok(Math.abs(debug.room.windowPane.uniforms.night.value - dusk.night) < 1e-8);
  assert.ok(Math.abs(debug.room.windowPane.uniforms.hearthGlow.value - dusk.fire) < 1e-8);
  assert.ok(Math.abs(debug.room.fireLight.intensity - 4.3 * dusk.fire) < 1e-8);
  assert.ok(Math.abs(debug.room.root.getObjectByName('pendant-reading-pool').intensity - dusk.pend) < 1e-8);
  binding.restore();
  assert.equal(snapshot(debug), before);

  binding.apply(morning);
  assert.equal(debug.room.lampSpot.intensity, 0);
  assert.equal(debug.room.lampCone.material.uniforms.uOpacity.value, 0);
  assert.equal(debug.room.root.children[1].material.opacity, 0);
  assert.equal(debug.room.root.getObjectByName('side-reading-lamp').children[0].intensity, 0);
  assert.ok(Math.abs(debug.room.shelfLights[0].intensity - 0.54 * morning.shelf) < 1e-8);
  binding.restore();
  assert.equal(snapshot(debug), before);
});

test('restoration preserves live room updates between preview frames', () => {
  const debug = fixture();
  const binding = createLightingBinding(debug, night);
  debug.room.fireLight.intensity = 6;
  debug.scene.environmentIntensity = 0.32;
  const updated = snapshot(debug);
  binding.apply(dusk);
  assert.ok(Math.abs(debug.room.fireLight.intensity - 6 * dusk.fire) < 1e-8);
  binding.restore();
  assert.equal(snapshot(debug), updated);
});

test('invalid samples are rejected before mutating the room', () => {
  const debug = fixture();
  const binding = createLightingBinding(debug, night);
  const before = snapshot(debug);
  assert.throws(() => binding.apply({ ...dusk, night: NaN }), RangeError);
  assert.equal(snapshot(debug), before);
  assert.throws(() => binding.apply({ ...dusk, windowColor: [Infinity, 0, 1] }), RangeError);
  assert.equal(snapshot(debug), before);
  assert.throws(() => binding.apply(null), RangeError);
  assert.equal(snapshot(debug), before);
});
