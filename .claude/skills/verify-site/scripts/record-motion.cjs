#!/usr/bin/env node
// Records the home page in real time so you can watch the motion: one shape change, a drawn circle
// becoming the next shape, and that drawing leaving. Writes motion.mp4 (and .webm) and a contact sheet of frames.
// Usage: node .claude/skills/verify-site/scripts/record-motion.cjs [--dist dist] [--out /tmp/site-motion]
// --scheme light records the light look. Serves --dist itself. Pass --url instead to record a running server or the live site.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process')
const { chromium } = require('playwright')
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const DIST = path.resolve(arg('dist', 'dist')), OUT = path.resolve(arg('out', '/tmp/site-motion'))
fs.mkdirSync(OUT, { recursive: true })
;(async () => {
  let srv = null, URL_ = arg('url')
  if (!URL_) { srv = await require('./serve-dist.cjs').serve(DIST); URL_ = `http://127.0.0.1:${srv.address().port}` }
  const b = await chromium.launch()
  // the device is set to dark unless --scheme light is given (Playwright's own default is light)
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: arg('scheme', 'dark'), recordVideo: { dir: OUT, size: { width: 1280, height: 800 } } })
  const page = await ctx.newPage(); await page.goto(URL_ + '/')
  await page.waitForTimeout(11000) // first change at 9 s
  await page.mouse.move(790, 420); await page.mouse.down()
  for (let i = 1; i <= 40; i++) await page.mouse.move(640 + 150 * Math.cos(2 * Math.PI * i / 40), 420 + 150 * Math.sin(2 * Math.PI * i / 40), { steps: 2 })
  await page.mouse.up(); await page.mouse.move(1270, 790)
  await page.waitForTimeout(22000) // 3 s wait, the drawing forms, then leaves 9 s later (art time runs slower than wall time here)
  const v = page.video(); await ctx.close(); await b.close(); if (srv) srv.close()
  const webm = path.join(OUT, 'motion.webm'); fs.renameSync(await v.path(), webm)
  // mp4 as well: iPhones don't play webm, and Jonathan often reviews on his phone
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', webm, '-vf', 'scale=960:-2', '-c:v', 'libx264', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(OUT, 'motion.mp4')])
  // one frame every 1.5 s, 4 across
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', webm, '-vf', 'fps=2/3,scale=480:-1,tile=4x6', '-frames:v', '1', path.join(OUT, 'contact-sheet.png')])
  console.log(`Video: ${path.join(OUT, 'motion.mp4')} (and .webm)\nFrames every 1.5 s: ${path.join(OUT, 'contact-sheet.png')}`)
})()
