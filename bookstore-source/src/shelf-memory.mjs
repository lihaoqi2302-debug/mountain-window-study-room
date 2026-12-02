export const SHELF_MEMORY_KEY = 'sanctuary-shelf-handling-v1';
const step = .003;
const limit = 4;

export function createShelfMemory(volumes, storage) {
  const counts = Object.create(null);
  let saved;
  try { saved = JSON.parse(storage?.getItem(SHELF_MEMORY_KEY) ?? 'null'); } catch {}
  for (const volume of volumes) {
    const id = volume.userData.interaction;
    const count = saved && Object.hasOwn(saved, id) ? saved[id] : 0;
    if (!Number.isInteger(count) || count <= 0 || count > limit) continue;
    counts[id] = count;
    volume.translateZ(count * step);
  }
  return {
    returned(volume) {
      if (!volumes.includes(volume)) return;
      const id = volume.userData.interaction;
      const count = counts[id] ?? 0;
      if (count >= limit) return;
      counts[id] = count + 1;
      volume.translateZ(step);
      try { storage?.setItem(SHELF_MEMORY_KEY, JSON.stringify(counts)); } catch {}
    },
  };
}
