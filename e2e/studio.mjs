// Browser-only studio checks against scripts/local_server.py. No cloud transcription or model calls.
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const fixture = fileURLToPath(new URL('../fixtures/shimla/source.wav', import.meta.url))
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium',
  args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + fixture],
})
const shots = process.env.STUDIO_SHOTS
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, permissions: ['microphone'] })
const errors = []
page.on('pageerror', error => errors.push(error.message))
page.setDefaultTimeout(12000)
const button = name => page.getByRole('button', { name, exact: typeof name === 'string' })

async function screenshot(name) {
  if (!shots) return
  await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0) })
  await page.screenshot({ path: path.join(shots, name + '.png'), fullPage: true })
}

async function viewports(name) {
  for (const width of [375, 390, 430, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: width === 768 ? 1024 : width < 768 ? 844 : 900 })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflow at ' + width)
    if (width === 390 || width === 768) await screenshot(name + '-' + width)
  }
  await screenshot(name)
}

// eSpeak NG word starts for the synthetic fixture (-v en-in -s 150). Each word runs
// until the next onset or end-of-clause event. The second WAV starts after both pads.
// This fixture is only injected into this test tab's local, narrator-only GET response.
const timedWords = [
  ['It', 0], ['was', 168], ['our', 362], ['first', 596], ['winter', 998], ['in', 1372],
  ['Shimla', 1509], ['Papa', 2414], ['forgot', 2823], ['to', 3266], ['pack', 3440, 4184],
  ['his', 4685], ['winter', 4926], ['coat', 5291], ['So', 6108], ['he', 6360], ['wore', 6546],
  ['a', 6798], ['blanket', 6893], ['for the', 7431], ['whole', 7725], ['trip', 8055, 8903],
].map(([word, start, end], i, words) => [word, start, end ?? words[i + 1][1]])

try {
  await page.goto('http://localhost:5173')
  await button('Start a gathering').click()
  await page.getByLabel('Your nickname').fill('Dadi')
  await button('Create room').click()
  await button(/Tell a story/).click()
  await button('Start recording').waitFor()
  await viewports('record')
  await button('Try another prompt').click()
  await page.getByText('What happened during your first snowfall?').waitFor()
  await page.getByLabel('Spoken language').selectOption('hi-IN')
  await page.getByLabel('Spoken language').selectOption('en-IN')

  await page.evaluate(() => {
    const devices = navigator.mediaDevices
    const getMedia = devices.getUserMedia.bind(devices)
    devices.getUserMedia = () => {
      devices.getUserMedia = async opts => {
        const stream = await getMedia(opts)
        window.capturedTrack = stream.getAudioTracks()[0]
        return stream
      }
      return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
    }
  })
  await button('Start recording').click()
  await page.getByText(/Microphone unavailable/).waitFor()
  await button('Start recording').click()
  await button('Stop recording').waitFor()
  await page.waitForFunction(() => {
    if (!document.querySelector('.studio-duration').textContent.match(/0:0[1-9]/)) return false
    const g = document.querySelector('.studio-live').getContext('2d')
    return g.getImageData(0, 0, 800, 56).data.some(value => value > 0)
  })
  await screenshot('recording')
  await page.waitForFunction(() => /0:0[4-9]/.test(document.querySelector('.studio-duration').textContent))
  await button('Stop recording').click()
  await button('Use this recording').waitFor()
  assert.equal(await page.evaluate(() => window.capturedTrack.readyState), 'ended')
  await page.locator('.studio audio').evaluate(audio => audio.play())
  await page.waitForFunction(() => document.querySelector('.studio audio').currentTime > .12)
  await button('Record again').click()
  await page.locator('input[type=file]').setInputFiles({ name: 'broken.wav', mimeType: 'audio/wav', buffer: Buffer.from('Invalid audio') })
  await page.getByText(/couldn’t read this audio/).waitFor()
  console.log('PASS microphone denial, real AnalyserNode samples, fake microphone capture, cleanup and replay')

  await page.route(/^http:\/\/localhost:8787\/rooms\/[a-f0-9]+\/stories\/s[a-f0-9]+$/, async route => {
    if (route.request().method() !== 'GET') return route.continue()
    const response = await route.fetch()
    const story = await response.json()
    assert.equal(story.status, 'REVIEW')
    await route.fulfill({ response, json: { ...story, words: timedWords } })
  })
  await page.locator('input[type=file]').setInputFiles(fixture)
  await button('Use this recording').click()
  await page.getByRole('heading', { name: /Find the perfect pause/ }).waitFor()
  await button('Papa').click()
  const slider = page.getByRole('slider')
  assert.equal(await slider.inputValue(), '2414')
  const caption = page.getByLabel('Preview caption')
  assert.equal(await caption.inputValue(), 'It was our first winter in Shimla')
  await button(/Suggested pause/).click()
  assert(Number(await slider.inputValue()) > 3750 && Number(await slider.inputValue()) < 4700)
  const track = await slider.boundingBox()
  const y = track.y + 46
  await page.mouse.move(track.x + track.width * .48, y)
  await page.mouse.down()
  await page.mouse.move(track.x + track.width * .75, y, { steps: 6 })
  await page.mouse.up()
  assert(Number(await slider.inputValue()) > 6300 && Number(await slider.inputValue()) < 6900)
  const dragged = Number(await slider.inputValue())
  await slider.press('ArrowLeft')
  assert.equal(Number(await slider.inputValue()), dragged - 1)
  await button('his').click()
  assert.equal(await slider.inputValue(), '4435')
  assert.equal(await caption.inputValue(), 'It was our first winter in Shimla Papa forgot to pack')
  await button('Play preview').click()
  await page.locator('.studio-cursor').waitFor()
  await button('Play ending').click()
  await page.locator('.studio-ending[aria-pressed=true]').waitFor()
  await button('Stop').click()
  await page.getByLabel('Story title').fill('The Shimla Trip')
  await page.getByLabel('Question', { exact: true }).fill('What did Papa forget to pack?')
  const choices = { A: 'His wallet', B: 'His winter coat', C: 'The camera', D: 'The hotel keys' }
  for (const [id, value] of Object.entries(choices)) await page.getByLabel('Choice ' + id).fill(value)
  await page.getByLabel('Correct answer is B').check()
  await caption.fill('Papa forgot his winter coat')
  assert(await button('Approve for the room').isDisabled())
  await caption.fill('It was our first winter in Shimla. Papa forgot to pack…')
  await caption.blur()
  await viewports('editor')
  await button('Language and effects').click()
  await page.getByLabel('Interface language').selectOption('hi')
  await page.keyboard.press('Escape')
  await button('महफ़िल के लिए मंज़ूर करें').waitFor()
  assert(await page.getByLabel('सही जवाब है B').isChecked())
  assert.equal(await page.getByLabel('विकल्प B').inputValue(), choices.B)
  await screenshot('editor-hi')
  await button('भाषा और प्रभाव').click()
  await page.getByLabel('इंटरफ़ेस की भाषा').selectOption('en')
  await page.keyboard.press('Escape')
  await button('Approve for the room').click()
  await button(/Start round/).waitFor()
  assert.deepEqual(errors, [])
  console.log('PASS fixture transcript, silence suggestion, marker drag, playback, spoiler guard, Hindi UI, approval and six widths')
} finally {
  await browser.close()
}
