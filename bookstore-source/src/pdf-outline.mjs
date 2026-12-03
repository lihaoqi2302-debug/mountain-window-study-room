async function pageForDestination(doc, destination) {
  const explicit = typeof destination === 'string' ? await doc.getDestination(destination) : destination;
  if (!Array.isArray(explicit)) return -1;
  const target = explicit[0];
  return target && typeof target === 'object' ? doc.getPageIndex(target) : target;
}

export async function readPdfOutline(doc) {
  const outline = await doc.getOutline().catch(() => null);
  const chapters = [];
  if (!Array.isArray(outline)) return chapters;

  const stack = [{ items: outline.values(), depth: 0 }];
  while (stack.length) {
    const { items, depth } = stack.at(-1);
    const { value: item, done } = items.next();
    if (done) {
      stack.pop();
      continue;
    }
    if (item.items?.length) stack.push({ items: item.items.values(), depth: depth + 1 });
    const title = item.title?.trim();
    if (!title || !item.dest) continue;
    const page = await pageForDestination(doc, item.dest).catch(() => -1);
    if (Number.isInteger(page) && page >= 0 && page < doc.numPages) chapters.push({ title, page, depth });
  }
  return chapters;
}
