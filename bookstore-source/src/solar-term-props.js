import * as THREE from 'three';
import { TABLE, TABLE_NOTEBOOK } from './room-layout.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const matte = (color, roughness = .85) => new THREE.MeshStandardMaterial({ color, roughness });
const lathe = (profile) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 32);

function mesh(group, geometry, material, y = 0) {
  const item = new THREE.Mesh(geometry, material);
  item.position.y = y;
  item.castShadow = true;
  item.receiveShadow = true;
  group.add(item);
  return item;
}

function springBranch(materials) {
  const group = new THREE.Group();
  group.name = 'term-spring-branch';
  group.position.set(-4.00, .065, .34);
  mesh(group, lathe([[0,0],[.020,0],[.027,.019],[.026,.043],[.014,.067],[.013,.102],
    [.017,.105],[.017,.110],[.011,.110],[.009,.058],[0,.058]]), materials.cupStoneware);
  const bark = matte(0x594533);
  const flowering = [
    V(.006, .234, -.058), V(-.018, .282, .046),
    V(.001, .192, .081), V(.013, .315, -.012), V(-.007, .221, -.101),
  ];
  const petal = new THREE.InstancedMesh(new THREE.SphereGeometry(.006, 8, 6), matte(0xe3b63f, .76), flowering.length * 6);
  const center = new THREE.InstancedMesh(new THREE.SphereGeometry(.0043, 8, 6), matte(0xbb7625), flowering.length);
  const pose = new THREE.Object3D();
  for (const [i, tip] of flowering.entries()) {
    const twig = new THREE.QuadraticBezierCurve3(V(0,.095,0), V(-.019,.200,tip.z*.38), tip);
    mesh(group, new THREE.TubeGeometry(twig, 12, .0017, 5, false), bark);
    for (let j = 0; j < 6; j++) {
      const angle = i * .51 + j * Math.PI / 3;
      pose.position.set(tip.x + .001, tip.y + .007 * Math.cos(angle), tip.z + .007 * Math.sin(angle));
      pose.rotation.set(angle, i * .07, 0);
      pose.scale.set(.29, 1.17 - i * .075, .53);
      pose.updateMatrix();
      petal.setMatrixAt(i * 6 + j, pose.matrix);
    }
    pose.position.copy(tip);
    pose.position.x += .0033;
    pose.rotation.set(0, 0, 0);
    pose.scale.set(.5, 1, 1);
    pose.updateMatrix();
    center.setMatrixAt(i, pose.matrix);
  }
  group.add(petal, center);
  return group;
}

function autumnLeaf() {
  const group = new THREE.Group();
  group.name = 'term-autumn-leaf';
  const { x, z, yaw } = TABLE_NOTEBOOK;
  group.position.set(TABLE.x + x, TABLE.top, TABLE.z + z);
  group.rotation.y = yaw;
  // The leaf sits on the curved right-hand page, with its stem toward the fold.
  const bookmark = new THREE.Group();
  bookmark.position.set(.048, .0234, .027);
  bookmark.rotation.y = -.24;
  group.add(bookmark);
  const fan = new THREE.Shape();
  fan.moveTo(0, 0);
  fan.bezierCurveTo(-.008, .003, -.025, .016, -.030, .027);
  fan.bezierCurveTo(-.035, .041, -.020, .052, -.007, .049);
  fan.quadraticCurveTo(-.002, .048, 0, .039);
  fan.quadraticCurveTo(.004, .052, .016, .051);
  fan.bezierCurveTo(.032, .050, .034, .038, .028, .028);
  fan.quadraticCurveTo(.018, .012, 0, 0);
  const blade = new THREE.ShapeGeometry(fan, 10);
  blade.rotateX(-Math.PI / 2);
  const positions = blade.attributes.position;
  const colors = [];
  for (let i = 0; i < positions.count; i++) {
    const width = positions.getX(i);
    const tip = -positions.getZ(i) / .052;
    positions.setY(i, .0016 * tip + .0007 * Math.sin(width * 102) * tip);
    const color = new THREE.Color().setHSL(.10 + tip * .037, .60, .36 + tip * .17);
    colors.push(color.r, color.g, color.b);
  }
  blade.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  blade.computeVertexNormals();
  mesh(bookmark, blade, new THREE.MeshStandardMaterial({ vertexColors:true, side:THREE.DoubleSide, roughness:.9 }));
  const veins = matte(0xb48a39);
  for (const side of [-1, 1]) {
    for (const [x, tip] of [[.008, -.035], [.015, -.034], [.021, -.030]]) {
      const w = side * x;
      const curve = new THREE.QuadraticBezierCurve3(V(0,.0004,0),V(w*.38,.001,tip*.63),V(w,.002,tip));
      mesh(bookmark, new THREE.TubeGeometry(curve, 6, .00027, 4, false), veins);
    }
  }
  const stem = new THREE.QuadraticBezierCurve3(V(0,.0004,0), V(-.002,.0007,.011), V(-.009,-.002,.020));
  mesh(bookmark, new THREE.TubeGeometry(stem, 8, .00065, 5, false), veins);
  return group;
}

function winterBowl(materials, cupSteam) {
  const group = new THREE.Group();
  group.name = 'term-winter-bowl';
  group.position.set(TABLE.x + .37, TABLE.top, TABLE.z + .275);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(.17, .15), materials.contactSoft);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .0006;
  group.add(shadow);
  mesh(group, lathe([[0,0],[.026,0],[.030,.007],[.034,.011],[.049,.025],[.062,.046],
    [.065,.053],[.061,.055],[.057,.049],[.048,.031],[.029,.016],[0,.014]]), materials.cupStoneware);
  const broth = mesh(group, new THREE.CircleGeometry(.055, 32), matte(0x9b7650, .33), .047);
  broth.rotation.x = -Math.PI / 2;
  const rice = matte(0xdcd0b8, .48);
  const ball = new THREE.SphereGeometry(.014, 18, 13);
  for (const [i, [x, z]] of [[-.030,-.004],[-.012,-.026],[.018,-.025],[.031,.000],
    [.012,.025],[-.018,.023],[.002,-.001]].entries()) {
    const dumpling = mesh(group, ball, rice, .0476 + (i % 3) * .0014);
    dumpling.position.x = x;
    dumpling.position.z = z;
    dumpling.scale.set(.93 + (i % 3) * .047, .88 + (i % 2) * .07, 1);
  }
  const steam = cupSteam.clone(false);
  steam.name = 'term-winter-steam';
  steam.position.set(0, .059, 0);
  steam.scale.set(.88, .74, .88);
  group.add(steam);
  return { group, steam };
}

export function createSolarTermProps(root, materials, cupSteam) {
  const built = new Map();
  let active = null;
  let winterSteam;
  return {
    setTerm(term, reducedMotion) {
      if (term === active) return false;
      if (active) built.get(active).visible = false;
      active = term;
      if (!term) return true;
      if (!built.has(term)) {
        let group;
        if (term === 'winter-solstice') {
          ({ group, steam: winterSteam } = winterBowl(materials, cupSteam));
        } else if (term === 'beginning-of-autumn') {
          group = autumnLeaf();
        } else {
          group = springBranch(materials);
        }
        root.add(group);
        built.set(term, group);
      }
      built.get(term).visible = true;
      if (winterSteam) winterSteam.visible = !reducedMotion;
      return true;
    },
    setReducedMotion(value) {
      if (winterSteam) winterSteam.visible = !value;
    },
  };
}
