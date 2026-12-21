import './mute-auto.mjs'
import { chromium, webkit } from 'playwright'
import { spawn } from 'node:child_process'
const PORT = +(process.env.VPORT || 5791)
const W = +(process.env.W || 390), Hh = +(process.env.H || 844)
const eng = process.env.ENG === 'webkit' ? webkit : chromium
const b = await eng.launch()
const srv = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' })
await new Promise(r => setTimeout(r, 600))
try {
const ctx = await b.newContext({ viewport: { width: W, height: Hh }, deviceScaleFactor: 2, hasTouch: true, isMobile: process.env.ENG !== 'webkit' })
const p = await ctx.newPage()
const errs = []
p.on('pageerror', e => errs.push('PAGE ' + e.message))
p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ' ' + m.text()) })
const q = process.env.Q ?? 'lang=ja&bot=1'
await p.goto(`http://localhost:${PORT}/?${q}`)
await p.waitForFunction(() => window.__lbReady, null, { timeout: 30000 })
await p.waitForTimeout(800)
const out = process.env.OUT || 'shots'
const steps = (process.env.STEPS || 'title,intro1,intro2,intro3,play,play2').split(',')
for (const s of steps) {
  if (s === 'title') await p.screenshot({ path: `${out}/title.png` })
  if (s === 'intro1') { await p.evaluate(() => { lb.skipHow(); lb.start() }); await p.waitForTimeout(700); await p.screenshot({ path: `${out}/intro1.png` }) }
  if (s === 'intro2') { await p.waitForTimeout(900); await p.screenshot({ path: `${out}/intro2.png` }) }
  if (s === 'intro3') { await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/intro3.png` }) }
  if (s === 'play') { await p.waitForFunction(() => lb.mode === 'play', null, { timeout: 30000 }); await p.waitForTimeout(2500); await p.screenshot({ path: `${out}/play.png` }) }
  if (s === 'play2') { await p.waitForTimeout(6000); await p.screenshot({ path: `${out}/play2.png` }) }
  if (s === 'end') { await p.waitForFunction(() => lb.mode === 'end', null, { timeout: 400000 }); await p.waitForTimeout(1800); await p.screenshot({ path: `${out}/endcam.png` }); await p.waitForFunction(() => lb.mode === 'result', null, { timeout: 60000 }); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/result.png` }) }
}
const info = await p.evaluate(() => ({ mode: lb.mode, s: lb.g.s, v: lb.g.v, hero: lb.heroOk(), perf: lb.perf, stats:lb.g.stats }))
console.log(JSON.stringify(info))
console.log(errs.slice(0, 12).join('\n') || 'no errors')
} finally { srv.kill(); await b.close() }
