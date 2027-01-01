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
//   --video SECS     a clip of SECS seconds in real time instead, written as a small mp4 (no sound, 24 fps,
//                    --width px wide, default 480). Keep it short and cropped so it fits in a report.
//   --out FILE       .png for a screenshot or strip, .mp4 for a clip
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process')
const { chromium } = require('playwright')
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const DIST = path.resolve(arg('dist', 'dist')), P = arg('path', '/'), OUT = path.resolve(arg('out', '/tmp/proof/capture.png'))
const SIZES = { desktop: [1280, 800], phone: [390, 844] }
const [W, H] = SIZES[arg('size', 'desktop')] || arg('size').split('x').map(Number)
const WAIT = +arg('wait', 1500), FRAMES = +arg('frames', 0), EVERY = +arg('every', 1000), ACROSS = +arg('across', 4)
const VIDEO = +arg('video', 0), VW = +arg('width', 480)
const crop = arg('crop') && (([x, y, width, height]) => ({ x, y, width, height }))(arg('crop').split(',').map(Number))
fs.mkdirSync(path.dirname(OUT), { recursive: true })

;(async () => {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error(`No build in ${DIST}. Run npm run build there first.`); process.exit(2) }
  const srv = await require('./serve-dist.cjs').serve(DIST), url = `http://127.0.0.1:${srv.address().port}${P}`
  const b = await chromium.launch()
  const phone = W < 600
  const opt = { viewport: { width: W, height: H }, deviceScaleFactor: VIDEO ? 1 : 2, colorScheme: arg('scheme', 'dark'), isMobile: phone, hasTouch: phone }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-'))
  if (VIDEO) {
    // real time: the recorder can't follow a faked clock
    const ctx = await b.newContext({ ...opt, recordVideo: { dir: tmp, size: { width: W, height: H } } })
    const page = await ctx.newPage(); await page.goto(url)
    const t0 = Date.now(); await page.waitForTimeout(WAIT + VIDEO * 1000)
    const v = page.video(); await ctx.close()
    const raw = await v.path()
    const filters = [crop && `crop=${crop.width}:${crop.height}:${crop.x}:${crop.y}`, `scale=${VW}:-2`, 'fps=24'].filter(Boolean).join(',')
    // the recording starts at page creation, so skip the load and the --wait
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(WAIT / 1000), '-i', raw, '-t', String(VIDEO), '-vf', filters,
      '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', OUT])
    console.log(`Clip: ${OUT} (${(fs.statSync(OUT).size / 1e3).toFixed(0)} kB, ${VIDEO} s from ${WAIT / 1000} s)`)
  } else {
    const ctx = await b.newContext(opt), page = await ctx.newPage()
    await page.clock.install({ time: new Date('2027-01-01T12:00:00-08:00') })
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
