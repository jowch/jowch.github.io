#!/usr/bin/env node
// Checks the built site in dist/ against the behaviours Jonathan asked for.
// Usage: node .claude/skills/verify-site/scripts/check-site.cjs [--dist dist] [--out /tmp/site-check] [--only name,name]
// Build first (npm run build). Exits 1 if any check fails. Screenshots go to --out.
// The page clock is faked, so timings are exact: 1 s here is 1 s of the art's own time.
const fs = require('fs'), path = require('path'), http = require('http')
const { devices } = require('playwright')
const { launch } = require('./browser.cjs')
const YAML = require(require.resolve('yaml', { paths: [process.cwd()] }))

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const DIST = path.resolve(arg('dist', 'dist')), OUT = path.resolve(arg('out', '/tmp/site-check'))
const ONLY = arg('only', '') ? arg('only').split(',') : null
fs.mkdirSync(OUT, { recursive: true })
const START = Date.now() - 1000 // the proof sheet shows only screenshots written by this run
const BG = [11, 12, 13] // #0b0c0d
const results = []
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ·  ' + detail : ''}`) }

const { serve: serveDir } = require('./serve-dist.cjs')
const serve = () => serveDir(DIST)

// ---------- checks that need no browser ----------
function checkFiles() {
  const need = ['index.html', 'research/index.html', 'publications/index.html', '404.html', 'projects/index.html', 'lineart.js']
  const projects = fs.readdirSync('src/content/projects').filter(f => f.endsWith('.md')).map(f => `projects/${f.replace(/\.md$/, '')}/index.html`)
  const missing = [...need, ...projects].filter(f => !fs.existsSync(path.join(DIST, f)))
  ok('pages: every expected page was built', !missing.length, missing.length ? 'missing ' + missing.join(', ') : `${need.length + projects.length} pages`)
  ok('pages: no CV page until the CV is updated (issue #3)', !fs.existsSync(path.join(DIST, 'cv')) && !/href="\/cv\/?"/.test(fs.readFileSync(path.join(DIST, 'index.html'), 'utf8')))

  // every internal link and #fragment resolves inside dist/
  const html = []; const walk = d => fs.readdirSync(d).forEach(f => { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : p.endsWith('.html') && html.push(p) }); walk(DIST)
  const ids = f => new Set([...fs.readFileSync(f, 'utf8').matchAll(/\sid="([^"]+)"/g)].map(m => m[1]))
  const bad = []
  for (const f of html) {
    const src = fs.readFileSync(f, 'utf8'), rel = '/' + path.relative(DIST, f).replace(/index\.html$/, '')
    // canonical and og: URLs name the page itself on the live domain, so only real links and assets are followed
    for (const [, h] of src.replace(/<link rel="canonical"[^>]*>/g, '').matchAll(/\s(?:href|src)="([^"]+)"/g)) {
      let u = h.replace(/^https:\/\/jowch\.github\.io/, '')
      if (/^(https?:|mailto:|data:)/.test(u)) continue
      if (/^\/([A-Z][\w.-]*\.jl|Endeavor)\//.test(u)) continue // another repo's gh-pages site, served under the same domain
      const [q, frag] = u.split('#'), p = q.split('?')[0], target = p === '' ? f : path.join(DIST, p.startsWith('/') ? p : path.join(path.dirname(rel), p))
      const file = fs.existsSync(target) && fs.statSync(target).isDirectory() ? path.join(target, 'index.html') : target
      if (!fs.existsSync(file)) { bad.push(`${rel} -> ${h}`); continue }
      if (frag && file.endsWith('.html') && !ids(file).has(frag)) bad.push(`${rel} -> ${h} (no id="${frag}")`)
    }
  }
  ok('links: every internal link and #anchor resolves', !bad.length, bad.length ? [...new Set(bad)].join('; ') : `${html.length} html files`)

  // the art's script has its content's hash in its name, so a page can't pair up with an older cached copy
  const v = require('crypto').createHash('sha256').update(fs.readFileSync(path.join(DIST, 'lineart.js'))).digest('hex').slice(0, 8), named = `/lineart.${v}.js`
  const same = fs.existsSync(path.join(DIST, named)) && fs.readFileSync(path.join(DIST, named)).equals(fs.readFileSync(path.join(DIST, 'lineart.js')))
  const pages = html.filter(f => !/http-equiv="refresh"/.test(fs.readFileSync(f, 'utf8')))
  const wrong = pages.filter(f => { const t = fs.readFileSync(f, 'utf8'); return !t.includes(`<script src="${named}"`) || !t.includes(`<link rel="preload" href="${named}"`) }).map(f => path.relative(DIST, f))
  ok("links: every page asks for this build's own line-art script", same && !wrong.length, !same ? `${named} is missing or differs from lineart.js` : wrong.length ? 'not in ' + wrong.join(', ') : `${pages.length} pages, ${named}`)

  // data: research areas only cite papers that are in pubs.yml
  const pubs = YAML.parse(fs.readFileSync('pubs.yml', 'utf8')).filter(p => p.title && p.authors)
  const dois = new Set(pubs.map(p => p.doi).filter(Boolean))
  const research = YAML.parse(fs.readFileSync('src/data/research.yml', 'utf8'))
  const orphan = research.flatMap(a => (a.papers || []).filter(d => !dois.has(d)))
  ok('data: every DOI in research.yml is in pubs.yml', !orphan.length, orphan.join(', '))
  return { pubs, research }
}

// ---------- browser helpers ----------
const RULE = p => p.$eval('#rule', e => e.textContent)
// downsampled luminance of the art canvas; lit = share of pixels that differ from the background (the top-left pixel),
// so it works for the dark look (light lines on black) and the light look (coloured lines on porcelain)
const sample = p => p.evaluate(() => {
  const cv = document.getElementById('art'), s = document.createElement('canvas'); s.width = 160; s.height = 100
  const c = s.getContext('2d'); c.drawImage(cv, 0, 0, 160, 100); const d = c.getImageData(0, 0, 160, 100).data, L = new Array(16000)
  for (let i = 0; i < 16000; i++) L[i] = (d[4*i] + d[4*i+1] + d[4*i+2]) / 3
  let lit = 0; const bg = L[0]; for (let i = 0; i < 16000; i++) if (Math.abs(L[i] - bg) > 24) lit++
  return { L, bg, lit: lit / 16000 }
})
// colour of the lines at full resolution: mean saturation (max - min channel) of pixels that clearly differ from the background
// (downsampling blends thin lines into the background and hides their colour)
const colour = p => p.evaluate(() => {
  const cv = document.getElementById('art'), d = window.artPixels()
  const bg = (d[0] + d[1] + d[2]) / 3; let n = 0, s = 0
  for (let i = 0; i < d.length; i += 16) { const l = (d[i] + d[i+1] + d[i+2]) / 3; if (Math.abs(l - bg) > 40) { n++; s += Math.max(d[i], d[i+1], d[i+2]) - Math.min(d[i], d[i+1], d[i+2]) } }
  return n ? s / n : 0
})
// record 50 ms steps of visible change; a snap is one step far bigger than the steps around it
// (smooth motion speeds up and slows down gradually)
async function steps(page, n) {
  let prev = await sample(page); const d = []
  for (let k = 0; k < n; k++) { await page.clock.runFor(50); const s = await sample(page); d.push(diff(prev, s)); prev = s }
  let spike = 0, at = 0
  for (let k = 2; k < d.length - 2; k++) { const r = d[k] / ((d[k-2] + d[k-1] + d[k+1] + d[k+2]) / 4 + 0.3); if (r > spike) { spike = r; at = k } }
  if (process.env.DEBUG_STEPS) console.log(d.map(x => x.toFixed(1)).join(' '))
  return { spike, at, worst: d[at] }
}
// horizontal centre of the lit pixels, as a share of the window width
const centroidX = a => { let w = 0, x = 0; a.L.forEach((v, i) => { const e = Math.abs(v - a.bg); if (e > 24) { w += e; x += e * (i % 160) } }); return w ? x / w / 160 : NaN }
const diff = (a, b) => a.L.reduce((s, v, i) => s + Math.abs(v - b.L[i]), 0) / a.L.length
async function open(browser, url, opt = {}) {
  // the device is set to dark unless a check asks for light (Playwright's own default is light)
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, colorScheme: 'dark', ...opt })
  const page = await ctx.newPage(); const errors = []
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  // a console 404 doesn't say which file, so name it
  page.on('response', r => r.status() >= 400 && errors.push(`${r.status()} ${new URL(r.url()).pathname}`))
  await page.clock.install({ time: new Date('2027-01-01T12:00:00-08:00') })
  await page.goto(url); await page.waitForLoadState('load')
  return { ctx, page, errors }
}
const boxes = p => p.evaluate(() => Object.fromEntries([['name', '.tl .name'], ['menu', '.tr'], ['links', '.bl'], ['clock', '.br']].map(([k, s]) => {
  const e = document.querySelector(s), r = e.getBoundingClientRect(); return [k, getComputedStyle(e).display === 'none' ? null : [r.x, r.y, r.width, r.height].map(Math.round)] })))
const cardShown = p => p.evaluate(() => { const c = document.getElementById('card'), s = getComputedStyle(c); return s.visibility === 'visible' && +s.opacity > 0.9 })
const pane = p => p.evaluate(() => [...document.querySelectorAll('[data-pane]')].filter(e => !e.hidden).map(e => e.dataset.pane).join(','))
// runs in the page: where the card's text can be read, leaving out the part its fade hides, and where the × is
const readable = () => { const x = document.getElementById('close').getBoundingClientRect(), s = document.querySelector('.card-scroll'), c = s.getBoundingClientRect()
  const px = (v) => { const e = document.createElement('i'); e.style.cssText = `position:absolute;height:${v}`; s.append(e); const h = e.getBoundingClientRect().height; e.remove(); return h }
  const own = getComputedStyle(s), top = own.getPropertyValue('--top') ? px('var(--top)') : 0, bot = own.getPropertyValue('--bot') ? px('var(--bot)') : 0
  return { x: Math.round(x.bottom), xLeft: Math.round(x.left), right: Math.round(c.right - parseFloat(own.paddingRight)), text: Math.round(c.top + top), bottom: Math.round(c.bottom - bot) } }
async function drag(page, pts, steps = 6) { await page.mouse.move(...pts[0]); await page.mouse.down(); for (const q of pts.slice(1)) await page.mouse.move(...q, { steps }); await page.mouse.up() }
// two fingers, the second a moment after the first, as on a real phone, moving apart
async function pinch(page, cdp, x, y, y2 = y) {
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, id) => ({ x: p[0], y: p[1], id })) })
  await send('touchStart', [[x - 20, y]]); await page.waitForTimeout(60); await send('touchStart', [[x - 20, y], [x + 20, y2]])
  for (let i = 1; i <= 12; i++) { await send('touchMove', [[x - 20 - 8 * i, y], [x + 20 + 8 * i, y2]]); await page.waitForTimeout(16) }
  await send('touchEnd', []); await page.waitForTimeout(300)
}
const circle = (cx, cy, r, n = 24) => Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos(2 * Math.PI * i / n), cy + r * Math.sin(2 * Math.PI * i / n)])

const checks = {
  async content(b, base, { pubs, research }) {
    const { ctx, page } = await open(b, base + '/publications/')
    const n = await page.$$eval('[data-pane=publications] .pub', e => e.length)
    ok('content: Publications lists every paper in pubs.yml', n === pubs.length, `${n} on page, ${pubs.length} in pubs.yml`)
    const noMe = await page.$$eval('[data-pane=publications] .pub', es => es.filter(e => !e.querySelector('.au .me')).map(e => e.querySelector('h3').textContent.slice(0, 50)))
    ok('content: Jonathan is highlighted in every author list', !noMe.length, noMe.join('; '))
    const years = await page.$$eval("[data-pane=publications] .ve", es => es.map(e => +(e.textContent.match(/· (\d{4})\b/) || [])[1]))
    ok('content: papers run newest first', years.every((y, i) => y > 1900 && (!i || y <= years[i - 1])), years.join(' '))
    const areas = await page.$$eval('[data-pane=research] .area', e => e.length)
    ok('content: Research shows every area in research.yml', areas === research.length, `${areas} of ${research.length}`)
    await ctx.close()
  },

  async navigation(b, base) {
    const { ctx, page, errors } = await open(b, base + '/')
    const st = async () => ({ path: new URL(page.url()).pathname, title: await page.title(), card: await cardShown(page), pane: await pane(page) })
    const wait = () => page.waitForTimeout(700) // the card's CSS transition runs on the real clock
    let s = await st(); ok('nav: home has no card open', s.path === '/' && !s.card && s.title === 'Jonathan Chen', JSON.stringify(s))
    await page.click('.menu a[data-go=research]'); await wait(); s = await st()
    ok('nav: Research opens the card at /research/', s.path === '/research/' && s.card && s.pane === 'research' && s.title.startsWith('Research'), JSON.stringify(s))
    await page.click('.menu a[data-go=publications]'); await wait(); s = await st()
    ok('nav: Publications swaps the card to /publications/', s.path === '/publications/' && s.card && s.pane === 'publications', JSON.stringify(s))
    await page.click('.menu a[data-go=publications]'); await wait(); s = await st()
    ok('nav: clicking the open page again closes the card', s.path === '/' && !s.card, JSON.stringify(s))
    await page.click('.menu a[data-go=research]'); await wait(); await page.keyboard.press('Escape'); await wait(); s = await st()
    ok('nav: Esc closes the card', s.path === '/' && !s.card, JSON.stringify(s))
    await page.click('.menu a[data-go=research]'); await wait(); await page.click('#close'); await wait(); s = await st()
    ok('nav: × closes the card', s.path === '/' && !s.card, JSON.stringify(s))
    // closing steps back to the home entry it was opened from, so Back never reopens a closed card
    const len = await page.evaluate(() => history.length)
    await page.goForward(); await wait(); s = await st()
    ok('nav: closing returns to the home history entry (Forward reopens the card)', s.path === '/research/' && s.card && s.pane === 'research', JSON.stringify(s))
    const cur = await page.$$eval('.menu a[aria-current=page]', e => e.map(a => a.dataset.go))
    ok('nav: the menu marks the open page (aria-current="page")', cur.join() === 'research', cur.join())
    await page.click('.menu a[data-go=publications]'); await wait()
    ok('nav: switching card to card adds no history entry', await page.evaluate(() => history.length) === len, `history ${len} -> ${await page.evaluate(() => history.length)}`)
    await page.goto(base + '/research/'); await wait(); await page.click('#close'); await wait(); await page.goBack(); await wait(); s = await st()
    ok('nav: after opening /research/ directly and closing, Back reopens it', s.path === '/research/' && s.card && s.pane === 'research', JSON.stringify(s))
    await page.goto(base + '/publications/'); await wait(); s = await st()
    ok('nav: loading /publications/ directly opens its card', s.card && s.pane === 'publications', JSON.stringify(s))
    ok('nav: no script errors', !errors.length, errors.join('; '))
    await ctx.close()
  },

  async notFound(b, base) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, colorScheme: 'dark' }), page = await ctx.newPage(), errors = []
    page.on('pageerror', e => errors.push(e.message))
    const res = await page.goto(base + '/no-such-page/'); await page.waitForTimeout(700)
    const st = await page.evaluate(() => ({ pane: [...document.querySelectorAll('[data-pane]')].filter(e => !e.hidden).map(e => e.dataset.pane).join(','), frame: !!document.querySelector('.tl .name') && !!document.querySelector('.menu'), art: !!document.getElementById('art') }))
    ok('not found: an unknown address gets a 404 with the shell and a "Not found" card', res.status() === 404 && st.pane === 'notfound' && st.frame && st.art && !errors.length, `HTTP ${res.status()} · ${JSON.stringify(st)}${errors.length ? ' · ' + errors.join('; ') : ''}`)
    await page.screenshot({ path: path.join(OUT, 'desktop-notfound.png') }); await ctx.close()
  },

  async frame(b, base) {
    // his rule: name, menu and links never move between views
    const xs = []
    for (const [label, opt] of [['desktop', {}], ['phone', { ...devices['iPhone 13'], deviceScaleFactor: 1 }]]) {
      const got = {}
      for (const v of ['', 'research/', 'publications/', 'projects/', 'projects/endeavor/']) {
        const { ctx, page } = await open(b, base + '/' + v, opt); await page.waitForTimeout(700)
        got[v || 'home'] = await boxes(page)
        if (v) { // card text scrolls below the ×, never under it (PR 6)
          const o = await page.evaluate(readable)
          if (o.text < o.x) xs.push(`${label} ${v}: text area starts at ${o.text}px, × ends at ${o.x}px`)
        }
        await page.screenshot({ path: path.join(OUT, `${label}-${(v || 'home').replace(/\/$/, '').replace('/', '-')}.png`) }); await ctx.close()
      }
      const moved = Object.entries(got).flatMap(([v, g]) => Object.keys(g).filter(k => JSON.stringify(g[k]) !== JSON.stringify(got.home[k])).map(k => `${k} on ${v}: ${JSON.stringify([got.home[k], g[k]])}`))
      ok(`frame (${label}): name, menu, links and clock stay put across views`, !moved.length, moved.join('; ') || `${Object.keys(got).length} views`)
    }
    // on a small laptop too, an open project must not cover or hide the line under the name
    { const { ctx, page } = await open(b, base + '/projects/endeavor/', { viewport: { width: 1024, height: 700 } }); await page.waitForTimeout(700)
      const o = await page.evaluate(() => { const p = document.querySelector('.tl p'), r = p.getBoundingClientRect(), c = document.getElementById('card').getBoundingClientRect(); return { shown: p.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && r.height > 0, text: Math.round(r.right), card: Math.round(c.left) } })
      ok('frame (1024 px): the line under the name stays beside an open project', o.shown && o.text < o.card, JSON.stringify(o)); await page.screenshot({ path: '/tmp/r1024.png' }); await ctx.close() }
    ok('frame: card text starts below the × on desktop and phone', !xs.length, xs.join('; '))
  },

  async small(b, base) {
    // his rules of 2027-01-01, 10:52 to 11:07 UTC: small screens use the height for text, with no card, and the art scrolls away when stacked.
    // The three sizes are his folding phone's pages in Safari: outer display upright, inner display, outer display on its side
    const probe = async (page) => page.evaluate(readable)
    await Promise.all([['outer', 382, 580, 440], ['inner', 864, 583, 500], ['sideways', 595, 368, 340]].map(async ([label, width, height, need]) => {
      const got = {}, clash = [], opt = { viewport: { width, height }, isMobile: true, hasTouch: true }; let least = 1e4
      for (const v of ['', 'research/', 'publications/', 'projects/endeavor/']) {
        const { ctx, page } = await open(b, base + '/' + v, opt); await page.clock.runFor(1500); await page.waitForTimeout(700)
        got[v || 'home'] = await boxes(page)
        if (v) {
          const o = await probe(page); if (!v.includes('/endeavor')) least = Math.min(least, o.bottom - o.text)
          if (o.text < o.x && o.right > o.xLeft) clash.push(`${v}: text under the ×`)
          clash.push(...await page.evaluate(({ text, bottom }) => { const vis = e => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }), c = document.querySelector('.card-scroll').getBoundingClientRect()
            return [...document.querySelectorAll('.corner a, .corner p, .clock')].filter(vis).filter(e => { const r = e.getBoundingClientRect(); return r.width && r.left < c.right && r.right > c.left && r.top < bottom - 8 && r.bottom > text + 12 }).map(e => `${location.pathname}: text runs over "${e.textContent.slice(0, 20)}"`) }, o))
        }
        await page.screenshot({ path: path.join(OUT, `small-${label}-${(v || 'home').replace(/\/$/, '').replace('/', '-')}.png`) }); await ctx.close()
      }
      const moved = Object.entries(got).flatMap(([v, g]) => Object.keys(g).filter(k => JSON.stringify(g[k]) !== JSON.stringify(got.home[k])).map(k => `${k} on ${v}: ${JSON.stringify([got.home[k], g[k]])}`))
      ok(`small (${label}, ${width}x${height}): name, menu and links stay put across views`, !moved.length, moved.join('; '))
      ok(`small (${label}): at least ${need} px of height shows text, and nothing overlaps it`, least >= need && !clash.length, `${Math.round(least)} px; ${clash.join('; ')}`)
    }))
    // stacked: the art leaves with the text, and comes back gliding, with no jump, when the page is closed or changed
    const c2 = await b.newContext({ viewport: { width: 382, height: 580 }, colorScheme: 'dark' }), p = await c2.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message))
    await p.addInitScript(() => { let L; Object.defineProperty(window, 'LineArt', { get: () => L, set: C => { L = class extends C { constructor(q) { super(q); window.theArt = this } } } })
      window.artY = () => theArt.CY + document.getElementById('art').getBoundingClientRect().top })
    await p.clock.install({ time: 12 * 7919 }); await p.clock.pauseAt(12 * 7919 + 1); await p.goto(base + '/research/'); await p.clock.runFor(3000) // paused, so a step is the same size on a slow machine
    const at = () => p.evaluate(() => ({ y: artY(), title: document.querySelector('#h-research').getBoundingClientRect().top }))
    const to = (y) => p.evaluate(y => new Promise(r => { const s = document.querySelector('.card-scroll'); s.addEventListener('scroll', () => setTimeout(r), { once: true }); s.scrollTop = y }), y)
    const scrollTo = async (y) => { const done = to(y); for (let i = 0; i < 6; i++) { await p.waitForTimeout(40); await p.clock.runFor(20) } await done }
    const a0 = await at(); await scrollTo(100); const a1 = await at(); await scrollTo(400); const a2 = await at()
    ok('small (outer): the art moves up exactly with the text, and out of view', Math.abs((a0.y - a1.y) - (a0.title - a1.title)) < 1 && Math.abs(a0.y - a1.y - 100) < 1 && a2.y < -80, `art ${[a0.y, a1.y, a2.y].map(Math.round).join(' -> ')}`)
    const track = async (sel) => { const ys = [await p.evaluate(() => artY())]; await p.click(sel); await p.waitForTimeout(100); ys.push(await p.evaluate(() => artY())); for (let i = 0; i < 60; i++) { await p.clock.runFor(50); ys.push(await p.evaluate(() => artY())) } return ys }
    const jump = (ys) => Math.max(...ys.slice(1).map((y, i) => Math.abs(y - ys[i])))
    const sw = await track('.menu a[data-go=publications]')
    await scrollTo(400); const cl = await track('#close')
    ok('small (outer): changing or closing a scrolled page glides the art back, with no jump', jump(sw) < 140 && Math.abs(sw.at(-1) - a0.y) < 2 && jump(cl) < 190 && cl.at(-1) > 200, `largest 50 ms step ${Math.round(jump(sw))} and ${Math.round(jump(cl))} px`)
    // folding and turning with a scrolled page open: the art must end where a fresh load at that size puts it
    await p.click('.menu a[data-go=research]'); await p.clock.runFor(3000); await scrollTo(200); const off = []
    for (const [w, h] of [[864, 583], [595, 368], [382, 580], [1280, 800]]) {
      await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(150); await p.clock.runFor(4000)
      const now = await p.evaluate(() => ({ x: theArt.CX, y: artY(), r: theArt.R, s: (document.querySelector('.card-scroll').scrollTop) }))
      const q = await c2.newPage(); await q.addInitScript(() => { let L; Object.defineProperty(window, 'LineArt', { get: () => L, set: C => { L = class extends C { constructor(z) { super(z); window.theArt = this } } } }) })
      await q.setViewportSize({ width: w, height: h }); await q.clock.install({ time: 12 * 7919 }); await q.goto(base + '/research/'); await q.clock.runFor(4000)
      const fresh = await q.evaluate(() => ({ x: theArt.CX, y: theArt.CY, r: theArt.R })); await q.close()
      if (Math.abs(now.x - fresh.x) + Math.abs(now.y + (w === 382 ? now.s : 0) - fresh.y) + Math.abs(now.r - fresh.r) > 4) off.push(`${w}x${h}: ${JSON.stringify(now)} vs ${JSON.stringify(fresh)}`)
    }
    ok('small: folding or turning with a scrolled page open puts the art where it belongs', !off.length && !errors.length, [...off, ...errors].join('; '))
    // above about 867 px a project is wider than the list, so the art has to move when one is opened or closed
    await p.setViewportSize({ width: 1023, height: 640 }); const spot = () => p.evaluate(() => [theArt.CX, artY(), theArt.R].map(Math.round).join())
    const load = async (v) => { await p.goto(base + v); await p.clock.runFor(4000); return spot() }, list = await load('/projects/'), entry = await load('/projects/endeavor/')
    await load('/projects/'); await p.click('.row[href="/projects/endeavor/"]'); await p.waitForTimeout(100); await p.clock.runFor(4000); const opened = await spot()
    await p.click('.up:not([hidden])'); await p.waitForTimeout(100); await p.clock.runFor(4000); const closed = await spot()
    ok('small (1023x640): opening a project from the list, and going back, puts the art where a fresh load does', opened === entry && closed === list && list !== entry, `project ${opened} vs ${entry}, list ${closed} vs ${list}`)
    // the page being left must hold still while it fades out
    const held = []
    for (const [w, h] of [[864, 583], [595, 368], [382, 580]]) { await p.setViewportSize({ width: w, height: h }); await load('/projects/')
      for (const sel of ['.row[href="/projects/endeavor/"]', '.up:not([hidden])']) { const d = await p.evaluate(async (sel) => {
        const top = (q) => document.querySelector(q).getBoundingClientRect().top, was = top('[data-pane]:not([hidden]) h1'), shown = new Promise(r => new MutationObserver((m, o) => { if (document.querySelector('.ghost h1')) { o.disconnect(); r() } }).observe(document.getElementById('card'), { childList: true }))
        document.querySelector(sel).click(); await shown; return top('.ghost h1') - was }, sel); if (Math.abs(d) > 0.5) held.push(`${w}x${h} ${sel}: moves ${d} px`); await p.waitForTimeout(600) } }
    ok('small: the page being left holds still while it fades out', !held.length, held.join('; '))
    // his steps: scroll a page on the inner display in landscape, then rotate to portrait. On his phone the window had its new size before the script heard of the new layout, so here
    // matchMedia answers for the old layout, or the resize event never comes. The art must still end at the top of the page
    const lost = []; await Promise.all(['late layout', 'no resize event'].map(async (how) => {
      const c = await b.newContext({ viewport: { width: 864, height: 583 }, colorScheme: 'dark' }), q = await c.newPage()
      await q.addInitScript((how) => { let L; Object.defineProperty(window, 'LineArt', { get: () => L, set: C => { L = class extends C { constructor(z) { super(z); window.theArt = this } } } })
        if (how === 'late layout') { const mm = window.matchMedia.bind(window); window.matchMedia = (t) => { const m = mm(t); return /width/.test(t) ? { get matches() { return window.old ?? m.matches }, addEventListener() {} } : m } }
        else window.addEventListener('resize', e => e.stopImmediatePropagation(), true) }, how)
      await q.clock.install({ time: 12 * 7919 }); await q.goto(base + '/publications/'); await q.clock.runFor(2000)
      await q.evaluate(() => { document.querySelector('.card-scroll').scrollTop = 162; window.old = true })
      await q.setViewportSize({ width: 585, height: 867 }); await q.waitForTimeout(150); await q.clock.runFor(3000)
      const g = await q.evaluate(() => { const r = document.getElementById('art').getBoundingClientRect(), s = document.querySelector('.card-scroll'); return { x: Math.round(theArt.CX), y: Math.round(theArt.CY + r.top + s.scrollTop), r: Math.round(theArt.R), w: r.width } })
      if (Math.abs(g.x - 398) > 2 || Math.abs(g.y - 131) > 2 || g.r !== 70 || g.w !== 585) lost.push(`${how}: ${JSON.stringify(g)}`); await c.close() }))
    ok('small (inner): rotating a scrolled page to portrait never leaves the art on the text, even when the browser reports the new layout late', !lost.length, lost.join('; '))
    // the browser scrolls the art itself, so it can't lag behind the text: with the page's own script held, it still moves
    await p.setViewportSize({ width: 382, height: 580 }); await load('/projects/endeavor/')
    const rides = await p.evaluate(() => { const c = document.getElementById('art'), s = document.querySelector('.card-scroll'), a = c.getBoundingClientRect().top; s.scrollTop = 90; const d = a - c.getBoundingClientRect().top; s.scrollTop = 0; return d })
    ok('small (outer): the browser scrolls the art with the text, without waiting for the script', rides === 90, `${rides} of 90 px`)
    // frosted bars: the name row and the menu stay readable with the art or text under them, in both looks (4.5:1, the WCAG limit for small text)
    const low = []; for (const look of ['dark', 'light']) { await p.emulateMedia({ colorScheme: look }); await load('/projects/endeavor/')
      for (const y of [30, 60, 90, 130]) { await scrollTo(y); await p.waitForTimeout(300)
        for (const sel of ['.tl .name', '.up:not([hidden])', '.menu a[data-go=research]']) {
          const [box, ink] = await p.evaluate(sel => { const e = document.querySelector(sel), q = document.createRange(); q.selectNodeContents(e); const b = q.getBoundingClientRect(), ink = getComputedStyle(e).color; e.style.color = 'transparent'; return [{ x: b.x, y: b.y, width: b.width, height: b.height }, ink] }, sel)
          const png = await p.screenshot({ clip: box }); const worst = await p.evaluate(async ([src, ink, sel]) => { document.querySelector(sel).style.color = ''
            const lum = (v) => { const f = v.map(c => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2] }, t = lum(ink.match(/[\d.]+/g).slice(0, 3).map(Number))
            const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0)
            const d = g.getImageData(0, 0, c.width, c.height).data; let m = 99; for (let k = 0; k < d.length; k += 4) { const l = lum([d[k], d[k + 1], d[k + 2]]); m = Math.min(m, (Math.max(l, t) + 0.05) / (Math.min(l, t) + 0.05)) } return m }, ['data:image/png;base64,' + png.toString('base64'), ink, sel])
          low.push([+worst.toFixed(1), `${look} ${sel} at ${y}`]) } } }
    low.sort((a, b) => a[0] - b[0]); ok('small (outer): the name, "All projects" and the menu stay readable over what scrolls under them', low[0][0] >= 4.5, `lowest contrast ${low[0].join(', ')}`)
    // at the edges of the screen both bars are exactly the page's colour, so they run on into the browser's own bars
    const seam = []; for (const look of ['dark', 'light']) { await p.emulateMedia({ colorScheme: look }); await load('/publications/'); await scrollTo(300); await p.waitForTimeout(400)
      for (const y of [0, 579]) { const png = await p.screenshot({ clip: { x: 0, y, width: 382, height: 1 } })
        const off = await p.evaluate(async (src) => { const bg = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number), i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = 1; const g = c.getContext('2d'); g.drawImage(i, 0, 0)
          const d = g.getImageData(0, 0, c.width, 1).data; let m = 0; for (let k = 0; k < d.length; k++) if (k % 4 < 3) m = Math.max(m, Math.abs(d[k] - bg[k % 4])); return m }, 'data:image/png;base64,' + png.toString('base64'))
        const on = await p.evaluate(y => getComputedStyle(document.getElementById('card'), y ? '::after' : '::before').opacity, y); if (off > 1 || on !== '1') seam.push(`${look} ${y ? 'bottom' : 'top'}: off by ${off}, opacity ${on}`) } }
    ok('small (outer): at the screen edges the bars end in the page\'s own colour, in both looks', !seam.length, seam.join('; '))
    // changing or closing a page: nothing shows through the bars, even while the browser drops their blur, as Safari can. Steps the fades by hand, 32 ms at a time
    const leaks = []; await Promise.all([['publications', 'projects', 400], ['projects', 'publications', 0], ['publications', 'home', 400]].map(async ([from, to, y]) => {
      const c = await b.newContext({ viewport: { width: 382, height: 580 }, colorScheme: 'dark' }), q = await c.newPage(); await q.clock.install({ time: 12 * 7919 }); await q.clock.pauseAt(12 * 7919 + 1)
      await q.goto(base + `/${from}/`); await q.clock.runFor(2000); await q.addStyleTag({ content: '#art, .corner { visibility: hidden !important } .card::before, .card::after { backdrop-filter: none !important; -webkit-backdrop-filter: none !important }' })
      await q.evaluate(y => { document.querySelector('.card-scroll').scrollTop = y }, y); await q.waitForTimeout(400)
      await q.evaluate(to => { document.querySelector(to === 'home' ? '#close' : `.menu a[data-go=${to}]`).click(); for (const a of document.getAnimations()) { a.pause(); a.at = 0 } }, to)
      for (let t = 32; t <= 480; t += 32) {
        await q.evaluate(() => { for (const a of document.getAnimations()) { if (a.at === undefined) { a.pause(); a.at = 0 } a.at += 32; if (a.at >= a.effect.getComputedTiming().endTime) a.finish(); else a.currentTime = a.at } }); await q.clock.runFor(32)
        for (const [bar, clip] of [['bottom', { x: 20, y: 528, width: 340, height: 50 }], ['top', { x: 20, y: 2, width: 300, height: 50 }]]) {
          const edge = await q.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0)
            const d = g.getImageData(0, 0, c.width, c.height).data; let m = 0; for (let k = 0; k < d.length - 4; k += 4) m = Math.max(m, Math.abs(d[k] - d[k + 4])); return m }, 'data:image/png;base64,' + (await q.screenshot({ clip })).toString('base64'))
          if (edge > 6) leaks.push(`${from} to ${to}, ${bar} bar at ${t} ms: ${edge}`) } }
      await c.close() }))
    ok('small (outer): changing or closing a page never flashes text through the bars, even without their blur', !leaks.length, leaks.slice(0, 4).join('; '))
    const glass = await p.evaluate(() => { const c = document.getElementById('card'); return [getComputedStyle(c, '::before').backdropFilter, getComputedStyle(c, '::after').backdropFilter, getComputedStyle(c).backdropFilter] })
    ok('small (outer): both bars blur what is under them, and the page itself has no glass', glass.join() === 'blur(14px),blur(14px),none', glass.join(', '))
    // the home bar's space is part of the bottom margin, not added to it (his note of 11:51 UTC). 27 px is what his inner display reports
    const cdp = await c2.newCDPSession(p), edge = []; await p.setViewportSize({ width: 528, height: 782 })
    for (const bottom of [0, 27, 34]) for (const v of ['/', '/projects/']) { await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom } }); await load(v)
      edge.push(await p.evaluate(() => { const at = (q) => { const r = document.createRange(); r.selectNodeContents(document.querySelector(q)); return r.getBoundingClientRect() }; return [at('.name').top, innerHeight - at('.menu a').bottom].map(Math.round) })) }
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: {} })
    ok('small (528x782): the top and bottom margins are even, with or without a home bar', edge.every(([t, b]) => Math.abs(t - b) <= 10 && b >= 16), edge.map(e => e.join('/')).join(', '))
    // opening from home: by the time the text has faded in, the art is out of its place (his screenshot of 11:48 UTC shows them overlapping)
    await p.emulateMedia({ colorScheme: 'dark' }); const near = []
    for (const [w, h] of [[382, 580], [604, 700]]) { await p.setViewportSize({ width: w, height: h }); await load('/'); await p.evaluate(() => document.querySelector('.menu a[data-go=projects]').click())
      for (let t = 0; t < 430; t += 10) await p.clock.runFor(10)
      near.push(await p.evaluate(() => Math.round(document.querySelector('#h-projects').getBoundingClientRect().top - artY() - theArt.R * 1.08))) }
    ok('small: opening a page moves the art off the text before the text has faded in', Math.min(...near) > -25, `gap to the title ${near.join(' and ')} px after 0.43 s`); await c2.close()
  },

  async placement(b, base) {
    // opening a card moves the art into the free space beside it, with or without reduced motion; closing brings it back
    for (const rm of ['no-preference', 'reduce']) {
      const { ctx, page } = await open(b, base + '/', { reducedMotion: rm })
      await page.clock.runFor(500); const home = centroidX(await sample(page))
      await page.click('.menu a[data-go=research]'); await page.clock.runFor(3000); await page.waitForTimeout(700)
      const card = await page.$eval('#card', e => e.getBoundingClientRect().left / innerWidth), open_ = centroidX(await sample(page))
      await page.keyboard.press('Escape'); await page.clock.runFor(3000); await page.waitForTimeout(700); const back = centroidX(await sample(page))
      const name = rm === 'reduce' ? 'reduced motion' : 'motion'
      ok(`placement (${name}): the art moves beside the open card and returns to centre when it closes`, Math.abs(home - 0.5) < 0.08 && open_ < card - 0.1 && Math.abs(back - 0.5) < 0.08, `art centre at ${home.toFixed(2)} → ${open_.toFixed(2)} (card starts at ${card.toFixed(2)}) → ${back.toFixed(2)} of the width`)
      await ctx.close()
    }
  },

  async alive(b, base) {
    // a page kept from before an update may ask for a script that is gone; then the plain /lineart.js steps in, and only then
    for (const gone of [false, true]) {
      const ctx = await b.newContext({ viewport: { width: 390, height: 664 }, colorScheme: 'dark' }), page = await ctx.newPage(), asked = [], errors = []
      page.on('request', r => /\/lineart[^/]*\.js$/.test(r.url()) && asked.push(new URL(r.url()).pathname)); page.on('pageerror', e => errors.push(e.message))
      if (gone) await page.route(/\/lineart\.\w+\.js$/, r => r.fulfill({ status: 404, contentType: 'text/html', body: 'gone' }))
      await page.clock.install({ time: new Date('2027-01-01T12:00:00-08:00') }); await page.goto(base + '/'); await page.clock.runFor(1000)
      const s0 = await sample(page); await page.clock.runFor(1000); const moved = diff(s0, await sample(page)), plain = asked.filter(u => u === '/lineart.js').length
      ok(gone ? 'alive: if its own script is gone, the page runs the plain lineart.js' : 'alive: a normal page never loads the plain lineart.js', moved > 0.1 && s0.lit > 0.01 && !errors.length && plain === (gone ? 1 : 0), `asked for ${[...new Set(asked)].join(' ')}, change ${moved.toFixed(2)}${errors.length ? ', ' + errors[0] : ''}`)
      await ctx.close()
    }
    const { ctx, page } = await open(b, base + '/')
    // over 3 s: some shapes drift slowly, so a 1 s window can see almost no change. A frozen canvas changes by exactly 0.
    // it starts breathing right after the page loads: at 2.5 s the shape's outline has grown. It used to sit still for over 3 s
    const reach = () => page.evaluate(() => { const cv = document.getElementById('art'), W = cv.width, d = window.artPixels(); let r = 0
      for (let y = 0; y < cv.height; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 1] - d[1] > 24) r = Math.max(r, Math.hypot(x - W / 2, y - cv.height / 2)); return r })
    await page.clock.runFor(100); const r0 = await reach(); await page.clock.runFor(2400); const r1 = await reach()
    ok('art: it starts breathing within 2.5 s of loading', r1 / r0 > 1.01, `outline ${r0.toFixed(0)} px, then ${r1.toFixed(0)} px`)
    const a = await sample(page); await page.clock.runFor(3000); const c = await sample(page)
    ok('art: the canvas is drawn (lines on dark, not blank, not flooded)', a.lit > 0.01 && a.lit < 0.5, `lit ${(a.lit * 100).toFixed(1)}%`)
    ok('art: the lines keep moving', diff(a, c) > 0.1, `mean change ${diff(a, c).toFixed(2)} grey levels over 3 s`)
    await ctx.close()
  },

  async timing(b, base) {
    // a new shape every 9 s of art time, and the change never snaps
    const { ctx, page } = await open(b, base + '/')
    const r0 = await RULE(page)
    await page.clock.runFor(8500); const r1 = await RULE(page)
    ok('timing: the first shape holds for its 9 s', r0 === r1, r0.slice(-20) + ' / ' + r1.slice(-20))
    const sm = await steps(page, 90)
    const r2 = await RULE(page)
    ok('timing: a new shape starts at about 9 s', r2 !== r1, r2.slice(0, 60))
    ok('timing: the change is smooth, no sudden jumps (largest step < 2x its neighbours)', sm.spike < 2, `worst step ${sm.worst.toFixed(2)} grey levels, ${sm.spike.toFixed(2)}x its neighbours, ${(8.5 + 0.05 * (sm.at + 1)).toFixed(2)} s`)
    await page.screenshot({ path: path.join(OUT, 'desktop-mid-change.png') })
    await ctx.close()
  },

  async drawing(b, base) {
    const { ctx, page } = await open(b, base + '/')
    await page.clock.runFor(500)
    await drag(page, circle(640, 420, 150)); const r0 = await RULE(page)
    await page.clock.runFor(2500); const r1 = await RULE(page)
    ok('drawing: nothing changes for 3 s after the stroke', r1 === r0 && !/your drawing/.test(r1), r1.slice(0, 50))
    await page.clock.runFor(800); const r2 = await RULE(page)
    ok('drawing: at 3 s the drawing becomes the next shape', /^your drawing \(1 stroke\)/.test(r2), r2.slice(0, 60))
    await page.clock.runFor(3000); await page.screenshot({ path: path.join(OUT, 'desktop-drawing-circle.png') })

    // each new stroke restarts the wait, and all strokes are used (a smiley: two eyes and a mouth)
    await drag(page, circle(580, 360, 14, 10)); await page.clock.runFor(2000)
    await drag(page, circle(700, 360, 14, 10)); await page.clock.runFor(2000)
    const mid = await RULE(page)
    const rA = r2
    await drag(page, Array.from({ length: 13 }, (_, i) => [560 + 160 * i / 12, 450 + 60 * Math.sin(Math.PI * i / 12)])); await page.clock.runFor(2500)
    const r3 = await RULE(page)
    ok('drawing: every new stroke restarts the 3 s wait', mid === rA && r3 === rA, (mid + ' | ' + r3).slice(0, 90))
    await page.clock.runFor(800); const r4 = await RULE(page)
    ok('drawing: all strokes drawn before the change are used together', /^your drawing \(3 strokes\)/.test(r4), r4.slice(0, 60))
    await page.clock.runFor(4000); await page.screenshot({ path: path.join(OUT, 'desktop-drawing-smiley.png') })
    // leaving a drawing: the hidden pen-up links stay hidden and brightness fades, no pop (his ask, 03:00 and 03:21 UTC)
    await page.clock.runFor(4000); const ex = await steps(page, 60); const r6 = await RULE(page)
    ok('drawing: leaving the drawing at 9 s is smooth, no pop in brightness', !/your drawing/.test(r6) && ex.spike < 2, `${ex.spike.toFixed(2)}x its neighbours · now ${r6.slice(0, 30)}`)

    // a drag that starts on the open card or a link is not a drawing
    await page.click('.menu a[data-go=publications]'); await page.waitForTimeout(700)
    const before = await RULE(page)
    await drag(page, [[900, 300], [1000, 400], [900, 500]]); await page.clock.runFor(3500)
    const r5 = await RULE(page)
    ok('drawing: dragging on the card does not draw', !/^your drawing/.test(r5), r5.slice(0, 50))
    await ctx.close()
  },

  async touch(b, base) {
    const { ctx, page } = await open(b, base + '/', { ...devices['iPhone 13'], deviceScaleFactor: 1 })
    const cdp = await ctx.newCDPSession(page), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
    const { width: W, height: H } = page.viewportSize()
    // where the art's light is centred, in page pixels
    const centre = async () => { const a = await sample(page); let w = 0, x = 0, y = 0; a.L.forEach((v, i) => { const e = Math.abs(v - a.bg); if (e > 24) { w += e; x += e * (i % 160); y += e * (i / 160 | 0) } }); return [x / w / 160 * W, y / w / 100 * H].map(Math.round) }
    await page.clock.runFor(1500); const home = await centre()
    await page.evaluate(() => addEventListener('touchstart', e => { window.held = e.defaultPrevented }))
    // the finger lands on the art and slides down and to the left, further than the box the art leans within
    await touch('touchStart', 195, 400); for (let i = 1; i <= 20; i++) { await touch('touchMove', 195 - 5 * i, 400 + 11 * i); await page.clock.runFor(30) }
    await page.clock.runFor(3000); const held = await centre()
    ok('touch: the art follows a finger and stays with it while it is down', home[0] - held[0] > 50 && held[1] - home[1] > 70, `centre ${home} -> ${held}, finger at 95,620`)
    await page.screenshot({ path: path.join(OUT, 'phone-finger-down.png') })
    ok("touch: holding a finger on the art can't start a text selection", await page.evaluate(() => window.held === true && getComputedStyle(document.getElementById('art')).userSelect === 'none'))
    await touch('touchEnd'); await page.clock.runFor(9000); const back = await centre()
    ok('touch: the art drifts home when the finger lifts', Math.hypot(back[0] - home[0], back[1] - home[1]) < 20, `centre ${back}, was ${home}`)
    // only the mouse draws: Jonathan turned drawing off for touch ("It's a bit weird", 2027-01-01 05:00 UTC)
    // a pinch on the home art gives way to blocking iOS's magnifier; the sides stay free for the browser's back swipe
    await pinch(page, cdp, 195, 320); const z1 = await page.evaluate(() => visualViewport.scale)
    await touch('touchStart', 8, 320); const side = await page.evaluate(() => window.held); await touch('touchEnd')
    ok('touch: a pinch on the home art does not zoom, and the sides are left to the back swipe', z1 === 1 && side === false, `scale ${z1}, blocked at the side: ${side}`)
    const seen = new Set(), pts = circle(195, 400, 90, 20)
    await touch('touchStart', ...pts[0]); for (const q of pts.slice(1)) { await touch('touchMove', ...q); await page.clock.runFor(30) } await touch('touchEnd')
    for (let i = 0; i < 24; i++) { await page.clock.runFor(500); seen.add(await RULE(page)) }
    ok('touch: a finger drag on a phone does not draw', ![...seen].some(r => /^your drawing/.test(r)), `${seen.size} shapes in the 12 s after it`)
    ok('touch: a finger drag does not scroll the page', await page.evaluate(() => scrollY) === 0)
    await page.screenshot({ path: path.join(OUT, 'phone-after-touch.png') })
    await ctx.close()
    // a pinch that starts on the intro text zooms, even when its second finger lands on the art
    const p4 = await open(b, base + '/', { ...devices['iPhone 13'], deviceScaleFactor: 1 }), c4 = await p4.ctx.newCDPSession(p4.page); await p4.page.clock.runFor(1500)
    const at = await p4.page.evaluate(() => { const r = document.querySelector('.tl p').getBoundingClientRect(); return [r.top + r.height / 2, document.elementFromPoint(140, r.bottom + 60).id] })
    await pinch(p4.page, c4, 120, at[0], at[0] + 80); const z4 = await p4.page.evaluate(() => visualViewport.scale)
    ok('touch: a pinch from the intro text onto the art zooms', at[1] === 'art' && z4 > 1.3, `scale ${z4.toFixed(2)}`)
    await p4.ctx.close()
    // with a page open, a finger that starts on the small art still scrolls the text
    const p2 = await open(b, base + '/publications/', { ...devices['iPhone 13'], deviceScaleFactor: 1 }), c2 = await p2.ctx.newCDPSession(p2.page)
    await p2.page.clock.runFor(1500)
    const pick = await p2.page.evaluate(() => [document.elementFromPoint(265, 150), document.querySelector('[data-pane=publications] h3')].map(e => getComputedStyle(e).userSelect))
    ok('touch: with a page open, the art selects nothing and paper titles stay selectable', pick[0] === 'none' && pick[1] === 'text', pick.join(', '))
    for (let i = 0; i <= 12; i++) { await c2.send('Input.dispatchTouchEvent', { type: i ? 'touchMove' : 'touchStart', touchPoints: [{ x: 265, y: 150 - 10 * i }] }); await p2.page.waitForTimeout(16) }
    await c2.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p2.page.waitForTimeout(300)
    const top = await p2.page.$eval('.card-scroll', e => e.scrollTop)
    ok('touch: with a page open, a finger on the art still scrolls the page', top > 60, `scrolled ${Math.round(top)} px`)
    await pinch(p2.page, c2, 195, 400); const z2 = await p2.page.evaluate(() => visualViewport.scale)
    ok('touch: with a page open, a pinch zooms', z2 > 1.5, `scale ${z2.toFixed(1)}`)
    await p2.ctx.close()
    // text open beside the art: the finger steers, but its touch isn't blocked, so iOS lets a second finger scroll the text
    const p3 = await open(b, base + '/publications/', { ...devices['iPhone 13'], viewport: { width: 864, height: 583 }, deviceScaleFactor: 1 }), c3 = await p3.ctx.newCDPSession(p3.page)
    await p3.page.clock.runFor(1500); const x0 = centroidX(await sample(p3.page))
    await p3.page.evaluate(() => addEventListener('touchstart', e => { window.held = [e.target.id, e.defaultPrevented] }))
    await c3.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 60, y: 290 }] }); await p3.page.clock.runFor(3000)
    const x1 = centroidX(await sample(p3.page)), got = await p3.page.evaluate(() => window.held)
    ok('touch: beside an open page the art follows a finger without blocking the touch', got[0] === 'art' && got[1] === false && x1 < x0 - 0.03, `blocked: ${got[1]}, centre ${Math.round(x0 * 864)} -> ${Math.round(x1 * 864)}, finger at 60`)
    await p3.ctx.close()
  },

  async reducedMotion(b, base) {
    const { ctx, page } = await open(b, base + '/', { reducedMotion: 'reduce' })
    await page.clock.runFor(500); const a = await sample(page); await page.clock.runFor(2000); const c = await sample(page)
    ok('reduced motion: the art is drawn and holds still', a.lit > 0.01 && diff(a, c) < 0.05, `lit ${(a.lit * 100).toFixed(1)}%, change ${diff(a, c).toFixed(3)}`)
    // drawing still works: the shape is replaced in one step 3 s after the last stroke, then holds
    await drag(page, circle(640, 420, 150)); await page.clock.runFor(2500); const r1 = await RULE(page), d1 = await sample(page)
    await page.clock.runFor(800); const r2 = await RULE(page), d2 = await sample(page); await page.clock.runFor(2000); const d3 = await sample(page)
    ok('reduced motion: a drawing replaces the shape in one step at 3 s, then holds', !/^your drawing/.test(r1) && /^your drawing \(1 stroke\)/.test(r2) && diff(c, d1) < 0.05 && diff(d1, d2) > 0.3 && diff(d2, d3) < 0.05, `${r2.slice(0, 40)} · changes ${diff(c, d1).toFixed(2)} / ${diff(d1, d2).toFixed(2)} / ${diff(d2, d3).toFixed(2)}`)
    await page.screenshot({ path: path.join(OUT, 'reduced-motion-drawing.png') })
    await ctx.close()
  },

  async reacts(b, base) {
    // the art notices the visitor: clicks, page changes, links, scrolling, and being left alone
    const all = [] // script errors from every page below
    const start = async (opt = {}, url = '/') => { const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark', ...opt }), page = await ctx.newPage(); page.on('pageerror', e => all.push(e.message))
      await page.addInitScript(() => { let L; Object.defineProperty(window, 'LineArt', { get: () => L, set: C => { L = class extends C { constructor(p) { super(p); window.theArt = this } } } }) })
      const t0 = new Date('2027-01-01T12:00:00-08:00'); await page.clock.install({ time: t0 }); await page.clock.pauseAt(t0); await page.goto(base + url); await page.clock.runFor(4000); return { ctx, page } }
    const speed = p => p.evaluate(() => { const a = window.theArt; let s = 0, n = 0; for (const v of a.vel) for (let i = 0; i < v.length; i += 2) { s += Math.hypot(v[i], v[i + 1]); n++ } return s / n * a.R })
    // how far the art's outline gets in the direction of (x, y), from its centre, and how close its lines come to that point, in px
    const toward = (p, x, y) => p.evaluate(([x, y]) => { const a = window.theArt, c = Math.cos(a.ang), s = Math.sin(a.ang), d = Math.hypot(x - a.CX, y - a.CY); let far = 0, near = 1e9
      for (const l of a.cur) for (let i = 0; i < l.length; i += 2) { const u = (l[i] * c - l[i + 1] * s) * a.R, v = (l[i] * s + l[i + 1] * c) * a.R; far = Math.max(far, (u * (x - a.CX) + v * (y - a.CY)) / d); near = Math.min(near, Math.hypot(a.CX + u - x, a.CY + v - y)) } return { far, near } }, [x, y])
    const mid = async (p, sel) => { const r = await p.locator(sel).first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2] }
    const peak = async p => { let m = 0; for (let i = 0; i < 12; i++) { await p.clock.runFor(50); m = Math.max(m, await speed(p)) } return m }
    const reach = p => p.evaluate(() => Math.hypot(theArt.gx || 0, theArt.gy || 0))

    let { ctx, page } = await start()
    // mean speed away from the click, which lands off-centre, inside the art
    const outward = () => page.evaluate(() => { const a = theArt, c = Math.cos(a.ang), s = Math.sin(a.ang); let sum = 0, n = 0
      a.cur.forEach((l, j) => { for (let i = 0; i < l.length; i += 2) { const x = a.CX + (l[i] * c - l[i + 1] * s) * a.R - 640, y = a.CY + (l[i] * s + l[i + 1] * c) * a.R - 400, v = a.vel[j]; sum += ((v[i] * c - v[i + 1] * s) * x + (v[i] * s + v[i + 1] * c) * y) * a.R / (Math.hypot(x, y) || 1); n++ } }); return sum / n })
    await page.mouse.move(640, 400); await page.clock.runFor(3000); const calm = await speed(page); await page.mouse.down(); await page.mouse.up(); let hit = 0, away = 0; for (let i = 0; i < 12; i++) { await page.clock.runFor(50); hit = Math.max(hit, await speed(page)); away += await outward() }
    ok('reacts: the push runs outward from the click', away > 0, `mean ${(away / 12).toFixed(1)} px/s away from it`)
    ok('reacts: a click sends a push through the lines', hit > 20 && hit > 3 * calm, `${calm.toFixed(1)} -> ${hit.toFixed(1)} px/s`)
    await page.mouse.move(5, 400); await page.clock.runFor(4000)
    const link = await mid(page, '.menu a[href="/projects/"]'), t0 = await toward(page, ...link); await page.mouse.move(...link); await page.clock.runFor(2500); const t1 = await toward(page, ...link)
    ok('reacts: it reaches toward a link the mouse rests on, without touching it', t1.far - t0.far > 35 && t1.near > 20, `${Math.round(t0.far)} -> ${Math.round(t1.far)} px, ${Math.round(t1.near)} px away from it`)
    await page.evaluate(() => { theArt.sightsWere = theArt.props.sights; theArt.props.sights = null }); await page.clock.runFor(5500)
    const lost = await page.evaluate(() => Math.hypot(theArt.gx, theArt.gy)); ok('reacts: it loses interest after a few seconds', lost < 0.05, `reach ${lost.toFixed(3)}`)
    await page.evaluate(() => { theArt.props.sights = theArt.sightsWere }); let glance = 0; for (let i = 0; i < 80; i++) { await page.clock.runFor(250); glance = Math.max(glance, await page.evaluate(() => Math.hypot(theArt.gx, theArt.gy))) }
    ok('reacts: left alone, it glances at something on the page within 20 s', glance > 0.15, `reach ${glance.toFixed(2)}`); await ctx.close()

    ;({ ctx, page } = await start())
    const r0 = await RULE(page); await page.mouse.click(...await mid(page, '.menu a[href="/research/"]')); await page.clock.runFor(100); const r1 = await RULE(page)
    // the link is at the top right, so the right half of the art should start changing well before the left half
    const [dl, dr] = await page.evaluate(() => { const a = theArt, c = Math.cos(a.ang), s = Math.sin(a.ang), sum = [0, 0], n = [0, 0]; a.cur.forEach((l, j) => { for (let i = 0; i < a.M; i++) { const h = +(l[2 * i] * c - l[2 * i + 1] * s > 0); sum[h] += a.delay[j * a.M + i]; n[h]++ } }); return [sum[0] / n[0], sum[1] / n[1]] })
    ok('reacts: the next shape ripples in from the side that was clicked', dl - dr > 0.2, `right half after ${dr.toFixed(2)} s, left after ${dl.toFixed(2)} s`)
    await page.mouse.click(...await mid(page, '.menu a[href="/publications/"]')); await page.clock.runFor(100); const r2 = await RULE(page)
    ok('reacts: another page brings the next shape at once, and a change under way finishes first', r1 !== r0 && r2 === r1, `${r1 !== r0}, ${r2 === r1}`)
    await page.clock.runFor(3000); const a0 = await page.evaluate(() => theArt.ang - 0); await page.evaluate(() => { document.querySelector('.card-scroll').scrollTop = 300 }); await page.waitForTimeout(150); await page.clock.runFor(600)
    const a1 = await page.evaluate(() => theArt.ang - 0); ok('reacts: scrolling the text rolls it', a0 - a1 > 0.1, `${(a1 - a0).toFixed(2)} rad`); await ctx.close()

    ;({ ctx, page } = await start())
    await drag(page, circle(640, 420, 120)); await page.clock.runFor(500); const pushed = await page.evaluate(() => (theArt.nudges || []).length)
    await page.mouse.click(...await mid(page, '.menu a[href="/research/"]')); await page.clock.runFor(1500); const early = await RULE(page); await page.clock.runFor(1500); const late = await RULE(page)
    ok('reacts: a drag is not a click, and a drawing keeps its 3 s when a page opens', pushed === 0 && !/^your drawing/.test(early) && /^your drawing/.test(late), late.slice(0, 30)); await ctx.close()

    // changing page from scrolled text, and closing it, must not count as scrolling
    ;({ ctx, page } = await start({}, '/publications/')); const turned = []
    for (const to of ['.menu a[href="/research/"]', '#close']) { await page.evaluate(() => { document.querySelector('.card-scroll').scrollTop = 300 }); await page.waitForTimeout(150); await page.clock.runFor(4000); const q0 = await page.evaluate(() => theArt.ang)
      await page.evaluate(s => document.querySelector(s).click(), to); await page.waitForTimeout(150); await page.clock.runFor(1500); turned.push(Math.abs(await page.evaluate(() => theArt.ang) - q0)) }
    ok('reacts: changing or closing a scrolled page does not roll it', Math.max(...turned) < 0.15, turned.map(v => v.toFixed(3)).join(', ') + ' rad'); await ctx.close()

    // opened from script, so there is no mouse or focus to look at, only the page's text
    ;({ ctx, page } = await start()); await page.evaluate(() => document.querySelector('.menu a[href="/research/"]').click()); await page.clock.runFor(1000); const p0 = await reach(page); await page.clock.runFor(1300); const p1 = await page.evaluate(() => theArt.gx)
    ok('reacts: it peeks at the page that opened', p0 < 0.05 && p1 > 0.08, `reach ${p0.toFixed(2)} -> ${p1.toFixed(2)} to the right`); await ctx.close()
    ;({ ctx, page } = await start()); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.clock.runFor(1200); const f1 = await reach(page)
    ok('reacts: it notices a link reached with the keyboard', f1 > 0.1, `reach ${f1.toFixed(2)}`)
    await page.mouse.move(640, 400); await page.mouse.down(); await page.clock.runFor(650); await page.mouse.up(); ok('reacts: a long hold is not a click', !(await page.evaluate(() => (theArt.nudges || []).length))); await ctx.close()

    ;({ ctx, page } = await start({ ...devices['iPhone 13'] }))
    const c0 = await speed(page); await page.touchscreen.tap(195, 330); const c1 = await peak(page); ok('reacts: a tap on a phone sends a push too', c1 > 2.5 * c0, `${c0.toFixed(1)} -> ${c1.toFixed(1)} px/s`); await ctx.close()

    ;({ ctx, page } = await start({ reducedMotion: 'reduce' }))
    const s0 = await RULE(page); await page.mouse.click(640, 400); await page.mouse.click(...await mid(page, '.menu a[href="/research/"]')); await page.clock.runFor(800); const b0 = await sample(page); await page.clock.runFor(1500)
    ok('reacts: nothing reacts with reduced motion', await RULE(page) === s0 && diff(b0, await sample(page)) < 0.05 && !(await page.evaluate(() => theArt.nudges))); await ctx.close()
    ok('reacts: no script errors', !all.length, all.join('; '))
  },

  async reach(b, base) {
    // the reach stays out of all text and off the card: toward every link and the clock, and through three quick taps, for six shapes, at the sizes that are
    // tightest (the inner and outer display of his phone, and a project open on desktop). Stepped directly, because it is a minute of art each
    await Promise.all([['inner display', 864, 583, '/'], ['outer display', 382, 580, '/'], ['desktop, project open', 1280, 800, '/projects/endeavor/'], ['outer display, page open', 382, 580, '/research/']].map(async ([label, w, h, url]) => {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' }), page = await ctx.newPage()
      await page.addInitScript(() => { let L; Object.defineProperty(window, 'LineArt', { get: () => L, set: C => { L = class extends C { constructor(p) { super(p); window.theArt = this } } } }) })
      const t0 = new Date('2027-01-01T12:00:00-08:00'); await page.clock.install({ time: t0 }); await page.clock.pauseAt(t0); await page.goto(base + url); await page.clock.runFor(1500); await page.waitForTimeout(300)
      const [deep, where, far] = await page.evaluate(() => { const a = theArt, seen = e => e.checkVisibility({ visibilityProperty: true }), now = Date.now; let deep = -1e9, where = '', far = 0; a.props.sights = null; a.awayT = 0
        const pane = document.querySelector('.card-scroll > section:not([hidden])'), card = document.getElementById('card'), stacked = getComputedStyle(document.getElementById('stage')).getPropertyValue('--layout').trim() === 'stacked'
        const o = a.cv.getBoundingClientRect(), rel = e => { const q = e.getBoundingClientRect(); return [q.left - o.left, q.top - o.top, q.right - o.left, q.bottom - o.top] }
        const open = document.body.dataset.view !== 'home', text = [...document.querySelectorAll('.corner a, .corner p, .clock'), ...(open ? [stacked ? pane : card] : [])].filter(seen).map(rel)
        const goals = [...document.querySelectorAll('.corner a, .clock'), ...(open ? [...pane.querySelectorAll('a')].slice(0, 3) : [])].filter(seen).map(e => [e.textContent, rel(e)])
        for (const k of [12, 26, 9, 34, 3, 17]) { Date.now = () => k * 7919; a.newKey(); a.looks = []; for (let i = 0; i < 60; i++) { a.t += 1 / 30; a.step(1 / 30) }
          const run = (n, name) => { for (let i = 0; i < n; i++) { a.t += 1 / 30; a.keyT = Math.max(a.keyT, a.t - 5); a.step(1 / 30); if (i % 10 < 9) continue; far = Math.max(far, Math.hypot(a.gx, a.gy)); const c = Math.cos(a.ang) * a.R, s = Math.sin(a.ang) * a.R
            for (const l of a.cur) for (let q = 0; q < l.length; q += 2) { const x = a.CX + l[q] * c - l[q + 1] * s, y = a.CY + l[q] * s + l[q + 1] * c
              for (const t of text) { const d = Math.min(x - t[0], t[2] - x, y - t[1], t[3] - y); if (d > deep) { deep = d; where = name } } } } }
          for (const [name, g] of goals) { a.looks = []; a.look((g[0] + g[2]) / 2, (g[1] + g[3]) / 2, 3.5); run(50, name) }
          a.looks = []; run(60, 'letting go'); for (let n = 0; n < 3; n++) { a.nudge(a.CX, a.CY); run(6, 'taps') } run(40, 'three quick taps') }
        Date.now = now; return [deep, where, far] })
      ok(`reacts: reaching and quick taps keep it clear of the text and the page (${label})`, deep < 0, `closest ${(-deep).toFixed(1)} px, during "${where}"; longest reach ${far.toFixed(2)} radii`); await ctx.close()
    }))
  },

  async renderer(b, base) {
    // one draw call for the whole art with WebGL 2; the 2D fallback must give the same picture, in both looks and all three
    // colour channels, with the art turned (phone at 3x, dense shape). Reduced motion draws single frames, so both runs match exactly
    const shot = async (gl, look, broken) => {
      const ctx = await b.newContext({ gl, ...devices['iPhone 13'], colorScheme: look, reducedMotion: 'reduce' }), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message))
      await page.addInitScript(() => { Date.now = () => 12 * 7919; let L; Object.defineProperty(window, 'LineArt', { get: () => L, set: C => { L = class extends C { constructor(p) { super(p); window.theArt = this } } } })
        window.draws = 0; const P = WebGL2RenderingContext.prototype, d = P.drawArraysInstanced; P.drawArraysInstanced = function (...a) { window.draws++; window.pieces = a[3]; return d.apply(this, a) } })
      if (broken) await page.route(/\/lineart(\.\w+)?\.js$/, async r => { const t = await (await r.fetch()).text(); await r.fulfill({ contentType: 'text/javascript', body: t.replace('o = vec4(rgb * a, a)', 'o = oops') }) })
      await page.goto(base + '/')
      const r = await page.evaluate(() => { theArt.ang = 0.6; theArt.step(0, true); theArt.draw()
        // as base64, because a list of ten million numbers takes half a minute to send
        const d = window.artPixels(); let t = ''; for (let i = 0; i < d.length; i += 30000) t += String.fromCharCode(...d.subarray(i, i + 30000)); return { d: btoa(t), draws: window.draws, pieces: window.pieces } }); await ctx.close(); return { ...r, d: Buffer.from(r.d, 'base64'), errors }
    }
    for (const look of ['dark', 'light']) {
      const [gl, flat] = await Promise.all([shot(true, look), shot(false, look)]), sum = [0, 0]; let lit = 0, diff = 0
      for (let i = 0; i < gl.d.length; i++) { if (i % 4 === 3) continue; const bg = flat.d[i % 4], a = Math.abs(gl.d[i] - bg), c = Math.abs(flat.d[i] - bg); sum[0] += a; sum[1] += c; if (a > 4 || c > 4) { lit++; diff += Math.abs(gl.d[i] - flat.d[i]) } }
      ok(`renderer (${look}): the art is drawn by the graphics chip, every line in one call`, gl.draws > 0 && gl.pieces > 6000 && !gl.errors.length, `${gl.pieces} curve pieces per call ${gl.errors.join(' | ')}`)
      ok(`renderer (${look}): without WebGL, the 2D fallback draws the same picture`, flat.draws === 0 && lit > 1000 && diff / lit < 10 && Math.abs(sum[0] / sum[1] - 1) < 0.03 && !flat.errors.length, `mean difference ${(diff / lit).toFixed(1)} of 255, strength ratio ${(sum[0] / sum[1]).toFixed(3)} ${flat.errors.join(' | ')}`)
    }
    for (const [label, r] of [['a chip that is only emulated', await shot('emulated', 'dark')], ['shaders that fail to build', await shot(true, 'dark', true)]])
      ok(`renderer: ${label} means the 2D fallback`, r.draws === 0 && r.d.some((v, i) => i % 4 === 1 && v > 100) && !r.errors.length, `${r.draws} WebGL draws ${r.errors.join(' | ')}`)
    // the phone may take the graphics context away in the background; the art must come back
    const { ctx, page } = await open(b, base + '/', { gl: true }); await page.clock.runFor(300)
    await page.evaluate(() => { window.lose = document.getElementById('art').getContext('webgl2').getExtension('WEBGL_lose_context'); window.lose.loseContext() }); await page.waitForTimeout(200); await page.clock.runFor(300)
    await page.evaluate(() => window.lose.restoreContext()); await page.waitForTimeout(300); await page.clock.runFor(500); const a = await sample(page)
    ok('renderer: the art comes back after the graphics context is lost', a.lit > 0.01 && a.lit < 0.5, `lit ${(a.lit * 100).toFixed(1)}%`); await ctx.close()
  },

  async fold(b, base) {
    // folding or unfolding a phone switches between 80 and 36 lines with no reload, and without a flash or a dip
    const size = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 664 } }, want = { desktop: '80 x 360', phone: '36 x 180' }
    for (const look of ['dark', 'light']) for (const [from, to] of [['desktop', 'phone'], ['phone', 'desktop']]) {
      const ctx = await b.newContext({ viewport: size[from], deviceScaleFactor: 1, colorScheme: look }), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message))
      await page.addInitScript(() => { let L; Object.defineProperty(window, 'LineArt', { get: () => L, set: C => { L = class extends C { constructor(p) { super(p); window.theArt = this } } } }) })
      await page.clock.install({ time: 12 * 7919 }); await page.goto(base + '/'); await page.clock.runFor(4000)
      const counts = () => page.evaluate(() => `${theArt.cur.length} x ${theArt.cur[0].length / 2}`), start = await counts()
      // the same canvas just before and just after the switch: total light, as distance from the background
      const [d0, d1] = await page.evaluate(([l, p]) => { const light = () => { const d = window.artPixels(); let s = 0; for (let i = 0; i < d.length; i++) s += Math.abs(d[i] - d[i % 4]); return s }
        theArt.draw(); const a = light(); theArt.density(l, p); theArt.draw(); return [a, light()] }, want[to].split(' x ').map(Number))
      await page.evaluate(([l, p]) => theArt.density(l, p), want[from].split(' x ').map(Number))
      await page.setViewportSize(size[to]); await page.waitForTimeout(200); await page.clock.runFor(3000); const end = await counts(), a = await sample(page)
      ok(`fold (${look}): ${from} to ${to} changes the number of lines without a reload`, start === want[from] && end === want[to] && a.lit > 0.01 && !errors.length, `${start} -> ${end} ${errors.join(' | ')}`)
      ok(`fold (${look}): ${from} to ${to} keeps the total light steady at the switch`, Math.abs(d1 / d0 - 1) < 0.15, `after/before ${(d1 / d0).toFixed(2)}`)
      // switch back with still shapes: how far the lines are from where they will settle, in units of the art's radius.
      // Ring shapes are left out, because their turn depends on the number of lines and they move a little (0.19) even when right
      const far = await page.evaluate(([l, p, l0, p0]) => [12, 26, 9, 34, 1, 2, 3, 4, 5, 6].map(s => { Date.now = () => s * 7919
        theArt.density(l0, p0); theArt.key = theArt.prevKey = theArt.makeKey(); if (theArt.key.law === 'ring') return -1
        theArt.step(0, true); theArt.density(l, p); const was = theArt.cur.map(c => c.slice()); theArt.step(0, true)
        return Math.max(...theArt.cur.map((c, j) => { let m = 0; for (let i = 0; i < c.length; i += 2) m = Math.max(m, Math.hypot(c[i] - was[j][i], c[i + 1] - was[j][i + 1])); return m })) }).filter(v => v >= 0), [...want[from].split(' x '), ...want[to].split(' x ')].map(Number))
      ok(`fold (${look}): ${to} to ${from} keeps the shape's outline`, far.length >= 3 && Math.max(...far) < 0.15, `farthest point moves ${Math.max(...far).toFixed(2)} of the radius, ${far.length} shapes`); await ctx.close()
    }
  },

  async airy(b, base) {
    // "fine and airy, never a solid mass": four shapes that used to fill in to a solid core, by seed, in both looks.
    // For each, the mean of the fullest 2% of 5 px patches, as a share of full contrast (1 = solid white, or solid ink in light).
    // Each limit sits between the halfway version he asked for and the old art, whose worst shape scored 0.96 in dark and 0.62 (desktop) or 0.77 (phone) in light
    const fullest = p => p.evaluate(() => {
      const cv = document.getElementById('art'), W = cv.width, d = window.artPixels(), n = Math.round(5 * W / innerWidth), v = []
      for (let y = 0; y + n <= cv.height; y += n) for (let x = 0; x + n <= W; x += n) { let m = 0
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = ((y + j) * W + x + i) * 4; m += Math.max(Math.abs(d[q] - d[0]), Math.abs(d[q+1] - d[1]), Math.abs(d[q+2] - d[2])) }
        m /= n * n * 255; if (m > 0.02) v.push(m) }
      v.sort((a, b) => b - a); const top = v.slice(0, Math.ceil(v.length * 0.02)); return top.length ? top.reduce((a, c) => a + c) / top.length : 0 })
    for (const [look, limits] of [['dark', [0.86, 0.86]], ['light', [0.59, 0.65]]]) for (const [label, opt, limit = limits[+(label !== 'desktop')]] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['phone, card open', devices['iPhone 13']]]) {
      const got = await Promise.all([12, 26, 9, 34].map(async k => {
        const ctx = await b.newContext({ ...opt, colorScheme: look, reducedMotion: 'reduce' }), page = await ctx.newPage()
        await page.addInitScript(t => { Date.now = () => t }, k * 7919); await page.goto(base + (label === 'desktop' ? '/' : '/research/'))
        const top = await fullest(page); if (k === 12 && label === 'desktop') await page.screenshot({ path: path.join(OUT, `airy-${look}.png`) })
        await ctx.close(); return top }))
      ok(`airy (${look}, ${label}): no shape fills in to a solid mass`, Math.max(...got) <= limit && Math.min(...got) > 0.1, `fullest patches ${got.map(v => v.toFixed(2)).join(' ')}, limit ${limit}`)
    }
  },

  async theme(b, base) {
    // light or dark follows the device, also while the page is open; ?theme= overrides it (his choice, 2027-01-01 07:42 UTC)
    const SAT = 20 // at full resolution, grey or black lines on porcelain score under 10; the light look's shapes scored 43 to 81 over 16 seeds
    const look = p => p.evaluate(() => ({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor }))
    const { ctx, page, errors } = await open(b, base + '/', { colorScheme: 'light' })
    await page.clock.runFor(1500); const a = await sample(page), l = await look(page), ac = await colour(page)
    await page.screenshot({ path: path.join(OUT, 'light-home.png') })
    ok('theme: a device set to light gets the light look', l.theme === 'light' && a.bg > 200, `${l.theme}, page ${l.bg}, canvas background ${a.bg.toFixed(0)}`)
    ok('theme: light art is coloured lines on porcelain (not blank, not flooded)', a.lit > 0.01 && a.lit < 0.5 && ac > SAT, `lit ${(a.lit * 100).toFixed(1)}%, line saturation ${ac.toFixed(0)}`)
    await page.emulateMedia({ colorScheme: 'dark' }); await page.clock.runFor(3000); const d = await sample(page), dl = await look(page), dc = await colour(page)
    ok('theme: switching the device to dark while open switches the look, no reload', dl.theme === 'dark' && d.bg < 30 && d.lit > 0.01, `${dl.theme}, canvas background ${d.bg.toFixed(0)}, lit ${(d.lit * 100).toFixed(1)}%, line saturation ${dc.toFixed(0)}`)
    await page.emulateMedia({ colorScheme: 'light' }); await page.clock.runFor(5000); const back = await sample(page), bc = await colour(page)
    ok('theme: and back to light', (await look(page)).theme === 'light' && back.bg > 200 && bc > SAT, `canvas background ${back.bg.toFixed(0)}, line saturation ${bc.toFixed(0)}`)
    await page.click('.menu a[data-go=research]'); await page.clock.runFor(2000); await page.screenshot({ path: path.join(OUT, 'light-research.png') })
    ok('theme: no script errors', errors.length === 0, errors.join(' | ')); await ctx.close()
    const o = await open(b, base + '/?theme=dark', { colorScheme: 'light' }); const ot = await look(o.page)
    ok('theme: ?theme=dark overrides a light device', ot.theme === 'dark', ot.theme); await o.ctx.close()
  },
  async projects(b, base) {
    const slugs = fs.readdirSync('src/content/projects').filter(f => f.endsWith('.md')).map(f => f.replace(/\.md$/, ''))
    const bad = []
    for (const s of ['', ...slugs]) {
      const { ctx, page, errors } = await open(b, `${base}/projects/${s}${s ? '/' : ''}`)
      const h1 = await page.$eval('h1', e => e.textContent.trim()).catch(() => '')
      if (!h1 || errors.length) bad.push(`/projects/${s}: ${h1 ? '' : 'no h1 '}${errors.join('; ')}`)
      await ctx.close()
    }
    ok('projects: every project page loads with a heading and no script errors', !bad.length, bad.join('; ') || `${slugs.length + 1} pages`)

    const { ctx, page, errors } = await open(b, base + '/')
    const at = () => page.evaluate(() => ({ path: location.pathname, pane: [...document.querySelectorAll('[data-pane]')].filter(e => !e.hidden).map(e => e.dataset.pane).join(), w: Math.round(document.getElementById('card').getBoundingClientRect().width), home: document.body.dataset.view === 'home' }))
    const wait = () => page.waitForTimeout(800)
    const len0 = await page.evaluate(() => history.length)
    await page.click('.menu a[data-go=projects]'); await wait(); const list = await at()
    await page.click('.row[href="/projects/endeavor/"]'); await wait(); const entry = await at()
    ok('projects: opening one widens the card and gives it its own address', list.pane === 'projects' && entry.path === '/projects/endeavor/' && entry.pane === 'projects/endeavor' && entry.w > list.w + 100, `${list.w}px -> ${entry.w}px`)
    await page.click('.up:not([hidden])'); await wait(); const up = await at()
    ok('projects: "All projects" goes back to the list, and the card narrows again', up.path === '/projects/' && up.w === list.w, JSON.stringify(up))
    await page.click('.row[href="/projects/ember/"]'); await wait(); await page.click('[data-pane="projects/ember"] a[href="/projects/endeavor/"]'); await wait(); const linked = await at()
    await page.goBack(); await wait(); const back = await at()
    ok('projects: a link from one project to another opens in the card, and Back returns', linked.pane === 'projects/endeavor' && back.pane === 'projects/ember', `${linked.path} then ${back.path}`)
    await page.keyboard.press('Escape'); await wait(); const closed = await at(); await page.goForward(); await wait(); const fwd = await at()
    ok('projects: closing a project returns to the home entry it was opened from', closed.home && closed.path === '/' && fwd.pane === 'projects', `history ${len0} -> ${await page.evaluate(() => history.length)}, Forward shows ${fwd.pane}`)
    // stepping through the card's width change by hand, so the result doesn't depend on the machine's speed
    for (const [name, sel] of [['widens', '.row[href="/projects/endeavor/"]'], ['narrows', '.up:not([hidden])']]) {
      await wait(); const o = await page.evaluate(async (sel) => {
        const card = document.getElementById('card'), started = new Promise(r => { card.addEventListener('transitionrun', e => e.propertyName === 'width' && r()); AbortSignal.timeout(3000).onabort = r })
        document.querySelector(sel).click(); await started   // going back is asynchronous
        const width = card.getAnimations().find(a => a.transitionProperty === 'width'), lines = new Set(), widths = []; let texts = Infinity
        if (!width) return { widths, layouts: 0 }
        width.pause()
        for (let t = 0; t <= 600; t += 25) { width.currentTime = t; widths.push(Math.round(card.getBoundingClientRect().width))
          const els = [...document.querySelectorAll('[data-pane]:not([hidden]) :is(h1, h2, p)')]; texts = Math.min(texts, els.length)
          lines.add(els.map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.height].map(Math.round) }).join('|')) }
        width.finish(); return { widths: [widths[0], widths.at(-1)], layouts: lines.size, texts }
      }, sel)
      ok(`projects: no text moves or rewraps while the card ${name}`, o.layouts === 1 && o.texts > 2 && o.widths[0] !== o.widths[1], `${o.widths.join(' -> ')}px, ${o.layouts} text layout(s)`)
    }
    // the old content leaves a fading copy. Every fade is held at a set time, so nothing depends on the machine's speed
    for (const rm of ['no-preference', 'reduce']) {
      const c = await open(b, base + '/projects/', { reducedMotion: rm })
      const o = await c.page.evaluate(() => {
        const hold = (t) => document.getAnimations().forEach(a => { a.pause(); if (a.animationName) a.currentTime = t })
        const go = (v) => document.querySelector(`.menu a[data-go=${v}]`).click(), op = (e) => +(+getComputedStyle(e).opacity).toFixed(2)
        const state = () => ({ open: op(document.querySelector('[data-pane]:not([hidden])')), copies: [...document.querySelectorAll('.ghost')].map(g => [g.querySelector('h1').textContent, op(g)]) })
        const r = {}; go('publications'); hold(0); r.start = state(); hold(60); r.mid = state()
        go('research'); hold(60); r.again = state()                  // Publications wasn't visible yet: no copy of it
        hold(250); r.faint = state().open; go('projects'); hold(0); r.faintCopy = state().copies.find(c => c[0] === 'Research')
        document.getAnimations().forEach(a => a.finish()); return r
      })
      await c.page.waitForTimeout(400); const left = await c.page.evaluate(() => document.querySelectorAll('.ghost').length)
      if (rm === 'reduce') ok('projects: with reduced motion, no fading copy is made', !o.start.copies.length && o.start.open === 1 && !o.faintCopy, JSON.stringify(o.start))
      else {
        const [copy] = o.mid.copies
        ok('projects: what was open fades out before what opens fades in, and the copy is then gone', o.start.copies.length === 1 && o.start.copies[0][1] === 1 && o.start.open === 0 && copy && copy[0] === 'Projects' && copy[1] > 0.3 && copy[1] < 0.7 && o.mid.open === 0 && left === 0, `${JSON.stringify(o.mid)}, ${left} left`)
        ok('projects: on a quick second click, nothing flashes up brighter than it was', !o.again.copies.some(c => c[0] === 'Publications') && o.faint > 0 && o.faint < 1 && !!o.faintCopy && Math.abs(o.faintCopy[1] - o.faint) < 0.03, `open at ${o.faint}, its copy starts at ${o.faintCopy && o.faintCopy[1]}`)
      }
      await c.ctx.close()
    }
    await page.goto(base + '/projects/endeavor-mcp/'); await page.waitForURL('**/projects/endeavor/')
    ok('projects: the old EndeavorMCP address leads to Endeavor', (await at()).pane === 'projects/endeavor')
    ok('projects: no script errors while moving around', !errors.length, errors.join('; ')); await ctx.close()
  },

  async type(b, base) {
    // the corners stay small; the open panel is the focus, so it is one deliberate step up (his notes, 2027-01-01 08:10 and 08:15 UTC)
    const roles = { corners: ['13.5px', '15px'], panel: ['13.5px', '17px', '24px'] }
    for (const [label, opt] of [['desktop', {}], ['phone', { ...devices['iPhone 13'], deviceScaleFactor: 1 }]]) {
      const { ctx, page } = await open(b, base + '/projects/', opt)
      const seen = await page.evaluate(() => { document.querySelectorAll('[data-pane]').forEach(p => { p.hidden = false }); const out = { corners: {}, panel: {}, fonts: {} }
        document.querySelectorAll('.stage *').forEach(e => { if (e.closest('pre, code') || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return
          const s = getComputedStyle(e), what = e.tagName.toLowerCase() + ' "' + e.textContent.trim().slice(0, 24) + '"'
          out[e.closest('.card') ? 'panel' : 'corners'][s.fontSize] ||= what; if (!/Geist/.test(s.fontFamily)) out.fonts[s.fontFamily] = what }); return out })
      for (const [role, allowed] of Object.entries(roles)) {
        const sizes = Object.keys(seen[role]), odd = sizes.filter(k => !allowed.includes(k))
        ok(`type (${label}): the ${role} use only ${allowed.join(', ')}`, sizes.length && !odd.length, odd.map(k => `${k} on ${seen[role][k]}`).join('; ') || sizes.join(' '))
      }
      ok(`type (${label}): all text outside code is Geist`, !Object.keys(seen.fonts).length, JSON.stringify(seen.fonts))
      await ctx.close()
    }
  },
}

// one image Jonathan can look at on his phone: every view on desktop and phone, plus the drawings
async function proofSheet(browser) {
  const rows = [['desktop-home', 'desktop-research', 'desktop-publications'], ['desktop-projects', 'desktop-projects-endeavor'], ['desktop-drawing-circle', 'desktop-drawing-smiley', 'desktop-mid-change', 'desktop-notfound'], ['phone-home', 'phone-research', 'phone-publications', 'phone-projects', 'phone-projects-endeavor', 'phone-finger-down', 'phone-after-touch']]
  // a screenshot left over from an earlier run (after --only, or a crash) would show an old build as current
  const fresh = p => fs.existsSync(p) && fs.statSync(p).mtimeMs >= START
  const img = f => { const p = path.join(OUT, f + '.png'); return fresh(p) ? `<figure><img src="data:image/png;base64,${fs.readFileSync(p).toString('base64')}"><figcaption>${f}</figcaption></figure>` : `<figure style="width:200px;height:360px;border:1px dashed #333;display:flex;align-items:center;justify-content:center;text-align:center"><figcaption>${f}<br>not run this time</figcaption></figure>` }
  const html = `<body style="margin:0;padding:24px;background:#000;color:#8b959d;font:14px system-ui">` + rows.map(r => `<div style="display:flex;gap:16px;margin-bottom:16px;align-items:flex-start">${r.map(img).join('')}</div>`).join('') +
    `<style>figure{margin:0}img{display:block;height:360px;border:1px solid #222}figcaption{padding-top:6px}</style></body>`
  const page = await browser.newPage({ viewport: { width: 1800, height: 800 } }); await page.setContent(html)
  await page.screenshot({ path: path.join(OUT, 'proof-sheet.png'), fullPage: true }); await page.close()
}

;(async () => {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error(`No build in ${DIST}. Run npm run build first.`); process.exit(2) }
  const data = checkFiles()
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}`
  const browser = await launch()
  for (const [name, fn] of Object.entries(checks)) {
    if (ONLY && !ONLY.includes(name)) continue
    // only the renderer group needs WebGL, so only it gets the slow browser that emulates a graphics chip
    const own = name === 'renderer' ? await launch({ gl: true }) : null
    try { await fn(own || browser, base, data) } catch (e) { ok(`${name}: ran without crashing`, false, e.message.split('\n')[0]) }
    if (own) await own.close()
  }
  await proofSheet(browser)
  await browser.close(); srv.close()
  const failed = results.filter(r => !r.pass)
  // machine-readable results
  let commit = ''; try { commit = require('child_process').execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() } catch (_) {}
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ commit, dist: DIST, started: new Date(START).toISOString(), only: ONLY, finished: new Date().toISOString(), results }, null, 2))
  console.log(`\n${results.length - failed.length} of ${results.length} checks passed. Screenshots in ${OUT}, all of them on one page in proof-sheet.png`)
  process.exit(failed.length ? 1 : 0)
})()
