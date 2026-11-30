import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { dirname, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const require = createRequire(new URL('../../bookstore-source/package.json', import.meta.url))
const { build } = require('esbuild')
const baseline = '6659e85a6be8cf499a98434f5513d2bbd0221896'
const source = `
  export { boucleNormal, leatherNormal, woolNormal } from './bookstore-source/src/textures.js'
  export { createHearthFlame } from './bookstore-source/src/hearth-flame.js'
`
const referenceFiles = [
  'bookstore-source/src/textures.js',
  'bookstore-source/src/shelf-books.js',
  'bookstore-source/src/hearth-flame.js',
]

async function loadTextures(revision) {
  const loaded = new Set()
  const plugins = revision ? [{
    name: 'git-texture-baseline',
    setup(builder) {
      builder.onLoad({ filter: /[\\/](?:textures|shelf-books|hearth-flame)\.js$/ }, ({ path }) => {
        const file = relative(root, path).split(sep).join('/')
        if (!referenceFiles.includes(file)) return
        const contents = execFileSync('git', ['show', `${revision}:${file}`], {
          cwd: root,
          encoding: 'utf8',
        })
        loaded.add(file)
        return { contents, resolveDir: dirname(path) }
      })
    },
  }] : []
  const { outputFiles } = await build({
    stdin: { contents: source, resolveDir: root },
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    plugins,
  })
  if (revision) assert.deepEqual(loaded, new Set(referenceFiles), 'Missing baseline source')
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`)
}

function canvasDocument() {
  return {
    createElement(tag) {
      assert.equal(tag, 'canvas')
      const canvas = {
        getContext(type) {
          assert.equal(type, '2d')
          return {
            createImageData(width, height) {
              return { data: new Uint8ClampedArray(width * height * 4) }
            },
            putImageData(image, x, y) {
              assert.deepEqual([x, y], [0, 0])
              canvas.rgba = image.data
            },
          }
        },
      }
      return canvas
    },
  }
}

function normalBytes(makeNormal, label) {
  const texture = makeNormal({ size: 512 })
  try {
    const { width, height, rgba } = texture.image
    assert.deepEqual([width, height], [512, 512], `${label} dimensions`)
    assert.ok(rgba instanceof Uint8ClampedArray, `${label} RGBA data`)
    return Buffer.from(rgba)
  } finally {
    texture.dispose()
  }
}

function flowBytes(createHearthFlame, label) {
  const flame = createHearthFlame('high')
  try {
    const { width, height, depth, data } = flame.material.uniforms.flow.value.image
    assert.deepEqual([width, height, depth], [32, 32, 32], `${label} dimensions`)
    assert.ok(data instanceof Uint8Array, `${label} flow data`)
    return Buffer.from(data)
  } finally {
    flame.geometry.dispose()
    flame.material.dispose()
  }
}

function compare(label, reference, candidate, expectedBytes) {
  assert.equal(reference.byteLength, expectedBytes, `${label} baseline byte length`)
  assert.equal(candidate.byteLength, expectedBytes, `${label} working tree byte length`)
  assert.ok(reference.equals(candidate), `${label} bytes differ from ${baseline.slice(0, 7)}`)
  return `${label} ${expectedBytes} bytes ${createHash('sha256').update(candidate).digest('hex')}`
}

globalThis.document = canvasDocument()
const [reference, candidate] = await Promise.all([loadTextures(baseline), loadTextures()])
const results = []
for (const name of ['boucleNormal', 'leatherNormal', 'woolNormal']) {
  results.push(compare(
    name,
    normalBytes(reference[name], `${name} baseline`),
    normalBytes(candidate[name], `${name} working tree`),
    512 * 512 * 4,
  ))
}
results.push(compare(
  'hearthFlow',
  flowBytes(reference.createHearthFlame, 'Hearth flow baseline'),
  flowBytes(candidate.createHearthFlame, 'Hearth flow working tree'),
  32 ** 3,
))
console.log(`Byte-identical to ${baseline.slice(0, 7)} (SHA-256)\n${results.join('\n')}`)
