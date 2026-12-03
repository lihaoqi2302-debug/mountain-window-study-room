import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const WINDOW_GRID = { columns: 3, rows: 4 };

const box = (depth, height, width) => new THREE.BoxGeometry(depth, height, width);
const bead = (depth, height, width) => new RoundedBoxGeometry(depth, height, width, 1, .0027);

export function installWindowJoinery(scope, materials, opening, glassX) {
  const { z0, z1, y0, y1 } = opening;
  const { columns, rows } = WINDOW_GRID;
  const paneWidth = (z1 - z0) / columns;
  const paneHeight = (y1 - y0) / rows;
  const barWidth = .050;
  const trimWidth = .012;
  const barX = glassX + .010;
  const beadX = glassX + .014;
  for (let column = 1; column < columns; column++) {
    scope.put(materials.shelf, box(.050, y1 - y0, barWidth), {
      p: [barX, (y0 + y1) / 2, z0 + paneWidth * column],
    });
  }
  for (let column = 0; column < columns; column++) {
    const left = z0 + paneWidth * column + (column ? barWidth / 2 : 0);
    const right = z0 + paneWidth * (column + 1) - (column < columns - 1 ? barWidth / 2 : 0);
    for (let row = 0; row < rows; row++) {
      const lower = y0 + paneHeight * row + (row ? barWidth / 2 : 0);
      const upper = y0 + paneHeight * (row + 1) - (row < rows - 1 ? barWidth / 2 : 0);
      if (row) {
        // Rails stop against their stiles, keeping each interior face single-layer.
        const width = right - left;
        scope.put(materials.shelf, box(.050, barWidth, width), {
          p: [barX, y0 + paneHeight * row, (left + right) / 2],
        });
      }
      for (const y of [lower + trimWidth / 2, upper - trimWidth / 2]) {
        scope.put(materials.walnut, bead(.022, trimWidth, right - left), { p: [beadX, y, (left + right) / 2] });
      }
      for (const z of [left + trimWidth / 2, right - trimWidth / 2]) {
        scope.put(materials.walnut, bead(.022, upper - lower - 2 * trimWidth, trimWidth), { p: [beadX, (lower + upper) / 2, z] });
      }
    }
  }
}

function hangingPoint(u, v, width, height, flip) {
  const phase = u * 6.8 * Math.PI + (flip ? 1.2 : 0)
    + .65 * Math.sin(u * 6.2 + .4) + .39 * Math.sin(v * 3.8 + u * 5.1);
  const hem = (1 - v) ** 22;
  const gathered = 1 - .73 * THREE.MathUtils.smoothstep(v, .91, 1);
  const fold = (.058 + .024 * Math.sin(u * 5.4 + v * 2.8)) * Math.sin(phase)
    + .021 * Math.sin(phase * 1.72 + .6) + .026 * Math.sin(v * Math.PI);
  return {
    point: new THREE.Vector3(
      (u - .5) * width * (1 + .16 * (1 - v) + .052 * hem) + Math.sin(v * 5 + u) * .022,
      (v - .5) * height + hem * (.007 + .024 * Math.sin(phase) ** 2),
      fold * gathered + hem * (.049 + .024 * Math.cos(phase)),
    ),
    phase,
  };
}

function fabricSeam(scope, material, positions, route, transform) {
  const points = route.map((index) => {
    const point = new THREE.Vector3().fromBufferAttribute(positions, index);
    point.z += .0024;
    return point;
  });
  const curve = new THREE.CatmullRomCurve3(points);
  scope.put(material, new THREE.TubeGeometry(curve, points.length * 2, .0014, 5, false), transform);
}

function curtainPanel(scope, materials, thread, rodX, rodY, z, width, flip) {
  const height = rodY - .042;
  const columns = 56, rows = 54;
  const stride = columns + 1;
  const plane = new THREE.PlaneGeometry(width, height, columns, rows);
  const pos = plane.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const sample = (u, v) => hangingPoint(u, v, width, height, flip);
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / width + .5;
    const v = pos.getY(i) / height + .5;
    const { point, phase } = sample(u, v);
    pos.setXYZ(i, point.x, point.y, point.z);
    const edge = Math.exp(-(flip ? 1 - u : u) * 17);
    const shade = .92 + .08 * Math.sin(phase);
    colors.set([shade - .085 * edge, shade - .031 * edge, shade + .11 * edge], i * 3);
  }
  plane.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  plane.computeVertexNormals();
  const pose = { p: [rodX, height / 2, z], r: [0, Math.PI / 2, 0] };
  scope.put(materials.curtain, plane, pose);
  const leadingEdge = flip ? columns - 1 : 1;
  fabricSeam(scope, thread, pos, Array.from({ length: rows + 1 }, (_, row) => row * stride + leadingEdge), pose);
  fabricSeam(scope, thread, pos, Array.from({ length: stride }, (_, column) => (rows - 1) * stride + column), pose);

  const ring = new THREE.TorusGeometry(.0235, .0031, 6, 20);
  for (let i = 0; i < 6; i++) {
    const { point } = sample((i + .35) / 5.7, 1);
    const ringZ = z - point.x;
    scope.put(materials.brassDark, ring.clone(), { p: [rodX, rodY, ringZ] });
    const hook = new THREE.CatmullRomCurve3([
      new THREE.Vector3(rodX + point.z, height - .009, ringZ),
      new THREE.Vector3(rodX + point.z * .68, rodY - .034, ringZ),
      new THREE.Vector3(rodX, rodY - .023, ringZ),
    ]);
    scope.put(thread, new THREE.TubeGeometry(hook, 7, .0035, 5, false));
  }
  ring.dispose();
}

export function installWindowCurtains(scope, materials, center) {
  const rodX = -4.02;
  const rodY = 3.42;
  const rodLength = 2.74;
  scope.put(materials.brass, new THREE.CylinderGeometry(.018, .018, rodLength, 12),
    { p: [rodX, rodY, center], r: [Math.PI / 2, 0, 0] });
  for (const sign of [-1, 1]) {
    scope.put(materials.brass, new THREE.SphereGeometry(.033, 12, 9), { p: [rodX, rodY, center + sign * 1.375] });
    const z = center + sign * 1.34;
    scope.put(materials.brassDark, new RoundedBoxGeometry(.019, .084, .053, 1, .006),
      { p: [-4.101, rodY + .014, z] });
    const brace = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.093, rodY + .008, z),
      new THREE.Vector3(-4.057, rodY - .010, z),
      new THREE.Vector3(rodX, rodY - .013, z),
    ]);
    scope.put(materials.brassDark, new THREE.TubeGeometry(brace, 10, .008, 7, false));
    for (const height of [.041, -.018]) {
      scope.put(materials.brass, new THREE.CylinderGeometry(.0044, .0044, .0035, 10),
        { p: [-4.090, rodY + height, z], r: [0, 0, Math.PI / 2] });
    }
  }

  const thread = materials.curtain.clone();
  thread.color.multiplyScalar(.58);
  thread.vertexColors = false;
  thread.bumpMap = null;
  thread.map = null;
  curtainPanel(scope, materials, thread, rodX, rodY, center - 1.06, .62, false);
  curtainPanel(scope, materials, thread, rodX, rodY, center + 1.04, .66, true);
}
