// LAST BRAKE 本体: 画面・入力・カメラ・音・流れ
import * as THREE from 'three';
import {newGame,step,fire,record,analyze,better,P,DT,planShot} from './core.js';
import {approaching, overrun, NOSE, HEIGHT} from './overrun.js';
import {pick, targets, tunnel, view, deckZ, project, screenRay} from './targets.js';
import { makeWorld, makeSky, makeTrain, makeDeck, trackAt } from './world.js';
import { loadHero, buildExo, makeRig, hairWind } from './hero.js';
import { makeWire, makeSparks, makeSteam, makeRain, makeCracks, makeDebris } from './fx.js';

window.__jsUp = true;
const $ = (id) => document.getElementById(id);
const Snd = window.Snd;
const params = new URLSearchParams(location.search);
let autoPlay = params.get('bot') === '1';

// ---- 言語 ----
const LANGS = ['ja', 'en', 'ko'];
let lang = (() => { try { const s = localStorage.getItem('lb_lang'); if (LANGS.includes(s)) return s; } catch (e) {} const n = (navigator.language || 'ja').slice(0, 2); return n === 'ko' ? 'ko' : n === 'ja' ? 'ja' : 'en'; })();
if (params.get('lang') && LANGS.includes(params.get('lang'))) lang = params.get('lang');
const T = () => window.LB_TXT[lang];
function applyLang() {
  document.documentElement.lang = lang;
  const t = T();
  $('tSub').textContent = t.sub; $('bStart').textContent = t.start; $('howH').textContent = t.how;
  $('bAgain').textContent = t.again; $('bShare').setAttribute('aria-label', t.share);
  $('bLang').textContent = LANGS[(LANGS.indexOf(lang) + 1) % 3].toUpperCase();
  $('loadT').textContent = t.loading; $('rH').textContent = t.report;
  if (!$('how').hidden) showHowPage(howPage);
}
$('bLang').onclick = () => { lang = LANGS[(LANGS.indexOf(lang) + 1) % 3]; try { localStorage.setItem('lb_lang', lang); } catch (e) {} applyLang(); };
let muted = (() => { try { return localStorage.getItem('lb_mute') === '1'; } catch (e) { return false; } })();
function applyMute() { Snd.setMute(muted); $('sndW').style.opacity = muted ? 0.15 : 1; }
$('bSnd').onclick = () => { muted = !muted; try { localStorage.setItem('lb_mute', muted ? '1' : '0'); } catch (e) {} Snd.init(); applyMute(); };

// ---- 音 ----
Snd.def({rubble:'snd/rock_breaking_01.mp3',glass:'snd/glass_breaking_06.mp3',metal:'snd/metal_falling_01.mp3', latch: 'snd/latch.mp3', clank: 'snd/clank.mp3', rel: 'snd/metal4.mp3', snap: 'snd/snap.mp3', steam: ['snd/steam1.mp3', 'snd/steam2.mp3'], screech: 'snd/screech.mp3', breath: 'snd/breath.mp3', heart: 'snd/heart.mp3', winch: 'snd/winch.mp3' });
const LOOPS = { run: 'snd/rolling.mp3', wind: 'snd/wind.mp3', bgm: 'snd/bgm_perc.mp3', drone: 'snd/drone.mp3', motor: 'snd/motor.mp3', alarm: 'snd/alarm.mp3' };
function loopSet(slot, vol, rate) {
  const l = Snd.loops[slot]; if (!l || !l.node || !Snd.ctx) return;
  const t = Snd.ctx.currentTime;
  l.g.gain.setTargetAtTime(Math.max(0.0001, vol), t, 0.08);
  if (rate) l.node.playbackRate.setTargetAtTime(rate, t, 0.08);
}
function startLoops() {
  Snd.loop('run', LOOPS.run, 0.25); Snd.loop('wind', LOOPS.wind, 0.2); Snd.loop('bgm', LOOPS.bgm, 0.0001); Snd.loop('drone', LOOPS.drone, 0.18);
  Snd.loop('motorL', LOOPS.motor, 0.0001); Snd.loop('motorR', LOOPS.motor, 0.0001); Snd.loop('alarm', LOOPS.alarm, 0.0001);
}

// ---- 画面 ----
const canvas = $('c');
const mobile=matchMedia('(pointer:coarse)').matches || /Android|iPhone|iPad/.test(navigator.userAgent);
const lowEnd=mobile && (navigator.hardwareConcurrency||4)<=4;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowEnd, powerPreference: 'high-performance' });
let pr = Math.min(window.devicePixelRatio || 1, mobile ? 1.35 : 1.75);
renderer.setPixelRatio(pr);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = !lowEnd; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xbd8e7d, 0.0067);
const camera = new THREE.PerspectiveCamera(70, 1, 0.08, 4000);

const sky = makeSky(); scene.add(sky);
// 反射用の環境（空から作る）
{
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); envScene.add(makeSky());
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), new THREE.MeshBasicMaterial({ color: 0x2a2230 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -40; envScene.add(ground);
  scene.environment = pm.fromScene(envScene, 0.04, .1, 4000, {size:mobile?128:256}).texture;
  pm.dispose();
  envScene.children.forEach(m=>{m.geometry.dispose();m.material.dispose();});
  scene.environmentIntensity = 0.85;
}
const hemi = new THREE.HemisphereLight(0xb2cfff, 0x584239, 1.4); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffb07a, 2.6);
sun.position.set(-6, 10, 12); sun.target.position.set(0, 4, deckZ);
sun.castShadow = true; sun.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 40 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const rim = new THREE.DirectionalLight(0xc6ddff, 1.65); rim.position.set(5, 6, -8); scene.add(rim);

const W = makeWorld(renderer, mobile ? 0 : 1);
const worldG = new THREE.Group(); worldG.add(W.root); scene.add(worldG);
worldG.matrixAutoUpdate = true;

const trainG = new THREE.Group(); scene.add(trainG);
const train = makeTrain(); trainG.add(train);
const unitG = new THREE.Group(); unitG.position.set(0, 4.22, deckZ); train.userData.lead.add(unitG);  // 救助デッキ（傾く）
const deck = makeDeck(); unitG.add(deck);

const amberWire=new THREE.Color(0xffaf39), hotWire=new THREE.Color(0xff4620);
const pool=Array.from({length:P.capacity+24},()=>{
  const line=makeWire();scene.add(line.grp);
  const tip=new THREE.Mesh(new THREE.OctahedronGeometry(.23),new THREE.MeshBasicMaterial({color:0xffad36}));
  scene.add(tip);
  const cracks=makeCracks();worldG.add(cracks.mesh);
  return {line,tip,cracks};
});
let tails=[];
const debris=makeDebris(worldG,mobile);
const sparks = makeSparks(lowEnd ? 160 : 280); scene.add(sparks.pts);
const steam = makeSteam(lowEnd ? 24 : 40); scene.add(steam.grp);
const rain = makeRain(lowEnd ? 160 : 280); scene.add(rain.lines);
const contact=document.createElement('canvas');contact.width=contact.height=64;
const cx=contact.getContext('2d'),grad=cx.createRadialGradient(32,32,0,32,32,32);
grad.addColorStop(0,'rgba(0,0,0,.84)');grad.addColorStop(1,'rgba(0,0,0,0)');
cx.fillStyle=grad;cx.fillRect(0,0,64,64);
const shade=new THREE.Mesh(new THREE.PlaneGeometry(1.6,1.25),
  new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(contact),transparent:true,depthWrite:false}));
shade.rotation.x=-Math.PI/2;shade.position.y=.085;unitG.add(shade);
let H = null, exo = null, rig = null;
const hairU = { wind: { value: 0.5 }, time: { value: 0 } };

// ---- 状態 ----
let mode = 'load';         // load title how intro play end result
let g = newGame();
let sVis = -400;           // 映像の位置（開始前の走り）
let vVis = P.v0;
let acc = 0, last = performance.now(), clock = 0;
let paused = false, stepReq = 0;
let firstRun = true, howShown = false;
const ui={introT:0,introLen:0,endT:0,flash:0,shake:0,snapT:{L:-9,R:-9},beatT:0,best:null,prev:null,runs:0};
try { ui.best = JSON.parse(localStorage.getItem('lb_wire5_best') || 'null'); ui.prev = JSON.parse(localStorage.getItem('lb_wire5_prev') || 'null'); } catch (e) {}

// 直前に描画したカメラから街の座標系へレイを戻す。
const pad=$('pad'), ray=new THREE.Raycaster(), inverse=new THREE.Matrix4();
function aim(x,y){
  const r=canvas.getBoundingClientRect();
  ray.setFromCamera({x:2*(x-r.left)/r.width-1,y:1-2*(y-r.top)/r.height},camera);
  ray.ray.applyMatrix4(inverse.copy(worldG.matrixWorld).invert());
  return pick(g,ray.ray.origin,ray.ray.direction);
}
function shoot(hit){
  const wire=fire(g,hit);
  if(!wire) return;
  Snd.play('latch',{vol:.5,rate:1.27});
  if(exo) sparks.emit(port(wire),new THREE.Vector3(0,.4,-2),9,1.8);
  onEvents(g.ev);g.ev.length=0;
}
pad.addEventListener('pointerdown',e=>{
  e.preventDefault();
  if(mode==='intro') {skipIntro();return;}
  if(mode!=='play')return;
  ui.tutorial=false; $('tut').hidden=true;
  shoot(aim(e.clientX,e.clientY));
});

// ---- 画面の切替 ----
function show(id) { for (const k of ['title', 'how', 'hud', 'result']) $(k).hidden = k !== id && !(id === 'hud' && k === 'hud'); $('pad').hidden = !(id === 'hud'); }
$('bStart').onclick = () => { Snd.init(); applyMute(); startLoops(); if (!howShown) openHow(); else beginRun(); };
$('bHow').onclick = () => { Snd.init(); openHow(true); };
let howPage = 0, howOnly = false;
// 消失点とデッキを共通にして、通過の前後で索の向きと色を変える。
const rails='<path d="M48 145 96 35M152 145 104 35" stroke="#8594a4"/><path d="M87 24 100 11 113 24M100 12v45" stroke="#ffb547"/>';
const pilot=`
  <path d="M42 146 83 90Q100 66 117 90L158 146" fill="#24323f"/>
  <circle cx="100" cy="93" r="10" fill="#151923"/>
  <path d="M85 138v-30q15-9 30 0v30zM85 111 66 105 57 94M115 111 134 105 143 94" fill="#151923"/>
  <path d="M52 88 62 100M148 88 138 100" stroke="#ffb547" stroke-width="8"/>`;
const FIG=[
  rails+pilot+`
    <path d="M8 106V14h53v77M4 14h62M152 43h40v55h-40z" fill="#304f62"/>
    <path d="M17 27h34v46H17zM34 27v46M17 50h34M152 60h40m-40 18h40m-20-35v55" stroke="#bce8fc"/>
    <path d="M57 94 27 39M143 94 133 115" stroke="#69e1ff"/>
    <g fill="#ffb54755" stroke="#ffb547"><circle cx="27" cy="39" r="13"/><circle cx="133" cy="115" r="12"/></g>`,
  `<path d="M14 19h69v13H14zM30 32v96h37V32M26 59h45v13H26zM26 96h45v13H26z" fill="#386578"/>
    <path d="M27 68h43m-43 37h43" stroke="#ffb547" stroke-width="6"/>
    <path d="M117 32h68v82h-68z" fill="#35546c"/><path d="M117 73h68m-34-41v82" stroke="#9fb4c4"/>
    <path d="M133 35l5 13-7 9 14 7-4 19 8 5-3 20m-27-23 22-2 18-25 23-7m-23 7 9-9-4-15m-22 48 20 4 7 16 12 6" stroke="#ff8b58"/>`,
  rails+pilot+`
    <path d="M57 94 2 141" stroke="#ff5334" stroke-width="5"/>
    <path d="M143 94 198 141" stroke="#ffb547" stroke-width="5"/>
    <path d="M79 128h9" stroke="#ff5334" stroke-width="10"/>
    <path d="M90 128h9m2 0h9" stroke="#ffb547" stroke-width="10"/>
    <path d="M143 94Q174 75 177 37" stroke="#69e1ff"/>
    <path d="M112 128h9" stroke="#69e1ff" stroke-width="10"/>
    <path d="M159 14h36v8h-36zM165 22v40h24V22" fill="#386578"/>
    <path d="M162 37h30" stroke="#ffb547" stroke-width="6"/>`
].map(body=>'<svg viewBox="0 0 200 150" fill="none" stroke="#e8f3fc" stroke-width="3" stroke-linejoin="round">'+body+'</svg>');
function showHowPage(i) {
  const t = T(); howPage = i;
  $('howFig').innerHTML = FIG[i];
  $('howList').innerHTML = t.howPages[i].map(s => `<li>${s}</li>`).join('');
  $('howPn').textContent = `${i + 1}/${t.howPages.length}`;
  $('howNext').textContent = i < t.howPages.length - 1 ? t.next : (howOnly ? t.next : t.go);
}
function openHow(only = false) { howOnly = only; mode = 'how'; show('how'); showHowPage(0); }
$('howNext').onclick = () => {
  const n = T().howPages.length;
  if (howPage < n - 1) { showHowPage(howPage + 1); return; }
  howShown = true;
  if (howOnly) { mode = 'title'; show('title'); return; }
  beginRun();
};
$('bAgain').onclick = () => { beginRun(); };
$('bShare').onclick = () => {
  const t = T(), r = ui.lastRec; if (!r) return;
  const head = r.win ? t.shareWin(r.left.toFixed(1)) : t.shareFail(r.vEnd.toFixed(0));
  const text = `${head}\n${t.credit}\n#LASTBRAKE`;
  open('https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent('https://tom3games.com/play/last-brake/'), '_blank', 'noopener');
};

function beginRun() {
  g = newGame();
  ui.nextGroan=0;ui.nextCreak=0;ui.brk=0;ui.band=6;ui.nextSqueal=0;
  W.reset();W.barrier.update(0,0);W.collapse();ui.fall=null;
  for(const car of train.userData.cars){car.position.y=0;car.rotation.x=0;}
  debris.reset();tails=[];ui.shake=ui.flash=ui.endT=0;
  $('warnflash').style.boxShadow='none';
  ui.snapT={L:-9,R:-9};ui.nextShot=0;ui.plan=null;
  trainG.rotation.set(0,0,0);trainG.position.set(0,0,0);
  $('hud').classList.toggle('stopped',false);
  $('tut').hidden=true;
  ui.tutorial=firstRun;
  try{if(localStorage.getItem('lb_wire5_tut'))ui.tutorial=false;}catch(e){}
  ui.introLen = firstRun ? 4.6 : 1.2; ui.introT = 0;
  sVis = -ui.introLen * P.v0; vVis = P.v0;
  mode = 'intro'; show('hud');
  $('cine').hidden = false; $('skip').textContent = firstRun ? '' : T().skip;
  loopSet('bgm', 0.0001);
  Snd.loop('alarm', LOOPS.alarm, 0.0001);
}
function skipIntro() { if (!firstRun && ui.introT < ui.introLen - 0.3) { ui.introT = ui.introLen - 0.3; sVis = -0.3 * P.v0; } }

// ---- 1 ステップの出来事 → 音・演出 ----
function port(w){return exo.ports[w.side.toLowerCase()].getWorldPosition(new THREE.Vector3());}
function endPoint(w){return new THREE.Vector3(w.x,w.y,w.z).applyMatrix4(worldG.matrixWorld);}
function onEvents(evs){
  for(const e of evs){
    const w=e.wire;
    if(e.k==='connect'){
      Snd.play('clank',{vol:.52});ui.shake+=.11;
      sparks.emit(endPoint(w),new THREE.Vector3(0,1,g.v),18,6);
    }
    if(e.k==='taut'){
      // 録音の最初の巻き上げだけを使い、次の索と音が重ならないようにする。
      const winch=Snd.play('winch',{vol:.45,rate:1.12});
      winch?.stop(Snd.now()+.5);
      if(exo)sparks.emit(port(w),new THREE.Vector3(0,.4,2.4),10,1.4);
      ui.shake+=.16;
    }
    if(e.k==='creak'&&g.time>=ui.nextCreak){
      ui.nextCreak=g.time+.33;
      Snd.play('rel',{vol:.52,rate:.66,room:.22});
      ui.shake+=.24;
    }
    if(e.k==='collapse'){
      const a=targets[w.id];
      if(!a.fixed)W.breakPart(w.id);
      debris.burst(w,a);
      Snd.play(a.kind==='sign'||a.kind==='steel'?'metal':'rubble',{vol:.82});
      if(a.kind==='corner'||a.kind==='tower') Snd.play('glass',{vol:.78});
      ui.shake+=.46;
    }
    if(e.k==='broken'||e.k==='release'){
      if(w.T)ui.snapT[w.side]=clock;
      tails.push({w,at:clock});if(tails.length>40)tails.shift();
      if(e.k==='broken'){
        Snd.play('snap',{vol:1});Snd.play('rel',{vol:.55,rate:.78});
        if(exo)sparks.emit(port(w),new THREE.Vector3(0,1,3),26,3);
        ui.shake+=.6;
      }
    }
    if(e.k==='win'||e.k==='fail') finishRun(e.k==='win');
  }
}

function finishRun(win) {
  mode = 'end'; ui.endT = 0; ui.win = win;
  const rec = record(g); ui.lastRec = rec; ui.why = analyze(g);
  ui.isBest = better(rec, ui.best);
  ui.showBest = ui.isBest && (!!ui.best || rec.win);
  ui.prevRec = ui.prev;
  if (ui.isBest) ui.best = rec;
  ui.prev = rec;
  try { localStorage.setItem('lb_wire5_best', JSON.stringify(ui.best)); localStorage.setItem('lb_wire5_prev', JSON.stringify(rec)); } catch (e) {}
  ui.runs++;
  firstRun = false;
  if(win){
    ui.flash=0;
    ui.shake=.55;
    Snd.play('screech', { vol: 0.8, rate: 0.7 });
    Snd.play('steam', { vol: 0.8, delay: 0.4 });
    Snd.play('breath', { vol: 0.9, delay: .7 });
    loopSet('bgm', 0.0001); loopSet('alarm', 0.0001);
  }else {
    ui.fall=overrun(g.v,0);
    $('hud').hidden=$('pad').hidden=true;
    ui.shake=1.8;
    loopSet('bgm',.0001);Snd.play('metal',{vol:1,rate:.62});
    Snd.play('rubble',{vol:1,rate:.64});Snd.play('glass',{vol:.8,delay:.12});
    const p=trackAt(P.len-NOSE);
    debris.burst({x:p.x,y:2.55,z:p.z},{lat:0,kind:'stop'},.55+.45*g.v/P.v0);
    sparks.emit(new THREE.Vector3(0,2,-1.4),new THREE.Vector3(0,2,g.v*.46),140,18);
  }
}

function updateFall(){
  const prev=ui.fall;
  const f=ui.fall=overrun(g.v,ui.endT);
  sVis=P.len+f.slide;
  vVis=ui.endT<f.impact ? g.v : 0;
  W.barrier.update(ui.endT,g.v);
  f.cars.forEach(({down,pitch},i)=>{
    const car=train.userData.cars[i];
    car.position.y=-down;
    car.rotation.x=pitch;
    if(down>0 && !prev.cars[i].down)Snd.play('clank',{vol:.58-i*.1});
  });
  if(prev.phase==='fall' && f.phase==='impact'){
    // 地面に着いた瞬間に、残っていたワイヤーが全部切れる。
    if(g.wires.length){
      for(const w of g.wires)tails.push({w,at:clock});
      g.wires.length=0;
      Snd.play('snap',{vol:1});Snd.play('snap',{vol:.7,delay:.06,rate:.85});
    }
    ui.shake=1.45;
    Snd.play('rubble',{vol:1,rate:.76});
    Snd.play('metal',{vol:.92,delay:.13});
    const p=trackAt(sVis-NOSE);
    debris.burst({x:p.x,y:1-HEIGHT,z:p.z},{lat:0,kind:'ground'},1.65);
    sparks.emit(new THREE.Vector3(0,1-HEIGHT,1),new THREE.Vector3(0,5,2),145,22);
  }
  if(f.phase==='result')showResult();
}

function showResult() {
  mode = 'result'; show('result');
  const t = T(), r = ui.lastRec;
  $('rV').textContent = r.win ? t.win : t.fail; $('rV').className = 'verdict' + (r.win ? '' : ' f');
  $('rNo').textContent = '#' + String(ui.runs).padStart(3, '0');
  if (r.win) { $('rN').textContent = r.left.toFixed(1); $('rU').textContent = 'm'; $('rK').textContent = t.leftLbl; }
  else { $('rN').textContent = r.vEnd.toFixed(0); $('rU').textContent = 'km/h'; $('rK').textContent = t.vEndLbl; }
  $('rNB').hidden = !ui.showBest; $('rNB').textContent = t.newBest;
  const R = t.rows, u = t.unitTimes;
  const rows = [];
  if (r.win) rows.push([R.time, r.time.toFixed(1) + t.unitSec]);
  else rows.push([t.beyond,r.beyond.toFixed(1)+' m']);
  rows.push([R.wires, r.wires + u], [R.breaks, r.breaks + u], [R.falls, r.falls + u], [R.maxT, r.maxT.toFixed(2)], [R.maxB, Math.round(r.maxB * 100) + '%']);
  const b = ui.best;
  if (b) rows.push([R.best, b.win ? b.left.toFixed(1) + ' m' : b.vEnd.toFixed(0) + ' km/h']);
  const p = ui.prevRec;
  if (p) {
    let d = '';
    if (r.win && p.win) d = ((r.left - p.left) >= 0 ? '+' : '') + (r.left - p.left).toFixed(1) + ' m';
    else if (!r.win && !p.win) d = ((p.vEnd - r.vEnd) >= 0 ? '-' : '+') + Math.abs(p.vEnd - r.vEnd).toFixed(0) + ' km/h';
    else d = r.win ? '+' + t.win : '-';
    rows.push([R.prev, d]);
  }
  $('rT').innerHTML = rows.map(([a, v],i) => `<tr style="animation-delay:${(i+2)*200}ms"><td>${a}</td><td class="num">${v}</td></tr>`).join('');
  $('rWhy').innerHTML = (r.win ? [] : ui.why).map(k => `<li>${t.why[k]}</li>`).join('');
}

function updateHud(){
  const left=P.len-g.s;
  $('hud').classList.toggle('stopped',g.win);
  const kmh=g.v ? Math.max(1,Math.round(g.v*3.6)) : 0, sp=$('hSpd');
  sp.textContent=String(kmh);
  // 減速の強さ: 数字を琥珀色に、▼を1〜3個灯し、画面の縁を薄く光らせる。50km/h 落ちるごとに数字が弾む。
  const br=ui.brk||0, on=br>.06?(br>.4?(br>.72?3:2):1):0;
  sp.classList.toggle('brake',on>0);
  $('hBrk').querySelectorAll('i').forEach((el,i)=>el.classList.toggle('on',i<on));
  $('brakeVig').style.opacity=(mode==='play'?Math.min(1,br*1.2):0).toFixed(2);
  const band=Math.floor(kmh/50);
  if(mode==='play'&&band<ui.band){ui.band=band;sp.classList.remove('pop');void sp.offsetWidth;sp.classList.add('pop');if(g.v>1)Snd.play('clank',{vol:.22,rate:1.5});}
  $('hDist').textContent=left.toFixed(left<30?1:0)+' m';
  $('hDist').classList.toggle('warn',left<100&&!g.win);
  $('hProg').style.width=(g.s/P.len*100)+'%';
  $('warnflash').style.boxShadow='inset 0 0 55px rgba(255,60,30,'+ui.flash+')';
  const el=$('tut');
  el.hidden=!(ui.tutorial && mode==='play' && g.time<3.5);
  if(el.hidden)return;
  // 指の輪で鉄脚、壁、路面を順に示す。タップしたらすぐ消す。
  const hand=$('finger');
  const [u,v]=g.time<1.15?[.28,.24]:g.time<2.3?[.89,.16]:[.42,.42];
  const hit=screenRay(g,u,v,camera.aspect);
  hand.hidden=!hit;
  if(hit){
    const pt=endPoint(hit).project(camera);
    hand.style.left=(1+pt.x)*50+'%';hand.style.top=(1-pt.y)*50+'%';
  }
}

// ---- 毎フレーム ----
const v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), col = new THREE.Color();
const camPos = new THREE.Vector3(0, 5.6, 6.4), camLook = new THREE.Vector3(0, 3.8, -10);
const curPos = new THREE.Vector3().copy(camPos), curLook = new THREE.Vector3().copy(camLook);
let frameMs = 16, lowTime = 0;

function placeWorld(s) {
  const tk = trackAt(s);
  worldG.rotation.y = tk.th;
  const c = Math.cos(tk.th), sn = Math.sin(tk.th);
  // R(th) * P を引く
  worldG.position.set(-(tk.x * c + tk.z * sn), 0, -(-tk.x * sn + tk.z * c));
  worldG.updateWorldMatrix(false,false);
  const shadow=Math.pow(Math.max(0,Math.cos(s*Math.PI/28)),4);
  sun.intensity=3.25-shadow*1.4;
  const inside=THREE.MathUtils.smoothstep(s,tunnel[0]-5,tunnel[0]+8)*
    (1-THREE.MathUtils.smoothstep(s,tunnel[1]-6,tunnel[1]+5));
  sun.intensity*=1-.87*inside;
  hemi.intensity=1.35-.25*shadow-.46*inside;
  rim.intensity=1.65+inside*(1+.45*Math.sin(s*.628));
  scene.environmentIntensity=.85-.52*inside;
}

function heroPose(dt) {
  if (!rig) return;
  const p = rig.st;
  const effL=Math.min(1,g.pull.L),effR=Math.min(1,g.pull.R);
  let TL=0,TR=0;
  const brace={L:0,R:0};
  p.aiml=p.aimr=0;
  for(const w of g.wires){
    const reach=w.age<.23?1:Math.min(1,.67+w.T*.4);
    if(w.side==='L')TL=Math.max(TL,reach);else TR=Math.max(TR,reach);
    // 前方に刺さっている間は手を伸ばし、アンカーが後ろに回ってから腕を引く。
    if(endPoint(w).z<deckZ)p['aim'+w.side.toLowerCase()]=THREE.MathUtils.clamp((w.y-6)/12,-.5,.7);
    else brace[w.side]=Math.max(brace[w.side],w.T);
  }
  const strain = Math.max(effL,effR);
  const lerp = (a, b, k) => a + (b - a) * Math.min(1, k * dt);
  const ending = mode === 'end' || mode === 'result';
  const relax = ending && ui.win ? Math.min(1, ui.endT / 1.4) : 0;
  p.crouch = lerp(p.crouch, ending ? 0.15 * (1 - relax) + 0.25 * relax : 0.3 + (effL + effR) * 0.45, 6);
  p.lean = lerp(p.lean, ending ? 0.45 * relax : 0.3 - strain * 1.05, 5);
  p.braceL=lerp(p.braceL||0,ending?0:brace.L,12);
  p.braceR=lerp(p.braceR||0,ending?0:brace.R,12);
  p.pullL = lerp(p.pullL || 0, ending ? 0 : TL, 10);
  p.pullR = lerp(p.pullR || 0, ending ? 0 : TR, 10);
  p.shift = lerp(p.shift, ending?0:-g.B + (TR-TL)*.3, 6);
  p.roll = lerp(p.roll, ending?0:g.B, 6);
  p.twist = lerp(p.twist, ending?0:(effL - effR) * 1.15, 6);
  p.shake = lerp(p.shake, mode === 'play' ? Math.max(0, strain - 0.75) * 2.4 + (g.v / P.v0) * 0.2 : 0, 8);
  p.kneel=lerp(p.kneel,ending?(ui.win?THREE.MathUtils.smoothstep(ui.endT,.09,.72):1):0,12);
  p.breath = ending ? 3 * relax : 1;
  p.relax = relax;
  for (const sd of ['L', 'R']) {
    const k = 'fling' + sd, age = clock - ui.snapT[sd];
    p[k] = age >= 0 && age < 1.0 ? Math.sin(Math.min(1, age * 3) * Math.PI) * (1 - age) : 0;
  }
  rig.apply(p, clock);
}

function wires(dt){
  let index=0;
  const won=mode==='end'&&ui.win;
  const slack=won?THREE.MathUtils.smoothstep(ui.endT,.12,1.28):0;
  W.settle();
  for(const slot of pool)slot.cracks.mesh.visible=false;
  function draw(w,recoil){
    if(index>=pool.length)return;
    const {line,tip,cracks}=pool[index++];
    const a=port(w),point=new THREE.Vector3(w.x,w.y,w.z);
    const launch=Math.min(1,(w.age+(won?ui.endT:0))/w.flight);
    const reach=recoil===null?launch:.42*(1-recoil)**2;
    const wear=(g.damage[w.key]||0)/targets[w.id].hp;
    let hot=Math.max(THREE.MathUtils.smoothstep(w.T,.78,.92),
      THREE.MathUtils.smoothstep(wear,.24,.55))*(1-slack);
    if(recoil===null && w.T && wear>.004){
      const offset=Math.min(1,wear*1.9)*.145*Math.sin(clock*29+w.id)*(1-slack);
      if(!targets[w.id].fixed){
        W.stress(w.id,Math.floor(4*wear));
        W.sway(w.id,offset);
        point.x+=offset;
      }
      if(w.normal && point.distanceTo(worldG.worldToLocal(camera.position.clone()))<180)
        cracks.show(w,point,wear);
    }
    const b=point.applyMatrix4(worldG.matrixWorld);
    if(!won&&wear>.4&&Math.random()<dt*14)sparks.emit(b,new THREE.Vector3(0,0,g.v),6,4);
    col.set(0x69e1ff).lerp(amberWire,Math.min(1,w.T*2.5)*(1-slack));
    // 落ちている間は、張りつめて切れそうな赤で太く見せる（止まるかもしれない期待）。
    const falling=!!ui.fall&&recoil===null;
    if(falling)hot=Math.max(hot,.85);
    if(hot>0)col.lerp(hotWire,hot);
    const sag=.04+1.15*(1-Math.min(1,w.T*2))+slack*Math.min(6,a.distanceTo(b)*.22);
    line.update(a,b,{reach,sag:recoil===null?sag:.03,
      amp:(.012+hot*.065)*(1-slack),t:clock+w.serial,width:falling?.11:.026,glowA:falling?1:.92,color:col,
      whip:recoil===null?0:1.4*(1-recoil)},camera.position);
    tip.visible=recoil===null;
    tip.position.lerpVectors(a,b,reach);
    tip.scale.setScalar(Math.max(.15,tip.position.distanceTo(camera.position)*.019));
    if(!won && recoil===null && w.T>.35 && Math.random()<dt*(4*w.T+hot*14))
      sparks.emit(a,new THREE.Vector3(0,.5,2),3,1.4);
  }
  if(exo && (mode==='play'||won||ui.fall)){
    for(const w of g.wires)draw(w,null);
    tails=tails.filter(t=>clock-t.at<.42);
    for(const t of tails) draw(t.w,(clock-t.at)/.42);
  }
  for(;index<pool.length;index++){pool[index].line.grp.visible=false;pool[index].tip.visible=false;}
  if(!exo)return;
  exo.lamps?.forEach((lamp,i)=>{
    const w=(mode==='play'||won&&slack<.8)&&g.wires[i];
    lamp.material.color.set(!w?0x222934:w.warned?0xff3214:w.taut?0xffaf24:0x50dcff);
  });
  for(const side of ['L','R']){
    const k=side.toLowerCase(),load=mode==='play'?Math.min(1,g.pull[side]):0;
    exo.rings[k].material.color.setRGB(1,.45-load*.36,.04);
    exo.reels[k].rotation.y+=dt*load*18;
  }
}

function sounds(dt) {
  if (!Snd.ctx) return;
  const sp = vVis / P.v0;
  const air=ui.fall ? THREE.MathUtils.smoothstep(ui.endT,ui.fall.edgeTime,ui.fall.edgeTime+1.05) : 0;
  loopSet('run', !vVis&&ui.win ? .0001 : (1-air)*(.06+sp*.38), 0.55 + sp * 0.8);
  loopSet('wind', ui.fall && ui.endT>=ui.fall.impact ? .035 : .04+sp*.3+air*.35, .8+sp*.4+air*.35);
  const playing = mode === 'play';
  // 減速の強い間は、ブレーキのきしみを間をあけて鳴らす（低速の唸りは下の別処理）。
  if(playing&&g.v>=11&&ui.brk>.3&&g.time>=ui.nextSqueal){
    ui.nextSqueal=g.time+1.1+Math.random()*.5;
    Snd.play('screech',{vol:.1+ui.brk*.22,rate:1.25+(g.v/P.v0)*.35});
  }
  if(playing&&g.v<11&&g.time>=ui.nextGroan){
    ui.nextGroan=g.time+1.65;
    Snd.play('screech',{vol:.38,rate:.94-g.v*.022});
    if(g.wires.length)Snd.play('winch',{vol:.35,rate:.7,delay:.25})?.stop(Snd.now()+1.3);
    ui.shake+=.24;
  }
  for (const sd of ['L', 'R']) {
    const tension=Math.min(1,g.pull[sd]);
    loopSet('motor'+sd,playing?tension*.28:.0001,.72+tension*.7);
  }
  const left = P.len - g.s;
  loopSet('alarm', playing && left < 100 ? 0.35 : 0.0001);
  // BGM: 遊んでいる間。止まる直前は下げて金属音と息を立てる
  const near = playing && g.v < 14 ? Math.max(0, g.v / 14) : 1;
  loopSet('bgm', playing ? 0.28 * near + (left < 300 ? 0.08 : 0) : 0.0001);
  loopSet('drone', mode === 'title' || mode === 'how' ? 0.22 : 0.12);
  // 心拍（終盤・速いほど速く）
  if (playing && left < 360) {
    ui.beatT -= dt;
    if (ui.beatT <= 0) { Snd.play('heart', { vol: 0.35 + (360 - left) / 360 * 0.4, jitter: 0 }); ui.beatT = 0.9 - (360 - left) / 360 * 0.45; }
  }
}

function cameraUpdate(dt) {
  let fov=view.fov;
  const pos=v3.set(view.x,view.y,view.z),look=v4.set(view.x,view.y-10*Math.tan(view.pitch),view.z-10);
  let snapCam=mode==='play';
  if(mode==='title'||mode==='how'||mode==='load'){
    pos.set(1.65+Math.sin(clock*.28)*.55,5.55,deckZ-2.66);look.set(0,5.24,deckZ);fov=46;
  }else if(mode==='intro'){
    const t=ui.introT,L=ui.introLen;
    snapCam=true;
    if(L>2 && t<1.65){
      pos.set(-4.85,3.3+t*.9,-9+t*3);look.set(0,3.05,deckZ-2);fov=53;
    }else if(L>2 && t<2.8){
      pos.set(.75,5.38,deckZ-1.25);look.set(.25,5.34,deckZ);fov=42;
    }else{
      const k=THREE.MathUtils.smootherstep(L-t,0,L>2?1.8:L);
      // 肩越しから引いて、線路の先と両手を同時に見せる。
      pos.lerp(new THREE.Vector3(.64,6.35,deckZ+1.65),k);
      look.lerp(new THREE.Vector3(0,5.45,deckZ-.9),k);fov-=19*k;
    }
  }else if(ui.fall || (mode==='play' && approaching(g,P))){
    // 一度だけ標識の前へ。通過したら先頭を追いながら上昇し、編成と地面を縦に収める。
    snapCam=true;
    const t=ui.endT,wide=THREE.MathUtils.smoothstep(t,.12,1.95);
    const z=NOSE-(P.len-g.s),y=-(ui.fall?.cars[0].down||0);
    const narrow=Math.max(1,.46/camera.aspect);
    pos.set(4.8+wide*7.7,y+6.9+wide*21,z-(12+wide*3)*narrow);
    look.set(0,y+3.3+wide*5,z+wide*17);
    fov=71+wide*6;
  }else if(mode==='end'||mode==='result'){
    snapCam=true;
    if(ui.endT<2.12){
      // デッキ上の片膝と肩、索の緩みを斜め前から追う。
      pos.set(1.9-ui.endT*.26,5.53-ui.endT*.16,deckZ-2.8+ui.endT*.31);
      look.set(0,5.12-.24*Math.min(1,ui.endT),deckZ);fov=52;
    }else{
      // 真上に近い角度で鼻先を下に、標識を上に。実距離は縮めない。
      const gap=P.len-g.s;
      const height=13.6+.22*gap+.45*(ui.endT-2.12);
      const pitch=(Math.atan2(height-1.35,4.5)+Math.atan2(height-4,gap+4.5))*.5;
      pos.set(.35,height,NOSE+4.5);
      look.set(0,2.4,pos.z-(height-2.4)/Math.tan(pitch+.065));
      fov=67;
    }
  }
  if (window.lb && lb.cam) { pos.fromArray(lb.cam.pos); look.fromArray(lb.cam.look); fov = lb.cam.fov || 40; snapCam = true; }
  // 速さの揺れ・衝撃
  const sh = paused ? 0 : Math.min(1, ui.shake) * 0.08 + (mode === 'play' ? (vVis / P.v0) * 0.012 : 0);
  pos.x += (Math.random() - 0.5) * sh; pos.y += (Math.random() - 0.5) * sh;
  ui.shake = Math.max(0, ui.shake - dt * 2.5);
  if (snapCam) { curPos.copy(pos); curLook.copy(look); }
  else { curPos.lerp(pos, Math.min(1, dt * 6)); curLook.lerp(look, Math.min(1, dt * 6)); }
  camera.position.copy(curPos); camera.lookAt(curLook);
  camera.updateMatrixWorld(true);
  camera.fov += (fov - camera.fov) * Math.min(1, snapCam ? 1 : dt * 4);
  camera.updateProjectionMatrix();
}

function cine() {
  $('hud').classList.toggle('intro', mode === 'intro');
  const el = $('cine');
  if (mode !== 'intro') { el.hidden = true; return; }
  el.hidden = false;
  const t = ui.introT, L = ui.introLen, text=T();
  if (L > 2) {
    $('cBig').textContent = t > 2.7 && t < 3.7 ? '300 km/h' : t > 3.7 ? P.len+' m' : '';
    $('cTag').textContent = t > 2.7 && t < 3.7 ? text.speedTag : t > 3.7 ? text.distanceTag : '';
  } else { $('cBig').textContent = P.len+' m'; $('cTag').textContent = text.distanceTag; }
}

function simulate(){
  if(autoPlay)botInput();
  step(g);
  onEvents(g.ev);
  g.ev.length=0;
}

function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (paused) dt = 0;
  frameMs = frameMs * 0.95 + (now - (frame._p || now)) * 0.05; frame._p = now;
  clock += dt;
  hairU.time.value = clock;

  if (mode === 'intro') {
    ui.introT += dt;
    sVis += P.v0 * dt; vVis = P.v0;
    if(ui.introT>=ui.introLen){
      mode='play';sVis=0;acc=0;$('cine').hidden=true;
      $('hint').textContent=T().tut;
      try{localStorage.setItem('lb_wire5_tut','1');}catch(e){}
    }
    if (H && deck.userData.clamps) { const k = ui.introLen<=2 || ui.introT>1.3 ? 1 : 0; deck.userData.clamps.forEach((c, i) => { if (i % 2 === 1) c.visible = k > 0; }); }
  } else if (mode === 'play') {
    acc += dt;
    let n = 0;
    while (acc >= DT && n < 6 && mode === 'play') {
      simulate(); acc -= DT; n++;
    }
    while(stepReq>0 && mode==='play'){simulate();stepReq--;}
    stepReq=0;
    sVis = g.s; vVis = g.v;
    const brTarget=Math.max(0,Math.min(1,((g.a||P.natural)-P.natural)/P.limit));
    ui.brk+=(brTarget-ui.brk)*Math.min(1,dt*8);
    // 減速中は前の台車の両側から火花を散らす（強いほど多く・速いほど後ろへ流れる）。
    if(ui.brk>.08&&g.v>2){
      const n=Math.random()<dt*60*ui.brk*(lowEnd?.6:1)?(ui.brk>.5?3:2):0;
      for(const sd of [-1,1])if(n)sparks.emit(v3.set(sd*.95,.35,NOSE+2.5),v4.set(sd*(1.5+Math.random()*3),1.2+Math.random()*2.2,g.v*.55),n,1.6,[1,.85,.55]);
    }
    ui.flash = Math.max(0, ui.flash - dt * 1.6);
    if (mode==='play' && P.len - g.s < 100) ui.flash = Math.max(ui.flash, 0.2 + 0.2 * Math.sin(clock * 9));
  } else if (mode === 'end') {
    ui.endT += dt;
    if (ui.win) { vVis = 0; if (exo && ui.endT < 2.5 && Math.random() < 0.5) steam.emit(exo.ports.l.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(-0.3, 0.6, 0.5)), steam.emit(exo.ports.r.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0.3, 0.6, 0.5)); }
    else updateFall();
    if(ui.win && ui.endT>3.6)showResult();
  } else if (mode === 'title' || mode === 'how') {
    sVis += P.v0 * dt * 0.55; vVis = P.v0 * 0.55;
    if (sVis > 500) sVis = -500;
  } else if (mode === 'result') {  if (!ui.win) { vVis = 0; } }

  placeWorld(sVis);
  // 車体の振動・救助ユニットの傾き
  const sp = vVis / P.v0;
  train.position.y = (Math.random() - 0.5) * 0.012 * sp;
  unitG.rotation.z = -(mode === 'play' ? g.B : 0) * 0.07;
  // 真上から見えない台車と車輪の描画を省く
  const showGear=mode!=='play'||approaching(g,P);
  for(const gear of train.userData.chassis)gear.visible=showGear;
  if(showGear)for (const w of train.userData.wheels) w.rotation.x -= vVis * dt / 0.43;
  ui.fragments=debris.update(dt);
  hairU.wind.value = 0.3 + sp * 0.9;

  if(ui.fall)unitG.updateWorldMatrix(true,false);
  heroPose(dt);
  trainG.updateMatrixWorld(true);
  cameraUpdate(dt);
  wires(dt);
  sparks.step(dt); steam.step(dt);
  rain.step(dt, vVis, camera);
  // 雨の粒は -5〜35m に循環する。視線の先に長く分布させる。
  rain.lines.position.copy(camera.position).setY(ui.fall?camera.position.y-6:0);
  rain.lines.position.z-=camera.getWorldDirection(v3).z<0 ? 34 : 2;
  if (mode === 'play' || mode === 'end') updateHud();
  cine();
  sounds(dt);
  // 重い時は解像度を下げる（ゲームの計算は変わらない）
  lowTime=frameMs>33 ? lowTime+dt : 0;
  if(lowTime>1.2){
    if(mobile && renderer.shadowMap.enabled)renderer.shadowMap.enabled=false;
    else if(pr>.8){
      pr=Math.max(.8,pr-.15);
      renderer.setPixelRatio(pr);
    }
    lowTime=0;
  }
  resize();
  renderer.render(scene, camera);
}

let lastW = 0, lastH = 0;
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (w === lastW && h === lastH) return;
  lastW = w; lastH = h;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
if (window.visualViewport) visualViewport.addEventListener('resize', () => { lastW = 0; });

function botInput(){
  if(g.time+1e-8<ui.nextShot)return;
  if(ui.plan){
    const {u,v}=project(g,ui.plan.a,ui.plan.y,camera.aspect);
    if(u>0&&u<1&&v>0&&v<1)shoot(screenRay(g,u,v,camera.aspect));
    ui.plan=null;
    ui.nextShot=g.time+3*DT;
  }else{
    ui.plan=planShot(g,20,false,camera.aspect);
    ui.nextShot=g.time+(ui.plan?20:5)*DT;
  }
}

// ---- 読み込み ----
const bar = $('loadBar');
let loaded = 0;
function prog(k) { loaded = Math.max(loaded, k); bar.style.width = (loaded * 100).toFixed(0) + '%'; }
applyLang(); applyMute();
requestAnimationFrame(frame);
const failSafe = setTimeout(() => toTitle(), 12000);
(async () => {
try {
  H = await loadHero('models/hero.glb?v=1', (e) => { if (e.total) prog(0.1 + 0.8 * e.loaded / e.total); });
  H.root.position.set(0, 0.09, 0);
  unitG.add(H.root);
  unitG.updateMatrixWorld(true);
  if (!params.has('noexo')) exo = buildExo(H, scene); else exo = { ports: { l: H.root, r: H.root }, rings: { l: { material: new THREE.MeshBasicMaterial() }, r: { material: new THREE.MeshBasicMaterial() } }, reels: { l: new THREE.Object3D(), r: new THREE.Object3D() } };
  rig = makeRig(H);
  hairWind(H, hairU);
} catch (e) { console.error('hero', e); }
prog(1);
clearTimeout(failSafe);
toTitle();
})();
function toTitle() {
  if (mode !== 'load') return;
  mode = 'title'; show('title');
  const ld = $('load'); ld.style.opacity = 0; setTimeout(() => ld.hidden = true, 500);
  window.__lbReady = true;
}

// 検査の窓口
window.lb = {
  get mode() { return mode; }, get g() { return g; }, P,
  dbg: { bot(v) { autoPlay=!!v; }, pause(v = true) { paused = v; }, step(n = 1) { stepReq += n; } },
  start() { $('bStart').click(); },
  skipHow() { howShown = true; },
  aim, targets, get endTime(){return ui.endT;}, get fall(){return ui.fall;},get carY(){return train.userData.cars.map(c=>c.position.y);},get fragments(){return ui.fragments;}, get recoil(){return tails.length;},
  get perf(){return {ms:frameMs,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,pr};},
  heroOk() { return !!rig; },
  forceEnd(win) { if (mode === 'play') { if (win) { g.v = 0; g.over = true; g.win = true; g.endTime = g.time; finishRun(true); } else { g.s = P.len; g.over = true; g.win = false; g.endTime = g.time; finishRun(false); } } },
  fastIntro() { ui.introT = ui.introLen - 0.02; sVis = -0.02 * P.v0; },
};
