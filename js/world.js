import * as THREE from "three";
import { trackAt, targets } from "./targets.js";
export { trackAt };
const D0=-900, D1=1700;
const _t = {};
export function pointAt(d, lat, y, v = new THREE.Vector3()) {
  trackAt(d, _t);
  return v.set(_t.x + Math.cos(_t.th) * lat, y, _t.z + Math.sin(_t.th) * lat);
}

// 断面を線路に沿って掃く。prof = [[横, 高さ], ...]（左から右へ）。閉じない帯
function sweep(prof, d0, d1, step = 2, uvScale = 0.1) {
  const n = Math.max(2, Math.ceil((d1 - d0) / step) + 1), m = prof.length;
  const pos = new Float32Array(n * m * 3), uv = new Float32Array(n * m * 2), idx = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const d = d0 + (d1 - d0) * i / (n - 1);
    let acc = 0;
    for (let j = 0; j < m; j++) {
      pointAt(d, prof[j][0], prof[j][1], v);
      pos.set([v.x, v.y, v.z], (i * m + j) * 3);
      if (j) acc += Math.hypot(prof[j][0] - prof[j - 1][0], prof[j][1] - prof[j - 1][1]);
      uv.set([acc * uvScale * 4, d * uvScale], (i * m + j) * 2);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m - 1; j++) {
    const a = i * m + j, b = a + 1, c = a + m, e = c + 1;
    idx.push(a, c, b, b, c, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function canvasTex(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = o.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// ---- 空 ----
export function makeSky() {
  const g = new THREE.SphereGeometry(3000, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: new THREE.Vector3(-0.058, 0.19, 1).normalize() } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `varying vec3 vD; uniform vec3 sunDir;
      void main(){
        float h = vD.y;
        vec3 top = vec3(0.10,0.11,0.22), mid = vec3(0.42,0.24,0.32), hor = vec3(0.98,0.55,0.30), low = vec3(0.20,0.14,0.18);
        vec3 c = h > 0.0 ? mix(mix(hor, mid, smoothstep(0.0,0.18,h)), top, smoothstep(0.15,0.75,h)) : mix(hor*0.7, low, smoothstep(0.0,0.2,-h));
        float s = max(dot(normalize(vD), sunDir), 0.0);
        c += vec3(1.0,0.62,0.32) * pow(s, 12.0) * 0.55 + vec3(1.0,0.85,0.6) * pow(s, 400.0) * 3.0;
        // 雨上がりの雲の帯
        float band = smoothstep(0.02,0.06,h) * (1.0 - smoothstep(0.08,0.2,h));
        c = mix(c, vec3(0.30,0.20,0.26), band * 0.35 * (0.6 + 0.4*sin(vD.x*14.0 + vD.z*9.0)));
        c+=vec3(1.,.76,.46)*smoothstep(.9994,.9998,s)*2.;
        gl_FragColor = vec4(c,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = -10; mesh.frustumCulled = false;
  return mesh;
}

// ---- 都市・海・高架 ----
export function makeWorld(renderer, quality) {
  const root = new THREE.Group();
  const R = rng(7);
  const deckY = 0;

  // 濡れたコンクリート
  const concTex = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#6d6a6c'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const g = 80 + Math.random() * 60 | 0; x.fillStyle = `rgba(${g},${g},${g + 4},.25)`; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    x.fillStyle = 'rgba(30,30,34,.45)'; for (let i = 0; i < 8; i++) x.fillRect(0, i * 32, w, 1);
  });
  const conc = new THREE.MeshStandardMaterial({ map: concTex, color: 0x8a8790, roughness: 0.32, metalness: 0.05, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2b31, roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.22, metalness: 0.9, side: THREE.DoubleSide });

  // 高架の床と側壁
  const deck = new THREE.Mesh(sweep([[-6.4, -0.1], [-6.4, deckY], [6.4, deckY], [6.4, -0.1]], D0 + 20, D1 - 20, 4), conc);
  root.add(deck);
  const under = new THREE.Mesh(sweep([[5.2, -1.6], [-5.2, -1.6]], D0 + 20, D1 - 20, 6), dark);
  root.add(under);
  for (const s of [-1, 1]) {
    root.add(new THREE.Mesh(sweep([[s * 6.4, -1.6], [s * 6.5, 0.9], [s * 6.3, 1.0], [s * 6.2, 0]].map(p => s < 0 ? p : p).sort(() => 0), D0 + 20, D1 - 20, 4), conc));
  }
  // 走行レール
  for (const lat of [-0.75, 0.75]) root.add(new THREE.Mesh(sweep([[lat - 0.04, 0], [lat - 0.04, 0.16], [lat + 0.04, 0.16], [lat + 0.04, 0]], D0 + 20, D1 - 20, 4), steel));
  // 枕木は帯状の模様
  const sleeperTex = canvasTex(64, 64, (x, w, h) => { x.fillStyle = '#3b3a3e'; x.fillRect(0, 0, w, h); x.fillStyle = '#56545a'; x.fillRect(0, 0, w, 22); }, {});
  const slp = new THREE.Mesh(sweep([[-1.4, 0.02], [1.4, 0.02]], D0 + 20, D1 - 20, 2, 1.2), new THREE.MeshStandardMaterial({ map: sleeperTex, roughness: 0.5, side: THREE.DoubleSide }));
  root.add(slp);

  // 橋脚
  const pierG = new THREE.CylinderGeometry(1.3, 1.6, 24, 12);
  const piers = [];
  for (let d = D0 + 40; d < D1 - 40; d += 32) piers.push(d);
  const pierI = new THREE.InstancedMesh(pierG, conc, piers.length);
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1);
  piers.forEach((d, i) => { pointAt(d, 0, -13.5, v); m4.compose(v, q.identity(), sc); pierI.setMatrixAt(i, m4); });
  root.add(pierI);

  const stripeTex = canvasTex(64, 64, (x, w, h) => { x.fillStyle = '#f2c31a'; x.fillRect(0, 0, w, h); x.fillStyle = '#141414'; for (let i = -2; i < 4; i++) { x.beginPath(); x.moveTo(i * 24, 0); x.lineTo(i * 24 + 12, 0); x.lineTo(i * 24 + 12 + h, h); x.lineTo(i * 24 + h, h); x.fill(); } });
  const stripe = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.5 });
  const warnMat = new THREE.MeshBasicMaterial({ color: 0xff3b2a });
  let barrier;
  // 終端（赤い境界と緩衝の壁）
  {
    const g = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(12, 5, 1.6), stripe); wall.position.y = 2.5;
    const red = new THREE.Mesh(new THREE.PlaneGeometry(12.8, 0.6), warnMat); red.rotation.x = -Math.PI / 2; red.position.set(0, 0.03, -2.5);
    const lightBar = new THREE.Mesh(new THREE.BoxGeometry(12, 0.2, 0.2), warnMat); lightBar.position.set(0, 5.2, 0.85);
    g.add(wall, red, lightBar); barrier=g;
    pointAt(1200 + 2.3, 0, 0, g.position); trackAt(1200, _t); g.rotation.y = -_t.th;
    root.add(g);
  }

  // 建物（instanced・窓の灯）
  const winTex = canvasTex(128, 256, (x, w, h) => {
    x.fillStyle = '#0d0f15'; x.fillRect(0, 0, w, h);
    for (let yy = 0; yy < 32; yy++) for (let xx = 0; xx < 8; xx++) {
      const r = Math.random();
      x.fillStyle = r < 0.32 ? (Math.random() < 0.7 ? '#ffcf8a' : '#cfe6ff') : r < 0.45 ? '#3a3f4c' : '#151923';
      x.fillRect(xx * 16 + 3, yy * 8 + 2, 10, 5);
    }
  });
  const bMat = new THREE.MeshStandardMaterial({ map: winTex, emissiveMap: winTex, emissive: 0xffffff, emissiveIntensity: 0.85, roughness: 0.35, metalness: 0.4, color: 0x8892a6 });
  const bG = new THREE.BoxGeometry(1, 1, 1); bG.translate(0, 0.5, 0);
  const nB = quality > 0 ? 340 : 200;
  const bI = new THREE.InstancedMesh(bG, bMat, nB);
  const col = new THREE.Color();
  for (let i = 0; i < nB; i++) {
    const d = D0 + 100 + R() * (D1 - D0 - 200);
    const side = R() < 0.5 ? 1 : -1;               // 左手は海が多い
    const lat = side * (62 + Math.pow(R(), 1.6) * (side > 0 ? 340 : 160));
    const w = 14 + R() * 26, dep = 14 + R() * 26, h = 30 + Math.pow(R(), 1.8) * 190;
    pointAt(d, lat, -24, v); trackAt(d, _t); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -_t.th + (R() - 0.5) * 0.3);
    m4.compose(v, q, new THREE.Vector3(w, h, dep)); bI.setMatrixAt(i, m4);
    col.setHSL(0.6 + R() * 0.08, 0.08, 0.55 + R() * 0.3); bI.setColorAt(i, col);
  }
  root.add(bI);
  // 遠くの街の影（板）
  const farTex = canvasTex(1024, 128, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { const bw = 6 + Math.random() * 18, bh = 20 + Math.random() * 100, bx = Math.random() * w; x.fillStyle = `rgba(${40 + Math.random() * 20},${34 + Math.random() * 14},${52 + Math.random() * 20},1)`; x.fillRect(bx, h - bh, bw, bh); for (let k = 0; k < 6; k++) { x.fillStyle = 'rgba(255,200,130,.7)'; x.fillRect(bx + Math.random() * bw, h - Math.random() * bh, 1.5, 1.5); } }
  });
  const farMat = new THREE.MeshBasicMaterial({ map: farTex, transparent: true, fog: false, depthWrite: false });
  for (let k = 0; k < 6; k++) {
    const far = new THREE.Mesh(new THREE.PlaneGeometry(1600, 200), farMat);
    const a = -1.4 + k * 0.55; far.position.set(Math.sin(a) * 1500 + 300, 60, -Math.cos(a) * 1500 - 400); far.lookAt(300, 60, -400);
    far.renderOrder = -5; root.add(far);
  }
  // 海（夕日を映す）
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshStandardMaterial({ color: 0x1f2434, roughness: 0.12, metalness: 0.6 }));
  sea.rotation.x = -Math.PI / 2; sea.position.y = -25; root.add(sea);
  // 地面（街の足元）
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x24232a, roughness: 0.3, metalness: 0.2 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(200, -24.5, -500); ground.scale.set(900, 3000, 1); root.add(ground);

  return { root, barrier, ...structures(root,conc,dark) };
}

// ---- 列車 ----
function loft(stations, ring = 28, colorFn) {
  // stations: [{z, w, h, b}] 半幅 w・下端 b・上端 b+h。断面は上が丸く下が平たい
  const m = ring, n = stations.length;
  const pos = [], colA = [], idx = [];
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const s = stations[i];
    for (let j = 0; j <= m; j++) {
      const a = (j / m) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const px = s.w * Math.sign(ca) * Math.pow(Math.abs(ca), 0.55);
      const py = sa >= 0 ? s.b + s.h * 0.55 + s.h * 0.45 * Math.pow(sa, 0.8) : s.b + s.h * 0.55 + s.h * 0.55 * -Math.pow(-sa, 0.35);
      pos.push(px, py, s.z);
      colorFn(px, py, s.z, s, c); colA.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) {
    const a = i * (m + 1) + j, b = a + 1, cc = a + m + 1, d = cc + 1;
    idx.push(a, b, cc, b, d, cc);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colA, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export function makeTrain() {
  const train = new THREE.Group();
  const body = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 });
  const white = new THREE.Color(0xe9ecef), grey = new THREE.Color(0x2c3036), glass = new THREE.Color(0x0b0f16);
  const cars = [];
  const chassis=new THREE.Group();train.add(chassis);
  const L = 25, gap = 1.1;
  for (let k = 0; k < 4; k++) {
    const z0 = k === 0 ? -1.5 : k * (L + gap);
    const st = [];
    if (k === 0) {
      // 先頭: 9m かけて細く長い鼻
      for (let i = 0; i <= 14; i++) {
        const u = i / 14, e = 1 - Math.pow(1 - u, 2.2);
        st.push({ z: z0 + u * 10, w: 0.25 + 1.4 * e, h: 0.4 + 2.75 * Math.pow(u, 0.7), b: 0.95 + 0.25 * (1 - u) });
      }
      st.push({ z: z0 + L + 1.5, w: 1.65, h: 3.15, b: 0.95 });
    } else {
      st.push({ z: z0, w: 1.55, h: 3.0, b: 1.0 }, { z: z0 + 0.4, w: 1.65, h: 3.15, b: 0.95 }, { z: z0 + L - 0.4, w: 1.65, h: 3.15, b: 0.95 }, { z: z0 + L, w: 1.55, h: 3.0, b: 1.0 });
    }
    const g = loft(st, 32, (x, y, z, s, c) => {
      const yy = y - s.b;
      if (k === 0 && z < z0 + 7.5 && yy > s.h * 0.55 && Math.abs(x) < s.w * 0.92) c.copy(glass);         // 大きな前面ガラス
      else if (yy > 1.55 && yy < 2.45 && (k > 0 || z > z0 + 9)) c.copy(glass);                              // 窓の帯
      else if (yy < 0.55) c.copy(grey);                                                                       // 下のスカート
      else if (yy > 2.95 && Math.abs(x) < 0.5) c.copy(grey);                                                  // 屋根の線
      else c.copy(white);
    });
    const mesh = new THREE.Mesh(g, body); mesh.castShadow = true; train.add(mesh);
    // 窓の中の灯（帯の内側に少し引っ込めた発光の板）
    {
      const wl = new THREE.Mesh(new THREE.PlaneGeometry(k === 0 ? 14 : L - 2, 0.5), new THREE.MeshBasicMaterial({ color: 0xffe9c4 }));
      for (const s of [-1, 1]) { const p = wl.clone(); p.position.set(s * 1.645, 0.95 + 1.95, z0 + (k === 0 ? 17 : L / 2)); p.rotation.y = s * Math.PI / 2; train.add(p); }
    }
    // 台車と車輪
    const bog = new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.5, metalness: 0.7 });
    const wheelG = new THREE.CylinderGeometry(0.43, 0.43, 0.18, 18); wheelG.rotateZ(Math.PI / 2);
    for (const bz of [z0 + 4.5, z0 + L - 4.5]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.45, 3.4), bog); frame.position.set(0, 0.62, bz); chassis.add(frame);
      for (const wz of [-1.1, 1.1]) for (const wx of [-0.78, 0.78]) {
        const w = new THREE.Mesh(wheelG, steelW); w.position.set(wx, 0.45, bz + wz); chassis.add(w); cars.push(w);
      }
    }
    // 連結部の幌
    if (k > 0) { const b = new THREE.Mesh(new THREE.BoxGeometry(2.9, 2.6, gap + 0.2), new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.8 })); b.position.set(0, 2.45, z0 - gap / 2); train.add(b); }
  }
  // 細長い LED のヘッドライト
  const led = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.06, 0.06), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  led.position.set(0, 1.55, 1.9); train.add(led);
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 3.2), new THREE.MeshBasicMaterial({ color: 0xbfe6ff })); l.position.set(s * 1.48, 1.7, 4.4); l.rotation.y = s * -0.32; train.add(l); }
  // 先頭の稜線・屋根の排熱グリル・客室の窓枠
  const trim = new THREE.MeshStandardMaterial({color:0x23303a, metalness:.7, roughness:.32});
  const paint = new THREE.MeshStandardMaterial({color:0xe18625, metalness:.46, roughness:.26});
  const batch=[];
  for (const side of [-1,1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(.055,.105,91),paint);
    stripe.position.set(side*1.62,2.42,54); train.add(stripe);
    for(let j=0;j<53;j++) batch.push([side*1.65,2.9,10+j*1.75,.06,.62,.3]);
    for(let j=0;j<15;j++) batch.push([side*.42,4.065,10+j*.18,.47,.12,.09]);
    const strut=new THREE.Mesh(new THREE.BoxGeometry(.14,1.56,2),trim);
    strut.position.set(side*.82,3.4,1.85);train.add(strut);
    const bar=new THREE.Mesh(new THREE.BoxGeometry(.09,.12,5.2),paint);
    bar.rotation.x=-.28;bar.position.set(side*.88,3.38,4.9);train.add(bar);
  }
  const ribs=new THREE.InstancedMesh(new THREE.BoxGeometry(),trim,batch.length);
  batch.forEach(([x,y,z,w,h,l],i)=>ribs.setMatrixAt(i,new THREE.Matrix4().makeScale(w,h,l).setPosition(x,y,z)));
  train.add(ribs);
  train.userData.wheels = cars;
  train.userData.chassis = chassis;
  return train;
}
const steelW = new THREE.MeshStandardMaterial({ color: 0x8c9096, roughness: 0.3, metalness: 0.95 });

// 救助デッキ（先頭の上に展開した台と固定具）
export function makeDeck() {
  const g = new THREE.Group();
  const plate = new THREE.MeshStandardMaterial({ color: 0x24272d, roughness: 0.3, metalness: 0.8 });
  const yel = new THREE.MeshStandardMaterial({ color: 0xe2b12a, roughness: 0.45, metalness: 0.3 });
  const amber = new THREE.MeshBasicMaterial({ color: 0xffb547 });
  // 床板（滑り止めの縞）
  const gripTex = canvasTex(64, 64, (x, w, h) => { x.fillStyle = '#2b2e34'; x.fillRect(0, 0, w, h); x.fillStyle = '#3d4149'; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) x.fillRect(i * 8 + (j % 2) * 4, j * 8, 5, 2); });
  gripTex.repeat.set(4, 3);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 2.2), new THREE.MeshStandardMaterial({ map: gripTex, roughness: 0.45, metalness: 0.7 }));
  floor.receiveShadow=true; floor.position.set(0, 0, 0); g.add(floor);
  // 足元の溝、締結ボルト、滑り止めのリブ
  const grooves=new THREE.InstancedMesh(new THREE.BoxGeometry(),plate,18);
  const bolts=new THREE.InstancedMesh(new THREE.CylinderGeometry(.027,.03,.018,6),yel,12);
  for(let i=0;i<18;i++){
    const x=i%2?1:-1;
    grooves.setMatrixAt(i,new THREE.Matrix4().makeScale(.45,.015,.025).setPosition(x*.86,.084,-.94+.23*Math.floor(i/2)));
    if(i<12)bolts.setMatrixAt(i,new THREE.Matrix4().setPosition(x*1.18,.088,-.98+.39*Math.floor(i/2)));
  }
  g.add(grooves,bolts);
  // 縁の黄色
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 2.2), yel); e.position.set(s * 1.32, 0.02, 0); g.add(e); }
  // 支持の腕（列車の屋根へ）
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 3.4), plate); arm.position.set(s * 1.0, -0.55, 1.9); arm.rotation.x = 0.32; g.add(arm);
  }
  // 腰のハーネスへ張る2本の固定索（低く・視界をふさがない）
  for (const s of [-1, 1]) {
    const a = new THREE.Vector3(s * 0.9, 0.08, 0.95), b = new THREE.Vector3(s * 0.16, 0.98, 0.12);
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, a.distanceTo(b), 6), new THREE.MeshStandardMaterial({ color: 0xe2b12a, roughness: 0.5 }));
    c.position.copy(a).add(b).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); g.add(c);
    const anchor = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.1, 10), plate); anchor.position.copy(a); g.add(anchor);
  }
  // ブーツの固定具
  const clampG = new THREE.BoxGeometry(0.22, 0.12, 0.34);
  const clamps = [];
  for (const s of [-1, 1]) { const c = new THREE.Mesh(clampG, plate); c.position.set(s * 0.3, 0.12, 0.05); g.add(c); clamps.push(c); const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.12), amber); l.position.set(s * 0.3, 0.19, -0.13); g.add(l); clamps.push(l); }
  g.userData.clamps = clamps;
  return g;
}

// 質感ごとに描画を一括。壊れた部材の行列だけを変更する。
function structures(root,concrete,iron) {
  const glassTex=canvasTex(512,512,(x,w,h)=>{
    const sky=x.createLinearGradient(0,0,0,h);
    sky.addColorStop(0,'#7298b2'); sky.addColorStop(.44,'#c28572');sky.addColorStop(1,'#16273a');
    x.fillStyle=sky;x.fillRect(0,0,w,h);
    const random=rng(9);
    for(let i=0;i<8;i++)for(let j=0;j<8;j++){
      const u=i*64,v=j*64;
      x.fillStyle=random()<.18?'#ffcd81':'rgba(12,30,51,'+(.25+random()*.6)+')';
      x.fillRect(u,v,64,64);
      x.fillStyle='#101924';x.fillRect(u,v,4,64);x.fillRect(u,v+49,64,15);
      x.fillStyle='#8aa4b0';x.fillRect(u+4,v,1,49);x.fillRect(u,v+50,64,1);
      x.fillStyle='#0e16234d';x.fillRect(u,v,64,random()*26);
    }
  });
  const steelTex=canvasTex(256,512,(x,w,h)=>{
    x.fillStyle='#163240';x.fillRect(0,0,w,h);
    for(let j=0;j<8;j++){
      const y=j*64;
      x.fillStyle='#437383';x.fillRect(14,y+1,228,61);
      x.fillStyle='#284855';x.fillRect(36,y+2,184,59);
      x.fillStyle='#80a6b2';x.fillRect(14,y,3,64);x.fillRect(220,y,3,64);
      for(const u of [23,229]) for(let k=0;k<4;k++){
        x.fillStyle='#192632';x.fillRect(u,y+k*16+4,6,4);
        x.fillStyle='#a9c0c5';x.fillRect(u,y+k*16+4,6,1);
      }
    }
    for(let i=0;i<1400;i++){x.fillStyle='rgba(18,21,25,.09)';x.fillRect(Math.random()*w,Math.random()*h,1,Math.random()*30);}
  });
  const signTex=canvasTex(256,128,(x,w,h)=>{
    x.fillStyle='#a8302d';x.fillRect(0,0,w,h);
    x.strokeStyle='#ffcba5';x.lineWidth=4;x.strokeRect(6,6,w-12,h-12);
    for(let i=0;i<3;i++){
      x.beginPath();x.moveTo(44+i*64,34);x.lineTo(78+i*64,64);x.lineTo(44+i*64,94);
      x.lineWidth=14;x.stroke();
    }
    x.fillStyle='#31182670';for(let i=0;i<h;i+=4)x.fillRect(0,i,w,1);
  });
  const band=canvasTex(256,64,(x,w,h)=>{
    x.fillStyle='#ffb130';x.fillRect(0,0,w,h);x.fillStyle='#181c21';
    for(let i=-64;i<w;i+=64){x.beginPath();x.moveTo(i,0);x.lineTo(i+24,0);x.lineTo(i+64,h);x.lineTo(i+40,h);x.fill();}
  });
  const materials={concrete,iron,
    glass:new THREE.MeshStandardMaterial({map:glassTex,emissiveMap:glassTex,emissive:0xffffff,emissiveIntensity:.46,metalness:.48,roughness:.18}),
    steel:new THREE.MeshStandardMaterial({map:steelTex,metalness:.52,roughness:.42,emissiveMap:steelTex,emissive:0x888888}),
    trim:new THREE.MeshStandardMaterial({color:0x9ea5a6,roughness:.34,metalness:.61}),
    band:new THREE.MeshBasicMaterial({map:band}),
    sign:new THREE.MeshBasicMaterial({map:signTex}),
    light:new THREE.MeshBasicMaterial({color:0x65efff}),red:new THREE.MeshBasicMaterial({color:0xff3820})};
  const parts=targets.map(()=>[]), cube=new THREE.BoxGeometry();
  const broken=new Set(), stressed=new Set();
  for(const name in materials){
    const list=[];
    for(const a of targets)for(const b of a.boxes) if(b.mat===name) list.push({a,b});
    const mesh=new THREE.InstancedMesh(cube,materials[name],list.length);
    list.forEach(({a,b},i)=>{
      const m=new THREE.Matrix4().makeRotationY(-trackAt(a.d).th);
      m.scale(new THREE.Vector3(b.w,b.h,b.l));
      m.setPosition(a.x+b.x*a.c-b.z*a.s,b.y,a.z+b.x*a.s+b.z*a.c);
      mesh.setMatrixAt(i,m);
      mesh.setColorAt(i,new THREE.Color(0xffffff));
      parts[a.id].push({mesh,i,m,b});
    });
    root.add(mesh);
  }
  const hidden=new THREE.Matrix4().makeScale(0,0,0).setPosition(0,-200,0);
  function set(id,down){
    for(const {mesh,i,m} of parts[id]){
      const a=targets[id];
      let mat=m;
      if(down){
        mat=hidden;
        if(a.kind==='tower'){
          // 外壁が落ち、セットバックした本体だけが残る
          mat=m.clone().scale(new THREE.Vector3(.72,1,.92));
          mat.elements[12]+=Math.sign(a.lat)*2.5;
        }
      }
      mesh.setMatrixAt(i,mat);
      mesh.instanceMatrix.needsUpdate=true;
    }
    if(down) broken.add(id);
  }
  // 荷重が集中したら塗装と窓をくすませる。色変更は損傷の段階ごと。
  const tint=new THREE.Color();
  function stress(id,stage){
    if(parts[id].stage===stage)return;
    parts[id].stage=stage;
    if(stage)stressed.add(id);
    tint.setRGB(1-stage*.08,1-stage*.18,1-stage*.21);
    for(const {mesh,i} of parts[id]){
      mesh.setColorAt(i,tint);mesh.instanceColor.needsUpdate=true;
    }
  }
  function reset(){
    for(const id of broken)set(id,false);
    for(const id of stressed)stress(id,0);
    broken.clear();stressed.clear();
  }
  return {breakPart(id){set(id,true);},reset,stress,parts};

}
