import { TIME_SLOTS } from './presets.mjs';

export const TIME_MODE_STORAGE_KEY = 'sanctuary-time-mode-v1';

export const VALID_TIME_MODES = Object.freeze(['legacy', 'auto', ...TIME_SLOTS]);

const VALID_MODE_SET = new Set(VALID_TIME_MODES);

/** Return true only when value is one of the accepted time-of-day mode strings. */
export function isValidTimeMode(value) {
  return typeof value === 'string' && VALID_MODE_SET.has(value);
}

/**
 * Read the persisted time-of-day mode from an injected Storage-compatible object.
 * Falls back to 'legacy' when missing, invalid, or when reading throws.
 */
export function readTimeMode(storage) {
  if (!storage || typeof storage.getItem !== 'function') return 'legacy';
  try {
    const value = storage.getItem(TIME_MODE_STORAGE_KEY);
    return isValidTimeMode(value) ? value : 'legacy';
  } catch {
    return 'legacy';
  }
}

/**
 * Persist a validated time-of-day mode into an injected Storage-compatible object.
 * Returns true on success and false on invalid mode or storage failure.
 */
export function writeTimeMode(storage, mode) {
  if (!isValidTimeMode(mode)) return false;
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    storage.setItem(TIME_MODE_STORAGE_KEY, mode);
    return true;
  } catch {
    return false;
  }
}
