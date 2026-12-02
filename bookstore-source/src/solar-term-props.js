import * as THREE from 'three';
import { TABLE } from './room-layout.js';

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
