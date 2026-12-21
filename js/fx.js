// ワイヤー（たわみ・震え・色）・火花・蒸気・雨・速さの筋
import * as THREE from 'three';

const SEG = 36;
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
  const glow = new THREE.Mesh(glowG, new THREE.MeshBasicMaterial({ color: 0x6fb8ff, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide }));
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
      side.crossVectors(tmp, cam).normalize().multiplyScalar(w * Math.max(.72, p.distanceTo(camPos) * .063));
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
      const u = (i / SEG) ** 1.6 * reach;
      const p = pts[i].lerpVectors(a, b, u);
      p.y -= Math.sin(Math.PI * (i / SEG)) * sag * reach;
      const vib = Math.sin(t * 90 + i * 1.7) * Math.sin(Math.PI * i / SEG) * amp;
      p.y += vib; p.x += Math.cos(t * 77 + i * 2.3) * amp * 0.6 * Math.sin(Math.PI * i / SEG);
      if (whip) { const k = i / SEG; p.y += Math.sin(t * 22 + k * 9) * whip * k; p.x += Math.cos(t * 18 + k * 7) * whip * k * 0.8; }
    }
    writeStrip(core.geometry.attributes.position, width, camPos);
    writeStrip(glow.geometry.attributes.position, width * 1.7, camPos);
    if (color) { core.material.color.copy(color); glow.material.color.set(0x10161b); }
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
export function makeSteam(max = 40, size = .7, color = 0xffffff) {
  const tex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(235,238,242,.55)'); gr.addColorStop(1, 'rgba(235,238,242,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const grp = new THREE.Group();
  const items = [];
  for (let i = 0; i < max; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ color, map: tex, transparent: true, depthWrite: false, opacity: 0 }));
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
      it.life -= dt * (size>1 ? .72 : 1.3);
      it.s.position.addScaledVector(it.v, dt);
      it.s.scale.setScalar(0.12 + (1 - it.life) * size);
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
  const P = []; for (let i = 0; i < n; i++) P.push(new THREE.Vector3((Math.random() - 0.5) * 18, Math.random() * 12, Math.random() * 40 - 5));
  function step(dt, speed, cam) {
    const len = 0.15 + speed * 0.012;
    for (let i = 0; i < n; i++) {
      const p = P[i];
      p.z += (speed * 0.9 + 4) * dt; p.y -= 3 * dt;
      if (p.z > 35 || p.y < -1) { p.z = -5 + Math.random() * 4; p.y = Math.random() * 12; p.x = (Math.random() - 0.5) * 18; }
      pos.set([p.x, p.y, p.z, p.x, p.y + 0.02, p.z - len], i * 6);
    }
    g.attributes.position.needsUpdate = true;
    m.opacity = 0.08 + Math.min(0.25, speed * 0.003);
  }
  return { lines, step };
}

// 街の座標で飛ぶ破片。車両と一緒に移動させない。
export function makeDebris(parent,small){
  const count=small?64:128;
  const chips=new THREE.InstancedMesh(new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial({roughness:.65,metalness:.2}),count);
  chips.frustumCulled=false;
  const pieces=Array.from({length:count},()=>({obj:new THREE.Object3D(),v:new THREE.Vector3(),spin:new THREE.Vector3(),life:0}));
  const dust=makeSteam(small?12:22,5.8,0xb89c82);
  parent.add(chips,dust.grp);
  let next=0;
  chips.visible=false;
  function piece(p,size,v,color,spin=6){
    chips.visible=true;
    const i=next++%count, it=pieces[i];
    it.obj.position.copy(p);it.obj.scale.fromArray(size);it.obj.rotation.set(0,0,0);
    it.v.fromArray(v);it.life=2.6;it.floor=0;
    it.spin.set(Math.random()-.5,Math.random()-.5,Math.random()-.5).multiplyScalar(spin);
    chips.setColorAt(i,new THREE.Color(color));chips.instanceColor.needsUpdate=true;
    return it;
  }
  function burst(hit,a,energy=1){
    const p=new THREE.Vector3(hit.x,hit.y,hit.z);
    const side=Math.sign(a.lat),crash=a.kind==='stop'||a.kind==='ground';
    const tint=a.kind==='steel'?0x426174:0xc6b5a2;
    if(a.kind==='sign'){
      const board=piece(new THREE.Vector3(a.x,9,a.z),[8,5,.65],[-side*5,1,-6],0xb3372d);
      board.spin.x=2.8;
    } else if(a.kind==='steel'||a.kind==='signal'){
      const w=a.kind==='steel'?3.7:1.4;
      const shaft=piece(new THREE.Vector3(a.x,6,a.z),[w,11,w],[-side*4,1,-4],tint);
      shaft.spin.set(-1.7,.2,side*1.25);
      piece(new THREE.Vector3(a.x,12,a.z),[w+1,2,w+1],[side*2,2,-4],0x42474d);
    }
    for(let i=0;i<(crash?42:17);i++){
      const r=Math.random(),scale=(crash ? .12 : .08)+r*r*(crash ? .9 : 1.5);
      const at=p.clone();at.x+=(Math.random()-.5)*(crash?6:2);at.y+=(Math.random()-.5)*4;
      const chip=piece(at,[scale,scale*(.3+Math.random()),scale*.62],
        [((Math.random()-.5)*15-side*5)*energy,Math.random()*10*energy,(Math.random()-.6)*18*energy],
        crash&&i%4===0?0xffb526:i%3?tint:0x273a46,12);
      if(crash)chip.floor=a.kind==='ground'?hit.y-1:-Infinity;
    }
    dust.emit(p,new THREE.Vector3(-side*3,1,0),crash?10:5);
  }
  function update(dt){
    if(!chips.visible)return 0;
    let live=0;
    for(let i=0;i<count;i++){
      const it=pieces[i];it.life-=dt;
      if(it.life<=0) {it.obj.scale.setScalar(0);it.obj.position.y=-100;}
      else{
        live++;
        it.v.y-=9.81*dt;
        it.obj.position.addScaledVector(it.v,dt);
        const r=it.obj.rotation;
        r.x+=it.spin.x*dt;r.y+=it.spin.y*dt;r.z+=it.spin.z*dt;
        if(it.obj.position.y<it.floor+.2 && it.v.y<0 && it.life>1){
          it.obj.position.y=it.floor+.2;it.v.y*=-.31;it.spin.multiplyScalar(.65);
        }
      }
      it.obj.updateMatrix();chips.setMatrixAt(i,it.obj.matrix);
    }
    chips.visible=live>0;chips.instanceMatrix.needsUpdate=true;
    dust.step(dt);
    return live;
  }
  return {burst,update,reset(){for(const it of pieces)it.life=0;dust.step(2);}};
}

// 刺さった面に沿って中心から枝分かれするひび。外側の節から順に細くする。
export function makeCracks(){
  const verts=[],colors=[];
  function segment(x,y,u,v,width){
    const angle=Math.atan2(v-y,u-x);
    for(const [scale,c] of [[1.7,0x100e15],[.6,0xffb767]]){
      const a=Math.sin(angle)*width*scale,b=-Math.cos(angle)*width*scale;
      const z=scale>1?0:.008;
      verts.push(x+a,y+b,z,x-a,y-b,z,u-a,v-b,z,u-a,v-b,z,u+a,v+b,z,x+a,y+b,z);
      const color=new THREE.Color(c);
      for(let i=0;i<6;i++)colors.push(color.r,color.g,color.b);
    }
  }
  const ends=Array.from({length:7},()=>[0,0]),stages=[0];
  for(let j=1;j<=8;j++){
    ends.forEach(([x,y],i)=>{
      const a=i*6.283/7+.14*Math.sin(17*i+4*j),r=j*.125;
      const u=r*Math.cos(a),v=r*Math.sin(a),w=.028-j*.0025;
      segment(x,y,u,v,w);
      if(j===4||j===6)segment(x,y,x+.23*Math.cos(a+.85),y+.23*Math.sin(a+.85),w*.65);
      ends[i]=[u,v];
    });
    stages.push(verts.length/3);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false}));
  mesh.visible=false;
  const normal=new THREE.Vector3(),axis=new THREE.Vector3(0,0,1);
  return {mesh,show(w,point,wear){
    normal.fromArray(w.normal);
    mesh.position.copy(point).addScaledVector(normal,.045);
    mesh.quaternion.setFromUnitVectors(axis,normal);
    mesh.rotateZ(w.serial*2.4);
    mesh.scale.setScalar(1.9);
    geometry.setDrawRange(0,stages[Math.min(8,1+Math.floor(Math.sqrt(wear)*8))]);
    mesh.visible=true;
  }};
}
