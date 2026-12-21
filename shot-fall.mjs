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
const steps = ['go']
for (const s of steps) { await p.evaluate(() => { lb.skipHow(); lb.start() }); await p.waitForFunction(() => lb.mode === 'end', null, { timeout: 90000 }); for (const [i, w] of [[1, 250], [2, 700], [3, 1000], [4, 1300], [5, 1500]]) { await p.waitForTimeout(w); await p.screenshot({ path: out + '/fall' + i + '.png' }) } await p.waitForFunction(() => lb.mode === 'result', null, { timeout: 30000 }); await p.waitForTimeout(400); await p.screenshot({ path: out + '/fall-result.png' })
}
const info = await p.evaluate(() => ({ mode: lb.mode, s: lb.g.s, v: lb.g.v, hero: lb.heroOk(), perf: lb.perf, stats:lb.g.stats }))
console.log(JSON.stringify(info))
console.log(errs.slice(0, 12).join('\n') || 'no errors')
} finally { srv.kill(); await b.close() }
