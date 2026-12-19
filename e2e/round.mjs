import { chromium } from 'playwright-core'
import path from 'node:path'
const WEB = process.env.WEB ?? 'http://localhost:5173'
const FIX = path.resolve('../fixtures/shimla/source.wav')
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] })
const ctx = async () => { const c = await browser.newContext({ ignoreHTTPSErrors: !!process.env.IGNORE_TLS }); const p = await c.newPage(); p.on('pageerror', e => console.log('PAGEERROR', e.message)); return p }
const host = await ctx(), a = await ctx(), b = await ctx()
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1 }

await host.goto(WEB); await host.fill('input', 'Dadi'); await host.click('text=Create room')
await host.waitForSelector('input[aria-label="Invite link"]')
const link = await host.inputValue('input[aria-label="Invite link"]')
ok(link.includes('#/join/') && !link.includes('uc'), 'invite link has room + invite only')
for (const [p, n] of [[a, 'Asha'], [b, 'Ravi']]) { await p.goto(link); await p.fill('input', n); await p.click('button.primary'); await p.waitForSelector('text=Waiting for the story') }
await host.waitForSelector('text=In the room (3)')
ok(true, 'two players joined')

await host.click('text=Tell a story')
await host.setInputFiles('input[type=file]', FIX)
await host.waitForSelector('text=Use this recording'); await host.click('text=Use this recording')
await host.waitForSelector('text=Review the pause')
ok(await host.isVisible('text=Written by hand'), 'manual editor opens (AI off)')
await host.fill('label:has-text("Story title") input', 'The Shimla Trip')
await host.fill('label:has-text("Question") input', 'What did Papa forget to pack?')
const vals = ['His wallet', 'His winter coat', 'The camera', 'The hotel keys']
for (const [i, id] of ['A', 'B', 'C', 'D'].entries()) await host.fill(`input[aria-label="Choice ${id}"]`, vals[i])
await host.check('input[aria-label="Correct answer is B"]')
await host.fill('label:has-text("Where the game pauses") input', '4435')
await host.click('text=Approve for the room')
await host.waitForSelector('text=Start round')
ok(true, 'story approved and ready')

await host.click('button:has-text("Start round")')
for (const p of [a, b]) { await p.waitForSelector('button:has-text("Enable sound")'); await p.click('button:has-text("Enable sound") >> nth=0') }
await a.waitForSelector('text=Listen', { timeout: 15000 })
await a.waitForSelector('.choice-btn', { timeout: 20000 })
await a.screenshot({ path: '/tmp/e2e-vote.png' })
ok(!(await a.content()).includes('endingUrl'), 'vote screen shown, no ending exposed')
await a.click('.choice-btn:has-text("His winter coat")'); await b.click('.choice-btn:has-text("The hotel keys")')
await a.waitForSelector('text=locked in')
await a.reload(); await a.waitForSelector('text=locked in'); ok(true, 'vote survives refresh in same tab')
ok(await a.locator('.choice-btn').first().isDisabled(), 'buttons locked after vote')
await host.waitForSelector('text=Reveal the ending', { timeout: 30000 })
await host.click('text=Reveal the ending')
await a.waitForSelector('text=The answer', { timeout: 10000 })
await a.screenshot({ path: '/tmp/e2e-reveal.png' })
const rows = await a.locator('table.results tbody tr').allInnerTexts()
ok(rows.some(r => /Asha.*100/s.test(r)) && rows.some(r => /Ravi.*0/s.test(r)), 'scores: correct=100, wrong=0 -> ' + JSON.stringify(rows))
ok(!rows.some(r => r.includes('Dadi')), 'narrator has no score')
await host.click('text=Finish and see recap')
await a.waitForSelector('text=Download recap card'); await a.screenshot({ path: '/tmp/e2e-recap.png' })
ok(true, 'recap reached')
await browser.close()
