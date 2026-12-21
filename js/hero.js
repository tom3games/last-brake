// 主人公（救助隊員）: MakeHuman の骨付きの体に、外骨格をコードで沿わせる。体の動きは骨への手続き＋IK
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();
const _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _q = Q(), _q2 = Q(), _q3 = Q(), _r1 = Q(), _r2 = Q();

export async function loadHero(url, onProgress) {
  const gltf = await new GLTFLoader().loadAsync(url, onProgress);
  const model = gltf.scene;
  const root = new THREE.Group();
  root.add(model);
  const bones = {};
  model.traverse(o => {
    if (o.isBone) bones[o.name] = o;
    if (o.isMesh) {
      o.castShadow = true; o.frustumCulled = false;
      const m = o.material; const n = (m.name || o.name).toLowerCase();
      if (n.includes('sportsuit')) { m.color.set(0x1d2026); m.roughness = 0.55; m.metalness = 0.15; }
      if (n.includes('shoes')) { m.color.set(0x15171a); m.roughness = 0.4; }
      if (n.includes('body')) { m.roughness = 0.55; }
      if (n.includes('ponytail')) { m.color.set(0x2a1d16); m.roughness = 0.45; o.userData.hair = true; }
      if (m.transparent) { m.alphaTest = 0.4; m.transparent = false; m.depthWrite = true; }
    }
  });
  // 首から下は黒いボディスーツと手袋（体の肌を塗りつぶす）。首の高さは骨から mesh の座標で出す
  model.updateMatrixWorld(true);
  model.traverse(o => {
    if (!o.isSkinnedMesh || !(o.material.name || o.name).toLowerCase().includes('body')) return;
    const neck = bones.neck_01.getWorldPosition(new THREE.Vector3()).applyMatrix4(new THREE.Matrix4().copy(o.matrixWorld).invert());
    const m = o.material;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uNeck = { value: neck.y - 0.035 * (neck.y > 2 ? 10 : 1) };
      sh.vertexShader = 'varying float vBY;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vBY = position.y;');
      sh.fragmentShader = 'varying float vBY; uniform float uNeck;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float suit = 1.0 - smoothstep(uNeck - 0.004, uNeck + 0.004, vBY);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.038, 0.045), suit);`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.42, suit);`);
    };
    m.needsUpdate = true;
  });
  // 向きと大きさ: つま先が -Z（前）、身長 1.70m
  root.updateMatrixWorld(true);
  const foot = bones.foot_l.getWorldPosition(V()), ball = bones.ball_l.getWorldPosition(V());
  if (ball.z > foot.z) model.rotation.y = Math.PI;
  root.updateMatrixWorld(true);
  const head = bones.head.getWorldPosition(V());
  const s = 1.58 / Math.max(0.1, head.y);
  model.scale.multiplyScalar(s);
  root.updateMatrixWorld(true);
  return { root, model, bones };
}

// ---- 外骨格 ----
function shell(r, len, arc = Math.PI * 1.25, segs = 14) {
  // 前を開けた筒の殻。+Y に沿う。開きの中心は -Z（後ろ）
  const g = new THREE.CylinderGeometry(r, r * 0.92, len, segs, 1, true, Math.PI - arc / 2 + Math.PI, arc);
  return g;
}
function cupG(r, sx = 1, sy = 1, sz = 1, phi = Math.PI) {
  const g = new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, phi * 0.5);
  g.scale(sx, sy, sz);
  return g;
}

export function buildExo(H, scene) {
  const B = H.bones;
  H.root.updateMatrixWorld(true);
  const plate = new THREE.MeshPhysicalMaterial({ color: 0x30343b, roughness: 0.34, metalness: 0.6, clearcoat: 0.9, clearcoatRoughness: 0.12 });
  const plate2 = new THREE.MeshStandardMaterial({ color: 0x5a606a, roughness: 0.3, metalness: 0.85 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f4f6, roughness: 0.4, emissive: 0x222428 });
  const amber = new THREE.MeshBasicMaterial({ color: 0xffb547 });
  const strap = new THREE.MeshStandardMaterial({ color: 0x0f1012, roughness: 0.8 });
  const parts = [];

  // 2つの骨の間に、その向きで部品を置いて骨に付ける
  const fwd = new THREE.Vector3(0, 0, -1);
  function seg(boneA, boneB, mesh, o = {}) {
    const a = B[boneA].getWorldPosition(V()), b = B[boneB].getWorldPosition(V());
    const dir = b.clone().sub(a); const len = dir.length(); dir.normalize();
    const z = fwd.clone().addScaledVector(dir, -fwd.dot(dir)).normalize().negate(); // 殻の開きを後ろに
    if (o.flip) z.negate();
    const x = new THREE.Vector3().crossVectors(dir, z).normalize();
    const m = new THREE.Matrix4().makeBasis(x, dir, z);
    mesh.quaternion.setFromRotationMatrix(m);
    mesh.position.copy(a).addScaledVector(dir, len * (o.at ?? 0.5));
    if (o.off) mesh.position.add(o.off);
    scene.add(mesh); mesh.updateMatrixWorld(true);
    B[boneA].attach(mesh);
    parts.push(mesh);
    return { len, dir };
  }
  function at(bone, mesh, pos, rot) {
    mesh.position.copy(pos); if (rot) mesh.rotation.copy(rot);
    scene.add(mesh); mesh.updateMatrixWorld(true); B[bone].attach(mesh); parts.push(mesh); return mesh;
  }
  const len = (a, b) => B[a].getWorldPosition(V()).distanceTo(B[b].getWorldPosition(V()));
  const wp = (n) => B[n].getWorldPosition(V());

  // 腕・脚の殻
  for (const sd of ['l', 'r']) {
    const s = sd === 'l' ? -1 : 1;
    const ua = len('upperarm_' + sd, 'lowerarm_' + sd), fa = len('lowerarm_' + sd, 'hand_' + sd);
    seg('upperarm_' + sd, 'lowerarm_' + sd, new THREE.Mesh(shell(0.058, ua * 0.62, Math.PI * 1.1), plate), { at: 0.42 });
    seg('lowerarm_' + sd, 'hand_' + sd, new THREE.Mesh(shell(0.05, fa * 0.78, Math.PI * 1.5), plate), { at: 0.5 });
    // 腕の制御装置（握り）: 前腕の外側の箱
    const ctl = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, fa * 0.42, 4, 10), plate2);
    seg('lowerarm_' + sd, 'hand_' + sd, ctl, { at: 0.58 });
    ctl.position.add(new THREE.Vector3(s * 0.045, 0.02, 0).applyQuaternion(ctl.quaternion.clone().invert()).multiplyScalar(0));
    // 白い識別線と琥珀の灯
    seg('lowerarm_' + sd, 'hand_' + sd, new THREE.Mesh(new THREE.BoxGeometry(0.012, fa * 0.6, 0.012), white), { at: 0.5, off: new THREE.Vector3(s * 0.052, 0.01, 0) });
    seg('lowerarm_' + sd, 'hand_' + sd, new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.02), amber), { at: 0.86, off: new THREE.Vector3(s * 0.035, 0.035, 0) });
    // 手袋（甲の装甲）
    seg('hand_' + sd, 'middle_01_' + sd, new THREE.Mesh(cupG(0.05, 1, 1.3, 0.6), plate), { at: 0.2 });
    // 肩
    const sh = new THREE.Mesh(cupG(0.07, 1.0, 0.75, 1.05, Math.PI * 1.1), plate);
    at('upperarm_' + sd, sh, wp('upperarm_' + sd).add(new THREE.Vector3(s * 0.02, 0.035, 0.0)));
    sh.rotation.z += s * -0.35; parts.push(sh);
    // 太もも・すね・膝
    const th = len('thigh_' + sd, 'calf_' + sd), cf = len('calf_' + sd, 'foot_' + sd);
    seg('thigh_' + sd, 'calf_' + sd, new THREE.Mesh(shell(0.088, th * 0.55, Math.PI * 1.0), plate), { at: 0.45, flip: true });
    seg('calf_' + sd, 'foot_' + sd, new THREE.Mesh(shell(0.064, cf * 0.7, Math.PI * 1.05), plate), { at: 0.45, flip: true });
    at('calf_' + sd, new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), plate2), wp('calf_' + sd).add(new THREE.Vector3(0, 0.01, -0.05)));
    seg('thigh_' + sd, 'calf_' + sd, new THREE.Mesh(new THREE.BoxGeometry(0.012, th * 0.5, 0.012), white), { at: 0.45, off: new THREE.Vector3(s * 0.088, 0, -0.01) });
    // 脚の補助の支柱（外側の細い棒）
    seg('calf_' + sd, 'foot_' + sd, new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, cf * 0.9, 6), plate2), { at: 0.5, off: new THREE.Vector3(s * 0.07, 0, 0) });
    // ブーツ
    seg('foot_' + sd, 'ball_' + sd, new THREE.Mesh(new THREE.CapsuleGeometry(0.06, len('foot_' + sd, 'ball_' + sd) * 0.9, 4, 10), plate), { at: 0.45 });
  }
  // 胸の装甲（前の曲面）
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.2, 22, 12, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.28, Math.PI * 0.4), plate);
  chest.scale.set(1.05, 1.2, 0.75);
  at('spine_03', chest, wp('spine_03').add(new THREE.Vector3(0, 0.05, -0.02)), new THREE.Euler(0, Math.PI, 0));
  // 腰のハーネス
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 28), strap); belt.scale.set(1, 0.78, 1);
  at('pelvis', belt, wp('pelvis').add(new THREE.Vector3(0, 0.08, 0)), new THREE.Euler(Math.PI / 2, 0, 0));
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.03), plate2);
  at('pelvis', buckle, wp('pelvis').add(new THREE.Vector3(0, 0.08, -0.125)));
  // 前腕外側のリールと手甲の射出口。ケーブルの始点はノズル先端。
  const reels={},rings={},ports={};
  for(const sd of ['l','r']){
    const s=sd==='l'?-1:1;
    const tube=new THREE.Mesh(new THREE.CylinderGeometry(.044,.057,.26,12),plate2);
    seg('lowerarm_'+sd,'hand_'+sd,tube,{at:.83,off:new THREE.Vector3(s*.046,0,.025)});
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.047,.008,6,16),new THREE.MeshBasicMaterial({color:0xffae39}));
    ring.rotation.x=Math.PI/2;ring.position.y=.119;tube.add(ring);
    const port=new THREE.Object3D();port.position.y=.14;tube.add(port);
    const reel=new THREE.Mesh(new THREE.CylinderGeometry(.074,.074,.074,16),plate);
    reel.position.set(0,-.045,.046);reel.rotation.x=Math.PI/2;tube.add(reel);
    ports[sd]=port;rings[sd]=ring;reels[sd]=reel;
  }
  // 背面ハーネスの左から発射順。通過後も4本の状態が見える位置に置く。
  const panel=at('spine_01',new THREE.Mesh(new THREE.BoxGeometry(.32,.105,.085),plate),
    wp('spine_01').add(new THREE.Vector3(0,.08,.126)),new THREE.Euler(-.35,0,0));
  const lamps=Array.from({length:4},(_,i)=>{
    const lamp=new THREE.Mesh(new THREE.BoxGeometry(.053,.06,.012),
      new THREE.MeshBasicMaterial({color:0x222934,toneMapped:false}));
    lamp.position.set((i-1.5)*.072,0,.045);panel.add(lamp);
    return lamp;
  });
  return {parts,reels,rings,ports,lamps};
}

// ---- 体の動き ----
function rotWorld(bone, qDelta) {
  bone.parent.getWorldQuaternion(_r1);
  _r2.copy(_r1).multiply(bone.quaternion);       // 今の world
  _r2.premultiply(qDelta);                       // 回した world
  bone.quaternion.copy(_r1.invert().multiply(_r2));
  bone.updateMatrixWorld(true);
}
function setWorldQuat(bone, qWorld) {
  bone.parent.getWorldQuaternion(_r1);
  bone.quaternion.copy(_r1.invert().multiply(qWorld));
  bone.updateMatrixWorld(true);
}
function aimBone(bone, child, targetWorld) {
  const a = bone.getWorldPosition(_a), b = child.getWorldPosition(_b);
  const from = _c.subVectors(b, a).normalize(), to = _d.subVectors(targetWorld, a).normalize();
  _q3.setFromUnitVectors(from, to);
  rotWorld(bone, _q3);
}
// 2本の骨の IK（根元・中間・先）。pole の向きへ中間を曲げる
function ik2(b1, b2, b3, target, pole) {
  const p1 = b1.getWorldPosition(V()), p2 = b2.getWorldPosition(V()), p3 = b3.getWorldPosition(V());
  const l1 = p1.distanceTo(p2), l2 = p2.distanceTo(p3);
  const toT = target.clone().sub(p1); let d = toT.length();
  d = Math.min(Math.max(d, Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-3);
  const dir = toT.normalize();
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const pn = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  const mid = p1.clone().addScaledVector(dir, l1 * cosA).addScaledVector(pn, l1 * sinA);
  aimBone(b1, b2, mid);
  aimBone(b2, b3, p1.clone().addScaledVector(dir, d));
}

export function makeRig(H) {
  const B = H.bones;
  const names = Object.keys(B);
  const rest = {}; for (const n of names) rest[n] = { q: B[n].quaternion.clone(), p: B[n].position.clone() };
  // 立ち姿の基準（足首の位置・足の向き・頭の向き）を world で覚える（root の中の座標で）
  H.root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(H.root.matrixWorld).invert();
  const loc = (n) => B[n].getWorldPosition(V()).applyMatrix4(inv);
  const footL = loc('foot_l'), footR = loc('foot_r');
  const restLocalQ = {};
  const rootQinv = H.root.getWorldQuaternion(Q()).invert();
  for (const n of ['foot_l', 'foot_r', 'head', 'hand_l', 'hand_r']) restLocalQ[n] = rootQinv.clone().multiply(B[n].getWorldQuaternion(Q()));
  const shoulderL = loc('upperarm_l'), shoulderR = loc('upperarm_r');
  const pelvis0 = loc('pelvis');
  // 足を少し開いた構え
  footL.x -= 0.07; footR.x += 0.07; footL.z -= 0.06; footR.z += 0.12;

  const st = { crouch: 0.3, lean: 0.25, shift: 0, twist: 0, roll: 0, hL: null, hR: null, kneel: 0, breath: 0, shake: 0, relax: 0, flingL: 0, flingR: 0 };
  const tmpM = new THREE.Matrix4();

  function toWorld(v) { return v.clone().applyMatrix4(H.root.matrixWorld); }
  function rootDirWorld(x, y, z) { return new THREE.Vector3(x, y, z).applyQuaternion(H.root.getWorldQuaternion(Q())); }

  // pose: 0〜1 の値の組。毎フレーム呼ぶ
  function apply(p, t) {
    for (const n of names) { B[n].quaternion.copy(rest[n].q); B[n].position.copy(rest[n].p); }
    H.root.updateMatrixWorld(true);
    const up = rootDirWorld(0, 1, 0), fw = rootDirWorld(0, 0, -1), rt = rootDirWorld(1, 0, 0);
    // 骨盤: 沈む・左右へ逃げる・小刻みに震える
    const tremble = p.shake * 0.006;
    const drop = 0.05 + p.crouch * 0.2 + p.kneel * 0.41;
    const pelvisDelta = new THREE.Vector3(p.shift * 0.09 + Math.sin(t * 47) * tremble, -drop + Math.sin(t * 2.1) * 0.004 * (1 - p.shake), 0.04 + p.crouch * 0.07 + Math.cos(t * 53) * tremble);
    const wd = pelvisDelta.clone().applyQuaternion(H.root.getWorldQuaternion(Q()));
    const pr = B.pelvis.parent;
    const pq = pr.getWorldQuaternion(Q()).invert(); const ps = pr.getWorldScale(V());
    B.pelvis.position.add(wd.applyQuaternion(pq).divide(ps));
    B.pelvis.updateMatrixWorld(true);
    // 腰をひねる（強い側へ胸が持っていかれる）
    rotWorld(B.pelvis, _q.setFromAxisAngle(up, -p.shift * 0.12));
    // 背骨: 前傾・横への傾き・胸のひねり・呼吸
    const lean = 0.1 + p.lean * 0.42 + p.kneel * 0.2;
    for (const [n, k] of [['spine_01', 0.35], ['spine_02', 0.35], ['spine_03', 0.3]]) {
      rotWorld(B[n], _q.setFromAxisAngle(rt, -lean * k + (n === 'spine_03' ? Math.sin(t * 2.1) * 0.015 * (1 + p.breath) : 0)));
      rotWorld(B[n], _q.setFromAxisAngle(fw, p.roll * 0.18 * k));
      rotWorld(B[n], _q.setFromAxisAngle(up, p.twist * 0.22 * k));
    }
    // 肩: 引かれる側の鎖骨が外へ
    rotWorld(B.clavicle_l, _q.setFromAxisAngle(fw, -0.12 * p.pullL));
    rotWorld(B.clavicle_r, _q.setFromAxisAngle(fw, 0.12 * p.pullR));
    // 停止後は両肩を一緒に持ち上げ、ゆっくり落とす。
    const breath=p.relax*(.5+.5*Math.sin(t*5.3));
    rotWorld(B.clavicle_l,_q.setFromAxisAngle(fw,breath*.25));
    rotWorld(B.clavicle_r,_q.setFromAxisAngle(fw,-breath*.25));
    // 頭は進む向きを保つ（体が傾いても水平に近く）
    const headQ = H.root.getWorldQuaternion(Q()).multiply(restLocalQ.head);
    const tiltQ = Q().setFromAxisAngle(rt, -0.12 - p.lean * 0.05 + p.kneel * 0.1 - .34*p.relax + .07*breath + Math.sin(t * 31) * p.shake * 0.01);
    setWorldQuat(B.head, tiltQ.multiply(headQ));
    // 脚: 足首は床に固定・膝は前へ
    for (const [sd, foot] of [['l', footL], ['r', footR]]) {
      let tgt = foot.clone();
      if (p.kneel > 0 && sd === 'r') tgt = foot.clone().add(new THREE.Vector3(0, -0.05*p.kneel, 0.29 * p.kneel));
      const target = toWorld(tgt).add(up.clone().multiplyScalar(0.085));
      const pole = fw.clone().add(rt.clone().multiplyScalar(sd === 'l' ? -0.25 : 0.25));
      ik2(B['thigh_' + sd], B['calf_' + sd], B['foot_' + sd], target, pole);
      setWorldQuat(B['foot_' + sd], H.root.getWorldQuaternion(Q()).multiply(restLocalQ['foot_' + sd]));
    }
    // 腕: 握り（手）の位置へ IK
    for (const sd of ['l', 'r']) {
      const s = sd === 'l' ? -1 : 1;
      const pull = sd === 'l' ? p.pullL : p.pullR, fling = sd === 'l' ? p.flingL : p.flingR;
      const sh = sd === 'l' ? shoulderL : shoulderR;
      const aim=p['aim'+sd]||0;
      // 発射は前へ伸ばし、張力がかかると肩ごと後ろへ引かれる。
      const brace=p[sd==='l'?'braceL':'braceR']||0;
      const base=new THREE.Vector3(sh.x+s*(.18+pull*.29),
        sh.y-drop-.34+pull*.31+aim*.23,sh.z-.24-pull*.18+brace*.83);
      base.x += s * fling * 0.32; base.y += fling * 0.28; base.z += fling * 0.12;
      if (p.kneel > 0) { base.lerp(new THREE.Vector3(s * 0.16, pelvis0.y - 0.25, -0.3), p.kneel * 0.8); }
      if (p.relax > 0) { base.lerp(new THREE.Vector3(sh.x + s * 0.06, pelvis0.y - .46, sh.z - .35), p.relax); }
      base.x += Math.sin(t * (61 + s * 7)) * p.shake * 0.008 * (0.4 + pull); base.y += Math.cos(t * 57) * p.shake * 0.008 * (0.4 + pull);
      const target = toWorld(base);
      const pole = rootDirWorld(s * 0.6, -0.5, 0.8).normalize();
      ik2(B['upperarm_' + sd], B['lowerarm_' + sd], B['hand_' + sd], target, pole);
      // 手首: 握りの向き（指を内側へ）
      rotWorld(B['hand_' + sd], _q.setFromAxisAngle(fw, s * (0.2 + pull * 0.25)));
      // 指を握る
      for (const f of ['index', 'middle', 'ring', 'pinky']) for (const k of ['01', '02', '03']) {
        const b = B[`${f}_${k}_${sd}`]; if (b) rotWorld(b, _q.setFromAxisAngle(rt, -(0.55 + pull * 0.35)));
      }
    }
  }
  return { apply, st };
}

// 髪（ポニーテール）を風と速さで揺らす
export function hairWind(H, uni) {
  H.model.traverse(o => {
    if (!o.isMesh || !o.userData.hair) return;
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    const m = o.material;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uWind = uni.wind; sh.uniforms.uTime = uni.time;
      sh.uniforms.uBB0 = { value: bb.min.clone() }; sh.uniforms.uBB1 = { value: bb.max.clone() };
      sh.vertexShader = 'uniform float uWind; uniform float uTime; uniform vec3 uBB0; uniform vec3 uBB1;\n' + sh.vertexShader.replace('#include <skinning_vertex>', `#include <skinning_vertex>
        {
          vec3 rel = (position - uBB0) / max(uBB1 - uBB0, vec3(1e-4));
          // 後ろ（-Z が前なので +Z 側）かつ下の方ほど大きく揺れる
          float w = smoothstep(0.45, 1.0, rel.z) * smoothstep(0.85, 0.2, rel.y);
          float sp = uWind;
          transformed.x += sin(uTime * (9.0 + sp * 6.0) + rel.y * 6.0) * 0.018 * w * (0.4 + sp);
          transformed.y += (sin(uTime * 13.0 + rel.y * 9.0) * 0.008 + 0.04 * sp) * w;
          transformed.z += 0.07 * sp * w * (uBB1.z - uBB0.z) * 3.0;
        }`);
    };
    m.needsUpdate = true;
  });
}
