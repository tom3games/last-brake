// DOM なし。1/60 秒の固定刻み。位置は線路に沿う距離、着弾点は街に固定。
import { targets, trackAt } from './targets.js';
import { beyondSign } from './overrun.js';
export const DT=1/60;
export const P={ v0:300/3.6,len:1200,natural:.30,force:1.63,capacity:4,breakT:1.04 };
export function newGame(){
  return {s:0,v:P.v0,time:0,a:0,B:0,over:false,win:false,ev:[],
    wires:[],damage:{},dead:{},pull:{L:0,R:0},
    stats:{wires:0,breaks:0,falls:0,maxT:0,maxB:0}};
}
export function fire(g,hit){
  if(!hit || g.over || g.dead[hit.id] || !targets[hit.id]) return null;
  const side=targets[hit.id].lat<0?'L':'R';
  const p=trackAt(g.s);
  const distance=Math.hypot(hit.x-p.x,hit.y-5.4,hit.z-p.z);
  const wire={...hit,side,age:0,T:0,flight:.054+distance/1250,stretch:0,serial:++g.stats.wires};
  if(g.wires.length>=P.capacity) g.ev.push({k:'release',wire:g.wires.shift()});
  g.wires.push(wire);
  return wire;
}

export function step(g){
  g.ev.length=0;
  if(g.over) return;
  g.time+=DT;
  const p=trackAt(g.s), sn=Math.sin(p.th),cs=Math.cos(p.th);
  const load={};
  for(const w of g.wires){
    w.age+=DT;
    if(w.age<w.flight) continue;
    if(w.age-DT<w.flight) g.ev.push({k:'connect',wire:w});
    const dx=w.x-p.x,dz=w.z-p.z;
    // 走行方向と逆向きの力だけが制動に効く。巻き取りで低速でも張力が残る。
    w.cos=Math.max(0,(dz*cs-dx*sn-1.8)/Math.hypot(dx,dz,w.y-5.4));
    w.stretch+=(g.v*w.cos+26)*DT;
    w.T=Math.min(1,(w.age-w.flight)*4)*(.42+w.stretch/217);
    g.stats.maxT=Math.max(g.stats.maxT,w.T);
    if(w.T<=P.breakT) load[w.id]=(load[w.id]||0)+w.T;
  }
  // 同じ構造物に集中した張力で損傷が加速。破壊はその物に刺さった全索に同時に伝える。
  for(const id in load){
    g.damage[id]=(g.damage[id]||0)+load[id]**2*DT;
    if(g.damage[id]>=targets[id].hp){
      g.dead[id]=true;
      g.stats.falls++;
      g.ev.push({k:'collapse',wire:g.wires.find(w=>w.id===+id)});
    }
  }
  const pull=g.pull;
  pull.L=pull.R=0;
  for(let i=g.wires.length-1;i>=0;i--){
    const w=g.wires[i];
    if(g.dead[w.id] || w.T>P.breakT){
      const broken=!g.dead[w.id];
      if(broken) g.stats.breaks++;
      g.ev.push({k:broken?'broken':'release',wire:w});
      g.wires.splice(i,1);
    } else if(w.T) pull[w.side]+=w.T*w.cos;
  }
  g.B+=(Math.tanh((pull.R-pull.L)*.8)-g.B)*DT*6;
  g.stats.maxB=Math.max(g.stats.maxB,Math.abs(g.B));
  g.a=P.natural+P.force*(pull.L+pull.R);
  const next=Math.max(0,g.v-g.a*DT);
  g.s+=(g.v+next)*.5*Math.min(DT,g.v/g.a);
  g.v=next;
  if(g.s>=P.len || !g.v){
    g.win=g.s<P.len; g.over=true; g.s=Math.min(P.len,g.s);
    if(!g.win){
      for(const wire of g.wires) g.ev.push({k:'release',wire});
      g.wires.length=0;
      g.pull.L=g.pull.R=0;
    }
    g.ev.push({k:g.win?'win':'fail'});
  }
}
export function analyze(g){
  if(g.win) return [];
  return [g.v<10?'close':g.stats.falls>g.stats.breaks?'weak':g.stats.breaks?'late':'short'];
}
export function better(a,b){
  if(!b || a.win!==b.win) return !b || a.win;
  if(!a.win) return a.vEnd<b.vEnd;
  if(a.left!==b.left) return a.left>b.left;
  return a.breaks<b.breaks;
}
export function record(g){
  const beyond=g.over&&!g.win ? beyondSign(g.v) : 0;
  return {win:g.win,beyond,left:P.len-g.s,vEnd:g.v*3.6,time:g.time,...g.stats};
}
