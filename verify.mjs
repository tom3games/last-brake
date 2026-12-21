import './mute-auto.mjs'
import { chromium, webkit } from 'playwright'
import { spawn } from 'node:child_process'
import { readFileSync, mkdirSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { newGame, step, fire, P, DT } from './js/core.js'
import { choices, targets, screenRay, trackAt, view, range, deckZ, pick } from './js/targets.js'
import { HEIGHT } from './js/overrun.js'
import { world, run, checkOverrun } from './sim.mjs'
import * as THREE from './vendor/three.module.min.js'

const port=+(process.env.VPORT||5790)
const url='http://127.0.0.1:'+port+'/'
let passed=0
function ok(name){console.log('ok  '+name);passed++}
const tick=(g,n)=>{for(let i=0;i<n;i++)step(g)}
const beyond=checkOverrun()
assert(beyond[0]<1&&beyond.at(-1)>270)
ok('突き破り→4両落下→着地→結果、残速5段階と進んだ距離')
const g=newGame()
// 各鉄脚への照準点を他の建物に遮られず連続タップできる時間を測る。
// 開始時点で既にbotの照準範囲内のものは除き、最初の一手は別に確認する。
for(const [width,height] of [[360,640],[390,844],[430,932]]){
  const probe=newGame(),aspect=width/height
  const visible=new Map(targets.filter(a=>a.kind==='steel'&&a.d>165)
    .map(a=>[a,{last:-2,streak:0,best:0}]))
  const first=choices(probe,false,aspect).find(o=>o.depth>=80)
  assert(first)
  for(let i=0;probe.s<P.len;i++,probe.s+=P.v0*DT){
    const list=choices(probe,false,aspect)
    if(i<=30)assert(list.some(o=>o.a===first.a))
    for(const {a} of list){
      const time=visible.get(a)
      if(!time)continue
      time.streak=time.last===i-1?time.streak+1:1
      time.best=Math.max(time.best,time.streak)
      time.last=i
    }
  }
  const times=[...visible.values()].map(t=>t.best*DT).sort((a,b)=>a-b)
  assert(times[0]>.5)
  ok(width+'×'+height+' 300km/h 鉄脚の連続照準 最短 '+times[0].toFixed(2)+'秒 中央値 '+times[Math.floor(times.length/2)].toFixed(2)+'秒')
}
const hit=choices(g).find(o=>o.depth>=80).hit
const wire=fire(g,hit)
assert(wire)
assert(hit.z<0)
let caught=0,loaded=0,warned=0
assert(P.len>=1800&&P.len<=2400)
while(g.s<=deckZ-hit.z){
  step(g)
  if(g.ev.some(e=>e.k==='connect'))caught++
  if(g.ev.some(e=>e.k==='taut'))loaded++
  if(wire.age<wire.flight)assert(wire.T===0&&g.a===P.natural&&!g.damage[hit.id])
  else assert(wire.T>0&&g.a>P.natural&&g.pull[wire.side]>0)
}
assert(caught===1&&loaded===1)
ok('手前を通過する前から着弾で制動')
assert.deepEqual([wire.x,wire.y,wire.z],[hit.x,hit.y,hit.z])
while(g.wires.length&&!g.over){
  step(g)
  if(g.ev.some(e=>e.k==='creak'))warned=wire.taut
}
assert(warned>0&&wire.taut-warned>.5&&wire.taut>2.6&&wire.taut<3.8)
assert.equal(g.stats.breaks,1)
assert(wire.T>P.breakT && g.ev.some(e=>e.k==='broken'))
assert(!g.dead[wire.id])
ok('刺した点は固定、速度低下・張力限界で破断')
const pile=newGame()
for(let i=0;i<3;i++)fire(pile,hit)
tick(pile,150)
assert(pile.dead[hit.id]&&pile.stats.falls===1&&!pile.wires.length)
assert.equal(fire(pile,hit),null)
ok('集中荷重、同時脱落、壊れた部材への再接続禁止')
// v4で時速300kmから1本を張った時の破損時間との比較。
const samples=new Map()
for(let y=.01;y<1;y+=.01)for(let x=.005;x<1;x+=.01){
  const h=screenRay(newGame(),x,y)
  if(h)samples.set(targets[h.id].kind,h)
}
for(const [kind,old] of Object.entries({sign:.3,signal:.6,corner:.4,tower:.43,roof:0,mast:0,fence:0})){
  const test=newGame(),h=samples.get(kind)
  assert(h,kind)
  const w=fire(test,h)
  let warning=0
  while(test.wires.length&&!test.over){
    step(test)
    if(test.ev.some(e=>e.k==='creak'))warning=w.taut
  }
  assert(test.dead[h.id]&&test.stats.falls===1&&warning&&w.taut-warning>.15,kind)
  if(old)assert(w.taut>=2*old&&w.taut<=3*old,kind)
  ok(kind+' の予告と破損 '+w.taut.toFixed(2)+'秒')
}
for(const kind of ['ground','rail','parapet']){
  const test=newGame(),h=samples.get(kind)
  assert(h,kind)
  fire(test,h);tick(test,20)
  assert(test.a>P.natural)
}
assert.equal(screenRay(newGame(),.5,.01),null)
assert.equal(fire(newGame(),null),null)
const probe=newGame()
probe.s=1200
assert.equal(targets[screenRay(probe,.5,.01).id].kind,'vault')
const pier=pick(newGame(),{x:5,y:-10,z:-4},{x:-1,y:0,z:0})
assert.equal(targets[pier.id].kind,'pier')
ok('空は無効、地面・線路・高架・トンネル・橋脚は有効')
const many=newGame()
for(let i=0;i<15;i++)fire(many,hit)
assert.equal(many.wires.length,15)
assert.ok(many.wires.every((w,i)=>i===14||w.side!==many.wires[14].side||w.slack>0))
ok('何本でも張れる・撃つと同じ側がゆるむ')
for(const style of ['idle','mash','focus','novice','weak','expert','human']){
  const wins=Array.from({length:100},(_,i)=>run(style,i+1)).filter(r=>r.win)
  const [min,max]={idle:[0,0],mash:[28,50],focus:[48,72],novice:[22,42],weak:[0,15],expert:[97,100],human:[88,100]}[style]
  assert(wins.length>=min&&wins.length<=max,style+' '+wins.length)
  assert(wins.every(r=>r.vEnd===0&&r.left>0&&r.time>=40&&r.time<=70))
  ok(style+' '+wins.length+'/100')
}
// 別実装の Three.Raycaster と比較。カーブ中もカメラから最前面への距離と対象が合うか。
const cam=new THREE.PerspectiveCamera(view.fov,390/844,.08,4000)
cam.position.set(view.x,view.y,view.z);cam.lookAt(view.x,view.y-10*Math.tan(view.pitch),view.z-10)
cam.updateMatrixWorld()
const ray=new THREE.Raycaster(),root=world.root
for(const [id,parts] of world.parts.entries())for(const {mesh,i} of parts){
  mesh.userData.anchorIds??=[]
  mesh.userData.anchorIds[i]=id
}
const meshes=[]
root.traverse(o=>{if(o.isMesh&&!o.material.transparent)meshes.push(o)})
let rays=0
for(const s of [0,754,900,1075,1199,1625,2040,2185]){
  const p=trackAt(s)
  root.rotation.y=p.th;root.position.set(-p.x,0,-p.z).applyQuaternion(root.quaternion)
  root.updateMatrixWorld(true)
  for(let x=.035;x<1;x+=.089)for(let y=.02;y<1;y+=.061){
    ray.setFromCamera({x:2*x-1,y:1-2*y},cam)
    ray.far=range
    const ref=ray.intersectObjects(meshes,false)[0],q=screenRay({s,dead:{}},x,y)
    const id=ref?.object.userData.anchorIds[ref.instanceId??0]
    assert.equal(q?.id,id,'s '+s+' u '+x+' v '+y+' '+targets[q?.id]?.kind+' vs '+targets[id]?.kind)
    if(q)assert(root.worldToLocal(ref.point).distanceTo(q)<.002)
    rays++
  }
}
ok('Three.js と3D着弾点の一致 '+rays+' rays')
for(const f of ['core','overrun','surfaces','world','targets','hero','fx','main']){
  const src=readFileSync('js/'+f+'.js','utf8')
  assert(!/^(?:await\b|(?:const|let|var) .*?=\s*await\b)/m.test(src))
  for(const m of src.matchAll(/snd\/[\w.-]+\.mp3/g))assert(existsSync(m[0]),m[0])
}
ok('音源とトップレベル await の検査')

const errors=[]
async function open(browser,lang='ja',width=390,height=844,bot=false){
  const context=await browser.newContext({locale:'ja-JP',hasTouch:true,isMobile:true,viewport:{width,height},deviceScaleFactor:2})
  const p=await context.newPage()
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  p.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
  await p.goto(url+'?lang='+lang+(bot?'&bot=1':''))
  await p.waitForFunction(()=>window.__lbReady)
  assert(await p.evaluate(()=>lb.heroOk()&&document.querySelector('meta[name=viewport]').content.includes('user-scalable=no')))
  return p
}
async function fit(p,id){
  const bad=await p.evaluate(id=>{
    const screen=document.getElementById(id),out=[]
    if(screen.hidden||document.documentElement.scrollHeight>innerHeight||document.documentElement.scrollWidth>innerWidth)out.push(id)
    for(const el of screen.querySelectorAll('button,h1,h2,li,table,.verdict,.spd,.main,.fig,#resAd,#howBox')){
      const r=el.getBoundingClientRect()
      if(!r.width)continue
      if(r.bottom>innerHeight+.5||r.right>innerWidth+.5||r.left<-.5||r.top<-.5||!r.height)out.push(el.id||el.tagName)
    }
    return out
  },id)
  assert.deepEqual(bad,[],id+' '+bad)
}
async function play(p){
  await fit(p,'title')
  assert.equal(await p.locator('#howBox,#resAd').count(),2)
  await p.tap('#bStart')
  for(let j=1;j<=3;j++){
    await fit(p,'how')
    assert.equal(await p.textContent('#howPn'),j+'/3')
    assert.equal(await p.locator('#howFig svg').count(),1)
    await p.tap('#howNext')
  }
  await p.evaluate(()=>lb.fastIntro())
  await p.waitForFunction(()=>lb.mode==='play')
  await p.evaluate(()=>lb.dbg.pause())
  await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  await fit(p,'hud')
}
async function advance(p,n){
  const goal=await p.evaluate(n=>{lb.dbg.step(n);return lb.g.time+n/60-.001},n)
  await p.waitForFunction(t=>lb.mode==='end'||lb.g.time>=t,goal)
}
async function tapObject(p,kind){
  const q=await p.evaluate(kind=>{
    for(let y=120;y<410;y+=6)for(let x=14;x<innerWidth-10;x+=6){
      const hit=lb.aim(x,y)
      if(hit&&lb.targets[hit.id].kind===kind)return {x,y,hit}
    }
  },kind)
  assert(q,'target '+kind)
  await p.touchscreen.tap(q.x,q.y)
  const w=await p.evaluate(()=>lb.g.wires[lb.g.wires.length-1])
  assert.equal(w.id,q.hit.id)
  assert(Math.hypot(w.x-q.hit.x,w.y-q.hit.y,w.z-q.hit.z)<.05)
  return w
}
async function result(p,win){
  await p.evaluate(()=>lb.dbg.pause(false))
  await p.waitForFunction(()=>lb.mode==='result')
  await fit(p,'result')
  const delays=await p.locator('#rT tr').evaluateAll(rows=>rows.map(r=>parseFloat(getComputedStyle(r).animationDelay)))
  assert(delays.every((d,i)=>Math.abs(d-.2*(i+2))<.001))
  assert.equal(await p.evaluate(()=>lb.g.win),win)
  const row=await p.locator('#rT tr').first().locator('td').allTextContents()
  if(win)assert(await p.evaluate(()=>lb.fall===null&&lb.endTime>=3.6&&lb.endTime<3.71))
  else{
    const lang=await p.evaluate(()=>document.documentElement.lang)
    const distance=await p.evaluate(()=>lb.fall.distance)
    assert.deepEqual(row,[{ja:'看板の先',en:'Past the sign',ko:'표지판을 지난 거리'}[lang],distance.toFixed(1)+' m'])
    assert(await p.evaluate(h=>lb.fall.phase==='result'&&lb.carY.every(y=>y===-h),HEIGHT))
  }
  assert.equal(await p.locator('#rWhy li').count(),win?0:1)
  assert(await p.evaluate(()=>window.__muteOk()))
  const share=await p.evaluate(()=>{let link;window.open=u=>{link=u};document.getElementById('bShare').click();return new URL(link).searchParams.get('text')})
  assert(share.includes('@ktomo_dev')&&share.includes('#LASTBRAKE'))
}
async function inspect(browser){
  const p=await open(browser)
  await play(p)
  assert(await p.isVisible('#finger'))
  const steel=await tapObject(p,'steel')
  assert(await p.isHidden('#tut'))
  const w=await tapObject(p,'corner')
  assert(steel.z<0&&w.z<0)
  await advance(p,12)
  assert(await p.evaluate(()=>lb.g.wires.length===2&&lb.g.wires.every(w=>w.T>0)))
  // 破損・破断まで順に進める。
  for(let i=0;i<30&&!await p.evaluate(id=>lb.g.dead[id],w.id);i++)await advance(p,6)
  assert(await p.evaluate(id=>lb.g.dead[id]&&lb.fragments>0&&Snd.played.winch>0,w.id))
  for(let i=0;i<40&&!await p.evaluate(()=>lb.g.stats.breaks);i++)await advance(p,6)
  assert(await p.evaluate(()=>lb.g.stats.breaks===1&&lb.recoil>0&&Snd.played.snap>0))
  ok('タッチで着弾・初回ガイド・破損・破断と音')
  await advance(p,2100)
  assert(await p.evaluate(()=>lb.mode==='end'&&lb.fragments>0&&lb.g.s===lb.P.len&&lb.fall.phase==='break'&&Snd.played.metal>0))
  await p.screenshot({path:'shots/astra-stop.png'})
  const keep=await p.evaluate(()=>lb.g.wires.length)
  await p.evaluate(()=>lb.dbg.pause(false))
  await p.waitForFunction(()=>lb.fall.phase==='fall'&&lb.carY[0]<0&&lb.carY[1]===0)
  await p.touchscreen.tap(195,420)
  await p.waitForFunction(()=>lb.carY[3]<-1)
  assert(await p.evaluate(k=>lb.mode==='end'&&document.getElementById('result').hidden&&lb.g.wires.length===k,keep))
  await p.screenshot({path:'shots/astra-fall.png'})
  await p.waitForFunction(()=>lb.fall.phase==='impact')
  await result(p,false)
  const fast=await p.evaluate(()=>lb.fall.distance)
  await p.tap('#bAgain')
  await p.waitForFunction(()=>lb.mode==='play')
  assert(await p.evaluate(()=>!lb.fall&&lb.carY.every(y=>!y)&&!lb.g.stats.wires&&document.getElementById('tut').hidden))
  await p.evaluate(()=>{lb.dbg.pause();lb.g.s=lb.P.len-.1;lb.g.v=12})
  await advance(p,1)
  assert(await p.evaluate(()=>lb.fall.phase==='break'))
  await result(p,false)
  const slow=await p.evaluate(()=>lb.fall.distance)
  assert(slow>4&&fast>slow)
  ok('看板の破壊・順次落下・タップで飛ばない・着地後の結果・再挑戦・残速で変わる距離')
  await p.context().close()
}
async function verify(){
  mkdirSync('shots',{recursive:true})
  let server,browser
  try{
    browser=await chromium.launch()
    server=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port)},stdio:'inherit'})
    await new Promise(r=>setTimeout(r,550))
    await inspect(browser)
    for(const [w,h] of [[360,640],[390,844],[430,932]])for(const lang of ['ja','en','ko']){
      const p=await open(browser,lang,w,h,true)
      await play(p)
      await advance(p,80)
      assert(await p.evaluate(()=>lb.g.wires.length>0))
      if(lang==='ja')await p.screenshot({path:'shots/astra-'+w+'.png'})
      await advance(p,6000)
      assert(await p.evaluate(()=>lb.g.win&&lb.g.v===0&&lb.g.s<lb.P.len))
      assert(await p.evaluate(()=>lb.mode==='end'&&lb.g.wires.length>0&&document.getElementById('result').hidden))
      if(lang==='ja'){
        await p.evaluate(()=>lb.dbg.pause(false))
        await p.waitForFunction(()=>lb.endTime>1)
        await p.screenshot({path:'shots/kneel-'+w+'.png'})
        await p.waitForFunction(()=>lb.endTime>2.35)
        assert(await p.evaluate(()=>lb.mode==='end'&&Snd.played.breath>0))
        await p.screenshot({path:'shots/gap-'+w+'.png'})
      }
      await result(p,true)
      assert(await p.evaluate(()=>!!localStorage.getItem('lb_wire5_best')))
      await p.evaluate(()=>lb.dbg.bot(false))
      await p.tap('#bAgain')
      await p.evaluate(()=>lb.fastIntro())
      await p.waitForFunction(()=>lb.mode==='play')
      await p.evaluate(()=>lb.dbg.pause())
      await advance(p,2100)
      assert(await p.evaluate(()=>!lb.g.win&&lb.g.s===lb.P.len&&!lb.g.stats.wires))
      await result(p,false)
      await p.context().close()
      ok(w+'x'+h+' '+lang+' 全画面・停止・共有')
    }
    await browser.close()
    browser=await webkit.launch()
    const p=await open(browser)
    await play(p);await tapObject(p,'steel')
    assert(await p.evaluate(()=>window.__muteOk()))
    ok('WebKit タッチ・無音')
    assert.deepEqual(errors,[])
    ok('コンソールエラー0')
  }finally{
    if(browser)await browser.close()
    if(server)server.kill()
    if(errors.length)console.error(errors)
  }
}
verify().then(()=>console.log(passed+' passed, 0 failed')).catch(e=>{console.error(e.message);process.exitCode=1})
