import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readPdfOutline } from '../../bookstore-source/src/pdf-outline.mjs'

test('normalizes named and explicit destinations, retaining child depth', async () => {
  const ref = { num: 5, gen: 0 }
  const doc = {
    numPages: 10,
    async getOutline() {
      return [
        { title: '  Chapter 1  ', dest: 'chapter', items: [
          { title: 'Section 1.1', dest: [ref, { name: 'Fit' }] },
          { title: 'External link', url: 'https://example.com' },
          { title: 'Broken target', dest: 'missing' },
          { title: 'Out of range', dest: [10] },
        ] },
        { title: '  ', dest: [1], items: [{ title: 'Child of untitled item', dest: [6] }] },
        { title: 'Appendix', dest: [8] },
      ]
    },
    async getDestination(name) {
      if (name === 'chapter') return [0, { name: 'Fit' }]
      throw new Error('Unknown named destination')
    },
    async getPageIndex(value) {
      assert.equal(value, ref)
      return 3
    },
  }
  assert.deepEqual(await readPdfOutline(doc), [
    { title: 'Chapter 1', page: 0, depth: 0 },
    { title: 'Section 1.1', page: 3, depth: 1 },
    { title: 'Child of untitled item', page: 6, depth: 1 },
    { title: 'Appendix', page: 8, depth: 0 },
  ])
})

test('an absent or invalid PDF outline falls back to the page list', async () => {
  assert.deepEqual(await readPdfOutline({ getOutline: async () => null }), [])
  assert.deepEqual(await readPdfOutline({ getOutline: async () => { throw new Error('Unreadable outline') } }), [])
})
