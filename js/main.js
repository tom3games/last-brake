// LAST BRAKE 本体: 画面・入力・カメラ・音・流れ
import * as THREE from 'three';
import { newGame, step, record, analyze, better, railAt, nextRail, curveAt, P, DT, RAILS } from './core.js';
import { makeWorld, makeSky, makeTrain, makeDeck, trackAt } from './world.js';
import { loadHero, buildExo, makeRig, hairWind } from './hero.js';
import { makeWire, makeSparks, makeSteam, makeRain } from './fx.js';

window.__jsUp = true;
const $ = (id) => document.getElementById(id);
const Snd = window.Snd;
const params = new URLSearchParams(location.search);
const BOT = params.get('bot') === '1';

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
Snd.def({ latch: 'snd/latch.mp3', clank: 'snd/clank.mp3', rel: 'snd/metal4.mp3', snap: 'snd/snap.mp3', steam: ['snd/steam1.mp3', 'snd/steam2.mp3'], screech: 'snd/screech.mp3', breath: 'snd/breath.mp3', heart: 'snd/heart.mp3', winch: 'snd/winch.mp3' });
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
const lowEnd = /Android|iPhone|iPad/.test(navigator.userAgent) && (navigator.hardwareConcurrency || 4) <= 4;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowEnd, powerPreference: 'high-performance' });
let pr = Math.min(window.devicePixelRatio || 1, lowEnd ? 1.3 : 1.75);
renderer.setPixelRatio(pr);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x5b4250, 0.0019);
const camera = new THREE.PerspectiveCamera(70, 1, 0.08, 4000);

const sky = makeSky(); scene.add(sky);
// 反射用の環境（空から作る）
{
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); envScene.add(makeSky());
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), new THREE.MeshBasicMaterial({ color: 0x2a2230 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -40; envScene.add(ground);
  scene.environment = pm.fromScene(envScene, 0.04).texture;
  scene.environmentIntensity = 0.85;
}
const hemi = new THREE.HemisphereLight(0x8a7aa8, 0x2a2026, 0.9); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffb07a, 2.6);
sun.position.set(-6, 9, -14); sun.target.position.set(0, 3, 2);
sun.castShadow = true; sun.shadow.mapSize.set(lowEnd ? 1024 : 2048, lowEnd ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 40 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const rim = new THREE.DirectionalLight(0x9fc4ff, 0.8); rim.position.set(5, 6, 8); scene.add(rim);

const W = makeWorld(renderer, lowEnd ? 0 : 1);
const worldG = new THREE.Group(); worldG.add(W.root); scene.add(worldG);
worldG.matrixAutoUpdate = true;

const trainG = new THREE.Group(); scene.add(trainG);
const train = makeTrain(); trainG.add(train);
const unitG = new THREE.Group(); unitG.position.set(0, 3.05, 1.8); trainG.add(unitG);  // 救助デッキ（傾く）
const deck = makeDeck(); unitG.add(deck);

const wireL = makeWire(), wireR = makeWire(); scene.add(wireL.grp, wireR.grp);
const sparks = makeSparks(lowEnd ? 160 : 280); scene.add(sparks.pts);
const steam = makeSteam(lowEnd ? 24 : 40); scene.add(steam.grp);
const rain = makeRain(lowEnd ? 160 : 280); scene.add(rain.lines);
const shoeMat = new THREE.MeshStandardMaterial({ color: 0x31353c, metalness: 0.85, roughness: 0.3, emissive: 0x000000 });
const shoes = {};
for (const sd of ['L', 'R']) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 1.1), shoeMat.clone()); g.add(body);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 8, 16), new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.9, roughness: 0.25 }));
  hook.position.set(sd === 'L' ? 0.25 : -0.25, 0.1, 0); hook.rotation.y = Math.PI / 2; g.add(hook);
  g.visible = false; trainG.add(g); shoes[sd] = { g, body };
}
const SHOE = (sd) => new THREE.Vector3((sd === 'L' ? -1 : 1) * (W.RAIL_LAT - 0.45), W.RAIL_Y + 0.05, 2.6);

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
const input = { L: false, R: false };
const ptrs = new Map();
const keys = { L: false, R: false };
const ui = { introT: 0, introLen: 0, endT: 0, flash: 0, shake: 0, tutStep: -1, tutHold: 0, wireT: { L: 0, R: 0 }, snapT: { L: -9, R: -9 }, lastSt: { L: 'idle', R: 'idle' }, beatT: 0, best: null, prev: null, runs: 0 };
try { ui.best = JSON.parse(localStorage.getItem('lb_best') || 'null'); ui.prev = JSON.parse(localStorage.getItem('lb_prev') || 'null'); } catch (e) {}

// ---- 入力（押し始めた側で固定。中央をまたいでも入れ替えない） ----
const pad = $('pad');
pad.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (mode === 'intro') { skipIntro(); return; }
  if (mode !== 'play') return;
  const side = e.clientX < innerWidth / 2 ? 'L' : 'R';
  ptrs.set(e.pointerId, side);
  try { pad.setPointerCapture(e.pointerId); } catch (_) {}
  syncInput();
});
const up = (e) => { if (ptrs.delete(e.pointerId)) syncInput(); };
pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up); pad.addEventListener('lostpointercapture', up);
function syncInput() { input.L = keys.L; input.R = keys.R; for (const s of ptrs.values()) input[s] = true; }
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (mode === 'intro' && (e.code === 'Space' || e.code === 'Enter')) return skipIntro();
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') { keys.L = true; syncInput(); }
  if (e.code === 'KeyD' || e.code === 'ArrowRight') { keys.R = true; syncInput(); }
  if ((e.code === 'Space' || e.code === 'Enter') && mode === 'result') $('bAgain').click();
});
addEventListener('keyup', (e) => {
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') { keys.L = false; syncInput(); }
  if (e.code === 'KeyD' || e.code === 'ArrowRight') { keys.R = false; syncInput(); }
});
addEventListener('blur', () => { ptrs.clear(); keys.L = keys.R = false; syncInput(); });

// ---- 画面の切替 ----
function show(id) { for (const k of ['title', 'how', 'hud', 'result']) $(k).hidden = k !== id && !(id === 'hud' && k === 'hud'); $('pad').hidden = !(id === 'hud'); }
$('bStart').onclick = () => { Snd.init(); applyMute(); startLoops(); if (!howShown) openHow(); else beginRun(); };
$('bHow').onclick = () => { Snd.init(); openHow(true); };
let howPage = 0, howOnly = false;
const FIG = [
  `<svg viewBox="0 0 200 150"><rect x="20" y="6" width="160" height="138" rx="10" fill="none" stroke="#eef2f6" stroke-width="2"/><line x1="100" y1="10" x2="100" y2="140" stroke="#eef2f6" stroke-dasharray="4 4" opacity=".5"/><circle cx="58" cy="104" r="15" fill="rgba(169,220,255,.25)" stroke="#a9dcff" stroke-width="2"/><circle cx="142" cy="104" r="15" fill="rgba(169,220,255,.25)" stroke="#a9dcff" stroke-width="2"/><path d="M58 64 L22 52" stroke="#a9dcff" stroke-width="2.4"/><path d="M142 64 L178 52" stroke="#a9dcff" stroke-width="2.4"/><circle cx="100" cy="62" r="9" fill="#eef2f6"/><path d="M90 74h20l4 30H86z" fill="#eef2f6"/></svg>`,
  `<svg viewBox="0 0 200 150"><rect x="40" y="10" width="20" height="130" fill="none" stroke="#eef2f6" stroke-width="2"/><rect x="40" y="60" width="20" height="80" fill="#a9dcff"/><rect x="40" y="36" width="20" height="24" fill="#ffb547"/><rect x="40" y="20" width="20" height="16" fill="#ff4d3d"/><line x1="34" y1="36" x2="66" y2="36" stroke="#fff" stroke-width="2"/><path d="M84 40 q20 -18 40 0 t40 0" stroke="#ff4d3d" stroke-width="3" fill="none"/><path d="M84 100 q40 24 80 0" stroke="#a9dcff" stroke-width="3" fill="none"/><text x="124" y="136" fill="#eef2f6" font-size="12" text-anchor="middle" font-family="sans-serif" font-weight="700">RELEASE</text></svg>`,
  `<svg viewBox="0 0 200 150"><g transform="rotate(-14 100 90)"><rect x="40" y="84" width="120" height="10" fill="#eef2f6"/><circle cx="100" cy="52" r="10" fill="#eef2f6"/><path d="M88 64h24l6 22H82z" fill="#eef2f6"/></g><path d="M30 120 L170 120" stroke="#eef2f6" stroke-width="2" opacity=".5"/><rect x="60" y="130" width="80" height="4" fill="rgba(238,242,246,.3)"/><rect x="62" y="128" width="6" height="8" fill="#ff4d3d"/><rect x="132" y="128" width="6" height="8" fill="#ff4d3d"/><rect x="74" y="127" width="4" height="10" fill="#fff"/></svg>`,
];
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
  ptrs.clear(); syncInput();
  ui.wireT = { L: 0, R: 0 }; ui.snapT = { L: -9, R: -9 }; ui.lastSt = { L: 'idle', R: 'idle' };
  ui.introLen = firstRun ? 4.6 : 1.2; ui.introT = 0;
  sVis = -ui.introLen * P.v0; vVis = P.v0;
  mode = 'intro'; show('hud');
  $('cine').hidden = false; $('skip').textContent = firstRun ? '' : T().skip;
  $('black').style.opacity = 0;
  let tutDone = false; try { tutDone = localStorage.getItem('lb_tut') === '1'; } catch (e) {}
  ui.tutStep = tutDone ? -1 : 0; ui.tutHold = 0;
  loopSet('bgm', 0.0001);
  Snd.loop('alarm', LOOPS.alarm, 0.0001);
}
function skipIntro() { if (!firstRun && ui.introT < ui.introLen - 0.3) { ui.introT = ui.introLen - 0.3; sVis = -0.3 * P.v0; } }

// ---- 1 ステップの出来事 → 音・演出 ----
function onEvents(evs) {
  for (const e of evs) {
    const sd = e.side;
    if (e.k === 'fire') { Snd.play('latch', { vol: 0.5 }); ui.wireT[sd] = 0; }
    if (e.k === 'connect') { Snd.play('clank', { vol: 0.8 }); ui.shake += 0.12; }
    if (e.k === 'release' || e.k === 'railEnd') { Snd.play('rel', { vol: 0.45, rate: 1.2 }); ui.relT = ui.relT || {}; ui.relT[sd] = clock; }
    if (e.k === 'broken') { Snd.play('snap', { vol: 1 }); Snd.play('rel', { vol: 0.7, rate: 0.7 }); ui.snapT[sd] = clock; ui.shake += 0.6; flashWarn(0.6); }
    if (e.k === 'hot') { Snd.play('steam', { vol: 0.9 }); ui.shake += 0.2; }
    if (e.k === 'stumble') { Snd.play('rel', { vol: 0.8, rate: 0.6 }); ui.shake += 0.5; flashWarn(0.5); }
    if (e.k === 'win') finishRun(true);
    if (e.k === 'fail') finishRun(false);
  }
}
function flashWarn(a) { ui.flash = Math.max(ui.flash, a); }

function finishRun(win) {
  mode = 'end'; ui.endT = 0; ui.win = win;
  ptrs.clear(); syncInput();
  const rec = record(g); ui.lastRec = rec; ui.why = analyze(g);
  ui.isBest = better(rec, ui.best);
  ui.showBest = ui.isBest && (!!ui.best || rec.win);
  ui.prevRec = ui.prev;
  if (ui.isBest) ui.best = rec;
  ui.prev = rec;
  try { localStorage.setItem('lb_best', JSON.stringify(ui.best)); localStorage.setItem('lb_prev', JSON.stringify(rec)); if (ui.tutStep < 0 || ui.tutStep >= 4) localStorage.setItem('lb_tut', '1'); } catch (e) {}
  ui.runs++;
  firstRun = false;
  if (win) { Snd.play('screech', { vol: 0.8, rate: 0.7 }); Snd.play('steam', { vol: 0.8, delay: 0.4 }); Snd.play('breath', { vol: 0.9, delay: 1.0 }); loopSet('bgm', 0.0001); loopSet('alarm', 0.0001); }
  else { loopSet('bgm', 0.0001); setTimeout(() => { $('black').style.opacity = 1; }, 250); }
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
  rows.push([R.wires, r.wires + u], [R.breaks, r.breaks + u], [R.heats, r.heats + u], [R.maxT, r.maxT.toFixed(2)], [R.maxB, Math.round(r.maxB * 100) + '%']);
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
  $('rT').innerHTML = rows.map(([a, v]) => `<tr><td>${a}</td><td class="num">${v}</td></tr>`).join('');
  $('rWhy').innerHTML = (r.win ? [] : ui.why).map(k => `<li>${t.why[k]}</li>`).join('');
  $('black').style.opacity = 0;
}

// ---- HUD ----
const meterT = { L: $('mTL').firstElementChild, R: $('mTR').firstElementChild }, meterH = { L: $('mHL').firstElementChild, R: $('mHR').firstElementChild };
const stEl = { L: $('sL'), R: $('sR') }, railEl = { L: $('rL'), R: $('rR') };
let hudLast = '';
function stLabel(sd) {
  const s = g[sd], t = T().status;
  if (g.down > 0) return [t.down, '#ff4d3d'];
  if (s.st === 'conn') { if (s.T > P.breakT) return [t.danger, '#ff4d3d']; if (s.T > 1.0) return [t.high, '#ffb547']; return [t.conn, '#a9dcff']; }
  if (s.st === 'broken') return [t.broken, '#ff4d3d'];
  if (s.st === 'hot') return [t.hot, '#ff8a3d'];
  if (s.st === 'aim') return [t.aim, '#eef2f6'];
  if (s.st === 'fire') return [t.fire, '#eef2f6'];
  return [t.idle, 'rgba(238,242,246,.7)'];
}
function tensionColor(T, c) {
  if (T > P.breakT) return c.setRGB(1, 0.25, 0.18);
  if (T > 1.0) return c.setRGB(1, 0.75, 0.25);
  if (T > 0.7) return c.setRGB(0.75, 0.92, 1);
  return c.setRGB(0.6, 0.78, 1);
}
function updateHud() {
  const kmh = g.v * 3.6, left = Math.max(0, P.len - g.s);
  $('hSpd').textContent = kmh.toFixed(0);
  const dd = $('hDist'); dd.textContent = left.toFixed(0) + ' m'; dd.classList.toggle('warn', left < 100);
  $('hProg').style.width = (g.s / P.len * 100).toFixed(1) + '%';
  for (const sd of ['L', 'R']) {
    const s = g[sd];
    meterT[sd].style.height = (Math.min(1.3, s.T) / 1.3 * 100).toFixed(1) + '%';
    meterT[sd].style.background = s.T > P.breakT ? '#ff4d3d' : s.T > 1.0 ? '#ffb547' : '#a9dcff';
    meterH[sd].style.height = s.H.toFixed(1) + '%';
    const [lab, col] = stLabel(sd);
    if (stEl[sd].textContent !== lab) stEl[sd].textContent = lab;
    stEl[sd].style.color = col;
    // 先 60m のレールの有無（上が先）
    let html = '';
    for (const [a, b] of window.__RAILS[sd]) {
      const y0 = Math.max(0, a - g.s), y1 = Math.min(60, b - g.s);
      if (y1 <= 0 || y0 >= 60) continue;
      html += `<i style="bottom:${(y0 / 60 * 100).toFixed(1)}%;height:${((y1 - y0) / 60 * 100).toFixed(1)}%"></i>`;
    }
    if (railEl[sd]._h !== html) { railEl[sd].innerHTML = html; railEl[sd]._h = html; }
  }
  const b = $('bN'); b.style.left = (50 + g.B * 50).toFixed(1) + '%';
  $('bal').classList.toggle('warn', Math.abs(g.B) >= P.balWarn);
  $('warnflash').style.boxShadow = `inset 0 0 ${60 + ui.flash * 80}px ${ui.flash * 40}px rgba(255,60,40,${(ui.flash * 0.55).toFixed(2)})`;
}

// チュートリアル（最初の1回だけ・実際に操作したら次へ）
function updateTut(dt) {
  const el = $('tut');
  if (ui.tutStep < 0 || ui.tutStep > 3 || mode !== 'play') { el.hidden = true; return; }
  const pc = !matchMedia('(pointer:coarse)').matches;
  const txt = (pc ? T().tutPc : T().tut)[ui.tutStep];
  const side = ui.tutStep === 0 || ui.tutStep === 1 ? 'L' : ui.tutStep === 2 ? 'R' : 'B';
  el.hidden = false;
  const hand = '<span class="hand"></span>';
  const html = side === 'L' ? hand + txt : side === 'R' ? txt + hand : hand + txt + hand;
  if (el._h !== html) { el.innerHTML = html; el._h = html; el.style.textAlign = side === 'L' ? 'left' : side === 'R' ? 'right' : 'center'; el.style.padding = '0 18px'; }
  const L = g.L.st === 'conn', R = g.R.st === 'conn';
  if (ui.tutStep === 0) { ui.tutHold = L ? ui.tutHold + dt : 0; if (ui.tutHold > 0.7) { ui.tutStep = 1; ui.tutHold = 0; } }
  else if (ui.tutStep === 1) { if (!L && g.L.st !== 'fire') { ui.tutStep = 2; } }
  else if (ui.tutStep === 2) { ui.tutHold = R ? ui.tutHold + dt : 0; if (ui.tutHold > 0.7) { ui.tutStep = 3; ui.tutHold = 0; } }
  else if (ui.tutStep === 3) { ui.tutHold = L && R ? ui.tutHold + dt : 0; if (ui.tutHold > 0.6) { ui.tutStep = 4; try { localStorage.setItem('lb_tut', '1'); } catch (e) {} } }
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
  // 終端より先の街は見えたままでよい。トンネルの中は暗く
  const inT = s > 556 && s < 642 ? 1 : 0;
  const k = THREE.MathUtils.smootherstep(Math.min(Math.abs(s - 560), Math.abs(s - 640)), 0, 8);
  const dark = inT ? 1 - (1 - k) * 0 : 0;
  hemi.intensity = 0.9 - 0.55 * (inT ? Math.min(1, k + 0.4) : 0);
  sun.intensity = inT ? 0.35 : 2.6;
}

function heroPose(dt) {
  if (!rig) return;
  const p = rig.st;
  const effL = g.L.eff, effR = g.R.eff;
  const TL = g.L.st === 'conn' ? g.L.T : 0, TR = g.R.st === 'conn' ? g.R.T : 0;
  const strain = Math.max(TL, TR);
  const lerp = (a, b, k) => a + (b - a) * Math.min(1, k * dt);
  const ending = mode === 'end' || mode === 'result';
  const relax = ending && ui.win ? Math.min(1, ui.endT / 1.4) : 0;
  p.crouch = lerp(p.crouch, ending ? 0.15 * (1 - relax) + 0.25 * relax : 0.3 + (effL + effR) * 0.45, 6);
  p.lean = lerp(p.lean, ending ? 0.45 * relax : 0.25 + strain * 0.35, 5);
  p.pullL = lerp(p.pullL || 0, ending ? 0 : TL, 10);
  p.pullR = lerp(p.pullR || 0, ending ? 0 : TR, 10);
  p.shift = lerp(p.shift, -g.B * 1.0 + (TR - TL) * 0.3, 6);
  p.roll = lerp(p.roll, g.B * 1.0, 6);
  p.twist = lerp(p.twist, (TR - TL) * 0.8, 6);
  p.shake = lerp(p.shake, mode === 'play' ? Math.max(0, strain - 0.75) * 2.4 + (g.v / P.v0) * 0.2 : 0, 8);
  p.kneel = lerp(p.kneel, g.down > 0 ? 1 : 0, g.down > 0 ? 9 : 3);
  p.breath = ending ? 3 * relax : 1;
  p.relax = relax;
  for (const sd of ['L', 'R']) {
    const k = 'fling' + sd, age = clock - ui.snapT[sd];
    p[k] = age >= 0 && age < 1.0 ? Math.sin(Math.min(1, age * 3) * Math.PI) * (1 - age) : 0;
  }
  rig.apply(p, clock);
}

function wires(dt) {
  if (!exo) return;
  for (const sd of ['L', 'R']) {
    const s = g[sd], w = sd === 'L' ? wireL : wireR, k = sd.toLowerCase();
    exo.ports[k].getWorldPosition(v3);
    const shoe = shoes[sd];
    const target = v4.copy(SHOE(sd)).applyMatrix4(trainG.matrixWorld);
    shoe.g.position.copy(SHOE(sd));
    const conn = s.st === 'conn', firing = s.st === 'fire';
    shoe.g.visible = conn || firing || (clock - ui.snapT[sd] < 0.5);
    shoe.body.material.emissive.setRGB(conn ? 0.3 + s.T * 0.6 : 0, conn ? 0.12 + s.T * 0.2 : 0, 0);
    if (firing) { ui.wireT[sd] = Math.min(1, s.t / P.fireTime); }
    const relAge = ui.relT && ui.relT[sd] != null ? clock - ui.relT[sd] : 9;
    const snapAge = clock - ui.snapT[sd];
    if (conn && (mode === 'end' || mode === 'result') && ui.win) {
      // 止まった後: ワイヤーが緩む
      const k = Math.min(1, ui.endT / 0.8);
      w.update(v3, target, { reach: 1, sag: 0.05 + 0.6 * k, amp: 0, t: clock, color: col.setRGB(0.7, 0.8, 0.95), glowA: 0.12 * (1 - k), width: 0.016 }, camera.position);
    } else if (conn) {
      const Tn = s.T;
      w.update(v3, target, { reach: 1, sag: 0.55 * Math.max(0, 1 - Tn) ** 1.5 + 0.02, amp: Math.max(0, Tn - 0.9) * 0.05 + (Tn > P.breakT ? 0.02 : 0), t: clock, color: tensionColor(Tn, col), glowA: 0.18 + Math.max(0, Tn - 0.6) * 0.5, width: 0.016 }, camera.position);
      // 火花（制動シューがレールを削る）
      if (mode === 'play' && Math.random() < 0.6 + s.eff) {
        const sp = target.clone(); sparks.emit(sp, new THREE.Vector3((sd === 'L' ? 1 : -1) * 0.5, 1.2, 4 + g.v * 0.08), 1 + Math.round(s.eff * 3 * (g.v / P.v0 + 0.2)), 2.4);
      }
    } else if (firing) {
      w.update(v3, target, { reach: ui.wireT[sd], sag: 0.05, amp: 0, t: clock, color: col.setRGB(0.85, 0.9, 1), glowA: 0.2 }, camera.position);
    } else if (snapAge < 0.7) {
      // 切れたワイヤーが巻き戻る
      const r = Math.max(0, 0.55 - snapAge * 0.8);
      w.update(v3, target, { reach: r, sag: 0.3, whip: 0.5 * (1 - snapAge), t: clock, color: col.setRGB(1, 0.3, 0.2), glowA: 0.3 }, camera.position);
    } else if (relAge < 0.25) {
      w.update(v3, target, { reach: Math.max(0, 1 - relAge * 4), sag: 0.6, t: clock, color: col.setRGB(0.75, 0.8, 0.9), glowA: 0.1 }, camera.position);
    } else w.grp.visible = false;
    // 熱: 巻き取り装置の輪が赤くなる・蒸気
    const H = s.H / 100;
    exo.rings[k].material.color.setRGB(0.2 + H * 1.0, 0.08 + H * 0.35 * (1 - H), 0.04);
    exo.reels[k].rotation.x += (conn ? 6 + s.T * 10 : s.st === 'fire' ? 20 : 0.5) * dt;
    if ((s.H > 62 || s.st === 'hot') && Math.random() < (s.st === 'hot' ? 0.6 : 0.15 + H * 0.2)) steam.emit(v3.clone(), new THREE.Vector3((sd === 'L' ? -1 : 1) * 0.4, 0.8, 1.2 + g.v * 0.02), 1);
  }
}

function sounds() {
  if (!Snd.ctx) return;
  const sp = vVis / P.v0;
  loopSet('run', 0.06 + sp * 0.38, 0.55 + sp * 0.8);
  loopSet('wind', 0.04 + sp * 0.3, 0.8 + sp * 0.4);
  const playing = mode === 'play';
  for (const sd of ['L', 'R']) {
    const s = g[sd];
    loopSet('motor' + sd, playing && s.st === 'conn' ? 0.12 + s.T * 0.28 : 0.0001, 0.7 + s.T * 0.9);
  }
  const left = P.len - g.s;
  loopSet('alarm', playing && left < 100 ? 0.35 : 0.0001);
  // BGM: 遊んでいる間。止まる直前は下げて金属音と息を立てる
  const near = playing && g.v < 14 ? Math.max(0, g.v / 14) : 1;
  loopSet('bgm', playing ? 0.28 * near + (left < 300 ? 0.08 : 0) : 0.0001);
  loopSet('drone', mode === 'title' || mode === 'how' ? 0.22 : 0.12);
  // 心拍（終盤・速いほど速く）
  if (playing && left < 360) {
    ui.beatT -= 1 / 60;
    if (ui.beatT <= 0) { Snd.play('heart', { vol: 0.35 + (360 - left) / 360 * 0.4, jitter: 0 }); ui.beatT = 0.9 - (360 - left) / 360 * 0.45; }
  }
}

function cameraUpdate(dt) {
  const kmh = vVis * 3.6;
  let fov = 66 + (vVis / P.v0) * 8;
  let pos = v3.set(0 + g.B * 0.3, 4.95, 4.25), look = v4.set(0 + g.B * 0.2, 3.95, -8);
  let snapCam = false;
  if (mode === 'title' || mode === 'how' || mode === 'load') {
    const a = clock * 0.12;
    pos.set(Math.sin(a) * 3.2 + 2.2, 4.4, -1.2 + Math.cos(a) * 0.8); look.set(0, 4.1, 1.9); fov = 50;
  } else if (mode === 'intro') {
    const t = ui.introT, L = ui.introLen;
    const tail = L - t;
    if (L > 2 && t < 1.2) {           // 1. 夕暮れの街を走る列車を横から
      pos.set(-9.5 + t * 1.5, 5.2 - t * 0.6, -22 + t * 9); look.set(0, 2.9, 3 + t * 2); fov = 44; snapCam = true;
    } else if (L > 2 && t < 2.0) {    // 2. ブーツが固定される
      pos.set(0.75, 3.45, 0.7); look.set(0, 3.15, 1.85); fov = 36; snapCam = true;
    } else if (L > 2 && t < 2.7) {    // 3. 背中の装置が起動
      pos.set(1.1, 4.75, 3.7); look.set(0, 4.35, 2.0); fov = 40; snapCam = true;
    } else if (L > 2 && t < 3.6) {    // 4. 表情
      pos.set(0.28, 4.72, 0.75); look.set(0, 4.66, 1.8); fov = 32; snapCam = true;
    } else {                          // 5. 背後へ回り込む
      const k = THREE.MathUtils.smootherstep(1 - tail / Math.min(1.0, L), 0, 1);
      pos.set(0.4 * (1 - k), 4.7 + (4.95 - 4.7) * k, 0.9 + (4.25 - 0.9) * k); look.set(0, 4.5 - 0.55 * k, 1.8 - 9.8 * k); fov = 40 + 34 * k;
      if (t >= (L > 2 ? 3.6 : 0) && t < (L > 2 ? 3.65 : 0.05)) snapCam = true;
    }
  } else if (mode === 'end' || mode === 'result') {
    const t = ui.endT;
    if (ui.win) { const a = Math.min(1, t / 3.5); pos.set(3.6 - a * 0.6, 4.5 - a * 0.2, 0.4 + a * 1.2); look.set(0, 4.3, 1.9); fov = 40; }
    else { pos.set(0, 4.95, 4.25); look.set(0, 3.95, -8); }
  }
  if (window.lb && lb.cam) { pos.fromArray(lb.cam.pos); look.fromArray(lb.cam.look); fov = lb.cam.fov || 40; snapCam = true; }
  // 速さの揺れ・衝撃
  const sh = Math.min(1, ui.shake) * 0.08 + (mode === 'play' ? (vVis / P.v0) * 0.012 : 0);
  pos.x += (Math.random() - 0.5) * sh; pos.y += (Math.random() - 0.5) * sh;
  ui.shake = Math.max(0, ui.shake - dt * 2.5);
  if (snapCam) { curPos.copy(pos); curLook.copy(look); }
  else { curPos.lerp(pos, Math.min(1, dt * 6)); curLook.lerp(look, Math.min(1, dt * 6)); }
  camera.position.copy(curPos); camera.lookAt(curLook);
  if (mode === 'play') camera.rotateZ(-g.B * 0.05);
  camera.fov += (fov - camera.fov) * Math.min(1, snapCam ? 1 : dt * 4);
  camera.updateProjectionMatrix();
}

function cine() {
  $('hud').classList.toggle('intro', mode === 'intro');
  const el = $('cine');
  if (mode !== 'intro') { el.hidden = true; return; }
  el.hidden = false;
  const t = ui.introT, L = ui.introLen;
  if (L > 2) {
    $('cBig').textContent = t > 2.7 && t < 3.7 ? '300 km/h' : t > 3.7 ? '1200 m' : '';
    $('cTag').textContent = t > 2.7 && t < 3.7 ? 'RUNAWAY / SPEED' : t > 3.7 ? 'EMERGENCY BRAKE / DISTANCE' : '';
  } else { $('cBig').textContent = '1200 m'; $('cTag').textContent = 'EMERGENCY BRAKE'; }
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
    if (ui.introT >= ui.introLen) { mode = 'play'; sVis = 0; acc = 0; $('cine').hidden = true; }
    if (H && deck.userData.clamps) { const k = ui.introT > 1.3 ? 1 : 0; deck.userData.clamps.forEach((c, i) => { if (i % 2 === 1) c.visible = k > 0; }); }
  } else if (mode === 'play') {
    acc += dt;
    let n = 0;
    while (acc >= DT && n < 6 && mode === 'play') {
      if (BOT) botInput();
      step(g, input); onEvents(g.ev); acc -= DT; n++;
    }
    if (stepReq) { while (stepReq-- > 0 && mode === 'play') { step(g, input); onEvents(g.ev); } stepReq = 0; }
    sVis = g.s; vVis = g.v;
    ui.flash = Math.max(0, ui.flash - dt * 1.6);
    if (Math.abs(g.B) >= P.balWarn) ui.flash = Math.max(ui.flash, 0.25 + 0.15 * Math.sin(clock * 12));
    if (P.len - g.s < 100) ui.flash = Math.max(ui.flash, 0.2 + 0.2 * Math.sin(clock * 9));
    updateTut(dt);
  } else if (mode === 'end') {
    ui.endT += dt;
    if (ui.win) { vVis = 0; if (ui.endT < 2.5 && Math.random() < 0.5) steam.emit(exo.ports.l.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(-0.3, 0.6, 0.5)), steam.emit(exo.ports.r.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0.3, 0.6, 0.5)); }
    else { sVis += vVis * dt; }
    if (ui.endT > (ui.win ? 3.6 : 1.6)) showResult();
  } else if (mode === 'title' || mode === 'how') {
    sVis += P.v0 * dt * 0.55; vVis = P.v0 * 0.55;
    if (sVis > 500) sVis = -500;
  } else if (mode === 'result') { ui.endT += dt; if (!ui.win) { vVis = 0; } }

  placeWorld(sVis);
  // 車体の振動・救助ユニットの傾き
  const sp = vVis / P.v0;
  train.position.y = (Math.random() - 0.5) * 0.012 * sp;
  unitG.rotation.z = -(mode === 'play' ? g.B : 0) * 0.07;
  for (const w of train.userData.wheels) w.rotation.x -= vVis * dt / 0.43;
  // 予告の矢印の点滅
  for (const wl of W.warnLights) wl.m.visible = Math.sin(clock * 10 - wl.k) > -0.2;
  hairU.wind.value = 0.3 + sp * 0.9;

  heroPose(dt);
  trainG.updateMatrixWorld(true);
  cameraUpdate(dt);
  wires(dt);
  sparks.step(dt); steam.step(dt);
  rain.step(dt, vVis, camera);
  rain.lines.position.copy(camera.position).setY(0); rain.lines.position.z = camera.position.z - 2;
  if (mode === 'play' || mode === 'end') updateHud();
  cine();
  sounds();
  // 重い時は解像度を下げる（ゲームの計算は変わらない）
  if (frameMs > 40 && pr > 0.8) { lowTime += dt; if (lowTime > 1.2) { pr = Math.max(0.8, pr - 0.15); renderer.setPixelRatio(pr); lowTime = 0; } } else lowTime = 0;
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

// 検査用の操作する bot（?bot=1）: 張力が黄色に入ったら離して、熱を見て押し直す
const botMem = { L: false, R: false };
function botInput() {
  for (const sd of ['L', 'R']) {
    const s = g[sd];
    if (s.st === 'conn') { if (s.T >= 1.05 || s.H >= 80 || (Math.abs(g.B) > 0.5 && Math.sign(g.B) === (sd === 'R' ? 1 : -1))) botMem[sd] = false; }
    else if (s.st === 'idle' || s.st === 'aim' || s.st === 'fire') botMem[sd] = s.H <= 50;
    else botMem[sd] = false;
  }
  input.L = botMem.L; input.R = botMem.R;
}

// ---- 読み込み ----
const bar = $('loadBar');
let loaded = 0;
function prog(k) { loaded = Math.max(loaded, k); bar.style.width = (loaded * 100).toFixed(0) + '%'; }
window.__RAILS = RAILS;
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
  get mode() { return mode; }, get g() { return g; }, input, P,
  dbg: { pause(v = true) { paused = v; }, step(n = 1) { stepReq += n; } },
  start() { $('bStart').click(); },
  skipHow() { howShown = true; },
  sideOf(x) { return x < innerWidth / 2 ? 'L' : 'R'; },
  heroOk() { return !!rig; },
  forceEnd(win) { if (mode === 'play') { if (win) { g.v = 0; g.over = true; g.win = true; g.endTime = g.time; finishRun(true); } else { g.s = P.len; g.over = true; g.win = false; g.endTime = g.time; finishRun(false); } } },
  fastIntro() { ui.introT = ui.introLen - 0.02; sVis = -0.02 * P.v0; },
};
