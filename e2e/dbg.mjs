import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] })
const p = await b.newPage()
p.on('console', m => console.log('console:', m.text().slice(0,200)))
p.on('requestfailed', r => console.log('reqfailed:', r.url().slice(0,80), r.failure()?.errorText))
p.on('response', r => console.log('resp:', r.status(), r.url().slice(0,80)))
await p.goto('http://localhost:5173'); await p.fill('input','Dadi'); await p.click('text=Create room'); await p.waitForTimeout(6000)
await b.close()
