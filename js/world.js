import * as THREE from "../vendor/three.module.min.js";
import { trackAt, targets, deckZ, D0, D1, registerSurfaces } from "./targets.js";
import { P } from './core.js';
import { CAR, GAP, NOSE, fronts, EDGE, HEIGHT, SPAN } from './overrun.js';
import { indexSurfaces } from './surfaces.js';
export { trackAt };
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
  if(typeof document==='undefined')return new THREE.Texture();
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

// 先頭から見た赤い標識とカメラ側の裏面。割れ目で文字のUVも分割して飛ばす。
function makeStop(root,stripe,dark){
  const group=new THREE.Group();
  pointAt(P.len-NOSE,0,0,group.position);group.rotation.y=-_t.th;root.add(group);
  const tex=canvasTex(1024,512,(x,w,h)=>{
    x.fillStyle='#ac100e';x.fillRect(0,0,w,h);
    x.fillStyle='#ef2516';x.fillRect(14,14,w-28,h-28);
    x.strokeStyle='#fff9ed';x.lineWidth=15;x.strokeRect(28,28,w-56,h-56);
    x.fillStyle='#fff9ed';x.textAlign='center';x.textBaseline='middle';
    x.font='900 354px "Hiragino Sans","Noto Sans JP",sans-serif';
    x.fillText('停止',w/2,h*.53);
    for(const u of [70,w-70])for(const v of [70,h-70]){
      x.fillStyle='#472930';x.beginPath();x.arc(u,v,13,0,Math.PI*2);x.fill();
      x.fillStyle='#eee';x.beginPath();x.arc(u,v-3,8,0,Math.PI*2);x.fill();
    }
  });
  const red=new THREE.MeshBasicMaterial({map:tex,toneMapped:false,side:THREE.DoubleSide});
  // 走行時は表、落下カットは裏から読む。
  red.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
      THREE.ShaderChunk.map_fragment.replace('vMapUv','(gl_FrontFacing ? vMapUv : vec2(1.-vMapUv.x,vMapUv.y))'));
  };
  const lamp=new THREE.MeshBasicMaterial({color:0xff3a13,toneMapped:false});
  const parts=[];
  function part(mesh,x,y,z,side,lift,spin){
    const base=new THREE.Vector3(x,y,z);
    mesh.position.copy(base);group.add(mesh);
    parts.push({mesh,base,side,lift,spin});
  }
  for(const s of [-1,1]){
    const pos=[],uv=[],idx=[];
    const seam=[0,.17,-.1,.28,-.05,.08,0];
    seam.forEach((cut,i)=>{
      const v=i/(seam.length-1),j=i*2;
      for(const x of [cut,s*2.6]){
        pos.push(x-s*1.3,(v-.5)*2.6,0);
        uv.push(.5+x/5.2,v);
      }
      if(i)idx.push(...(s>0?[j-2,j-1,j,j,j-1,j+1]:[j,j-1,j-2,j+1,j-1,j]));
    });
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);
    part(new THREE.Mesh(g,red),s*1.3,3.55,0,s,6+s,2.9);
    part(new THREE.Mesh(new THREE.BoxGeometry(.32,3.95,.35),dark),s*1.95,2,-.28,s,2,4.2);
    part(new THREE.Mesh(new THREE.BoxGeometry(4.7,.62,.4),stripe),s*2.35,1.38,-.22,s,3-s,5.3);
    part(new THREE.Mesh(new THREE.BoxGeometry(1.45,.19,.28),lamp),s*3.8,1.84,0,s,5,7);
  }
  function update(t,speed){
    group.visible=t<2.6;
    for(const {mesh,base,side,lift,spin} of parts){
      mesh.position.copy(base);
      mesh.position.x+=side*(5+speed*.08)*t;
      mesh.position.y+=lift*t-4.905*t*t;
      mesh.position.z-=(speed*.68+lift)*t;
      mesh.rotation.set(spin*t,side*t*2.3,side*spin*t*.7);
    }
  }
  return {update};
}

// ---- 都市・海・高架 ----
export function makeWorld(renderer, quality) {
  const root = new THREE.Group();
  const R = rng(7);


  // 濡れたコンクリート
  const concTex = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#6d6a6c'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const g = 80 + Math.random() * 60 | 0; x.fillStyle = `rgba(${g},${g},${g + 4},.25)`; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    x.fillStyle = 'rgba(30,30,34,.45)'; for (let i = 0; i < 8; i++) x.fillRect(0, i * 32, w, 1);
  });
  const conc = new THREE.MeshStandardMaterial({ map: concTex, color: 0x8a8790, roughness: 0.32, metalness: 0.05, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2b31, roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.22, metalness: 0.9, side: THREE.DoubleSide });

  // 切れ目は先頭の鼻が標識を通過してから4m。末端の4径間だけ個別に動かす。
  const end = P.len-NOSE+EDGE;
  const sleeperTex = canvasTex(64,64,x=>{
    x.fillStyle='#3b3a3e';x.fillRect(0,0,64,64);
    x.fillStyle='#56545a';x.fillRect(0,0,64,22);
  });
  const sleepers = new THREE.MeshStandardMaterial({map:sleeperTex,roughness:.5,side:THREE.DoubleSide});
  const stripeTex = canvasTex(128,64,x=>{
    x.fillStyle='#ffb719';x.fillRect(0,0,128,64);
    x.fillStyle='#17181b';
    for(let i=-64;i<128;i+=64){
      x.beginPath();x.moveTo(i,0);x.lineTo(i+32,0);x.lineTo(i+82,64);x.lineTo(i+50,64);x.fill();
    }
  });
  stripeTex.repeat.x=2;
  const stripe = new THREE.MeshStandardMaterial({map:stripeTex,roughness:.45});
  function road(group,from,to){
    function band(profile,material,step=4,uv=.1,anchor=['ground',8]){
      const mesh=new THREE.Mesh(sweep(profile,from,to,step,uv),material);
      mesh.userData.anchor=anchor;
      group.add(mesh);
    }
    band([[-6.4,-1.6],[-6.4,0],[6.4,0],[6.4,-1.6]],conc);
    band([[6.4,-1.6],[-6.4,-1.6]],dark);
    for(const s of [-1,1]){
      band([[s*6.4,-1.6],[s*6.5,.9],[s*6.3,1],[s*6.2,0]],conc,4,.1,['parapet',2]);
      const x=s*.75;
      band([[x-.05,0],[x-.05,.16],[x+.05,.16],[x+.05,0]],steel,4,.1,['rail',5]);
    }
    band([[-1.4,.02],[1.4,.02]],sleepers,2,1.2);
  }
  const spans=fronts.map((_,i)=>{
    const group=new THREE.Group(),d=end-SPAN*i;
    road(group,d-SPAN,d);
    const cap=new THREE.Mesh(new THREE.BoxGeometry(12.8,1.6,.12),i?conc:stripe);
    pointAt(d,0,-.8,cap.position);cap.rotation.y=-_t.th;
    group.add(cap);root.add(group);
    return group;
  });
  const fixedEnd=end-SPAN*spans.length;
  road(root,D0+20,fixedEnd);
  const pierG = new THREE.CylinderGeometry(1.3,1.9,HEIGHT-1.5,12);
  const piers = [];
  for(let d=D0+40;d<fixedEnd;d+=32)piers.push(d);
  const pierI = new THREE.InstancedMesh(pierG,conc,piers.length);
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1,1,1);
  piers.forEach((d,i)=>{
    pointAt(d,0,-(HEIGHT+1.5)/2,v);
    pierI.setMatrixAt(i,m4.compose(v,q,sc));
  });
  pierI.userData.anchor=['pier',4];root.add(pierI);
  for(let i=0;i<spans.length;i++){
    const pier=new THREE.Mesh(pierG,conc);
    pointAt(end-SPAN*(i+.5),0,-(HEIGHT+1.5)/2,pier.position);
    pier.userData.anchor=pierI.userData.anchor;spans[i].add(pier);
  }
  const barrier=makeStop(root,stripe,dark);
  function collapse(times){
    spans.forEach((span,i)=>{
      const t=times?.[i]||0;
      span.position.y=-6.3*t*t;
      span.position.x=(i%2 ? -1 : 1)*2.4*t*t;
      span.visible=span.position.y>-HEIGHT;
    });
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
    pointAt(d, lat, -HEIGHT, v); trackAt(d, _t); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -_t.th + (R() - 0.5) * 0.3);
    m4.compose(v, q, new THREE.Vector3(w, h+HEIGHT-24, dep)); bI.setMatrixAt(i, m4);
    col.setHSL(0.6 + R() * 0.08, 0.08, 0.55 + R() * 0.3); bI.setColorAt(i, col);
  }
  bI.userData.anchor=['building',.65];root.add(bI);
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
  sea.rotation.x = -Math.PI / 2; sea.position.y = -HEIGHT-1; sea.userData.anchor=['seabed',64];root.add(sea);
  // 高架下の大通り。車線、横断歩道、車の灯で落下中の高さと移動量を見せる。
  const street=canvasTex(1024,1024,(x,w,h)=>{
    x.fillStyle='#363441';x.fillRect(0,0,w,h);
    for(const u of [0,620]){
      x.fillStyle='#918182';x.fillRect(u,0,404,h);
      x.fillStyle='#5a5460';x.fillRect(u,0,390,h);
      x.fillStyle='#262637';x.fillRect(u,352,404,80);
    }
    for(const y of [352,1024]){
      x.fillStyle='#272935';x.fillRect(0,y-150,w,114);
      x.fillStyle='#ffc557';x.fillRect(0,y-95,w,2);
      for(let i=0;i<w;i+=41){
        x.fillStyle='#d3d3c2';x.fillRect(i,y-122,21,2);x.fillRect(i,y-68,21,2);
      }
      for(let i=410;i<618;i+=14){
        x.fillStyle='#e0dacf';x.fillRect(i,y-177,8,22);x.fillRect(i,y-31,8,22);
      }
    }
    for(let i=0;i<h;i+=36){
      if(i>175&&i<325||i>842)continue;
      x.fillStyle='#ffd993';x.fillRect(510,i,4,36);
      x.fillStyle='#b7bebf';
      for(const u of [437,475,549,587])x.fillRect(u,i,2,21);
      if(i%108===0)for(const u of [398,619]){
        x.fillStyle='#ffb558';x.fillRect(u,i,6,6);
      }
      if(i%72===0){
        const u=R()<.5?449:561;
        x.fillStyle='#141522';x.fillRect(u,i,16,32);
        x.fillStyle='#ff5032';x.fillRect(u,i,16,4);
        x.fillStyle='#ffedc2';x.fillRect(u,i+29,16,3);
      }
    }
  });
  street.repeat.set(9,20);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(900,2000),new THREE.MeshBasicMaterial({map:street}));
  pointAt(P.len,0,-HEIGHT,ground.position);
  ground.rotation.set(-Math.PI/2,-_t.th,0,'YXZ');ground.userData.anchor=['street',64];root.add(ground);
  const blocks=new THREE.InstancedMesh(bG,bMat,48);
  for(let i=0;i<48;i++){
    const side=i%2?1:-1,d=P.len+18+Math.floor(i/2)*25;
    pointAt(d,side*(side<0?22:42),-HEIGHT,v);
    q.setFromAxisAngle(new THREE.Vector3(0,1,0),-_t.th);
    blocks.setMatrixAt(i,m4.compose(v,q,sc.set(16,14+R()*54,16+R()*7)));
  }
  blocks.userData.anchor=bI.userData.anchor;root.add(blocks);
  // 沿線のビル・鉄脚を地上まで延長する。
  const bases=targets.filter(a=>a.boxes.length && !['fence','roof','vault','building'].includes(a.kind));
  const supports=new THREE.InstancedMesh(bG,conc,bases.length);
  bases.forEach((a,i)=>{
    const b=a.boxes[0];
    v.set(a.x,-HEIGHT,a.z);
    q.setFromAxisAngle(new THREE.Vector3(0,1,0),-trackAt(a.d).th);
    supports.setMatrixAt(i,m4.compose(v,q,sc.set(b.w,HEIGHT+b.min[1],b.l)));
  });
  supports.userData.anchor=['foundation',3];root.add(supports);
  registerSurfaces(add=>indexSurfaces(root,add));
  return { root, barrier, collapse, ...structures(root,conc,dark) };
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
  // 先頭の稜線・屋根の排熱グリル・客室の窓枠
  const trim = new THREE.MeshStandardMaterial({color:0x23303a, metalness:.7, roughness:.32});
  const paint = new THREE.MeshStandardMaterial({color:0xe18625, metalness:.46, roughness:.26});
  const wheels=[],cars=[],chassis=[];
  const L=CAR,gap=GAP;
  for(const [k,z0] of fronts.entries()){
    const pivot=new THREE.Group(),car=new THREE.Group(),gear=new THREE.Group();
    pivot.position.z=z0;car.position.z=-z0;
    train.add(pivot);pivot.add(car);car.add(gear);
    cars.push(pivot);chassis.push(gear);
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
    const mesh = new THREE.Mesh(g, body); mesh.castShadow = true; car.add(mesh);
    // 窓の中の灯（帯の内側に少し引っ込めた発光の板）
    {
      const wl = new THREE.Mesh(new THREE.PlaneGeometry(k === 0 ? 14 : L - 2, 0.5), new THREE.MeshBasicMaterial({ color: 0xffe9c4 }));
      for (const s of [-1, 1]) { const p = wl.clone(); p.position.set(s * 1.645, 0.95 + 1.95, z0 + (k === 0 ? 17 : L / 2)); p.rotation.y = s * Math.PI / 2; car.add(p); }
    }
    // 台車と車輪
    const bog = new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.5, metalness: 0.7 });
    const wheelG = new THREE.CylinderGeometry(0.43, 0.43, 0.18, 18); wheelG.rotateZ(Math.PI / 2);
    for (const bz of [z0 + 4.5, z0 + L - 4.5]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.45, 3.4), bog); frame.position.set(0, 0.62, bz); gear.add(frame);
      for (const wz of [-1.1, 1.1]) for (const wx of [-0.78, 0.78]) {
        const w = new THREE.Mesh(wheelG, steelW); w.position.set(wx, 0.45, bz + wz); gear.add(w); wheels.push(w);
      }
    }
    // 連結部の幌
    if (k > 0) { const b = new THREE.Mesh(new THREE.BoxGeometry(2.9, 2.6, gap + 0.2), new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.8 })); b.position.set(0, 2.45, z0 - gap / 2); car.add(b); }
    const batch=[];
    const start=k===0?8.5:z0+1, end=z0+L-1;
    for(const side of [-1,1]){
      const stripe=new THREE.Mesh(new THREE.BoxGeometry(.055,.105,end-start),paint);
      stripe.position.set(side*1.62,2.42,(start+end)/2);car.add(stripe);
      for(let z=start+.5;z<end;z+=1.75)batch.push([side*1.65,2.9,z,.06,.62,.3]);
      if(!k)for(let j=0;j<15;j++)batch.push([side*.42,4.065,10+j*.18,.47,.12,.09]);
    }
    const ribs=new THREE.InstancedMesh(new THREE.BoxGeometry(),trim,batch.length);
    batch.forEach(([x,y,z,w,h,l],i)=>ribs.setMatrixAt(i,new THREE.Matrix4().makeScale(w,h,l).setPosition(x,y,z)));
    car.add(ribs);
  }
  const lead=cars[0].children[0];
  // 細長い LED のヘッドライト
  const led = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.06, 0.06), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  led.position.set(0, 1.55, 1.9); lead.add(led);
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 3.2), new THREE.MeshBasicMaterial({ color: 0xbfe6ff })); l.position.set(s * 1.48, 1.7, 4.4); l.rotation.y = s * -0.32; lead.add(l); }
  for (const side of [-1,1]) {
    const strut=new THREE.Mesh(new THREE.BoxGeometry(.14,1.56,2),trim);
    strut.position.set(side*.82,3.4,deckZ);lead.add(strut);
    const bar=new THREE.Mesh(new THREE.BoxGeometry(.09,.12,5.2),paint);
    bar.rotation.x=-.35;bar.position.set(side*.88,3.07,deckZ-2.2);lead.add(bar);
  }
  train.userData={wheels,chassis,cars,lead};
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
    targets[id].sway=0;
    for(const {mesh,i,m} of parts[id]){
      mesh.setMatrixAt(i,down?hidden:m);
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
  const moving=new Set(),shifted=new THREE.Matrix4();
  function sway(id,offset){
    if(targets[id].fixed||broken.has(id))return;
    targets[id].sway=offset;
    for(const {mesh,i,m} of parts[id]){
      shifted.copy(m).elements[12]+=offset;
      mesh.setMatrixAt(i,shifted);mesh.instanceMatrix.needsUpdate=true;
    }
    moving.add(id);
  }
  function settle(){
    for(const id of moving)if(!broken.has(id))set(id,false);
    moving.clear();
  }
  function reset(){
    settle();
    for(const id of broken)set(id,false);
    for(const id of stressed)stress(id,0);
    broken.clear();stressed.clear();
  }
  return {breakPart(id){set(id,true);},reset,stress,sway,settle,parts};

}
