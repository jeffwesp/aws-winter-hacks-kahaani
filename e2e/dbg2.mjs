import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] })
const c = await b.newContext({ ignoreHTTPSErrors: true }); const p = await c.newPage()
p.on('console', m => console.log('console:', m.text().slice(0,200)))
p.on('response', r => console.log('resp:', r.status(), r.url().slice(0,100)))
await p.goto('https://main.d3vpaba0q7jly0.amplifyapp.com'); await p.waitForTimeout(3000)
console.log((await p.content()).slice(0,400)); await b.close()
