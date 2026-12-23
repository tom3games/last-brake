import '../mute-auto.mjs'   // ブラウザでは音を出さない。音は記録して後から重ねる
// X 用の縦動画（1080x1920・30fps・日本語）。node promo/film.mjs  （PROBE=1 で出来事の時刻だけ出す）
// 時速300kmの先頭から街じゅうにワイヤーを撃ちまくる（bot）→ 止めきれずに失敗 → ワイヤーを張ったまま停止看板を突き破って高架から落ちる → 地面で全部切れる → 結果
// 字幕は結果の予告1つ。ゲームのファイルは変えない（serve の patches で配信する写しにタップの手だけ足す）
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { serve, open, Recorder, mix, encode, inspect, stills } from '../../_shared/promo-film.mjs'
import { TAP_HAND_INIT } from '../../_shared/tap-hand.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const ROOT = new URL('..', import.meta.url).pathname
const PROBE = !!process.env.PROBE
const END_S = +(process.env.END_S || 1090)   // この距離で失敗にする
const TMP = process.env.FRAMES || join(tmpdir(), 'lb-frames-' + Date.now()); mkdirSync(TMP, { recursive: true })
const OUT_DIR = join(homedir(), 'Desktop/バカゲー動画/yt-en/raw'); mkdirSync(OUT_DIR, { recursive: true })
const OUT = join(OUT_DIR, 'last-brake-x-1080x1920.mp4')
const srv = await serve(ROOT, {
  'js/main.js': [['if(u>0&&u<1&&v>0&&v<1)shoot(screenRay(g,u,v,camera.aspect));', 'if(u>0&&u<1&&v>0&&v<1){try{window.__tapAt(u,v)}catch(e){}shoot(screenRay(g,u,v,camera.aspect));}']],
})
const { b, p, errs } = await open({ chromium, port: srv.port, path: '/?lang=en', ready: '__lbReady', w: 432, h: 768, dpr: 2.5 })
await p.context().addInitScript(TAP_HAND_INIT); await p.context().addInitScript(() => { try { localStorage.setItem('lb_lang','en') } catch (e) {} }); await p.reload(); await p.waitForFunction('window.__lbReady')
await p.evaluate(() => {
  const F = window.__film
  const st = document.createElement('style')
  st.textContent = `#tmSupport,[id*=upport],ins,iframe{display:none!important}
  #__cap{position:fixed;left:0;right:0;top:150px;z-index:60;text-align:center;font:900 24px/1.4 "Zen Kaku Gothic New","Hiragino Sans",sans-serif;color:#fff;-webkit-text-stroke:7px #0b0f10;paint-order:stroke fill;pointer-events:none;white-space:nowrap}`
  document.head.appendChild(st)
  F.hookSnd(); F.on()
  window.__tapAt = (u, v) => { __hand.tap(u * innerWidth, v * innerHeight) }
  try { localStorage.setItem('lb_wire5_tut', '1') } catch (e) {}
  lb.skipHow(); lb.dbg.bot(true)
  const cap = document.createElement('div'); cap.id = '__cap'; cap.innerHTML = 'I tried to stop a<br>300 km/h train'; document.body.appendChild(cap)
})
for (let i = 0; i < 4; i++) await p.evaluate(() => window.__film.adv())
await p.evaluate(() => lb.start())
const rec = new Recorder(p, TMP)
const tick = (F, a) => {
  if (F.curTag !== a.tag) { F.curTag = a.tag; F.cnt = 0 } F.cnt++
  if (F.lastMode !== lb.mode) { F.mark('mode', lb.mode + ' s=' + Math.round(lb.g.s) + ' v=' + Math.round(lb.g.v * 3.6)); F.lastMode = lb.mode }
  if (a.cap && F.cnt === a.cap) { const c = document.getElementById('__cap'); c.style.transition = 'opacity .3s'; c.style.opacity = '0' }
  if (a.fail && lb.mode === 'play' && lb.g.s >= a.fail && !F.failed) { F.failed = true; F.mark('forceEnd', Math.round(lb.g.s) + ' wires=' + lb.g.wires.length); lb.forceEnd(false) }
  if (lb.mode === 'play' && F.lw !== lb.g.wires.length) { F.lw = lb.g.wires.length; F.mark('wires', F.lw) }
  if (a.n) return F.cnt > a.n
  return !!(0, eval)(a.until)
}
const log = []
const seg = async (arg, max) => { const k = await rec.run(tick, { max, arg }); log.push([arg.tag, k, +rec.sec.toFixed(1)]) }
await seg({ tag: 'play', cap: 100, fail: END_S, until: 'lb.mode==="end"' }, 30 * 60)
await seg({ tag: 'end', until: 'lb.mode==="result"' }, 30 * 30)
await seg({ tag: 'res', n: 150 }, 30 * 10)
const out = await p.evaluate(() => ({ recs: __film.rec, gains: __film.gains, notes: __film.notes, st: lb.g.stats }))
console.log(JSON.stringify({ sec: rec.sec, log, notes: out.notes.map(n => n.join(':')).join(' '), st: out.st, errs }))
await b.close(); srv.close()
if (PROBE) process.exit(0)
const wav = join(TMP, 'a.wav')
mix({ rec: out.recs, gains: out.gains, dur: rec.sec, root: ROOT, out: wav })
encode({ frames: TMP, wav, out: OUT, crf: 19 })
const st = stills(OUT, Array.from({ length: Math.floor(rec.sec / 3) }, (_, i) => i * 3 + 0.3), join(TMP, 's'))
writeFileSync(join(ROOT, 'promo/film-log.json'), JSON.stringify({ log, notes: out.notes, st: out.st, errs, frames: TMP, info: inspect(OUT) }, null, 1))
console.log(JSON.stringify(inspect(OUT)), TMP)
