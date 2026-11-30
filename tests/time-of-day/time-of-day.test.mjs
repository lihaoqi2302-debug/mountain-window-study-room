import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  TIME_MODE_STORAGE_KEY,
  TIME_SLOTS,
  readTimeMode,
  sampleLighting,
  writeTimeMode,
} from '../../bookstore-source/src/time-of-day/index.mjs';

const WINDOWS = [
  [5, 'dawn', 'late'],
  [8, 'morning', 'dawn'],
  [12, 'afternoon', 'morning'],
  [17, 'dusk', 'afternoon'],
  [19, 'night', 'dusk'],
  [23, 'late', 'night'],
];

const EXPECTED_FIELDS = [
  'exposure',
  'fire',
  'hemi',
  'hemiGround',
  'hemiSky',
  'ibl',
  'lamp',
  'lampGlow',
  'night',
  'pend',
  'shelf',
  'sun',
  'sunColor',
  'table',
  'windowColor',
  'windowLight',
];

const COLOR_FIELDS = ['windowColor', 'sunColor', 'hemiSky', 'hemiGround'];
const LEGACY_RESULT = { slot: 'legacy', from: 'legacy', progress: 1, params: null };

const local = (hour, minute = 0, second = 0, ms = 0) =>
  new Date(2026, 0, 15, hour, minute, second, ms);
const auto = (date, reducedMotion = false) =>
  sampleLighting(date, { mode: 'auto', reducedMotion });
const fixed = (mode) => sampleLighting(undefined, { mode });
const near = (actual, expected, epsilon = 1e-12) =>
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);

function assertBlend(actual, from, to, t) {
  assert.deepEqual(Object.keys(actual).sort(), Object.keys(to).sort());
  const expected = (a, b) => a + (b - a) * t;
  for (const field of Object.keys(actual)) {
    if (Array.isArray(to[field])) {
      assert.equal(actual[field].length, 3, field);
      to[field].forEach((value, i) => near(actual[field][i], expected(from[field][i], value)));
    } else {
      near(actual[field], expected(from[field], to[field]));
    }
  }
}

test('TIME_SLOTS is frozen in canonical chronological order', () => {
  assert.deepEqual(TIME_SLOTS, ['dawn', 'morning', 'afternoon', 'dusk', 'night', 'late']);
  assert.ok(Object.isFrozen(TIME_SLOTS));
  assert.throws(() => {
    TIME_SLOTS.push('extra');
  }, TypeError);
});

for (const [hour, slot, previous] of WINDOWS) {
  test(`${hour}:00 ${previous} -> ${slot}: precise boundary and 20-minute smoothstep`, () => {
    const before = fixed(previous);
    const after = fixed(slot);
    assert.deepEqual(auto(local(hour, 0, 0, -1)), before);
    assert.deepEqual(auto(local(hour)), { slot, from: previous, progress: 0, params: before.params });

    const justAfter = auto(local(hour, 0, 0, 1));
    assert.equal(justAfter.slot, slot);
    assert.equal(justAfter.from, previous);
    assert.ok(justAfter.progress > 0 && justAfter.progress < 1e-6);

    for (const [minute, expected] of [
      [5, 0.15625],
      [10, 0.5],
      [15, 0.84375],
    ]) {
      const sample = auto(local(hour, minute));
      assert.equal(sample.slot, slot);
      assert.equal(sample.from, previous);
      assert.equal(sample.progress, expected);
      assertBlend(sample.params, before.params, after.params, expected);
    }

    const almost = auto(local(hour, 19, 59, 999));
    assert.equal(almost.from, previous);
    assert.ok(almost.progress > 0.999999 && almost.progress < 1);
    assertBlend(almost.params, before.params, after.params, almost.progress);

    assert.deepEqual(auto(local(hour, 20)), after);
    assert.deepEqual(auto(local(hour, 20, 0, 1)), after);
    assert.deepEqual(auto(local(hour, 59)), after);
  });

  test(`${slot}: fixed ignores wall time and reducedMotion; auto+reducedMotion snaps immediately`, () => {
    const after = fixed(slot);
    assert.equal(after.slot, slot);
    assert.equal(after.from, slot);
    assert.equal(after.progress, 1);

    for (const date of [local(0), local(hour, 10), new Date(NaN), 'invalid']) {
      assert.deepEqual(sampleLighting(date, { mode: slot }), after);
      assert.deepEqual(sampleLighting(date, { mode: slot, reducedMotion: true }), after);
    }

    assert.deepEqual(auto(local(hour, 0, 0, -1), true), fixed(previous));
    for (const minute of [0, 5, 10, 19, 20]) {
      assert.deepEqual(auto(local(hour, minute), true), after);
    }
  });
}

test('23:20 across midnight to 04:59:59.999 holds late night', () => {
  for (const date of [
    local(23, 20),
    local(23, 59, 59, 999),
    local(24),
    local(24, 0, 0, 1),
    local(27, 30),
    local(28, 59, 59, 999),
  ]) {
    assert.deepEqual(auto(date), fixed('late'));
    assert.deepEqual(auto(date, true), fixed('late'));
  }
});

test('legacy, missing, and unrecognized modes return legacy with null params', () => {
  for (const options of [
    undefined,
    null,
    'auto',
    0,
    {},
    { mode: 'legacy' },
    { mode: 'legacy', reducedMotion: true },
    { reducedMotion: true },
    ...[
      'Night',
      'dawn ',
      'original',
      'constructor',
      '__proto__',
      'toString',
      '',
      0,
      null,
      Symbol('auto'),
      ['dawn'],
    ].map((mode) => ({ mode })),
  ]) {
    const sample = sampleLighting(local(5, 10), options);
    assert.deepEqual(sample, LEGACY_RESULT);
    assert.equal(sample.params, null);
  }
});

test('auto mode rejects invalid dates without coercion and supports cross-realm Dates', () => {
  const impostor = { getTime: () => assert.fail('must not call user methods') };
  const invalid = [
    undefined,
    null,
    false,
    0,
    NaN,
    Infinity,
    '2026-01-15T08:10:00',
    {},
    impostor,
    Object.create(Date.prototype),
    new Date(NaN),
    new Proxy(local(8), {}),
  ];
  for (const date of invalid) {
    assert.deepEqual(auto(date), LEGACY_RESULT);
    assert.deepEqual(auto(date, true), LEGACY_RESULT);
  }

  const timestamp = local(8, 10).getTime();
  const otherRealmDate = runInNewContext(`new Date(${timestamp})`);
  assert.deepEqual(auto(otherRealmDate), auto(local(8, 10)));

  const date = local(8, 10);
  date.getHours = () => assert.fail('must use built-in local clock accessor');
  assert.equal(auto(date).slot, 'morning');
  assert.equal(date.getTime(), timestamp);
});

test('DST spring-forward and fall-back follow local wall-clock time', () => {
  const priorZone = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    for (const stamp of [
      '2026-03-08T01:59:59.999-05:00',
      '2026-03-08T03:00:00-04:00',
      '2026-11-01T01:30:00-04:00',
      '2026-11-01T01:30:00-05:00',
    ]) {
      assert.deepEqual(auto(new Date(stamp)), fixed('late'));
    }
    for (const [date, offset] of [
      ['2026-03-08', '-04:00'],
      ['2026-11-01', '-05:00'],
    ]) {
      const at = (time) => auto(new Date(`${date}T${time}${offset}`));
      assert.equal(at('04:59:59.999').slot, 'late');
      assert.deepEqual(at('05:00:00'), {
        slot: 'dawn',
        from: 'late',
        progress: 0,
        params: fixed('late').params,
      });
      assert.equal(at('05:10:00').progress, 0.5);
      assert.deepEqual(at('05:20:00'), fixed('dawn'));
    }
  } finally {
    if (priorZone === undefined) delete process.env.TZ;
    else process.env.TZ = priorZone;
  }
});

test('all six presets satisfy schema, linear RGB range, and night baseline calibration', () => {
  for (const slot of TIME_SLOTS) {
    const { params } = fixed(slot);
    assert.deepEqual(Object.keys(params).sort(), EXPECTED_FIELDS);
    for (const field of COLOR_FIELDS) {
      assert.equal(params[field].length, 3, `${slot}.${field}`);
      assert.ok(Object.isFrozen(params[field]), `${slot}.${field} frozen`);
      for (const ch of params[field]) {
        assert.ok(Number.isFinite(ch) && ch >= 0 && ch <= 1, `${slot}.${field} out of range: ${ch}`);
      }
    }
    for (const field of EXPECTED_FIELDS) {
      if (COLOR_FIELDS.includes(field)) continue;
      assert.ok(Number.isFinite(params[field]), `${slot}.${field} must be finite`);
      assert.ok(params[field] >= 0, `${slot}.${field} must be non-negative`);
    }
    assert.ok(params.night >= 0 && params.night <= 1, `${slot}.night in [0,1]`);
    assert.ok(params.exposure > 0, `${slot}.exposure > 0`);
  }

  // Night baseline preserves exact scene reference values and positive mapping divisors.
  const night = fixed('night').params;
  const expectedNight = {
    windowColor: [0.1651321945016676, 0.30946892281750854, 0.5520114015120001],
    windowLight: 5.6,
    sunColor: [0.4072402119017367, 0.5647115057049292, 0.8069522576692516],
    sun: 0.049,
    hemiSky: [0.3049873140698863, 0.41254261348390375, 0.6038273388553378],
    hemiGround: [0.18116424424986022, 0.08865558628577294, 0.05612849004960009],
    hemi: 0.25,
    ibl: 0.25,
    night: 0.71,
    fire: 1,
    pend: 14.4,
    lamp: 3.25,
    lampGlow: 0.68,
    table: 0.2,
    shelf: 1,
    exposure: 1.08,
  };
  assertBlend(night, expectedNight, expectedNight, 1);

  // Midpoint color interpolation blends linear radiance rather than sRGB bytes.
  const dawn = fixed('dawn').params;
  const morning = fixed('morning').params;
  near(auto(local(8, 10)).params.windowColor[0], (dawn.windowColor[0] + morning.windowColor[0]) / 2);
});

test('results are deterministic and deeply frozen against caller mutation', () => {
  for (const date of [local(5), local(5, 10), local(5, 20)]) {
    const result = auto(date);
    assert.throws(() => {
      result.params.exposure = 99;
    }, TypeError);
    assert.throws(() => {
      result.params.windowColor[0] = 99;
    }, TypeError);
    assert.deepEqual(auto(date), result);
  }
});

test('readTimeMode and writeTimeMode validate modes and tolerate storage failures', () => {
  assert.equal(TIME_MODE_STORAGE_KEY, 'sanctuary-time-mode-v1');

  const store = new Map();
  const memoryStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => {
      store.set(key, String(value));
    },
  };

  // Missing entry defaults to legacy.
  assert.equal(readTimeMode(memoryStorage), 'legacy');

  // Valid round-trips.
  for (const mode of ['legacy', 'auto', ...TIME_SLOTS]) {
    assert.equal(writeTimeMode(memoryStorage, mode), true);
    assert.equal(store.get(TIME_MODE_STORAGE_KEY), mode);
    assert.equal(readTimeMode(memoryStorage), mode);
  }

  // Corrupt values in storage fall back to legacy.
  for (const bad of ['', 'Night', 'dawn ', 'constructor', '__proto__', 'invalid', undefined, null, 123]) {
    store.set(TIME_MODE_STORAGE_KEY, bad);
    assert.equal(readTimeMode(memoryStorage), 'legacy');
  }

  // Invalid modes rejected without mutating storage.
  store.set(TIME_MODE_STORAGE_KEY, 'dusk');
  for (const bad of ['', 'Night', 'dawn ', 'constructor', '__proto__', null, undefined, 42, ['auto']]) {
    assert.equal(writeTimeMode(memoryStorage, bad), false);
    assert.equal(readTimeMode(memoryStorage), 'dusk');
  }

  // Missing or throwing storage objects never throw.
  for (const broken of [undefined, null, {}, { getItem: null, setItem: null }]) {
    assert.equal(readTimeMode(broken), 'legacy');
    assert.equal(writeTimeMode(broken, 'auto'), false);
  }
  const throwingStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  assert.equal(readTimeMode(throwingStorage), 'legacy');
  assert.equal(writeTimeMode(throwingStorage, 'auto'), false);
});

test('storage helpers never touch global localStorage implicitly', () => {
  const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      assert.fail('must use injected storage, not global localStorage');
    },
  });
  try {
    const map = new Map();
    const storage = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
    };
    assert.equal(readTimeMode(storage), 'legacy');
    assert.equal(writeTimeMode(storage, 'dawn'), true);
    assert.equal(readTimeMode(storage), 'dawn');
  } finally {
    if (prevDescriptor) Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
    else delete globalThis.localStorage;
  }
});
