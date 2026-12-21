import {newGame, step, fire, record} from './js/core.js';
import {choices,project,screenRay} from './js/targets.js';
import {pathToFileURL} from 'node:url';
export function run(style,seed=1){
  let state=seed;
  const rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  const g=newGame();
  let next=0,plan=null;
  for(let i=0;i<18000 && !g.over;i++){
    if(style!=='idle' && i>=next){
      if(style==='mash'||style==='focus'){
        fire(g,screenRay(g,rand(),style==='focus' ? .12+rand()*.35 : rand()));
        next=i+5+Math.floor(rand()*5);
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
        const options=choices(g,style==='weak');
        plan=options.find(o=>!g.wires.some(w=>w.id===o.a.id))||options[0];
        next=i+(!plan?5:style==='human'?30:style==='weak'?12:20);
      }
    }
    step(g);
  }
  if(!g.over) throw Error('timeout');
  return record(g);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const count=Number(process.argv[2]||100);
  for(const style of ['idle','mash','focus','weak','expert','human']){
    const results=Array.from({length:count},(_,i)=>run(style,1+i));
    const mean=(k,rows=results)=>rows.length?(rows.reduce((a,r)=>a+r[k],0)/rows.length).toFixed(1):'-';
    const wins=results.filter(r=>r.win),loss=results.filter(r=>!r.win);
    console.log(style,wins.length+'/'+count,'残りm',mean('left',wins),'失敗km/h',mean('vEnd',loss),'刺/切/壊',mean('wires'),mean('breaks'),mean('falls'));
  }
}
