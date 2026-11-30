function findGlowSprites(root) {
  let pendGlow = null;
  let lampGlow = null;
  if (!root || !Array.isArray(root.children)) return { pendGlow, lampGlow };

  for (const child of root.children) {
    if (!child || !child.isSprite || !child.material || !child.position) continue;
    const { x, y, z } = child.position;
    // Pendant glow sits at (0, 2.86, -0.02); floor lamp glow sits near (-3.5, 1.62, -1.25).
    if (!pendGlow && Math.hypot(x, y - 2.86, z + 0.02) < 0.25) {
      pendGlow = child;
    } else if (!lampGlow && Math.hypot(x + 3.5, y - 1.62, z + 1.25) < 0.35) {
      lampGlow = child;
    }
  }
  return { pendGlow, lampGlow };
}

function findTableLight(root) {
  const sideLamp = root?.getObjectByName?.('side-reading-lamp');
  if (!sideLamp || !Array.isArray(sideLamp.children)) return null;
  return sideLamp.children.find((child) => child && child.isPointLight) ?? null;
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

/**
 * Create a reversible per-frame lighting binding for independent preview verification.
 * Maps all 16 time-of-day fields relative to the calibrated `night` baseline.
 */
export function createLightingBinding(debug, base) {
  const { room, scene, renderer } = debug;
  const nightUniform = room.windowPane.uniforms.night;
  const hearthGlowUniform = room.windowPane.uniforms.hearthGlow ?? null;
  const { pendGlow, lampGlow } = findGlowSprites(room.root);
  const pendant = room.root.getObjectByName('pendant-reading-pool');
  const tableLight = findTableLight(room.root);
  const coneOpacityUniform = room.lampCone?.material?.uniforms?.uOpacity ?? null;

  const scalars = [
    [room.windowLight, 'intensity', 'windowLight', false],
    [room.sun, 'intensity', 'sun', false],
    [room.hemi, 'intensity', 'hemi', false],
    [scene, 'environmentIntensity', 'ibl', false],
    [renderer, 'toneMappingExposure', 'exposure', false],
    [room.fireLight, 'intensity', 'fire', false],
  ];

  if (pendant) scalars.push([pendant, 'intensity', 'pend', false]);
  if (pendGlow?.material) scalars.push([pendGlow.material, 'opacity', 'pend', false]);
  if (room.lampSpot) scalars.push([room.lampSpot, 'intensity', 'lamp', false]);
  if (coneOpacityUniform) scalars.push([coneOpacityUniform, 'value', 'lamp', false]);
  if (lampGlow?.material) scalars.push([lampGlow.material, 'opacity', 'lampGlow', false]);
  if (tableLight) scalars.push([tableLight, 'intensity', 'table', false]);
  if (hearthGlowUniform) scalars.push([hearthGlowUniform, 'value', 'fire', true]);
  for (const light of room.shelfLights || []) {
    scalars.push([light, 'intensity', 'shelf', false]);
  }

  const colors = [
    [room.windowLight.color, 'windowColor'],
    [room.sun.color, 'sunColor'],
    [room.hemi.color, 'hemiSky'],
    [room.hemi.groundColor, 'hemiGround'],
  ];

  let saved = null;

  return {
    apply(params) {
      if (!params || typeof params !== 'object') {
        throw new RangeError('Invalid time-of-day lighting sample');
      }

      const ss = scalars.map(([obj, key, field, clampUnit]) => {
        const input = params[field];
        const denom = base[field];
        const old = obj[key];
        const factor = input / denom;
        const next = clampUnit ? clamp01(old * factor) : old * factor;
        return { obj, key, input, old, factor, next };
      });

      const cs = colors.map(([obj, field]) => {
        const input = params[field];
        const old = [obj.r, obj.g, obj.b];
        const value = Array.isArray(input)
          ? old.map((channel, i) => (channel * input[i]) / base[field][i])
          : [NaN, NaN, NaN];
        return { obj, old, input, value };
      });

      const nextNight = clamp01(nightUniform.value + (params.night - base.night));

      if (
        !Number.isFinite(params.night) ||
        !Number.isFinite(nextNight) ||
        ss.some((entry) => !Number.isFinite(entry.input) || !Number.isFinite(entry.factor) || !Number.isFinite(entry.next)) ||
        cs.some((entry) => !Array.isArray(entry.input) || entry.input.length !== 3 || !entry.input.every(Number.isFinite) || entry.value.some((v) => !Number.isFinite(v)))
      ) {
        throw new RangeError('Invalid time-of-day lighting sample');
      }

      saved = { ss, cs, oldNight: nightUniform.value };
      for (const entry of ss) entry.obj[entry.key] = entry.next;
      for (const entry of cs) entry.obj.setRGB(...entry.value);
      nightUniform.value = nextNight;
    },

    restore() {
      if (!saved) return;
      for (const entry of saved.ss) entry.obj[entry.key] = entry.old;
      for (const entry of saved.cs) entry.obj.setRGB(...entry.old);
      nightUniform.value = saved.oldNight;
      saved = null;
    },
  };
}
