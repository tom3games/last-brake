// DOM なし。1/60 秒の固定刻み。位置は線路に沿う距離、着弾点は街に固定。
import { targets, trackAt, deckZ, choices, lengthM } from './targets.js';
import { beyondSign } from './overrun.js';
export const DT=1/60;
export const P={ v0:300/3.6,len:lengthM,natural:.30,force:3.6,kick:.85,limit:1.3625,capacity:40,share:.72,surface:.5,slack:.7,loose:0,warnT:.85,breakT:1.04 };
export function newGame(){
  return {s:0,v:P.v0,time:0,a:0,B:0,over:false,win:false,ev:[],
    wires:[],damage:{},dead:{},pull:{L:0,R:0},
    stats:{wires:0,breaks:0,falls:0,maxT:0,maxB:0}};
}
export function fire(g,hit){
  if(!hit || g.over || g.dead[hit.id] || !targets[hit.id]) return null;

  const p=trackAt(g.s);
  const lat=(hit.x-p.x)*Math.cos(p.th)+(hit.z-p.z)*Math.sin(p.th);
  const side=lat<0?'L':'R';
  const distance=Math.hypot(hit.x-p.x+deckZ*Math.sin(p.th),hit.y-5.4,hit.z-p.z-deckZ*Math.cos(p.th));
  // 長い床・レールは刺した周辺だけが欠ける。別の区間には傷を伝えない。
  const key=targets[hit.id].fixed?[hit.id,Math.floor(hit.x/4),Math.floor(hit.y/4),Math.floor(hit.z/4)].join('/') : String(hit.id);
  const wire={...hit,key,side,age:0,T:0,taut:0,flight:Math.max(.08,Math.min(.2,distance/3200)),stretch:0,serial:++g.stats.wires};
  // 撃つ瞬間、同じ側の手は握り直すので、その手のワイヤーが一瞬ゆるむ。
  for(const o of g.wires) if(o.side===side) o.slack=P.slack;
  if(g.wires.length>=P.capacity) g.ev.push({k:'release',wire:g.wires.shift()});
  g.wires.push(wire);
  return wire;
}

// 自動操作とシミュレーションで共用。4灯が点いたら最古の索が赤くなるまで待つ。
// 追視中に画面端へ抜ける手前の約24mと、反応中に進む距離を見込む。
export function planShot(g,delay,weak=false,aspect){
  if(g.wires.length===P.capacity && g.wires[0].T<=P.warnT)return null;
  const near=g.s+24+g.v*delay*DT;
  return choices(g,weak,aspect).find(o=>o.a.d>near&&!g.wires.some(w=>w.id===o.a.id));
}

// 丈夫な物ほど強く引ける。路面や地面は刺さっても削れて滑る。
function hold(a){ return a.fixed ? P.surface : Math.min(1,Math.max(.3,.3+.3*Math.log10(a.hp/.035))); }

export function step(g){
  g.ev.length=0;
  if(g.over) return;
  g.time+=DT;
  const p=trackAt(g.s), sn=Math.sin(p.th),cs=Math.cos(p.th);
  // 伸びと損傷の時計を従来の1/2.5に。停止寸前はリールを空転させる。
  const wearStep=DT/2.5*Math.min(1,g.v/3);
  const load={};
  for(const w of g.wires){
    w.age+=DT;
    if(w.age<w.flight) continue;
    if(w.age-DT<w.flight) g.ev.push({k:'connect',wire:w});
    const dx=w.x-p.x,dz=w.z-p.z;
    // 巻き取り中も制動する。線路と平行な索ほどリールの効率が上がる。
    const back=dz*cs-dx*sn-deckZ;
    if(!w.taut)g.ev.push({k:'taut',wire:w});
    w.taut+=DT;
    w.cos=.96+.04*Math.abs(back)/Math.max(1,Math.hypot(back,dx*cs+dz*sn,w.y-5.4));
    w.stretch+=(g.v+26)*wearStep;
    w.T=Math.min(1,w.taut*1.6)*(.42+w.stretch/217);
    g.stats.maxT=Math.max(g.stats.maxT,w.T);
    if(w.T<=P.breakT) load[w.key]=(load[w.key]||0)+w.T;
  }
  // 同じ構造物に集中した張力で損傷が加速。破壊はその物に刺さった全索に同時に伝える。
  for(const key in load){
    const wire=g.wires.find(w=>w.key===key),a=targets[wire.id];
    const wear=g.damage[key]=(g.damage[key]||0)+load[key]**2*wearStep;
    if(wear>=a.hp){
      if(a.fixed)delete g.damage[key];
      else g.dead[a.id]=true;
      for(const w of g.wires)if(w.key===wire.key)w.lost=true;
      g.stats.falls++;
      g.ev.push({k:'collapse',wire});
    }
  }
  const pull=g.pull;
  pull.L=pull.R=0;
  const pulls=[];
  for(let i=g.wires.length-1;i>=0;i--){
    const w=g.wires[i];
    if(!w.warned && (w.T>=P.warnT || g.damage[w.key]>=.38*targets[w.id].hp)){
      w.warned=true;
      g.ev.push({k:'creak',wire:w});
    }
    if(w.lost || w.T>P.breakT){
      const broken=!w.lost;
      if(broken) g.stats.breaks++;
      g.ev.push({k:broken?'broken':'release',wire:w});
      g.wires.splice(i,1);
    } else if(w.T){
      // 最初の食いつきから持続制動へ。限界に近づくとクラッチが滑る。
      const grip=Math.min(.8,w.T*1.55,1.52-w.T);
      const loose=w.slack>0?(w.slack-=DT,P.loose):1;
      pulls.push([(grip+P.kick*Math.exp(-w.taut/.35))*w.cos*hold(targets[w.id])*loose,w.side]);
    }
  }
  // 何本でも張れる。効くのは強い順で、本数が増えるほど1本あたりの効きは落ちる。
  pulls.sort((a,b)=>b[0]-a[0]);
  pulls.forEach(([f,side],k)=>{pull[side]+=f*P.share**k;});
  g.B+=(Math.tanh((pull.R-pull.L)*.8)-g.B)*DT*6;
  g.stats.maxB=Math.max(g.stats.maxB,Math.abs(g.B));
  g.a=P.natural+P.limit*Math.tanh(P.force*(pull.L+pull.R)/P.limit);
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
