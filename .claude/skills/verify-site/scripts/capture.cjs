#!/usr/bin/env node
// Captures proof of one specific change: a screenshot, a frame strip, or a short video clip of one view.
// Run it on the base build and on your build to get a before and an after.
//
//   node .claude/skills/verify-site/scripts/capture.cjs --dist dist --path /research/ --out /tmp/proof/after.png
//
//   --dist DIR       the build to serve (default dist)
//   --path P         the page to open (default /)
//   --size S         desktop (1280x800, default), phone (390x844), or WxH
//   --scheme S       dark (default) or light
//   --wait MS        page-clock time to run before capturing (default 1500). The clock is faked, so it's exact.
//   --crop X,Y,W,H   keep only this part of the view, in CSS pixels
//   --frames N       a strip of N frames instead of one screenshot ...
//   --every MS       ... taken MS apart on the page clock (default 1000), in rows of --across (default 4)
//   --video SECS     a clip of SECS seconds instead, as an mp4 at 30 fps and 2x pixel density, sharp on a Retina
//                    screen. It's built from screenshots stepped on the faked clock, so the motion is exact and
//                    never stutters (Playwright's own recorder captures at 1x only). About 30 s of work and 4 MB per
//                    second of full-screen clip. --crop or --width make it smaller and faster.
//   --out FILE       .png for a screenshot or strip, .mp4 for a clip
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process')
const { chromium } = require('playwright')
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const DIST = path.resolve(arg('dist', 'dist')), P = arg('path', '/'), OUT = path.resolve(arg('out', '/tmp/proof/capture.png'))
const SIZES = { desktop: [1280, 800], phone: [390, 844] }
const [W, H] = SIZES[arg('size', 'desktop')] || arg('size').split('x').map(Number)
const WAIT = +arg('wait', 1500), FRAMES = +arg('frames', 0), EVERY = +arg('every', 1000), ACROSS = +arg('across', 4)
const VIDEO = +arg('video', 0), VW = +arg('width', 0), FPS = 30
const crop = arg('crop') && (([x, y, width, height]) => ({ x, y, width, height }))(arg('crop').split(',').map(Number))
fs.mkdirSync(path.dirname(OUT), { recursive: true })

;(async () => {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error(`No build in ${DIST}. Run npm run build there first.`); process.exit(2) }
  const srv = await require('./serve-dist.cjs').serve(DIST), url = `http://127.0.0.1:${srv.address().port}${P}`
  const b = await chromium.launch()
  const phone = W < 600
  const opt = { viewport: { width: W, height: H }, deviceScaleFactor: 2, colorScheme: arg('scheme', 'dark'), isMobile: phone, hasTouch: phone }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-'))
  if (VIDEO) {
    const ctx = await b.newContext(opt), page = await ctx.newPage()
    await page.clock.install({ time: new Date('2027-01-01T12:00:00-08:00') })
    // install alone leaves the clock running in real time, and the art seeds from the clock: pause it so
    // the same --wait always shows the same frame, and before and after match when nothing changed
    await page.clock.pauseAt(new Date('2027-01-01T12:00:00-08:00'))
    await page.goto(url); await page.waitForTimeout(500)
    await page.clock.runFor(WAIT); await page.waitForTimeout(300)
    for (let i = 0; i < VIDEO * FPS; i++) {
      if (i) await page.clock.runFor(1000 / FPS)
      await page.screenshot({ path: path.join(tmp, `v${String(i).padStart(4, '0')}.png`), ...(crop ? { clip: crop } : {}) })
    }
    await ctx.close()
    const scale = VW ? `scale=${VW}:-2` : 'scale=trunc(iw/2)*2:trunc(ih/2)*2'
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(tmp, 'v%04d.png'), '-vf', scale,
      '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', OUT])
    console.log(`Clip: ${OUT} (${(fs.statSync(OUT).size / 1e6).toFixed(1)} MB, ${VIDEO} s from ${WAIT / 1000} s on the page clock)`)
  } else {
    const ctx = await b.newContext(opt), page = await ctx.newPage()
    await page.clock.install({ time: new Date('2027-01-01T12:00:00-08:00') })
    // install alone leaves the clock running in real time, and the art seeds from the clock: pause it so
    // the same --wait always shows the same frame, and before and after match when nothing changed
    await page.clock.pauseAt(new Date('2027-01-01T12:00:00-08:00'))
    await page.goto(url); await page.waitForTimeout(500)
    await page.clock.runFor(WAIT); await page.waitForTimeout(300)
    const shot = f => page.screenshot({ path: f, ...(crop ? { clip: crop } : {}) })
    if (!FRAMES) await shot(OUT)
    else {
      const files = []
      for (let i = 0; i < FRAMES; i++) {
        if (i) { await page.clock.runFor(EVERY); await page.waitForTimeout(150) }
        const f = path.join(tmp, `f${String(i).padStart(3, '0')}.png`); await shot(f); files.push(f)
      }
      const rows = Math.ceil(FRAMES / ACROSS)
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '1', '-i', path.join(tmp, 'f%03d.png'),
        '-vf', `tile=${Math.min(ACROSS, FRAMES)}x${rows}:padding=8:color=0x222222`, '-frames:v', '1', OUT])
      console.log(`Strip: ${OUT} (${FRAMES} frames, ${EVERY} ms apart on the page clock, from ${WAIT} ms)`)
    }
    if (!FRAMES) console.log(`Screenshot: ${OUT}`)
    await ctx.close()
  }
  await b.close(); srv.close(); fs.rmSync(tmp, { recursive: true, force: true })
})().catch(e => { console.error(e); process.exit(1) })
