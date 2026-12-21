// ワイヤー（たわみ・震え・色）・火花・蒸気・雨・速さの筋
import * as THREE from 'three';

const SEG = 28;
export function makeWire() {
  // カメラに向く帯。中心線の点を毎フレーム書き換える
  const pos = new Float32Array((SEG + 1) * 2 * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const idx = []; for (let i = 0; i < SEG; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  g.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ color: 0xcfe8ff, side: THREE.DoubleSide, transparent: true, opacity: 1, depthWrite: false });
  const core = new THREE.Mesh(g, mat); core.frustumCulled = false; core.renderOrder = 3;
  const glowG = g.clone(); glowG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
  const glow = new THREE.Mesh(glowG, new THREE.MeshBasicMaterial({ color: 0x6fb8ff, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  glow.frustumCulled = false; glow.renderOrder = 2;
  const grp = new THREE.Group(); grp.add(glow, core); grp.visible = false;
  const pts = Array.from({ length: SEG + 1 }, () => new THREE.Vector3());
  const tmp = new THREE.Vector3(), side = new THREE.Vector3(), cam = new THREE.Vector3();
  function writeStrip(attr, w, camPos) {
    const a = attr.array;
    for (let i = 0; i <= SEG; i++) {
      const p = pts[i], q = pts[Math.min(SEG, i + 1)], r = pts[Math.max(0, i - 1)];
      tmp.subVectors(q, r).normalize();
      cam.subVectors(camPos, p).normalize();
      side.crossVectors(tmp, cam).normalize().multiplyScalar(w * (0.6 + 0.4 * Math.min(1, p.distanceTo(camPos) / 6)));
      a.set([p.x + side.x, p.y + side.y, p.z + side.z, p.x - side.x, p.y - side.y, p.z - side.z], i * 6);
    }
    attr.needsUpdate = true;
  }
  // a: 根元 b: 先 reach: 伸びた割合 sag: たわみ(m) amp: 震え(m) t: 時刻 broken: 切れた後の巻き戻り
  function update(a, b, o, camPos) {
    const { reach = 1, sag = 0.2, amp = 0, t = 0, color, glowA = 0.25, width = 0.018, whip = 0 } = o;
    grp.visible = reach > 0.001;
    if (!grp.visible) return;
    for (let i = 0; i <= SEG; i++) {
      const u = (i / SEG) * reach;
      const p = pts[i].lerpVectors(a, b, u);
      p.y -= Math.sin(Math.PI * (i / SEG)) * sag * reach;
      const vib = Math.sin(t * 90 + i * 1.7) * Math.sin(Math.PI * i / SEG) * amp;
      p.y += vib; p.x += Math.cos(t * 77 + i * 2.3) * amp * 0.6 * Math.sin(Math.PI * i / SEG);
      if (whip) { const k = i / SEG; p.y += Math.sin(t * 22 + k * 9) * whip * k; p.x += Math.cos(t * 18 + k * 7) * whip * k * 0.8; }
    }
    writeStrip(core.geometry.attributes.position, width, camPos);
    writeStrip(glow.geometry.attributes.position, width * 4.5, camPos);
    if (color) { core.material.color.copy(color); glow.material.color.copy(color); }
    glow.material.opacity = glowA;
  }
  return { grp, update };
}

// 小さな粒（火花・金属粉）。加算の点
export function makeSparks(max = 260) {
  const pos = new Float32Array(max * 3), col = new Float32Array(max * 3);
  const vel = new Float32Array(max * 3), life = new Float32Array(max);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const tex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,220,160,.9)'); gr.addColorStop(1, 'rgba(255,120,40,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
  const m = new THREE.PointsMaterial({ size: 0.09, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 4;
  let head = 0;
  function emit(p, v, n, spread = 3, c = [1, 0.75, 0.4]) {
    for (let k = 0; k < n; k++) {
      const i = head; head = (head + 1) % max;
      pos.set([p.x, p.y, p.z], i * 3);
      vel.set([v.x + (Math.random() - 0.5) * spread, v.y + Math.random() * spread * 0.6, v.z + (Math.random() - 0.5) * spread], i * 3);
      col.set(c, i * 3); life[i] = 0.35 + Math.random() * 0.4;
    }
  }
  function step(dt) {
    for (let i = 0; i < max; i++) {
      if (life[i] <= 0) { pos[i * 3 + 1] = -999; continue; }
      life[i] -= dt;
      vel[i * 3 + 1] -= 9.8 * dt;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      const f = Math.max(0, life[i] / 0.6);
      col[i * 3 + 1] = 0.45 + 0.4 * f; col[i * 3 + 2] = 0.15 + 0.3 * f;
    }
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
  }
  return { pts, emit, step };
}

// 蒸気（柔らかい板）
export function makeSteam(max = 40) {
  const tex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(235,238,242,.55)'); gr.addColorStop(1, 'rgba(235,238,242,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const grp = new THREE.Group();
  const items = [];
  for (let i = 0; i < max; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
    s.visible = false; grp.add(s); items.push({ s, life: 0, v: new THREE.Vector3() });
  }
  let head = 0;
  function emit(p, v, n = 1) {
    for (let k = 0; k < n; k++) {
      const it = items[head]; head = (head + 1) % max;
      it.s.position.copy(p); it.v.copy(v).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, Math.random() * 0.5, (Math.random() - 0.5) * 0.4));
      it.life = 1; it.s.visible = true; it.s.scale.setScalar(0.12);
    }
  }
  function step(dt) {
    for (const it of items) {
      if (it.life <= 0) { it.s.visible = false; continue; }
      it.life -= dt * 1.3;
      it.s.position.addScaledVector(it.v, dt);
      it.s.scale.setScalar(0.12 + (1 - it.life) * 0.7);
      it.s.material.opacity = Math.max(0, it.life) * 0.6;
    }
  }
  return { grp, emit, step };
}

// 雨粒（風で後ろへ流れる短い線）。カメラの周りだけ
export function makeRain(n = 260) {
  const pos = new Float32Array(n * 6);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.LineBasicMaterial({ color: 0xcfd8e6, transparent: true, opacity: 0.28, depthWrite: false });
  const lines = new THREE.LineSegments(g, m); lines.frustumCulled = false;
  const P = []; for (let i = 0; i < n; i++) P.push(new THREE.Vector3((Math.random() - 0.5) * 18, Math.random() * 10, -Math.random() * 40 + 8));
  function step(dt, speed, cam) {
    const len = 0.15 + speed * 0.012;
    for (let i = 0; i < n; i++) {
      const p = P[i];
      p.z += (speed * 0.9 + 4) * dt; p.y -= 3 * dt;
      if (p.z > 10 || p.y < -1) { p.z = -40 + Math.random() * 6; p.y = Math.random() * 10; p.x = (Math.random() - 0.5) * 18; }
      pos.set([p.x, p.y, p.z, p.x, p.y + 0.02, p.z - len], i * 6);
    }
    g.attributes.position.needsUpdate = true;
    m.opacity = 0.08 + Math.min(0.25, speed * 0.003);
  }
  return { lines, step };
}
