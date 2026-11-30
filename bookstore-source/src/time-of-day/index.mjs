import {
  COLOR_FIELDS,
  SCALAR_FIELDS,
  TIME_PRESETS,
  TIME_SCHEDULE,
  TIME_SLOTS,
  TRANSITION_MS,
} from './presets.mjs';
import { TIME_MODE_STORAGE_KEY, readTimeMode, writeTimeMode } from './storage.mjs';

export { TIME_SLOTS, TIME_MODE_STORAGE_KEY, readTimeMode, writeTimeMode };

const MS_PER_HOUR = 3_600_000;
const MS_PER_MINUTE = 60_000;
const MS_PER_SECOND = 1_000;

const LEGACY_SAMPLE = Object.freeze({
  slot: 'legacy',
  from: 'legacy',
  progress: 1,
  params: null,
});

const SETTLED_SAMPLES = Object.freeze(
  Object.fromEntries(
    TIME_SLOTS.map((slot) => [
      slot,
      Object.freeze({ slot, from: slot, progress: 1, params: TIME_PRESETS[slot] }),
    ]),
  ),
);

const lerp = (a, b, t) => a + (b - a) * t;

function blendParams(fromParams, toParams, t) {
  const out = {};
  for (const field of COLOR_FIELDS) {
    const fromColor = fromParams[field];
    const toColor = toParams[field];
    out[field] = Object.freeze([
      lerp(fromColor[0], toColor[0], t),
      lerp(fromColor[1], toColor[1], t),
      lerp(fromColor[2], toColor[2], t),
    ]);
  }
  for (const field of SCALAR_FIELDS) {
    out[field] = lerp(fromParams[field], toParams[field], t);
  }
  return Object.freeze(out);
}

function localWallTimeMs(date) {
  // Built-in Date prototype accessors accept genuine Dates across realms without
  // coercing arbitrary objects or invoking user-overridden getters.
  try {
    if (!Number.isFinite(Date.prototype.getTime.call(date))) return NaN;
    return (
      Date.prototype.getHours.call(date) * MS_PER_HOUR +
      Date.prototype.getMinutes.call(date) * MS_PER_MINUTE +
      Date.prototype.getSeconds.call(date) * MS_PER_SECOND +
      Date.prototype.getMilliseconds.call(date)
    );
  } catch {
    return NaN;
  }
}

/**
 * Sample lighting state for a given local Date and mode.
 * Returns { slot, from, progress, params } with zero implicit clock, DOM, or WebGL dependencies.
 */
export function sampleLighting(date, options) {
  const mode = options?.mode;
  if (typeof mode !== 'string' || mode === 'legacy') {
    return LEGACY_SAMPLE;
  }

  if (Object.hasOwn(SETTLED_SAMPLES, mode)) {
    return SETTLED_SAMPLES[mode];
  }

  if (mode !== 'auto') {
    return LEGACY_SAMPLE;
  }

  const now = localWallTimeMs(date);
  if (!Number.isFinite(now)) {
    return LEGACY_SAMPLE;
  }

  const index = TIME_SCHEDULE.findLastIndex(({ hour }) => now >= hour * MS_PER_HOUR);
  if (index < 0) {
    return SETTLED_SAMPLES[TIME_SCHEDULE[TIME_SCHEDULE.length - 1].slot];
  }

  const { slot, hour } = TIME_SCHEDULE[index];
  const elapsed = now - hour * MS_PER_HOUR;
  if (options?.reducedMotion === true || elapsed >= TRANSITION_MS) {
    return SETTLED_SAMPLES[slot];
  }

  const from = TIME_SCHEDULE[(index + TIME_SCHEDULE.length - 1) % TIME_SCHEDULE.length].slot;
  const t = elapsed / TRANSITION_MS;
  const progress = t * t * (3 - 2 * t);
  return Object.freeze({
    slot,
    from,
    progress,
    params: progress === 0 ? TIME_PRESETS[from] : blendParams(TIME_PRESETS[from], TIME_PRESETS[slot], progress),
  });
}
