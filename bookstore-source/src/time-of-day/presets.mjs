/**
 * Six-slot lighting schedule, field metadata, and linear-RGB presets for
 * Mountain Window Study Room's "time-of-day" system.
 */

export const TIME_SLOTS = Object.freeze([
  'dawn',
  'morning',
  'afternoon',
  'dusk',
  'night',
  'late',
]);

export const TIME_SCHEDULE = Object.freeze([
  Object.freeze({ slot: 'dawn', hour: 5 }),
  Object.freeze({ slot: 'morning', hour: 8 }),
  Object.freeze({ slot: 'afternoon', hour: 12 }),
  Object.freeze({ slot: 'dusk', hour: 17 }),
  Object.freeze({ slot: 'night', hour: 19 }),
  Object.freeze({ slot: 'late', hour: 23 }),
]);

export const TRANSITION_MS = 20 * 60_000;

export const COLOR_FIELDS = Object.freeze([
  'windowColor',
  'sunColor',
  'hemiSky',
  'hemiGround',
]);

export const SCALAR_FIELDS = Object.freeze([
  'windowLight',
  'sun',
  'hemi',
  'ibl',
  'night',
  'fire',
  'pend',
  'lamp',
  'lampGlow',
  'table',
  'shelf',
  'exposure',
]);

/** Convert an sRGB byte (0-255) to IEC 61966-2-1 linear channel radiance in [0, 1]. */
export function srgbByteToLinear(byte) {
  const srgb = byte / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

/**
 * Calibrated lighting presets per slot.
 * Note: `night` strictly preserves the existing room baseline so callers can
 * map relative intensities and color ratios without drifting from legacy night.
 */
const SOURCE_PRESETS = {
  dawn: {
    windowColor: 0x80a4d4,
    windowLight: 4.8,
    sunColor: 0xb8d0ee,
    sun: 0.28,
    hemiSky: 0x9bb4d4,
    hemiGround: 0x6a5446,
    hemi: 0.36,
    ibl: 0.27,
    night: 0.42,
    fire: 0.22,
    pend: 5.0,
    lamp: 1.0,
    lampGlow: 0.22,
    table: 0.08,
    shelf: 0.45,
    exposure: 1.02,
  },
  morning: {
    windowColor: 0xd8e5f2,
    windowLight: 8.2,
    sunColor: 0xfff5e4,
    sun: 1.12,
    hemiSky: 0xcbd8e6,
    hemiGround: 0x8a6a52,
    hemi: 0.66,
    ibl: 0.46,
    night: 0.04,
    fire: 0.12,
    pend: 0,
    lamp: 0,
    lampGlow: 0,
    table: 0,
    shelf: 0.25,
    exposure: 1.04,
  },
  afternoon: {
    windowColor: 0xf5cc8c,
    windowLight: 7.4,
    sunColor: 0xffca82,
    sun: 0.96,
    hemiSky: 0xdfc49c,
    hemiGround: 0x926242,
    hemi: 0.52,
    ibl: 0.38,
    night: 0.10,
    fire: 0.18,
    pend: 0,
    lamp: 0,
    lampGlow: 0,
    table: 0,
    shelf: 0.30,
    exposure: 1.04,
  },
  dusk: {
    windowColor: 0xe09266,
    windowLight: 5.4,
    sunColor: 0xff9b64,
    sun: 0.36,
    hemiSky: 0xa084aa,
    hemiGround: 0x785046,
    hemi: 0.32,
    ibl: 0.27,
    night: 0.46,
    fire: 0.72,
    pend: 10.5,
    lamp: 3.25,
    lampGlow: 0.68,
    table: 0.20,
    shelf: 0.90,
    exposure: 1.06,
  },
  night: {
    windowColor: 0x7197c4,
    windowLight: 5.6,
    sunColor: 0xabc6e8,
    sun: 0.049,
    hemiSky: 0x96accc,
    hemiGround: 0x765443,
    hemi: 0.25,
    ibl: 0.25,
    night: 0.71,
    fire: 1.0,
    pend: 14.4,
    lamp: 3.25,
    lampGlow: 0.68,
    table: 0.20,
    shelf: 1.0,
    exposure: 1.08,
  },
  late: {
    windowColor: 0x4b6894,
    windowLight: 1.8,
    sunColor: 0x899cc6,
    sun: 0.015,
    hemiSky: 0x627494,
    hemiGround: 0x45362e,
    hemi: 0.10,
    ibl: 0.12,
    night: 1.0,
    fire: 0.32,
    pend: 0,
    lamp: 1.9,
    lampGlow: 0.44,
    table: 0.10,
    shelf: 0.28,
    exposure: 0.94,
  },
};

function freezePreset(source) {
  const params = { ...source };
  for (const field of COLOR_FIELDS) {
    const hex = source[field];
    params[field] = Object.freeze([
      srgbByteToLinear((hex >> 16) & 255),
      srgbByteToLinear((hex >> 8) & 255),
      srgbByteToLinear(hex & 255),
    ]);
  }
  return Object.freeze(params);
}

export const TIME_PRESETS = Object.freeze(
  Object.fromEntries(TIME_SLOTS.map((slot) => [slot, freezePreset(SOURCE_PRESETS[slot])])),
);
