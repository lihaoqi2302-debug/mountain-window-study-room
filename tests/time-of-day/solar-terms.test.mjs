import assert from 'node:assert/strict';
import test from 'node:test';
import { solarTermDecor } from '../../bookstore-source/src/solar-terms.mjs';

test('winter solstice uses UTC+8 midnight and is visible from the published day through the next two days', () => {
  assert.equal(solarTermDecor(new Date('2026-12-21T15:59:59.999Z')), null);
  assert.equal(solarTermDecor(new Date('2026-12-21T16:00:00Z')), 'winter-solstice');
  assert.equal(solarTermDecor(new Date('2026-12-24T15:59:59.999Z')), 'winter-solstice');
  assert.equal(solarTermDecor(new Date('2026-12-24T16:00:00Z')), null);
});

test('civil dates vary by year, including the early 2029 Beginning of Spring', () => {
  assert.equal(solarTermDecor(new Date('2028-02-03T03:00:00+08:00')), null);
  assert.equal(solarTermDecor(new Date('2028-02-04T03:00:00+08:00')), 'beginning-of-spring');
  assert.equal(solarTermDecor(new Date('2029-02-03T03:00:00+08:00')), 'beginning-of-spring');
  assert.equal(solarTermDecor(new Date('2029-12-21T03:00:00+08:00')), 'winter-solstice');
});

test('unsupported years and invalid dates keep the room undecorated', () => {
  assert.equal(solarTermDecor(new Date('2025-12-22T12:00:00+08:00')), null);
  assert.equal(solarTermDecor(new Date('2036-02-04T12:00:00+08:00')), null);
  assert.equal(solarTermDecor(new Date(NaN)), null);
});

test('Beginning of Autumn follows the year-specific UTC+8 date', () => {
  assert.equal(solarTermDecor(new Date('2027-08-07T15:59:59.999Z')), null);
  assert.equal(solarTermDecor(new Date('2027-08-07T16:00:00.000Z')), 'beginning-of-autumn');
  assert.equal(solarTermDecor(new Date('2027-08-10T15:59:59.999Z')), 'beginning-of-autumn');
  assert.equal(solarTermDecor(new Date('2027-08-10T16:00:00.000Z')), null);
  assert.equal(solarTermDecor(new Date('2028-08-07T12:00:00+08:00')), 'beginning-of-autumn');
});
