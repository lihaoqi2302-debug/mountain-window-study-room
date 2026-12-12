import { readTimeMode, sampleLighting, writeTimeMode } from './time-of-day/index.mjs';

const night = sampleLighting(null, { mode: 'night' }).params;

export function createRoomTimeLighting({ room, scene, renderer, select, storage }) {
  let mode = readTimeMode(storage);
  let sampledMode;
  let sampledReducedMotion;
  let sampledAt = -Infinity;
  let sampled = null;
  select.value = mode;
  select.addEventListener('change', () => {
    mode = select.value;
    writeTimeMode(storage, mode);
  });

  const scalars = [
    [room.windowLight, 'intensity', 'windowLight'],
    [room.sun, 'intensity', 'sun'],
    [room.hemi, 'intensity', 'hemi'],
    [scene, 'environmentIntensity', 'ibl'],
    [renderer, 'toneMappingExposure', 'exposure'],
    [room.pendLight, 'intensity', 'pend'],
    [room.pendGlow.material, 'opacity', 'pend'],
    [room.lampSpot, 'intensity', 'lamp'],
    [room.lampCone.material.uniforms.uOpacity, 'value', 'lamp'],
    [room.lampGlow.material, 'opacity', 'lampGlow'],
    [room.tableLight, 'intensity', 'table'],
    ...room.shelfLights.map(light => [light, 'intensity', 'shelf']),
  ].map(([object, key, field]) => ({ object, key, field, value: 0 }));
  const colors = [
    [room.windowLight.color, 'windowColor'],
    [room.sun.color, 'sunColor'],
    [room.hemi.color, 'hemiSky'],
    [room.hemi.groundColor, 'hemiGround'],
  ].map(([color, field]) => ({ color, field, value: color.clone() }));
  const reflection = room.windowPane.uniforms.night;
  let reflectionBefore;

  function sampleState(now, reducedMotion) {
      if (mode === 'legacy' || mode === 'night') return null;
      if (mode !== sampledMode || reducedMotion !== sampledReducedMotion || now - sampledAt >= 1000) {
        sampled = sampleLighting(mode === 'auto' ? new Date() : null, { mode, reducedMotion });
        sampledMode = mode;
        sampledReducedMotion = reducedMotion;
        sampledAt = now;
      }
      return sampled;
  }

  return {
    sampleState,
    sample(now,reducedMotion) { return sampleState(now,reducedMotion)?.params ?? null; },
    apply(params) {
      for (const entry of scalars) {
        entry.value = entry.object[entry.key];
        entry.object[entry.key] = entry.value * (params[entry.field] / night[entry.field]);
      }
      for (const { color, field, value } of colors) {
        value.copy(color);
        const [r, g, b] = params[field];
        const [nr, ng, nb] = night[field];
        color.setRGB(value.r * (r / nr), value.g * (g / ng), value.b * (b / nb));
      }
      reflectionBefore = reflection.value;
      reflection.value = Math.min(1, Math.max(0, reflectionBefore + params.night - night.night));
    },
    restore() {
      for (const { object, key, value } of scalars) object[key] = value;
      for (const { color, value } of colors) color.copy(value);
      reflection.value = reflectionBefore;
    },
  };
}
