// ---- 線路の形（760〜1040mで右、1510〜1810mで左） ----
export const lengthM=2200, D0=-900, D1=lengthM+600;
export const tunnel=[1140,1330];
const TURN = 0.46;
const N = D1 - D0 + 1;
const PX = new Float32Array(N), PZ = new Float32Array(N), TH = new Float32Array(N);
(() => {
  let x = 0, z = 0;
  for (let i = 0; i < N; i++) {
    const d = D0 + i;
    const u = Math.min(1, Math.max(0, (d - 760) / 280));
    const v=Math.min(1,Math.max(0,(d-1510)/300));
    const th = TURN * (Math.cos(Math.PI*v) - Math.cos(Math.PI*u)) / 2;
    TH[i] = th; PX[i] = x; PZ[i] = z;
    x += Math.sin(th); z -= Math.cos(th);
  }
  // d = 0 を原点にそろえる
  const i0 = -D0, ox = PX[i0], oz = PZ[i0];
  for (let i = 0; i < N; i++) { PX[i] -= ox; PZ[i] -= oz; }
})();
export function trackAt(d, out = {}) {
  const f = Math.min(N - 1.001, Math.max(0, d - D0)), i = Math.floor(f), t = f - i;
  out.x = PX[i] + (PX[i + 1] - PX[i]) * t;
  out.z = PZ[i] + (PZ[i + 1] - PZ[i]) * t;
  out.th = TH[i] + (TH[i + 1] - TH[i]) * t;
  return out;
}

// 一つの部材を構成する直方体。表示と当たり判定で同じ寸法・向きを使う。
export const targets = [];
function add(kind, d, lat, hp, boxes) {
  if(d>lengthM)return;
  const p = trackAt(d), c = Math.cos(p.th), s = Math.sin(p.th);
  const a = { id: targets.length, kind, d, lat, hp, c, s, x: p.x+c*lat, z:p.z+s*lat, boxes: [] };
  for (const [mat,x,y,z,w,h,l] of boxes) {
    a.boxes.push({mat,x,y,z,w,h,l,min:[x-w/2,y-h/2,z-l/2],max:[x+w/2,y+h/2,z+l/2]});
  }
  targets.push(a);
}
// 下を通る鋼製高架、信号、看板。鉄脚は両端をずらして並べる。
for (let i=-14; i<=Math.ceil(lengthM/56); i++) {
  for (const side of [-1,1]) {
    const d = i*56 + (side===1 ? 24 : 2);
    add('steel',d,side*9,2.4,[
      ['steel',0,7,0,3.8,17,4],['iron',0,15.8,0,6,1.4,5],
      ['concrete',0,0,0,5,3,5],
      ...[3,12].map(y=>['band',0,y,0,4.15,1.2,4.3]),
      ['light',-side*1.94,9,0,.1,3,.32]
    ]);
    if ((i+side+40)%2 === (side>0?0:1)) {
      add('sign',d+26,side*13,.035,[
        ['iron',0,3,0,.6,7,.6],['sign',0,9,0,8,5,.65],
        ['light',0,6.45,.36,8,.12,.16]
      ]);
    } else {
      add('signal',d+26,side*11,.155,[
        ['concrete',0,4,0,1.3,9,1.3],['iron',0,9,0,2.1,4,1.8],
        ['red',0,10,.92,.86,.86,.12],['band',0,5,0,1.5,.9,1.5]
      ]);
    }
    // 窓を含む建物の角を独立させ、破損しても奥の躯体が残る。
    const h=(d>1340&&d<1790?120:36)+((i*17+side*11+500)%39);
    if(i%3===0) {
      add('mast',d+32,side*14,.38,[
        ...[-1,1].map(k=>['iron',k*.85,18,0,.45,36,.55]),
        ...Array.from({length:10},(_,j)=>['trim',0,4*j,0,2.3,.32,.7]),
        ['steel',0,30,0,6,.65,1],['red',0,36,0,.9,.9,.9]]);
    }
    add('roof',d+9,side*29,.32,[['trim',0,h-4.7,0,18.6,.65,37.6]]);
    // 外壁が剥落しても屋上を支える躯体が残り、そこにも刺せる。
    add('building',d+9,side*29,4,[['concrete',0,h/2-14,0,14,h+17.9,34]]);
    add('tower',d+9,side*29,.075,[['glass',0,h/2-14,0,18,h+18,37]]);
    for (let j=0;j<3;j++) {
      add('corner',d-3+j*12,side*18,.065,[
        ['glass',0,10,0,4,18,12],['concrete',0,1,0,4.2,.7,12],
        ['iron',0,19,0,4.25,.55,12],['trim',-side*2,10,5.8,.4,18,.4]
      ]);
    }
  }
}
// 橋上のガードレール。末端の崩落径間は既存の側壁を残す。
for(let d=6;d<lengthM-116;d+=12)for(const side of [-1,1]){
  add('fence',d,side*6.28,.24,[
    ['iron',0,1.63,0,.19,.23,12.1],['trim',0,1.28,0,.12,.09,12.1],
    ...[-4,0,4].map(z=>['steel',0,1.25,z,.19,.95,.2]),['light',0,1.66,0,.21,.12,1]]);
}
for(let d=tunnel[0]+5;d<tunnel[1];d+=10) {
  add('vault',d,0,8,[['concrete',0,18,0,32,2,10.02],['iron',0,16.9,0,26,.36,.7],
    ...[-1,1].flatMap(k=>[['concrete',k*15.5,8,0,1,18,10.02],['light',k*4,16.6,0,.32,.18,6]])]);
}
targets.sort((a,b)=>a.d-b.d);
targets.forEach((a,id)=>a.id=id);
const boxCount=targets.length;
// 線路、橋脚、停止看板、遠景などの描画メッシュは生成時に一度だけ登録。
let surfaceRay;
export function registerSurfaces(build){
  targets.length=boxCount;
  surfaceRay=build((kind,hp)=>{
    const id=targets.length;
    targets.push({id,kind,hp,boxes:[],fixed:true});
    return id;
  });
}
export const range = 4000;
function first(d){
  let lo=0,hi=boxCount;
  while(lo<hi){
    const m=(lo+hi)>>1;
    if(targets[m].d<d)lo=m+1;else hi=m;
  }
  return lo;
}

// Ray vs oriented boxes. 逆回転したレイを各軸の平行な面でクリップ。
// 壊れた物を除いて最初の表面だけを返す。原点と方向は街の座標系。
export function pick(g, origin, dir) {
  let best=range, hit=null;
  // カーブでも線路の前進成分は cos(TURN) 以上。
  for(let i=first(g.s-65);i<boxCount;i++){
    const a=targets[i];
    if(a.d>g.s+best*1.12+60)break;
    if(g.dead[a.id])continue;
    const x=origin.x-a.x-(a.sway||0),z=origin.z-a.z;
    const o=[x*a.c+z*a.s,origin.y,z*a.c-x*a.s];
    const v=[dir.x*a.c+dir.z*a.s,dir.y,dir.z*a.c-dir.x*a.s];
    for(const b of a.boxes) {
      let near=0,far=best,axis=0;
      for(let k=0;k<3;k++){
        if(Math.abs(v[k])<1e-8) {
          if(o[k]<b.min[k] || o[k]>b.max[k]) { far=-1; break; }
          continue;
        }
        const t=(b.min[k]-o[k])/v[k], u=(b.max[k]-o[k])/v[k];
        if(Math.min(t,u)>near){near=Math.min(t,u);axis=k;} far=Math.min(far,Math.max(t,u));
        if(far<near) break;
      }
      if(near>far || near<.01 || near>=best) continue;
      best=near;
      const sign=-Math.sign(v[axis]);
      const normal=axis===1?[0,sign,0]:axis===0?[sign*a.c,0,sign*a.s]:[-sign*a.s,0,sign*a.c];
      hit={id:a.id,normal,x:origin.x+dir.x*near,y:origin.y+dir.y*near,z:origin.z+dir.z*near};
    }
  }
  return surfaceRay?.(origin,dir,best) || hit;
}

// 公称カメラ。bot も画面内の点を選んで同じ ray 判定を通す。
export const deckZ=6.4;
export const view={x:.22,y:8.35,z:deckZ+3.55,pitch:.325,fov:69};
export function screenRay(g,u,v,aspect=390/844) {
  const p=trackAt(g.s), c=Math.cos(p.th),s=Math.sin(p.th);
  const t=Math.tan(view.fov*Math.PI/360),h=(1-2*v)*t,w=(2*u-1)*t*aspect;
  const a=Math.cos(view.pitch),b=Math.sin(view.pitch),l=Math.hypot(1,w,h);
  const z=-(a+h*b);
  return pick(g,{x:p.x+c*view.x-s*view.z,y:view.y,z:p.z+s*view.x+c*view.z},
    {x:(c*w-s*z)/l,y:(a*h-b)/l,z:(s*w+c*z)/l});
}

export function project(g,a,y,aspect=390/844){
  const p=trackAt(g.s), c=Math.cos(p.th),s=Math.sin(p.th);
  const x=(a.x-p.x)*c+(a.z-p.z)*s-view.x;
  const z=view.z-(a.z-p.z)*c+(a.x-p.x)*s;
  const h=y-view.y,t=Math.tan(view.fov*Math.PI/360);
  const b=Math.sin(view.pitch),m=Math.cos(view.pitch),depth=z*m-h*b;
  return {u:.5+x/(2*t*depth*aspect),v:.5-(h*m+z*b)/(2*t*depth),depth};
}
export function choices(g,weak=false,aspect=390/844){
  const out=[];
  for(let i=first(g.s);i<boxCount && targets[i].d<=g.s+165;i++){
    const a=targets[i];
    if(g.dead[a.id])continue;
    if(weak ? a.kind!=='sign' && a.kind!=='signal' : a.kind!=='steel') continue;
    const y=a.kind==='steel'?10:9;
    const p=project(g,a,y,aspect);
    if(p.u<.035||p.u>.965||p.v<.13||p.v>.47) continue;
    const hit=screenRay(g,p.u,p.v,aspect);
    if(hit && hit.id===a.id) out.push({a,y,...p,hit});
  }
  return out.sort((a,b)=>a.depth-b.depth);
}
