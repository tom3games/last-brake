import './mute-auto.mjs'
// OGP 画像（遊んでいる場面）。node og.mjs → og.png 1200x630
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const srv = spawn(process.execPath, ['server.mjs'], { cwd: import.meta.dirname, env: { ...process.env, PORT: '5791' }, stdio: 'ignore' })
await new Promise(r => setTimeout(r, 500))
const b = await chromium.launch()
const p = await (await b.newContext({ viewport: { width: 1200, height: 630 } })).newPage()
await p.goto('http://localhost:5791/?bot=1&lang=en'); await p.waitForFunction(() => window.__lbReady, null, { timeout: 60000 })
await p.evaluate(() => { lb.skipHow(); lb.start() }); await p.waitForFunction(() => lb.mode === 'intro'); await p.evaluate(() => lb.fastIntro())
await p.waitForFunction(() => lb.mode === 'play')
// 両方張って張力が高い瞬間（終盤の手前）で止める
await p.waitForFunction(() => lb.g.s > 640 && lb.g.L.st === 'conn' && lb.g.R.st === 'conn' && lb.g.L.T > 0.95 && lb.g.R.T > 0.9, null, { timeout: 60000, polling: 16 })
await p.evaluate(() => lb.dbg.pause(true))
await p.waitForTimeout(300)
await p.evaluate(() => {
  for (const id of ['tut', 'hud']) document.getElementById(id).style.visibility = 'hidden'
  const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;z-index:50;pointer-events:none'
  d.innerHTML = '<div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(6,7,10,.78) 0,rgba(6,7,10,.25) 46%,transparent 70%)"></div>'
    + '<div style="position:absolute;left:64px;top:170px;font:900 132px/0.9 system-ui,sans-serif;color:#eef2f6;letter-spacing:.01em">LAST<span style="display:block;color:#ffb547">BRAKE</span></div>'
    + '<div style="position:absolute;left:68px;top:440px;font:800 30px system-ui,sans-serif;color:#eef2f6;letter-spacing:.06em">300 km/h &nbsp;/&nbsp; 1200 m</div>'
  document.body.appendChild(d)
})
await p.waitForTimeout(200)
await p.screenshot({ path: import.meta.dirname + '/og.png' })
await b.close(); srv.kill()
