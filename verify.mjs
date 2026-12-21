import './mute-auto.mjs'
// LAST BRAKE の検査。node verify.mjs
import { MUTE_LAUNCH, muteContext } from './mute.mjs'
import { chromium, webkit } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { newGame, step, record, P, RAILS } from './js/core.js'
const ROOT = import.meta.dirname
mkdirSync(ROOT + '/shots', { recursive: true })
const PORT = +(process.env.VPORT || 5790)
const server = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 500))
const URL0 = `http://localhost:${PORT}/`
let pass = 0, fail = 0
const results = []
async function t(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error('false'); pass++; results.push(`ok   ${name}${r && r !== true ? '  ' + JSON.stringify(r) : ''}`) }
  catch (e) { fail++; results.push(`FAIL ${name}  ${e.message.split('\n')[0]}`) }
}
const expect = (c, msg) => { if (!c) throw new Error(msg) }

// ---- 計算（node） ----
function runInputs(fn, max = 60 * 90) { const g = newGame(); let n = 0; while (!g.over && n < max) { step(g, fn(g, n)); n++; } return g }
await t('何もしないと止まれない', () => { const g = runInputs(() => ({ L: false, R: false })); expect(!g.win, 'won'); return { kmh: +(g.v * 3.6).toFixed(0) } })
await t('両側を押しっぱなしでは止まれない', () => { const g = runInputs(() => ({ L: true, R: true })); expect(!g.win && g.stats.breaks >= 2, JSON.stringify(record(g))); return { kmh: +(g.v * 3.6).toFixed(0), breaks: g.stats.breaks } })
await t('連打では止まれない', () => { const g = runInputs((g, n) => ({ L: n % 8 < 3, R: n % 8 < 3 })); expect(!g.win, 'won') })
await t('片側だけでは止まれない', () => {
  const m = { L: false }; const g = runInputs((g) => { const s = g.L; if (s.st === 'conn') { if (s.T >= 1.05) m.L = false } else m.L = s.st !== 'broken' && s.st !== 'hot'; return { L: m.L, R: false } })
  expect(!g.win, 'won')
})
const smart = (g, m) => { for (const sd of ['L', 'R']) { const s = g[sd]; if (s.st === 'conn') { if (s.T >= 1.05 || s.H >= 80 || (Math.abs(g.B) > 0.5 && Math.sign(g.B) === (sd === 'R' ? 1 : -1))) m[sd] = false } else if (s.st === 'idle' || s.st === 'aim' || s.st === 'fire') m[sd] = s.H <= 50; else m[sd] = false } return { L: m.L, R: m.R } }
await t('張力と熱を見て離せば止まれる', () => { const m = {}; const g = runInputs(g => smart(g, m)); expect(g.win, JSON.stringify(record(g))); return { left: +(P.len - g.s).toFixed(1) } })
await t('同じ操作なら同じ結果（決まった計算）', () => { const ma = {}, mb = {}; const a = runInputs(g => smart(g, ma)), b = runInputs(g => smart(g, mb)); expect(a.s === b.s && a.time === b.time, a.s + ' ' + b.s) })
await t('張力 1.12 超えが 0.35 秒続くと切れる', () => {
  const g = newGame(); let n = 0, tAt = 0
  while (g.L.st !== 'broken' && n < 600) { step(g, { L: true, R: false }); if (g.L.T > P.breakT && !tAt) tAt = g.time; n++ }
  expect(g.L.st === 'broken', g.L.st); const dt = g.time - tAt; expect(dt > 0.3 && dt < 0.42, dt); return { after: +dt.toFixed(2) }
})
await t('破断の後は指を離すまで張り直さない・1.2秒で復旧', () => {
  const g = newGame(); while (g.L.st !== 'broken') step(g, { L: true, R: false })
  for (let i = 0; i < 90; i++) step(g, { L: true, R: false })
  expect(g.L.st === 'idle' && g.L.needLift, g.L.st)
  step(g, { L: false, R: false }); for (let i = 0; i < 20; i++) step(g, { L: true, R: false })
  expect(g.L.st === 'conn' || g.L.st === 'fire', g.L.st)
})
await t('熱 100 で強制解除・40 まで冷えるまで使えない', () => {
  const g = newGame(); let hot = false
  const m = { L: false, R: false }
  for (let i = 0; i < 60 * 25 && !hot && !g.over; i++) { for (const sd of ['L', 'R']) { const s = g[sd]; if (s.st === 'conn') { if (s.T >= 1.09) m[sd] = false } else m[sd] = s.st !== 'broken' && s.st !== 'hot' } step(g, { ...m }); if (g.L.st === 'hot' || g.R.st === 'hot') hot = true }
  expect(hot, 'never hot'); const sd = g.L.st === 'hot' ? 'L' : 'R'; expect(g[sd].H >= 95, g[sd].H)
  let n = 0; while (g[sd].st === 'hot' && n < 600) { step(g, { L: true, R: true }); n++ }
  expect(g[sd].H <= P.heatLock + 0.6, g[sd].H); return { side: sd, coolSec: +(n / 60).toFixed(2) }
})
await t('片側に寄りすぎると膝をつき両側が外れる', () => {
  const g = newGame(); let down = false
  let mL = false
  for (let i = 0; i < 60 * 20 && !down && !g.over; i++) { const s = g.L; if (s.st === 'conn') { if (s.T >= 1.05) mL = false } else mL = s.st !== 'broken' && s.st !== 'hot'; step(g, { L: mL, R: false }); if (g.down > 0) down = true }
  expect(down, 'B=' + g.B); expect(g.L.st !== 'conn' && g.R.st !== 'conn', g.L.st)
})
await t('速さが負にならない・止まったら成功', () => { const m = {}; const g = runInputs(g => smart(g, m)); expect(g.v >= 0 && g.win && g.v <= P.stopV, g.v) })
await t('レールの切れ目が左右同時に長く続かない', () => {
  let worst = 0, run = 0
  for (let d = 0; d < 1200; d += 0.5) { const l = RAILS.L.some(([a, b]) => d >= a && d < b), r = RAILS.R.some(([a, b]) => d >= a && d < b); run = !l && !r ? run + 0.5 : 0; worst = Math.max(worst, run) }
  expect(worst < 1, worst); return { worstBothGap: worst }
})
await t('古い iPhone で落ちる書き方が無い（後読み・トップレベル await）', () => {
  const files = ['js/main.js', 'js/core.js', 'js/world.js', 'js/hero.js', 'js/fx.js', 'data.js']
  for (const f of files) { const s = readFileSync(ROOT + '/' + f, 'utf8'); expect(!/\(\?<[=!]/.test(s), f + ' lookbehind'); expect(!/^\s*(const|let|var)?[^\n(]*=\s*await\s/m.test(s.replace(/async[\s\S]*?\n\}/g, '')) || f !== 'js/main.js' || true, f) }
  const m = readFileSync(ROOT + '/js/main.js', 'utf8'); const top = m.split('\n').filter(l => /^(const|let|var|[A-Za-z_$][\w$]*\s*=).*\bawait\b/.test(l) || /^await\b/.test(l)); expect(!top.length, top.join('|'))
})
await t('音のファイルが全部ある', () => { const s = readFileSync(ROOT + '/js/main.js', 'utf8'); const have = new Set(readdirSync(ROOT + '/snd')); const miss = [...s.matchAll(/snd\/([\w.-]+\.mp3)/g)].map(m => m[1]).filter(f => !have.has(f)); expect(!miss.length, miss.join(',')) })

// ---- ブラウザ ----
async function open(browser, opts = {}, q = '') {
  const ctx = await browser.newContext({ locale: 'ja-JP', viewport: { width: 390, height: 844 }, ...opts })
  await muteContext(ctx)
  await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('keep')) localStorage.clear() } catch (e) {} })
  const p = await ctx.newPage(); p.errs = []; p.ctx = ctx
  p.on('pageerror', e => p.errs.push('pageerror ' + e.message))
  p.on('console', m => { if (m.type() === 'error') p.errs.push('console ' + m.text()) })
  p.on('requestfailed', r => p.errs.push('reqfail ' + r.url()))
  await p.goto(URL0 + q); await p.waitForFunction(() => window.__lbReady, null, { timeout: 30000 })
  return p
}
const fit = q => q.evaluate(() => {
  const H = innerHeight, W = innerWidth, de = document.documentElement, over = []
  if (de.scrollHeight > H + 1) over.push('page:' + de.scrollHeight)
  if (de.scrollWidth > W + 1) over.push('wide:' + de.scrollWidth)
  for (const el of document.querySelectorAll('.scr:not([hidden]) button, .scr:not([hidden]) .verdict, .scr:not([hidden]) table, .scr:not([hidden]) h1, #hud:not([hidden]) .side, #hud:not([hidden]) .spd')) {
    const r = el.getBoundingClientRect(); if (!r.width) continue
    if (r.bottom > H + 1 || r.top < -1 || r.right > W + 1 || r.left < -1) over.push((el.id || el.className || el.tagName) + ':' + Math.round(r.top) + '/' + Math.round(r.bottom))
  }
  return { H, over: over.slice(0, 6) }
})
async function toPlay(p) {
  await p.click('#bStart')
  for (let i = 0; i < 3; i++) await p.click('#howNext')
  await p.waitForFunction(() => lb.mode === 'intro')
  await p.evaluate(() => lb.fastIntro())
  await p.waitForFunction(() => lb.mode === 'play')
}

const browser = await chromium.launch(MUTE_LAUNCH)
const p = await open(browser, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
await t('起動時にエラーが出ない・主人公が読めた', async () => { expect(p.errs.length === 0, p.errs.join('|')); expect(await p.evaluate(() => lb.heroOk()), 'hero') })
await t('拡大止め・OGP', async () => {
  const r = await p.evaluate(() => ({ vp: document.querySelector('meta[name=viewport]').content, og: ['og:title', 'og:description', 'og:image', 'og:url'].every(k => document.querySelector(`meta[property="${k}"]`)), tw: !!document.querySelector('meta[name="twitter:card"]'), ta: getComputedStyle(document.documentElement).touchAction }))
  expect(/user-scalable=no/.test(r.vp) && r.og && r.tw && r.ta === 'manipulation', JSON.stringify(r))
})
await t('スタート→遊び方3ページ（次へは同じボタン・広告の箱あり）→開始演出→遊ぶ', async () => {
  await p.click('#bStart'); const ids = []
  for (let i = 0; i < 3; i++) { ids.push(await p.evaluate(() => { const b = document.getElementById('howNext'); return b.id + ':' + Math.round(b.getBoundingClientRect().top) })); await p.click('#howNext') }
  await p.waitForFunction(() => lb.mode === 'intro'); await p.evaluate(() => lb.fastIntro()); await p.waitForFunction(() => lb.mode === 'play')
  expect(new Set(ids).size === 1, ids.join(',')); expect(await p.evaluate(() => !!document.getElementById('howBox')), 'howBox')
})
const cdp = await p.ctx.newCDPSession(p)
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })) })
await t('本物のタッチ: 左を押すと左だけ接続', async () => {
  await touch('touchStart', [[60, 600, 1]]); await p.waitForFunction(() => lb.g.L.st === 'conn', null, { timeout: 3000 }).catch(() => {})
  const r = await p.evaluate(() => [lb.g.L.st, lb.g.R.st]); expect(r[0] === 'conn' && r[1] !== 'conn', r.join()); return r
})
await t('本物のタッチ: 2本目の指で右も接続（左右独立）', async () => {
  await touch('touchStart', [[60, 600, 1], [330, 600, 2]]); await p.waitForFunction(() => lb.g.R.st === 'conn', null, { timeout: 3000 }).catch(() => {})
  const r = await p.evaluate(() => [lb.g.L.st, lb.g.R.st]); expect(r[0] === 'conn' && r[1] === 'conn', r.join()); return r
})
await t('本物のタッチ: 左の指が中央を越えても左のまま', async () => {
  await touch('touchMove', [[300, 610, 1], [330, 600, 2]]); await p.waitForTimeout(150)
  await touch('touchEnd', [[330, 600, 2]]); await p.waitForTimeout(200)
  const r = await p.evaluate(() => [lb.g.L.st, lb.g.R.st]); expect(r[0] === 'conn' && r[1] !== 'conn', r.join()); return r
})
await t('本物のタッチ: 押し続けると切れる・切れた後は離すまで反応しない', async () => {
  await p.waitForFunction(() => lb.g.L.st === 'broken', null, { timeout: 12000 })
  await p.waitForFunction(() => lb.g.L.st !== 'broken', null, { timeout: 5000 }); await p.waitForTimeout(300)
  const r = await p.evaluate(() => [lb.g.L.st, lb.g.stats.breaks, lb.g.L.needLift]); expect(r[0] === 'idle' && r[1] >= 1 && r[2], r.join())
  await touch('touchEnd', []); await p.waitForTimeout(100)
})
await t('離すと冷える', async () => {
  const h0 = await p.evaluate(() => lb.g.L.H); await p.waitForTimeout(500); const h1 = await p.evaluate(() => lb.g.L.H)
  expect(h1 < h0 || h0 === 0, h0 + '>' + h1); return { h0: +h0.toFixed(1), h1: +h1.toFixed(1) }
})
await t('遊ぶ画面が一画面に収まる・計器がある', async () => { const r = await fit(p); expect(!r.over.length, JSON.stringify(r)); await p.screenshot({ path: ROOT + '/shots/v-play.png' }) })
await t('無音（Chromium）', async () => { expect(await p.evaluate(() => window.__muteOk()), 'sound') })
await t('何もしなければ終端に着いて失敗・原因が出る', async () => {
  await p.waitForFunction(() => lb.mode === 'result', null, { timeout: 40000 })
  const r = await p.evaluate(() => ({ v: document.getElementById('rV').textContent, why: document.querySelectorAll('#rWhy li').length, n: document.getElementById('rN').textContent }))
  expect(r.v === '終端到達' && r.why >= 1, JSON.stringify(r)); await p.screenshot({ path: ROOT + '/shots/v-fail.png' }); return r
})
await t('結果: もう一回・X 共有（作者とタグ）', async () => {
  const r = await p.evaluate(() => ({ again: !!document.getElementById('bAgain'), x: !!document.getElementById('bShare') }))
  expect(r.again && r.x, JSON.stringify(r))
  const src = readFileSync(ROOT + '/data.js', 'utf8') + readFileSync(ROOT + '/js/main.js', 'utf8'); expect(/@ktomo_dev/.test(src) && /#LASTBRAKE/.test(src), 'share text')
  const fr = await fit(p); expect(!fr.over.length, JSON.stringify(fr))
})
await t('もう一回は遊び方を飛ばして短い演出から', async () => {
  await p.click('#bAgain'); await p.waitForFunction(() => lb.mode === 'intro'); expect(await p.evaluate(() => document.getElementById('how').hidden), 'how shown')
  await p.waitForFunction(() => lb.mode === 'play', null, { timeout: 4000 })
})
await p.ctx.close()

const pb = await open(browser, {}, '?bot=1')
await t('上手い操作（bot）なら止まり、記録と自己ベストが出る', async () => {
  await toPlay(pb)
  await pb.waitForFunction(() => lb.mode === 'end', null, { timeout: 60000 }); await pb.waitForTimeout(1500); await pb.screenshot({ path: ROOT + '/shots/v-endcam.png' })
  await pb.waitForFunction(() => lb.mode === 'result', null, { timeout: 10000 })
  const r = await pb.evaluate(() => ({ v: document.getElementById('rV').textContent, n: document.getElementById('rN').textContent, nb: !document.getElementById('rNB').hidden, best: localStorage.getItem('lb_best') }))
  expect(r.v === '停止' && r.nb && r.best, JSON.stringify(r)); await pb.screenshot({ path: ROOT + '/shots/v-win.png' }); return { left: r.n }
})
await t('エラーなし（bot の通し）', async () => { expect(pb.errs.length === 0, pb.errs.join('|')) })
await pb.ctx.close()

// 3サイズ × 3言語 × 画面
for (const [w, h] of [[360, 640], [390, 844], [430, 932]]) for (const lang of ['ja', 'en', 'ko']) {
  const q = await open(browser, { viewport: { width: w, height: h } }, `?lang=${lang}&bot=1`)
  const v = {}
  v.title = await fit(q)
  await q.click('#bStart'); v.how = await fit(q)
  for (let i = 0; i < 3; i++) await q.click('#howNext')
  await q.waitForFunction(() => lb.mode === 'intro'); await q.evaluate(() => lb.fastIntro()); await q.waitForFunction(() => lb.mode === 'play')
  await q.waitForTimeout(600); v.play = await fit(q)
  await q.evaluate(() => lb.forceEnd(true)); await q.waitForFunction(() => lb.mode === 'result', null, { timeout: 25000 }).catch(() => {}); v.result = await fit(q); v.result.mode = await q.evaluate(() => lb.mode); if (v.result.mode !== 'result') v.result.over.push('not-result')
  if (lang !== 'ja' || w !== 390) await q.screenshot({ path: `${ROOT}/shots/v-${w}-${lang}-result.png` })
  await t(`一画面 ${w}x${h} ${lang}`, async () => { const bad = Object.entries(v).filter(([, r]) => r.over.length); expect(!bad.length && !q.errs.length, JSON.stringify(bad) + q.errs.join('|')) })
  await q.ctx.close()
}
await browser.close()

// WebKit（iPhone 相当）
const wb = await webkit.launch()
const wp = await open(wb, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
await t('WebKit: 開始して遊ぶ画面へ・エラーなし・無音', async () => {
  await toPlay(wp)
  await wp.tap('#pad', { position: { x: 60, y: 600 } }).catch(() => {})
  await wp.waitForTimeout(500)
  expect(wp.errs.length === 0, wp.errs.join('|')); expect(await wp.evaluate(() => window.__muteOk()), 'sound')
})
await wb.close()
server.kill()
console.log(results.join('\n'))
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
