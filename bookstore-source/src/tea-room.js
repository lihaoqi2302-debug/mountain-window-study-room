// The room uses the bookshop's renderer and Three.js instance, loaded only on entry.
export function buildTeaRoom({ THREE, RoundedBoxGeometry, mergeGeometries, textures, environment, panorama, low }) {
  const scene = new THREE.Scene();
  scene.name = 'mountain-window-tea-room';
  scene.background = new THREE.Color('#243749');
  scene.environment = environment;
  scene.environmentIntensity = .64;
  const { canvasTexture, mulberry32, woodTexture, woodBump, plasterTexture, fabricBump } = textures;
  const random = mulberry32(736);
  const size = low ? 512 : 1024;

  function timber({ base, vertical = false, seed, boards = 1 }) {
    return canvasTexture(size, size, (ctx, w, h) => {
      const rng = mulberry32(seed);
      if (vertical) { ctx.translate(w, 0); ctx.rotate(Math.PI / 2); }
      const knots = Array.from({ length: boards === 1 ? 3 : 7 }, () => [rng() * w, rng() * h, .03 + rng() * .05]);
      ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
      for (let i = 1; i < boards; i++) {
        const y = h * i / boards;
        ctx.fillStyle = rng() > .55 ? '#d6a97b20' : '#271a1026';
        ctx.fillRect(0, y, w, h / boards);
        ctx.fillStyle = '#2b1a1157';
        ctx.fillRect(0, y, w, 1);
      }
      for (let y = -12; y < h + 12; y += .55 + rng() * 2.8) {
        const drift = (10 + rng() * 24) * w / 1024, start = rng() * w * .38, end = w - rng() * w * .33;
        const phase = rng() * .8, pale = rng() > .53;
        ctx.beginPath();
        if (rng() > .28) { ctx.strokeStyle = pale ? '#f1c89a22' : '#28150638'; ctx.lineWidth = .6 + rng() * 1.7; }
        else { ctx.strokeStyle = pale ? '#d58c602b' : '#130b063b'; ctx.lineWidth = .45 + rng() * .70; }
        for (let x = start; x < end; x += 5) {
          const along = x / w, across = y / h;
          let grain = y + Math.sin(along * 5.3 + across * 10 + phase) * drift +
            Math.cos(along * 9 - across * 15) * Math.sin(along * Math.PI) * w * .034 +
            Math.sin(along * 31 + across * 20) * 1.6;
          for (const [kx, ky, width] of knots) {
            const distance = y - ky;
            const strength = Math.exp(-(((x - kx) / (w * width)) ** 2 + (distance / (h * width * .31)) ** 2));
            grain += Math.sign(distance) * strength * h * width * .32;
          }
          if (x === start) ctx.moveTo(x, grain); else ctx.lineTo(x, grain);
        }
        ctx.stroke();
      }
      for (const [x,y,r] of knots) {
        const stain = ctx.createRadialGradient(x,y,0,x,y,w*r);
        stain.addColorStop(0,'#36211174');stain.addColorStop(.5,'#42291626');stain.addColorStop(1,'#42291600');
        ctx.fillStyle = stain;ctx.save();ctx.translate(x,y);ctx.scale(1,.22);ctx.translate(-x,-y);
        ctx.fillRect(x-w*r,y-w*r,w*r*2,w*r*2);ctx.restore();
      }
      for (let i = 0; i < w * 7; i++) {
        ctx.fillStyle = rng() > .44 ? '#22140a25' : '#fcce952a';
        ctx.fillRect(rng() * w, rng() * h, .9 + rng() * 5, .55);
      }
    });
  }

  const standard = (color, params = {}) => new THREE.MeshStandardMaterial({ color, roughness: .82, ...params });
  const woodHeight = woodBump({ size: 256 });
  const walnutMap = timber({ seed: 71, base: '#715039', boards: 3 });
  const joineryMap = timber({ seed: 23, base: '#68503a' });
  const uprightMap = timber({ seed: 271, base: '#6d523c', vertical: true });
  const walnut = standard('#d7bca0', { map: walnutMap, bumpMap: woodHeight, bumpScale: .0013, roughness: .73 });
  const rails = standard('#d2b99a', { map: joineryMap, bumpMap: woodHeight, bumpScale: .0017, roughness: .70 });
  const upright = standard('#d2b99a', { map: uprightMap, roughness: .70 });
  const darkWood = standard('#58402e', { map: joineryMap, roughness: .73 });
  const floorMap = woodTexture({ seed: 42, base: '#775743', size, planks: 20, grain: .6 });
  const floor = standard('#e2d1bf', { map: floorMap, bumpMap: woodHeight, bumpScale: .0028 });
  const plasterMap = plasterTexture({ seed: 73, base: '#b9a895', size: low ? 384 : 768 });
  const plaster = standard('#ddd0c0', { map: plasterMap, bumpMap: plasterMap, bumpScale: .0035, roughness: .96 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#a9bcce', roughness: .22, metalness: .12,
    transparent: true, opacity: .11, depthWrite: false, envMapIntensity: .85 });
  const brass = standard('#a38a60', { metalness: .8, roughness: .5 });
  const iron = standard('#3b3026', { metalness: .64, roughness: .63 });
  const bamboo = standard('#bf9361', { map: joineryMap, roughness: .72 });
  const textile = canvasTexture(128, 128, (ctx, w, h) => {
    const rng = mulberry32(12573);
    ctx.fillStyle = '#c3bcb0';ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) {
      for (let x = 0; x < w; x += 4) {
        ctx.fillStyle = rng() < .28 ? '#736d632d' : '#ede2cb3f';
        ctx.fillRect(x, y + ((x + y) % 8 === 0 ? 1 : 0), 4, 2);
        ctx.fillStyle = rng() < .40 ? '#6e635646' : '#f7ebd637';
        ctx.fillRect(x + (y % 8 === 0 ? 1 : 0), y, 1, 4);
      }
    }
  }, { repeat: [3,3], anisotropy: 8 });
  const weave = fabricBump({ size: 128 });
  const linen = new THREE.MeshPhysicalMaterial({ color: '#bcb098', map: textile, roughness: .94, bumpMap: weave, bumpScale: .0013,
    sheen: .26, sheenColor: new THREE.Color('#f1dfc1'), sheenRoughness: .89 });
  const piping = standard('#655645', { roughness: 1 });
  const cushion = standard('#69747c', { map: textile, roughness: .96, bumpMap: weave, bumpScale: .0015 });
  const paper = standard('#d7c4a1', { map: textile, roughness: .99, bumpMap: weave, bumpScale: .0014, side: THREE.DoubleSide });
  const lampPaper = canvasTexture(192, 256, (ctx, w, h) => {
    const density = ctx.createLinearGradient(0, 0, 0, h);
    density.addColorStop(0, '#c99f73');density.addColorStop(.47, '#f0d9b0');density.addColorStop(.77, '#dfbd96');density.addColorStop(1, '#b58861');
    ctx.fillStyle = density;ctx.fillRect(0, 0, w, h);
    const rng = mulberry32(8402);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = rng() < .4 ? '#68483027' : '#fff4d829';
      ctx.fillRect(rng()*w, rng()*h, .4 + rng()*2.8, .5 + rng()*1.5);
    }
  }, { clamp: true });
  const paperShade = standard('#f3e5cc', { map: lampPaper, emissive: '#ffe1a0', emissiveMap: lampPaper,
    emissiveIntensity: .31, roughness: .97, bumpMap: weave, bumpScale: .0011, side: THREE.DoubleSide });
  const clay = standard('#795d45', { roughness: .91 });
  const ash = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#888';ctx.fillRect(0,0,w,h);
    for (let i=0; i<3200; i++) {
      ctx.fillStyle = random() > .6 ? '#240e0780' : '#d2d1b86b';
      ctx.fillRect(random()*w,random()*h,.5+random()*2,.4+random()*1.6);
    }
  }, { linear: true });
  const glaze = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .47, clearcoat: .14,
    clearcoatRoughness: .42, envMapIntensity: .58, bumpMap: ash, bumpScale: .00078 });
  const tea = new THREE.MeshPhysicalMaterial({ color: '#713f1e', roughness: .24,
    clearcoat: .39, clearcoatRoughness: .29, envMapIntensity: .46 });
  const oker = standard('#a98b63', { roughness: .66 });
  const batches = new Map();
  let pickKey;

  // Bake static joinery into material groups. The fine details cost vertices rather than draw calls.
  function put(material, geometry, position, rotation = [0, 0, 0], scale = [1, 1, 1]) {
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)), new THREE.Vector3(...scale));
    const source = geometry.index ? geometry.toNonIndexed() : geometry;
    if (source !== geometry) geometry.dispose();
    source.applyMatrix4(matrix);
    if (pickKey) source.userData.teaPick = pickKey;
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(source);
  }
  function box(material, dimensions, position, radius = .006, rotation) {
    const [w, h, d] = dimensions;
    const geometry = radius
      ? new RoundedBoxGeometry(w, h, d, low ? 1 : 2, Math.min(radius, Math.min(w, h, d) * .43))
      : new THREE.BoxGeometry(w, h, d);
    put(material, geometry, position, rotation);
  }
  function upholsteredPad(material, dimensions, position, radius, rotation, sink = 0) {
    const [w,h,d] = dimensions;
    const geometry = new RoundedBoxGeometry(w, h, d, low ? 4 : 7, radius);
    const points = geometry.getAttribute('position'), normals = geometry.getAttribute('normal');
    const normal = new THREE.Vector3();
    for (let i = 0; i < points.count; i++) {
      const x = 2 * points.getX(i) / w, y = 2 * points.getY(i) / h, z = 2 * points.getZ(i) / d;
      const crown = Math.cos(x * Math.PI / 2) * Math.cos(z * Math.PI / 2);
      const fold = Math.sin(z * 19 + x * 8) * .0018 * Math.abs(x)**3 +
        Math.cos(x * 24 + z * 11) * .0015 * Math.abs(z)**3;
      points.setXYZ(i, points.getX(i) * (1 - .037 * z), points.getY(i) - sink * crown**2 * Math.max(0,y) + fold,
        points.getZ(i) + .003 * Math.sin(x * 8) * (1-y*y));
      normal.fromBufferAttribute(normals, i);
      normal.x -= sink * crown * Math.sin(x * Math.PI) * normal.y * 7;
      normal.z -= sink * crown * Math.sin(z * Math.PI) * normal.y * 7;
      normal.normalize();
      normals.setXYZ(i, normal.x, normal.y, normal.z);
    }
    put(material, geometry, position, rotation);
  }
  function rod(material, from, to, bottom, top = bottom, sides = 10) {
    const start = new THREE.Vector3(...from), end = new THREE.Vector3(...to), axis = end.clone().sub(start);
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
    put(material, new THREE.CylinderGeometry(top, bottom, axis.length(), sides),
      start.addScaledVector(axis, .5).toArray(), new THREE.Euler().setFromQuaternion(rotation).toArray());
  }
  function tube(material, points, radius, segments = 22) {
    const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
    put(material, new THREE.TubeGeometry(curve, low ? Math.min(segments, 18) : segments, radius, low ? 4 : 6),
      [0, 0, 0]);
  }
  function taperedSpout(material, points, radii) {
    const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
    const sections = low ? 15 : 24, sides = low ? 9 : 15;
    const geometry = new THREE.TubeGeometry(curve, sections, 1, sides);
    const positions = geometry.getAttribute('position');
    const center = new THREE.Vector3(), offset = new THREE.Vector3();
    for (let i = 0; i <= sections; i++) {
      const t = i / sections;
      curve.getPointAt(t, center);
      const radius = THREE.MathUtils.lerp(radii[0], radii[1], t**.65);
      for (let j = 0; j <= sides; j++) {
        const index = i * (sides + 1) + j;
        offset.fromBufferAttribute(positions, index).sub(center).multiplyScalar(radius).add(center);
        positions.setXYZ(index, offset.x, offset.y, offset.z);
      }
    }
    put(material, geometry, [0,0,0]);
    const rim = new THREE.TorusGeometry(radii[1] - .0013, .002, 6, 22);
    const tip = curve.getPointAt(1), tangent = curve.getTangentAt(1);
    const rotation = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1), tangent));
    put(material, rim, tip.toArray(), rotation.toArray());
    const opening = tip.clone().addScaledVector(tangent, -.011);
    put(iron, new THREE.CircleGeometry(radii[1] + .0015, 20), opening.toArray(), rotation.toArray());
  }
  function latheGeometry(profile, smooth = false) {
    const points = profile.map(([r, y]) => new THREE.Vector2(r, y));
    const section = smooth ? new THREE.SplineCurve(points).getPoints(profile.length * 4) : points;
    for (const point of section) point.x = Math.max(0, point.x);
    return new THREE.LatheGeometry(section, low ? 36 : 68);
  }
  function turn(material, position, profile, rotation) {
    put(material, latheGeometry(profile), position, rotation);
  }
  function ceramicGeometry(profile, base, rim, smooth = false) {
    const geo = latheGeometry(profile, smooth);
    const color = new THREE.Color(), bottom = new THREE.Color(base), top = new THREE.Color(rim);
    const attribute = geo.getAttribute('position'), colors = new Float32Array(attribute.count * 3);
    const height = Math.max(...profile.map(([, y]) => y));
    for (let i = 0; i < attribute.count; i++) {
      const angle = Math.atan2(attribute.getZ(i), attribute.getX(i));
      const band = attribute.getY(i) / height + Math.sin(angle * 5 + attribute.getY(i) * 83) * .06;
      color.copy(bottom).lerp(top, THREE.MathUtils.smoothstep(band, .20, .96));
      color.multiplyScalar(1 + Math.sin(angle * 7 + attribute.getY(i) * 191) * .033 + (random() - .5) * .052);
      color.toArray(colors, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }
  function ceramic(position, profile, base, rim, smooth = false) {
    put(glaze, ceramicGeometry(profile, base, rim, smooth), position);
  }

  const roomDepth = 5.16, wallZ = -2.43, left = -2.52, right = 2.52;
  box(floor, [5.12, .12, roomDepth], [0, -.06, .09], 0);
  box(plaster, [5.2, .12, roomDepth], [0, 3.04, .09], 0);
  for (const x of [left, right]) {
    box(plaster, [.13, 3, roomDepth], [x, 1.5, .09], 0);
    box(rails, [.037, .14, roomDepth], [x * .97, .07, .09]);
    box(darkWood, [.12, .145, roomDepth], [x * .97, 2.925, .09]);
  }
  box(plaster, [5.18, 3, .13], [0, 1.5, 2.69], 0);
  const windowLeft = -2.02, windowRight = 1.51, windowBottom = .66, windowTop = 2.57;
  const windowWidth = windowRight - windowLeft, wx = (windowLeft + windowRight) / 2;
  box(plaster, [5.18, windowBottom, .23], [0, windowBottom / 2, wallZ], 0);
  box(plaster, [5.18, 3 - windowTop, .23], [0, (windowTop + 3) / 2, wallZ], 0);
  for (const [a, b] of [[left, windowLeft], [windowRight, right]]) {
    box(plaster, [b - a, windowTop - windowBottom, .23], [(a + b) / 2, (windowBottom + windowTop) / 2, wallZ], 0);
  }
  box(rails, [5.11, .14, .043], [0, .07, -2.30]);
  for (const z of [-2.21, -.46, 1.43]) {
    box(rails, [5.07, .19, .16], [0, 2.9, z], .012);
  }

  const normalWallZ = -2.29, windowY = (windowBottom + windowTop) / 2;
  const sillZ = -2.20;
  box(walnut, [3.79, .081, .46], [wx, .69, sillZ], .018);
  box(rails, [3.75, .083, .195], [wx, windowTop, normalWallZ], .009);
  for (const x of [windowLeft, windowRight]) {
    box(upright, [.111, 1.92, .19], [x, windowY, normalWallZ]);
    box(darkWood, [.028, 1.83, .018], [x === windowLeft ? x + .066 : x - .066, windowY, -2.37]);
  }
  const columns = 4;
  const pane = windowWidth / columns;
  for (let i = 1; i < columns; i++) {
    const x = windowLeft + i * pane;
    box(upright, [i === 2 ? .078 : .057, 1.84, .108], [x, windowY, -2.298]);
    box(walnut, [.011, 1.82, .014], [x + .027, windowY, -2.237], .003);
  }
  for (const y of [.788, 1.53, 2.14, 2.49]) {
    box(rails, [windowWidth, .051, .103], [wx, y, -2.287]);
    box(walnut, [windowWidth - .09, .009, .018], [wx, y + .019, -2.226], .002);
  }
  box(glass, [windowWidth, 1.82, .012], [wx, windowY, -2.39], 0);
  const edgeFog = canvasTexture(192, 192, (ctx, w, h) => {
    const frost = ctx.createLinearGradient(0, h, 0, h * .67);
    frost.addColorStop(0, '#c3d8ed54');frost.addColorStop(.42, '#b1cdda18');frost.addColorStop(1, '#b1cdda00');
    ctx.fillStyle = frost;
    ctx.fillRect(0, 0, w, h);
    const rng = mulberry32(92271);
    for (let i = 0; i < 340; i++) {
      const x = rng() * w, y = h - rng()**2 * h * .27;
      ctx.fillStyle = rng() < .4 ? '#c7dcea30' : '#edf6ff39';
      ctx.fillRect(x, y, .4 + rng() * 1.7, .5 + rng() * 2.8);
    }
  }, { clamp: true });
  const haze = new THREE.MeshBasicMaterial({ map: edgeFog, color: '#d5e5fa', opacity: .48,
    transparent: true, depthWrite: false, side: THREE.DoubleSide });
  for (let i = 0; i < columns; i++) {
    for (const [bottom, top] of [[.79,1.53],[1.53,2.14],[2.14,2.49]]) {
      put(haze, new THREE.PlaneGeometry(pane - .030, top - bottom - .03),
        [windowLeft + (i+.5)*pane,(bottom+top)*.5,-2.38]);
    }
  }
  for (const x of [wx - .052, wx + .051]) {
    box(brass, [.035, .088, .013], [x, 1.22, -2.228], .004);
    rod(brass, [x, 1.20, -2.215], [x, 1.25, -2.196], .009);
  }
  if (panorama) {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(28, 48, 28),
      new THREE.MeshBasicMaterial({ map: panorama, color: '#a2b8db', side: THREE.BackSide, toneMapped: false }));
    sky.position.y = 1.55;
    sky.rotation.set(-.095, .54, 0, 'YXZ');
    scene.add(sky);
  }

  const curtain = new THREE.PlaneGeometry(1, 1, 38, 36);
  const folds = curtain.getAttribute('position'), curtainUvs = curtain.getAttribute('uv');
  for (let i = 0; i < folds.count; i++) {
    const u = curtainUvs.getX(i), v = curtainUvs.getY(i);
    const amp = .049 + (1 - v) * .023, fall = .773 + 1.809 * v + Math.sin(u * 12) * .019 * (1 - v);
    folds.setXYZ(i, -2.17 + u * (.34 + .12 * (1 - v)) + Math.sin(v * 3.5 + u) * .032,
      fall, -2.13 + Math.sin(u * 36 + Math.sin(v * 3) * .66) * amp + .035 * (1 - v) ** 3);
  }
  curtain.computeVertexNormals();
  const curtainMat = new THREE.MeshPhysicalMaterial({ color: '#c6b7a0', map: textile, roughness: .99, bumpMap: weave,
    bumpScale: .0018, sheen: .22, sheenColor: new THREE.Color('#dbc7a7'), side: THREE.DoubleSide });
  put(curtainMat, curtain, [0, 0, 0]);
  rod(iron, [-2.31, 2.658, -2.13], [1.64, 2.658, -2.13], .013, .013);
  for (let i = 0; i < 7; i++) {
    put(brass, new THREE.TorusGeometry(.023,.003,5,14), [-2.14+i*.048,2.648,-2.13], [0,Math.PI/2,0]);
    rod(bamboo, [-2.14+i*.048,2.606,-2.128], [-2.14+i*.048,2.633,-2.128], .0035);
  }

  // Recessed paper screen and cabinet. The door's frame is thick enough to read from an oblique angle.
  box(darkWood, [.065, 2.43, 1.15], [left + .09, 1.215, .94]);
  box(paper, [.018, 2.27, .99], [left + .132, 1.20, .94]);
  for (const z of [.405, .60, .83, 1.065, 1.29, 1.476]) {
    box(rails, [.048, 2.31, .038], [left + .15, 1.205, z]);
  }
  for (const y of [.084, .39, .78, 1.16, 1.55, 1.94, 2.355]) {
    box(rails, [.045, .034, 1.09], [left + .15, y, .94]);
  }
  box(brass, [.008, .122, .026], [left + .176, 1.045, .49], .004);

  const cabinetX = 1.94, cabinetZ = -1.79;
  box(walnut, [.96, .058, .52], [cabinetX, .84, cabinetZ], .017);
  box(darkWood, [.89, .64, .435], [cabinetX, .489, cabinetZ]);
  for (const s of [-1, 1]) {
    box(rails, [.42, .43, .033], [cabinetX + s * .223, .41, cabinetZ + .235]);
    box(walnut, [.35, .35, .018], [cabinetX + s * .223, .41, cabinetZ + .254], .009);
    for (const edge of [-1,1]) {
      box(upright, [.019,.365,.011], [cabinetX + s * .223 + edge * .177,.41,cabinetZ + .264], .003);
      box(rails, [.339,.019,.011], [cabinetX + s * .223,.41+edge*.177,cabinetZ+.264], .003);
    }
    box(brass, [.054, .017, .024], [cabinetX + s * .057, .43, cabinetZ + .275], .005);
    for (const z of [cabinetZ - .153,cabinetZ + .147]) {
      rod(upright,[cabinetX + s*.365,.001,z],[cabinetX+s*.358,.183,z],.025,.037,12);
    }
  }
  box(rails, [.84, .119, .042], [cabinetX, .713, cabinetZ + .244], .006);
  box(iron, [.136, .019, .022], [cabinetX, .715, cabinetZ + .273], .006);
  turn(clay, [1.98, .87, -1.80], [[0, 0], [.069, 0], [.071, .027], [.067, .042]]);
  ceramic([1.98, .894, -1.80],
    [[.060, 0], [.095, .046], [.107, .097], [.100, .158], [.073, .204], [.034, .242],
      [.032, .261], [.043, .276], [.034, .28], [.022, .271], [.022, .243], [.037, .219]],
    '#5f675e', '#898a6d', true);
  const branch = standard('#6e5135');
  const leaves = standard('#677052', { roughness: .9, side: THREE.DoubleSide });
  for (let i = 0; i < 5; i++) {
    const a = .7 + i * 1.8, reach = .09 + random() * .12;
    const x = 1.98 + Math.cos(a) * reach, z = -1.80 + Math.sin(a) * reach, y = 1.48 + random() * .23;
    tube(branch, [[1.98, 1.12, -1.80], [1.98 + (x - 1.98) * .33, 1.34, (z - 1.80) / 2], [x, y, z]], .003, 12);
    for (let j = 1; j <= 4; j++) {
      const f = .5 + j * .108;
      const p = [THREE.MathUtils.lerp(1.98, x, f), THREE.MathUtils.lerp(1.14, y, f), THREE.MathUtils.lerp(-1.80, z, f)];
      put(leaves, new THREE.SphereGeometry(1, 7, 5), p, [a, j, a - j], [.037, .0018, .013]);
    }
  }
  // Copper kettle on the ledge.
  const copper = standard('#a4784f', { metalness: .72, roughness: .45 });
  turn(copper, [-1.55, .734, -2.14], [[0, 0], [.073, 0], [.089, .025], [.098, .062], [.09, .107],
    [.064, .14], [.044, .147], [.037, .154], [.017, .16], [.004, .164], [0, .163]]);
  tube(iron, [[-1.62, .835, -2.14], [-1.64, .94, -2.14], [-1.55, .963, -2.14],
    [-1.46, .93, -2.14], [-1.48, .839, -2.14]], .007);
  tube(copper, [[-1.48, .795, -2.14], [-1.437, .819, -2.14], [-1.399, .877, -2.14]], .013);

  const artwork = canvasTexture(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#cfbc94'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3400; i++) {
      ctx.fillStyle = random() > .5 ? '#634b3020' : '#fff0b039';
      ctx.fillRect(random() * w, random() * h, 1 + random() * 2, 1);
    }
    for (let ridge = 0; ridge < 6; ridge++) {
      ctx.fillStyle = ['#8e917c','#818676','#777f73','#6c786d','#606f63','#566459'][ridge];
      ctx.beginPath();ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 3) {
        ctx.lineTo(x, 175 + ridge * 39 + Math.sin(x * .025 + ridge) * 30 + Math.cos(x * .063 - ridge) * 10 + random() * 3);
      }
      ctx.lineTo(w, h);ctx.fill();
    }
    ctx.strokeStyle = '#8d5946';ctx.lineWidth = 3;ctx.strokeRect(31, 416, 17, 20);
  }, { clamp: true });
  box(darkWood, [.035, .78, .40], [left + .091, 1.80, -1.06], .01);
  const print = new THREE.Mesh(new THREE.PlaneGeometry(.345, .69), standard('#fff2d5', { map: artwork }));
  print.rotation.y = Math.PI / 2;
  print.position.set(left + .111, 1.80, -1.06);
  scene.add(print);

  const rugMap = canvasTexture(size, size, (ctx, w, h) => {
    ctx.fillStyle = '#605a4b';ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#a09977';ctx.lineWidth = w * .022;ctx.strokeRect(w * .042, h * .047, w * .916, h * .906);
    ctx.strokeStyle = '#2e3c3b';ctx.lineWidth = w * .040;ctx.strokeRect(w * .08, h * .086, w * .84, h * .828);
    for (let y = 0; y < h; y += h / 184) {
      ctx.fillStyle = random() > .47 ? '#bb9c7223' : '#2d3a3743';
      ctx.fillRect(0, y, w, h / 275);
    }
    for (let i = 0; i < w * 5; i++) {
      ctx.fillStyle = random() > .52 ? '#bcab8234' : '#2e2a2930';
      ctx.fillRect(random() * w, random() * h, w * .002, h * .008);
    }
  });
  const rug = standard('#e9d8bb', { map: rugMap, bumpMap: weave, bumpScale: .0019, roughness: 1 });
  const rugSurface = new THREE.Mesh(new THREE.PlaneGeometry(3.56, 2.89), rug);
  rugSurface.position.set(-.19, .006, .12);
  rugSurface.rotation.x = -Math.PI / 2;
  rugSurface.receiveShadow = true;
  scene.add(rugSurface);
  const shadowMap = canvasTexture(96, 96, (ctx, w, h) => {
    const glow = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    glow.addColorStop(0, '#1b130bc0');glow.addColorStop(.45, '#1b130b67');glow.addColorStop(1, '#1b130b00');
    ctx.fillStyle = glow;ctx.fillRect(0,0,w,h);
  }, { clamp: true });
  const contact = new THREE.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false, opacity: .42 });
  function groundContact(x, z, w, d, height = .009) {
    put(contact, new THREE.PlaneGeometry(w, d), [x,height,z], [-Math.PI/2,0,0]);
  }
  groundContact(cabinetX, cabinetZ, 1.18, .87, .003);
  for (const end of [-1, 1]) {
    for (let i = 0; i < 62; i++) {
      const x = -1.90 + i * .056, z = .12 + end * 1.445;
      rod(piping, [x, .008, z], [x + (random() - .5) * .027, .009, z + end * (.035 + random() * .03)], .0013, .0011, 4);
    }
  }

  const table = { x: -.26, z: -.46, y: .754 };
  box(walnut, [2.05, .084, .96], [table.x, table.y - .042, table.z], .028);
  for (const side of [-1,1]) {
    box(rails, [1.842,.092,.04], [table.x,.647,table.z+side*.364], .009);
    box(rails, [.051,.092,.728], [table.x+side*.901,.647,table.z], .009);
    box(darkWood, [1.819,.007,.015], [table.x,.613,table.z+side*.381], .002);
  }
  for (const x of [-.92, .92]) {
    for (const z of [-.33, .33]) {
      rod(upright,[table.x + x * 1.039, .011, table.z + z * 1.13],[table.x + x, .691, table.z + z],.033,.046,16);
      groundContact(table.x + x * 1.039, table.z + z * 1.13, .27, .24);
      box(rails,[.074,.091,.072],[table.x + x,.618,table.z + z],.013);
      rod(darkWood,[table.x+x,.639,table.z+z*1.061],[table.x+x,.639,table.z+z*1.158],.0068,.0068,9);
    }
    rod(rails,[table.x + x,.245,table.z - .35],[table.x + x,.245,table.z + .35],.026,.031,10);
  }
  rod(rails,[table.x - .92,.23,table.z],[table.x + .92,.23,table.z],.034,.034,12);

  const seats = [
    { key: 'left', x: -.91, z: .66, eye: [-.91, 1.18, .64], look: [-.54, 1.04, -1.63] },
    { key: 'right', x: .38, z: .66, eye: [.38, 1.18, .64], look: [-.01, 1.04, -1.63] },
  ];
  for (const [index, { x, z }] of seats.entries()) {
    pickKey = seats[index].key;
    const local = (a, b, c) => [x + a, b, z + c];
    box(rails, [.61, .082, .57], local(0, .405, 0), .023);
    upholsteredPad(linen, [.565, .105, .525], local(0, .479, -.007), .041, undefined, .026);
    tube(piping,[local(-.261,.49,-.202),local(-.194,.483,-.251),local(0,.479,-.267),
      local(.207,.485,-.248),local(.264,.49,-.193)],.0027,24);
    for (const sign of [-1, 1]) {
      groundContact(x + sign * .30, z - .27, .23, .22);
      groundContact(x + sign * .30, z + .30, .24, .22);
      rod(upright, local(sign * .30,.009,-.27),local(sign * .26,.656,-.22),.024,.033,14);
      tube(upright,[local(sign * .30,.009,.30),local(sign * .277,.44,.23),local(sign * .272,.78,.253),
        local(sign * .249,.943,.285)],.030,22);
      tube(rails,[local(sign * .272,.665,.25),local(sign * .306,.681,.09),local(sign * .310,.673,-.14),
        local(sign * .274,.648,-.236)],.035,22);
      rod(rails,local(sign*.27,.186,-.236),local(sign*.276,.184,.272),.020,.020,8);
      for (const height of [.405, .662]) {
        rod(darkWood,local(sign*.291,height,.241),local(sign*.305,height,.241),.007,.006,10);
      }
    }
    box(rails, [.59, .111, .079], local(0,.923,.284), .033, [-.12,0,0]);
    for (const x of [-.16, -.082, 0, .082, .16]) {
      box(upright, [.026, .345, .024], local(x,.720,.267), .009, [.14,0,0]);
    }
    upholsteredPad(index ? cushion : linen, [.445, .247, .108], local(index ? .037 : -.037, .682, .191), .045, [.15,.038,index ? -.10 : .07]);
    for (const sign of [-1, 1]) {
      tube(piping,[local(sign*.267,.48,-.245),local(sign*.281,.481,-.17),
        local(sign*.281,.479,.16),local(sign*.241,.478,.249)],.0023,14);
    }
    pickKey = null;
  }

  const tray = { x: -.70, y: .770, z: -.55 };
  box(darkWood, [.72, .018, .48], [tray.x, tray.y - .004, tray.z], .008);
  for (const s of [-1, 1]) {
    box(bamboo, [.70,.030,.022], [tray.x, tray.y + .010, tray.z+s*.234], .006);
    box(bamboo, [.022,.030,.46], [tray.x+s*.348, tray.y + .010, tray.z], .006);
  }
  for (let j = -7; j <= 7; j++) box(bamboo,[.655,.004,.008],[tray.x,tray.y+.008,tray.z+j*.028],.001);
  const teapot = [-.78, .786, -.60];
  turn(clay, teapot, [[0,0],[.077,0],[.081,.009],[.075,.017]]);
  ceramic([teapot[0], teapot[1] + .009, teapot[2]], [
    [.070,0],[.097,.014],[.118,.035],[.123,.068],[.116,.11],[.092,.143],[.065,.159],[.056,.176],[.061,.182],
    [.052,.185],[.045,.172],[.050,.151],[.067,.135],[.089,.106],[.101,.065],[.089,.033],[.052,.019],[0,.018],
  ], '#6b684c', '#687b69', true);
  ceramic([teapot[0], teapot[1] + .182, teapot[2]], [
    [0,-.008],[.055,-.008],[.062,0],[.060,.010],[.047,.016],[.022,.025],[.014,.037],[.016,.047],[.008,.054],[0,.055],
  ], '#7b7d61', '#9eaa95');
  tube(iron, [[-.873,.86,-.602],[-.926,.891,-.602],[-.949,.941,-.603],[-.910,.992,-.602],[-.847,.955,-.6]], .011, 34);
  const handleWrap = [[-.921,.895,-.602],[-.938,.930,-.603],[-.925,.961,-.602]];
  tube(bamboo, handleWrap, .014, 18);
  const wrapping = new THREE.CatmullRomCurve3(handleWrap.map(point=>new THREE.Vector3(...point)));
  const wrapUp = new THREE.Vector3(0, 0, 1);
  for (let i = 1; i < (low ? 10 : 17); i++) {
    const t = i / (low ? 10 : 17);
    const rotation = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(wrapUp, wrapping.getTangentAt(t)));
    put(clay, new THREE.TorusGeometry(.0143,.00085,4,12), wrapping.getPointAt(t).toArray(), rotation.toArray());
  }
  const spoutMaterial = standard('#75806a', { roughness: .45, bumpMap: ash, bumpScale: .00055 });
  taperedSpout(spoutMaterial, [[-.679,.834,-.608],[-.616,.844,-.615],[-.583,.878,-.632],[-.559,.920,-.646]], [.027,.0125]);
  const cups = [];
  for (const [index, [x, z]] of [[-.930,-.391],[-.455,-.482]].entries()) {
    const y = tray.y + .010;
    turn(clay,[x,y,z],[[0,0],[.060,0],[.066,.005],[.059,.014],[.036,.017],[0,.018]]);
    const cup = new THREE.Group();
    cup.name = 'tea-cup-' + (index + 1);
    cup.position.set(x, y + .015, z);
    const vessel = new THREE.Mesh(ceramicGeometry([[.027,0],[.031,.003],[.039,.008],[.050,.023],[.054,.045],[.053,.053],
      [.050,.056],[.047,.053],[.048,.047],[.043,.030],[.033,.015],[.026,.010],[0,.010]],
      index ? '#88715c' : '#6e7c71', index ? '#bb9f78' : '#9cae99'), glaze);
    vessel.castShadow = true;
    vessel.receiveShadow = true;
    vessel.userData.teaPick = cup.name;
    const liquid = new THREE.Mesh(new THREE.CircleGeometry(.046, low ? 28 : 48), tea);
    liquid.name = 'tea-liquid';
    liquid.rotation.x = -Math.PI / 2;
    liquid.position.y = .044;
    // The surface profile is deformed as the cup tilts, beyond its original sphere.
    liquid.frustumCulled = false;
    cup.add(vessel, liquid);
    scene.add(cup);
    const liquidRim = liquid.geometry.getAttribute('position').array.slice();
    cups.push({ cup, vessel, liquid, liquidRim, rest: cup.position.clone(), sips: 0, key: cup.name });
  }

  const bookX = .243, bookZ = -.383, bookY = table.y + .011;
  const cover = standard('#475660', { roughness: .93, bumpMap: weave, bumpScale: .0014 });
  const edge = standard('#c2ad88', { roughness: 1, bumpMap: weave, bumpScale: .0015 });
  pickKey = 'book';
  box(cover,[.326,.022,.23],[bookX,bookY,bookZ],.006,[0,.11,0]);
  box(edge,[.312,.015,.218],[bookX,bookY+.004,bookZ],.005,[0,.11,0]);
  box(cover,[.326,.005,.23],[bookX,bookY+.014,bookZ],.003,[0,.11,0]);
  pickKey = null;
  const bookMap = canvasTexture(512, 352, (ctx, w, h) => {
    ctx.fillStyle = '#4c5b62';ctx.fillRect(0,0,w,h);
    for (let x = 0; x < w; x += 3) {
      ctx.fillStyle = random() > .5 ? '#c6ba9430' : '#252d342b';ctx.fillRect(x, 0, 1, h);
    }
    ctx.strokeStyle = '#ab9d7d';ctx.lineWidth = 2;ctx.strokeRect(22, 22, w - 44, h - 44);
    ctx.fillStyle = '#d3c2a0';ctx.textAlign = 'center';ctx.font = '49px serif';
    ctx.fillText('地球 Online', w / 2, 181);
    ctx.fillRect(w / 2 - 22, 224, 44, 2);
  }, { clamp: true });
  const jacket = new THREE.Mesh(new THREE.PlaneGeometry(.316,.222),standard('#fff4dc',{ map: bookMap }));
  jacket.rotation.set(-Math.PI / 2, 0, .11);
  jacket.position.set(bookX, bookY + .017, bookZ);
  jacket.receiveShadow = true;
  jacket.userData.teaPick = 'book';
  scene.add(jacket);
  const pencilY = table.y + .006;
  rod(darkWood,[.48,pencilY,-.34],[.551,pencilY,-.51],.005,.005,6);
  rod(oker,[.551,pencilY,-.51],[.558,pencilY,-.528],.005,.001,6);
  box(linen,[.249,.018,.176],[.456,table.y+.009,-.704],.007,[0,-.10,0]);
  box(linen,[.229,.007,.170],[.454,table.y+.020,-.707],.003,[0,-.13,0]);
  tube(piping, [[.344,table.y+.023,-.640],[.435,table.y+.026,-.649],[.552,table.y+.024,-.665]], .0019);

  // Ribbed paper lantern: shaped paper, visible thin hoops, brass collar and cord.
  const lamp = [-.23, 2.19, -.63];
  const lantern = [[.115,-.186],[.202,-.16],[.278,-.113],[.335,-.05],[.353,.004],
    [.335,.073],[.287,.133],[.221,.179],[.143,.213],[.064,.234]];
  put(paperShade, latheGeometry(lantern, true), lamp);
  for (const [r,y] of lantern) {
    put(y === lantern[0][1] || y === lantern.at(-1)[1] ? brass : bamboo,
      new THREE.TorusGeometry(r + .0014, .0025, 5, low ? 38 : 64), [lamp[0],lamp[1]+y,lamp[2]], [Math.PI/2,0,0]);
  }
  rod(iron,[lamp[0],lamp[1]+.239,lamp[2]],[lamp[0],2.98,lamp[2]],.0045,.0045);
  rod(brass,[lamp[0],lamp[1]+.222,lamp[2]],[lamp[0],lamp[1]+.278,lamp[2]],.027,.031);

  const pickSurfaces = [jacket, ...cups.map(({ vessel }) => vessel)];
  for (const [material, pieces] of batches) {
    const merged = mergeGeometries(pieces);
    let triangle = 0;
    const spans = [];
    for (const piece of pieces) {
      const next = triangle + piece.getAttribute('position').count / 3;
      if (piece.userData.teaPick) spans.push({ start: triangle, end: next, key: piece.userData.teaPick });
      triangle = next;
    }
    pieces.forEach(piece => piece.dispose());
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = !material.transparent && material !== plaster && material !== floor && material !== paperShade;
    mesh.receiveShadow = !material.transparent && material !== paperShade;
    if (!material.transparent) {
      if (spans.length) mesh.userData.teaPickSpans = spans;
      pickSurfaces.push(mesh);
    }
    scene.add(mesh);
  }

  // Stationary shadows. The diffuse downlight and long window light stay fixed across camera moves.
  const warmth = new THREE.SpotLight('#ffd4a0', 11.8, 6, .97, .61, 2);
  warmth.position.set(lamp[0], lamp[1] - .19, lamp[2]);
  warmth.target.position.set(-.22, 0, -.30);
  warmth.castShadow = true;
  warmth.shadow.mapSize.setScalar(low ? 512 : 1024);
  warmth.shadow.camera.near = .1;
  warmth.shadow.camera.far = 4.6;
  warmth.shadow.bias = -.0014;
  warmth.shadow.normalBias = .014;
  warmth.shadow.radius = 2.7;
  warmth.shadow.autoUpdate = false;
  warmth.shadow.needsUpdate = true;
  const dusk = new THREE.DirectionalLight('#a3bdf2', 1.10);
  dusk.position.set(-1.7, 2.28, -3.46);
  dusk.target.position.set(.57, .65, .97);
  const bounce = new THREE.PointLight('#e5b984', 3.3, 5, 2);
  bounce.position.set(.55, 2.04, .68);
  scene.add(new THREE.HemisphereLight('#a7b6ca','#382c26', .74), dusk, dusk.target,
    warmth, warmth.target, bounce);

  const overview = { eye: [1.58, 1.52, 2.54], look: [-.27, 1.15, -1.36] };
  const tightOverview = { eye: [.76, 1.55, 2.51], look: [-.29, 1.24, -1.15] };
  const camera = new THREE.PerspectiveCamera(52, 1, .035, 60);
  const collisionBox = (min, max) => new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max));
  const chairBounds = seats.map(({x, z, key}) => ({ key, box: collisionBox(
    [x - .35, .04, z - .31], [x + .35, .99, z + .36]) }));
  const bounds = [...chairBounds];
  bounds.push({ key: 'book', box: new THREE.Box3(
    new THREE.Vector3(bookX - .18, bookY - .004, bookZ - .13),
    new THREE.Vector3(bookX + .18, bookY + .031, bookZ + .13)) });
  for (const cup of cups) {
    const { x, y, z } = cup.rest;
    bounds.push({ key: cup.key, box: collisionBox([x - .065, y, z - .065], [x + .065, y + .063, z + .065]) });
  }
  const walking = {
    bounds: collisionBox([-2.43, .05, -2.27], [2.43, 2.81, 2.60]),
    obstacles: [
      collisionBox([table.x - 1.025, .03, table.z - .48], [table.x + 1.025, table.y, table.z + .48]),
      collisionBox([cabinetX - .48, .03, cabinetZ - .26], [cabinetX + .48, 1.7, cabinetZ + .29]),
      ...chairBounds.map(chair => chair.box),
    ],
  };
  return { scene, camera, seats, overview, tightOverview, bounds, walking, cups, pickSurfaces, shadow: warmth.shadow };
}
