import './mute-auto.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const PORT = 5792
const srv = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' })
await new Promise(r => setTimeout(r, 600))
const b = await chromium.launch()
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })).newPage()
const errs = []; p.on('pageerror', e => errs.push(e.message))
await p.goto(`http://localhost:${PORT}/?${process.env.Q || ''}`)
await p.waitForFunction(() => window.__lbReady, null, { timeout: 30000 })
const cams = JSON.parse(process.env.CAMS)
let i = 0
for (const c of cams) { await p.evaluate(c => { lb.cam = c; document.getElementById('title').hidden = true }, c); await p.waitForTimeout(500); await p.screenshot({ path: `shots/look${i++}.png` }) }
console.log(errs.join('\n') || 'ok')
await b.close(); srv.kill()
