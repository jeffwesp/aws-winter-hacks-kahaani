// Real browser round with three isolated sessions. No interception or simulated API responses.
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const { WEB = 'http://localhost:5173', WIDTH = '1440', MOBILE = '390', SHOTS, CHROMIUM, IGNORE_TLS } = process.env
const fixture = fileURLToPath(new URL('../fixtures/shimla/source.wav', import.meta.url))
const story = JSON.parse(await readFile(new URL('../fixtures/shimla/story.json', import.meta.url), 'utf8'))
const title = 'The Shimla Trip'
const browser = await chromium.launch({
  executablePath: CHROMIUM ?? '/usr/bin/chromium',
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
})
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' })
const pass = message => console.log('PASS', message)
const seats = '.seat[data-id]'
const errors = new Set()
const checks = new Set()
let revealing = false

function size(width) {
  const heights = { 375: 812, 390: 844, 430: 932, 768: 1024, 1280: 800 }
  return { width, height: heights[width] ?? 900 }
}

// Observe native audio playback, including detached Audio elements. Do not
// record source URLs, alter timestamps or suppress playback failures.
function observeAudio() {
  const play = HTMLMediaElement.prototype.play
  window.clips = {}
  HTMLMediaElement.prototype.play = function (...args) {
    const type = /\/(preview|ending)-[^/]+\.wav$/.exec(new URL(this.src, location.href).pathname)?.[1]
    const result = play.apply(this, args)
    if (type) result.then(() => { window.clips[type] = this }, () => {})
    return result
  }
}

async function hear(page, type) {
  await page.waitForFunction(key => {
    const audio = window.clips[key]
    return audio && !audio.muted && audio.volume > 0 && audio.currentTime > .18
  }, type, { timeout: 10000 })
  return page.evaluate(key => window.clips[key].duration, type)
}

// Scan actual player responses throughout the pre-reveal phases, including
// immediately after reload. The four choices are public only from VOTING.
function watchPlayer(page, name, ownGuess) {
  const seen = new Map()
  page.on('request', req => {
    if (!revealing && /\/(?:source|transcripts)\/|\/ending-[^/]+\.wav/.test(new URL(req.url()).pathname)) {
      errors.add(name + ' requested private media before reveal')
    }
  })
  page.on('response', response => {
    const route = new URL(response.url()).pathname
    if (!route.includes('/rooms/') || response.request().method() === 'OPTIONS') return
    const beforeReveal = !revealing
    const check = (async () => {
      if (!response.ok()) {
        errors.add(name + ' received HTTP ' + response.status())
        return
      }
      const body = await response.json()
      if (beforeReveal || ['LOBBY', 'PLAYING', 'VOTING', 'CLOSING'].includes(body.phase)) {
        const raw = JSON.stringify(body)
        if (/"(?:correctId|answerText|endingUrl|endingKey|sourceUrl|sourceKey|words|transcript|evidence|answers|results|approved|draft|stories|choice|sessionDigest)"\s*:|\/ending-[^/]+\.wav|\/(?:source|transcripts)\//i.test(raw)) {
          errors.add(name + ' received a private field before reveal')
        }
        if (body.myChoice && body.myChoice !== ownGuess) errors.add(name + ' received another player’s choice')
        if (body.phase === 'PLAYING' && (body.choices || raw.includes(story.choices.B))) {
          errors.add(name + ' received choices or the answer in the preview')
        }
      }
      if (route.endsWith('/state')) seen.set(body.phase, body)
    })().catch(() => errors.add(name + ' response could not be verified'))
    checks.add(check)
    void check.finally(() => checks.delete(check))
  })
  return seen
}

async function client(width) {
  const page = await browser.newPage({
    viewport: size(width), isMobile: width < 768, hasTouch: width < 768, ignoreHTTPSErrors: !!IGNORE_TLS,
  })
  await page.addInitScript(observeAudio)
  page.on('pageerror', err => errors.add('Uncaught page error (' + err.name + ')'))
  page.setDefaultTimeout(20000)
  return page
}

async function layout(page, stage) {
  const { overflow, overlapping } = await page.evaluate(async selector => {
    await document.fonts.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const rects = Array.from(document.querySelectorAll(selector), el => el.getBoundingClientRect())
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      overlapping: rects.some((a, i) => rects.slice(i + 1).some(b =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2)),
    }
  }, seats)
  const label = stage + ' at ' + page.viewportSize().width + 'px'
  if (overflow > 1) errors.add(label + ' overflows by ' + overflow + 'px')
  if (overlapping) errors.add(label + ' overlaps participant seats')
}

async function shot(page, stage) {
  await layout(page, stage)
  if (!SHOTS) return
  // Never capture the private invite dialog or QR code.
  assert.equal(await page.getByLabel('Invite link', { exact: true }).count(), 0, 'Invite must be closed')
  await page.screenshot({
    path: path.join(SHOTS, stage + '.png'), animations: 'disabled', fullPage: true, caret: 'hide',
  })
}

async function widths(page, stage) {
  const original = page.viewportSize()
  for (const width of [375, 390, 430, 768, 1280, 1440]) {
    await page.setViewportSize(size(width))
    await layout(page, stage)
    if (width === 390) await shot(page, stage === 'landing' ? 'mobile' : 'mobile-' + stage)
    if (width === 768) await shot(page, 'tablet-' + stage)
  }
  await page.setViewportSize(original)
  await shot(page, stage)
}

async function join(page, link, nickname) {
  await page.goto(link)
  await page.getByLabel('Your nickname').fill(nickname)
  await shot(page, nickname === 'Asha' ? 'join' : 'mobile-join')
  await button(page, 'Join gathering').click()
  await page.locator(seats).first().waitFor()
}

async function lobby(host, a, b) {
  await host.goto(WEB)
  await button(host, 'Start a gathering').waitFor()
  await widths(host, 'landing')
  await button(host, 'How to play').click()
  await button(host, 'Got it').click()
  await button(host, 'Language and effects').click()
  await button(host, 'Reduce motion and effects').click()
  await host.locator('.winter.still').waitFor()
  await button(host, 'Use full effects').click()
  await host.getByRole('combobox').selectOption('hi')
  await host.keyboard.press('Escape')
  await host.locator('html[lang=hi] h1').waitFor()
  await shot(host, 'hindi')
  await button(host, 'भाषा और प्रभाव').click()
  await host.getByRole('combobox').selectOption('en')
  await host.keyboard.press('Escape')
  await button(host, 'Join a gathering').click()
  await host.getByLabel('Private invitation link').fill('123456789abc')
  await host.getByLabel('Your nickname').fill('Dadi')
  await button(host, 'Join gathering').click()
  await host.getByRole('alert').filter({ hasText: 'Paste the full invitation link' }).waitFor()
  await host.keyboard.press('Escape')
  pass('How to play, reduced effects, Hindi/English switch and rejection of a room ID alone')
  await button(host, 'Start a gathering').click()
  await host.getByLabel('Your nickname').fill('Dadi')
  await shot(host, 'create')
  await button(host, 'Create room').click()
  await button(host, 'Invite someone').click()
  const link = await host.getByLabel('Invite link', { exact: true }).inputValue()
  assert(await host.evaluate(url => {
    const room = location.hash.split('/')[2]
    const session = JSON.parse(sessionStorage.getItem('kahaani:' + room))
    return url === location.origin + location.pathname + '#/join/' + room + '/' + session.invite &&
      !url.includes(session.token) && /^[\w-]{22}$/.test(session.invite)
  }, link), 'Invite must contain only the room ID and invitation secret')
  await button(host, 'Close').click()
  await join(a, link, 'Asha')
  await join(b, link, 'Ravi')
  const participants = await Promise.all([host, a, b].map(async page => {
    await page.locator(seats).nth(2).waitFor()
    return page.locator(seats).evaluateAll(list => list.map(el => ({
      id: el.dataset.id,
      name: el.textContent.match(/Dadi|Asha|Ravi/)?.[0],
      // Compare the actual illustration geometry, ignoring generated SVG IDs.
      paths: Array.from(el.querySelectorAll('svg path'), path => path.getAttribute('d')),
    })))
  }))
  assert.deepEqual(participants[0].map(p => p.name).sort(), ['Asha', 'Dadi', 'Ravi'])
  assert(participants[0].every(p => p.id && p.paths.length > 0), 'Every participant needs an illustrated avatar')
  for (const player of participants.slice(1)) {
    assert(JSON.stringify(player) === JSON.stringify(participants[0]), 'Avatars differ between sessions')
  }
  await widths(host, 'lobby')
  await shot(b, 'mobile-player-lobby')
  pass('Private invitation and three synchronized participant avatars')
}

async function prepare(host) {
  await button(host, 'Tell a story').click()
  await button(host, 'Start recording').waitFor()
  await widths(host, 'recording')
  await host.locator('input[type=file]').setInputFiles(fixture)
  await button(host, 'Use this recording').click()
  await host.getByRole('heading', { name: /Find the perfect pause/ }).waitFor({ timeout: 150000 })
  const word = host.locator('.studio-words button:enabled').first()
  if (await word.isVisible()) {
    await word.click()
    pass('Timed transcript opened and a word was selected')
  } else {
    await host.getByText(/Written by hand/).waitFor()
    pass('Manual editor opened without transcription')
  }
  await host.getByRole('slider').fill(String(story.splitMs))
  await host.getByLabel('Story title').fill(title)
  await host.getByLabel('Question', { exact: true }).fill(story.question)
  for (const [id, value] of Object.entries(story.choices)) await host.getByLabel('Choice ' + id).fill(value)
  await host.getByLabel('Correct answer is ' + story.correctId).check()
  await host.getByLabel('Preview caption', { exact: true }).fill(story.caption + '…')
  await host.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0) })
  await widths(host, 'editor')
  await button(host, 'Approve for the room').click()
  await button(host, 'Start round').waitFor()
  pass('Fictional story uploaded, edited and explicitly approved')
}

async function play(host, a, b, states) {
  await button(host, 'Start round').click()
  const durations = await Promise.all([a, b].map(page => hear(page, 'preview')))
  assert(durations.every(d => Math.abs(d * 1000 - story.splitMs) < 2), 'Players must hear only the approved preview')
  await Promise.all([shot(a, 'preview'), shot(b, 'mobile-preview')])
  pass('Both players played the separate preview with the correct duration')
  await Promise.all([a, b].map(page => page.locator('.choice-btn').nth(3).waitFor()))
  await Promise.all([shot(a, 'vote'), shot(b, 'mobile-vote')])
  await a.locator('.choice-btn').filter({ hasText: story.choices.B }).click()
  await b.locator('.choice-btn').filter({ hasText: story.choices.D }).click()
  await Promise.all([a, b].map(page => page.getByText(/locked in/i).first().waitFor()))
  await shot(b, 'mobile-locked')
  const deadline = states[0].get('VOTING').closeAt
  await a.reload()
  await a.getByText(/locked in/i).first().waitFor()
  await shot(a, 'locked')
  assert.equal(await a.locator('.choice-btn:disabled').count(), 4)
  await Promise.all([...checks])
  assert.equal(states[0].get('VOTING').closeAt, deadline, 'Vote deadline changed after refresh')
  for (const [i, player] of states.entries()) {
    const vote = player.get('VOTING')
    assert.equal(vote.myChoice, i ? 'D' : 'B')
    assert.equal(vote.closeAt - vote.voteAt, 15000)
  }
  pass('Two votes, reload preserves the locked choice and original 15 second deadline')
  await button(host, 'Reveal the ending').waitFor({ timeout: 30000 })
  // Both players must receive CLOSING before the host reveals.
  for (const page of [a, b]) await page.locator('.choice-btn:enabled').first().waitFor({ state: 'hidden' })
  for (const [i, player] of states.entries()) {
    if (!player.has('CLOSING')) {
      await [a, b][i].waitForResponse(async res => res.url().endsWith('/state') &&
        res.request().method() === 'GET' && (await res.json()).phase === 'CLOSING')
    }
    for (const phase of ['LOBBY', 'PLAYING', 'VOTING', 'CLOSING']) assert(player.has(phase), 'Missing phase ' + phase)
    assert(player.get('PLAYING').previewUrl && !player.get('VOTING').previewUrl)
  }
  await Promise.all([...checks])
  assert.deepEqual([...errors], [])
  pass('Network responses withheld the answer key, other votes, source, transcript and ending')
}

async function reveal(host, a, b, states) {
  revealing = true
  await button(host, 'Reveal the ending').click()
  await b.locator('.ending').first().waitFor()
  const lengths = await Promise.all([a, b].map(page => hear(page, 'ending')))
  assert(lengths.every(d => d > 0))
  await Promise.all([shot(a, 'reveal'), shot(b, 'mobile-reveal')])
  for (const page of [host, a, b]) await page.locator('table.results').waitFor()
  const rows = await a.locator('table.results tbody tr').allInnerTexts()
  assert.equal(rows.length, 2)
  assert(rows.some(row => /Asha.*100/s.test(row)) && rows.some(row => /Ravi.*\b0\b/s.test(row)))
  assert(!rows.some(row => row.includes('Dadi')))
  for (const player of states) {
    const result = player.get('REVEAL')
    assert(result.endingUrl && result.correctId === 'B' && result.answerText === story.choices.B)
    assert.deepEqual(Object.fromEntries(result.results.map(r => [r.nickname, r.points])), { Asha: 100, Ravi: 0 })
  }
  pass('Original ending played, correct answer revealed, Asha 100, Ravi 0, narrator excluded')
  if (states[0].get('REVEAL').reactions) {
    await button(b, 'React with ❤️').click()
    await a.locator('.reaction').filter({ hasText: '❤️' }).first().waitFor()
    pass('Mobile reaction appeared on the other player’s screen')
  } else console.log('SKIP Legacy API has no reactions')
  await Promise.all([shot(a, 'scoreboard'), shot(b, 'mobile-scoreboard')])
}

async function wrapped(host, a, b, states) {
  await button(host, 'Finish and see recap').click()
  for (const page of [a, b]) await page.getByText(/Tonight, you made memories/i).first().waitFor()
  await Promise.all([shot(a, 'wrapped'), shot(b, 'mobile-wrapped')])
  for (const page of [a, b]) {
    for (let i = 0; i < 5 && !await page.getByText(/Your Winter Wrapped/i).first().isVisible(); i++) {
      await button(page, 'Next page').click()
    }
    await button(page, 'Download our Wrapped').waitFor()
  }
  await Promise.all([shot(a, 'recap'), shot(b, 'mobile-recap')])
  const recap = states[0].get('RECAP').recap
  assert.equal(recap.guesses, 2)
  assert.deepEqual(recap.stories, [title])
  assert.deepEqual(recap.scores.map(s => [s.nickname, s.points]), [['Asha', 100], ['Ravi', 0]])
  if (states[0].get('REVEAL').reactions) {
    assert.deepEqual(recap.historians, ['Asha'])
    assert.deepEqual(recap.loved, [title])
    assert.equal(recap.rounds[0].reactions, 1)
  }
  const [file] = await Promise.all([a.waitForEvent('download'), button(a, 'Download our Wrapped').click()])
  assert.equal(await file.failure(), null)
  const png = await readFile(await file.path())
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(png.readUInt32BE(16), 1080)
  assert.equal(png.readUInt32BE(20), 1350)
  assert(png.length > 20000, 'Downloaded PNG is unexpectedly small')
  if (SHOTS) await file.saveAs(path.join(SHOTS, 'download.png'))
  pass('Family Wrapped matches the completed round and downloads as a 1080 × 1350 PNG')
}

try {
  if (SHOTS) await mkdir(SHOTS, { recursive: true })
  const [host, a, b] = await Promise.all([client(Number(WIDTH)), client(1280), client(Number(MOBILE))])
  const states = [watchPlayer(a, 'Asha', 'B'), watchPlayer(b, 'Ravi', 'D')]
  await lobby(host, a, b)
  await prepare(host)
  await play(host, a, b, states)
  await reveal(host, a, b, states)
  await wrapped(host, a, b, states)
  await Promise.all([...checks])
  assert.deepEqual([...errors], [])
  pass('Responsive layout checks at 375, 390, 430, 768, 1280 and 1440px, no page errors')
} catch (err) {
  // Playwright navigation errors may include an invite fragment or a signed link.
  console.error('FAIL', err.message.replace(/https?:\/\/\S+|#\/join\/\S+/g, '[private URL]'))
  process.exitCode = 1
} finally {
  await browser.close()
}
