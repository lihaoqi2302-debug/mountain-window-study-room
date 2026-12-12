import assert from 'node:assert/strict'
import test from 'node:test'
import { placeOnTerrace, slideOnTerrace, terraceRegion, snowDuskMix } from '../../bookstore-source/src/terrace-layout.mjs'

test('walks through the actual doorway in both directions and rounds the stool', () => {
  const path = [[-1.12, -1.45], [-1.12, -2.11], [-.73, -2.11], [-.73, -3.18], [-1.03, -3.18]]
  for (const points of [path, [...path].reverse()]) {
    let [x,z] = points[0]
    let pose = {x,z}
    for (const [targetX,targetZ] of points.slice(1)) {
      const dx = targetX - pose.x, dz = targetZ - pose.z
      const steps = Math.ceil(Math.hypot(dx,dz) / .02)
      for(let i=0;i<steps;i++) pose = slideOnTerrace(pose,dx/steps,dz/steps)
      assert.ok(Math.hypot(pose.x-targetX,pose.z-targetZ) < 1e-8)
    }
    assert.notEqual(terraceRegion(points[0][1]), terraceRegion(pose.z))
  }
  assert.deepEqual(slideOnTerrace({x:1.1,z:-1.53},0,-.2), {x:1.1,z:-1.53})
  assert.deepEqual(placeOnTerrace(-1.03,-3.18), {x:-1.03,z:-3.18})
})

test('dusk applies by physical standing position, including blending both directions', () => {
  const dusk = {slot:'dusk',from:'afternoon',progress:1,params:{}}
  assert.equal(snowDuskMix(dusk,-3.18), .44)
  assert.equal(snowDuskMix(dusk,-1.70), 0)
  assert.equal(snowDuskMix({...dusk,progress:.5},-3.18),.22)
  assert.equal(snowDuskMix({slot:'night',from:'dusk',progress:.5,params:{}},-3.18),.22)
})
