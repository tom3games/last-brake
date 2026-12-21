import assert from 'node:assert/strict';
import {overrun, HEIGHT, EDGE, approaching} from './js/overrun.js';
import {newGame, step, fire, record, DT, P, planShot} from './js/core.js';
import {choices,project,screenRay} from './js/targets.js';
import {pathToFileURL} from 'node:url';
import {makeWorld} from './js/world.js';
export const world=makeWorld(null,0);
export function run(style,seed=1){
  let state=seed;
  const rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  const g=newGame();
  let next=style==='novice'?30:0,plan=null;
  for(let i=0;i<18000 && !g.over;i++){
    if(style!=='idle' && i>=next){
      if(style==='novice'){
        // 初手まで0.5秒。看板や路面を含む広い範囲に、およそ0.6秒おき。
        fire(g,screenRay(g,rand(),.1+rand()*.75));
        next=i+Math.round(36*(.7+.6*rand()));
      } else if(style==='mash'||style==='focus'){
        fire(g,screenRay(g,rand(),style==='focus' ? .12+rand()*.35 : rand()));
        next=i+14+Math.floor(rand()*12);
      } else if(plan){
        // 追視した物が隠れた場合も、その位置をタップ。狙いには指先のずれを加える。
        const p=project(g,plan.a,plan.y);
        const err=style==='human'?24:4;
        const u=p.u+(rand()+rand()-1)*err/390;
        const v=p.v+(rand()+rand()-1)*err/844;
        if(u>0&&u<1&&v>0&&v<1) fire(g,screenRay(g,u,v));
        next=i+1+Math.floor(rand()*6);
        plan=null;
      } else {
        const delay=style==='human'?30:style==='weak'?12:20;
        plan=planShot(g,delay,style==='weak');
        next=i+(!plan?5:delay);
      }
    }
    step(g);
  }
  if(!g.over) throw Error('timeout');
  return record(g);
}
// 実際の終端判定から毎フレーム追う。残速・ゲーム内時間と落下の時計は独立。
export function checkOverrun(){
  const distances=[];
  for(const speed of [.2,5,12,40,79]){
    const g=newGame();
    g.s=P.len-60;
    fire(g,choices(g)[0].hit);
    g.v=speed;g.s=P.len-speed*DT*.5;
    assert(approaching(g,P));
    step(g);
    assert(g.over&&!g.win&&g.s===P.len);
    assert.deepEqual(g.ev.map(e=>e.k),['release','fail']);
    assert.equal(g.wires.length,0);
    const r=record(g),phases=[],starts=[];
    let frame;
    for(let tick=0;tick<=6/DT;tick++){
      const t=tick*DT;
      frame=overrun(g.v,t);
      if(frame.phase!==phases.at(-1))phases.push(frame.phase);
      assert(Math.abs(frame.distance-Math.min(g.v*t,r.beyond))<1e-7);
      if(!frame.spans[0]&&frame.distance<EDGE)assert.equal(frame.cars[0].down,0);
      frame.cars.forEach(({down,pitch},i)=>{
        if(down>0&&starts[i]===undefined){
          assert(pitch<0);
          if(i)assert(t>starts[i-1]);
          starts[i]=t;
        }
      });
      if(frame.phase==='result')break;
    }
    assert.deepEqual(phases,['break','fall','impact','result']);
    assert(frame.duration>=4&&frame.duration<=6);
    assert.equal(starts.length,4);
    assert(frame.cars.every(c=>c.down===HEIGHT));
    assert.equal(frame.distance,r.beyond);
    if(distances.length)assert(r.beyond>distances.at(-1));
    distances.push(r.beyond);
  }
  return distances;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  console.log('突き破り→4両落下→着地→結果 / 看板の先(m)',checkOverrun().map(d=>d.toFixed(1)).join(' < '));
  const count=Number(process.argv[2]||100);
  for(const style of ['idle','mash','focus','novice','weak','expert','human']){
    const results=Array.from({length:count},(_,i)=>run(style,1+i));
    const mean=(k,rows=results)=>rows.length?(rows.reduce((a,r)=>a+r[k],0)/rows.length).toFixed(1):'-';
    const wins=results.filter(r=>r.win),loss=results.filter(r=>!r.win);
    console.log(style,wins.length+'/'+count,'秒',mean('time'),'残りm',mean('left',wins),'失敗km/h',mean('vEnd',loss),'刺/切/壊',mean('wires'),mean('breaks'),mean('falls'));
  }
}
