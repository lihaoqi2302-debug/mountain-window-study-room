import assert from 'node:assert/strict';
import test from 'node:test';
import { createShelfMemory, SHELF_MEMORY_KEY } from '../../bookstore-source/src/shelf-memory.mjs';

function volume(index) {
  return {
    userData: { interaction: `shelf-volume-${index}` },
    offset: 0,
    translateZ(distance) { this.offset += distance; },
  };
}

test('returned books move slightly out without changing untouched books, and reload restores the same offset', () => {
  const data = new Map();
  const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  const books = [volume(0), volume(1)];
  const memory = createShelfMemory(books, storage);
  for (let count = 0; count < 12; count++) memory.returned(books[1]);
  assert.equal(books[0].offset, 0);
  assert(Math.abs(books[1].offset - .012) < 1e-8);
  assert.deepEqual(JSON.parse(data.get(SHELF_MEMORY_KEY)), { 'shelf-volume-1': 4 });
  const restored = volume(1);
  createShelfMemory([restored], storage);
  assert.equal(restored.offset, .012);
});

test('bad, unknown and unsupported saved entries leave new books at their default positions', () => {
  const [a, b] = [volume(0), volume(1)];
  const storage = {
    getItem: () => '{"shelf-volume-0":-4,"shelf-volume-1":"4","__proto__":4}',
    setItem: () => { throw Error('quota'); },
  };
  const memory = createShelfMemory([a, b], storage);
  assert.equal(a.offset, 0);
  assert.equal(b.offset, 0);
  const outsider = volume(1);
  memory.returned(outsider);
  assert.equal(outsider.offset, 0);
  memory.returned(a);
  assert.equal(a.offset, .003);
  createShelfMemory([b], { getItem: () => { throw Error('blocked'); } });
  assert.equal(b.offset, 0);
});
