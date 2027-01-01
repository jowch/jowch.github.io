#!/usr/bin/env node
// Turns a check run (and optionally a motion recording and your look verdict) into a report for the
// pull request's Artifacts tab (GitHub's pull request artifacts, in preview).
//
//   --md FILE      Markdown that references proof-sheet.png, contact-sheet.png and motion.mp4 by path.
//                  Publish it with `gh pr-artifact publish PR --body-file FILE --attach ...` (CI does this).
//   --html FILE    One self-contained static HTML page: images inlined as JPEG, no video, no scripts.
//                  For sessions that can reach the REST API but not GitHub's upload host.
//   --publish PR   With --html: publish it to that PR with `gh api` as an embedded_html artifact.
//
// Other options: --checks DIR (default /tmp/site-check), --motion DIR (default /tmp/site-motion, optional),
// --verdict FILE (Markdown: your rule-by-rule look verdict), --name NAME (artifact name), --repo OWNER/REPO.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process')
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const CHECKS = path.resolve(arg('checks', '/tmp/site-check')), MOTION = path.resolve(arg('motion', '/tmp/site-motion'))
const MD = arg('md'), HTML = arg('html'), PR = arg('publish'), VERDICT = arg('verdict')
const NAME = arg('name', 'verify-site proof'), REPO = arg('repo', 'jowch/jowch.github.io')
const { marked } = require(require.resolve('marked', { paths: [process.cwd()] }))

const R = JSON.parse(fs.readFileSync(path.join(CHECKS, 'results.json'), 'utf8'))
const failed = R.results.filter(r => !r.pass), total = R.results.length
const has = f => fs.existsSync(f)
// only a recording made after this check run started counts as evidence for it
const motion = has(path.join(MOTION, 'motion.mp4')) && fs.statSync(path.join(MOTION, 'motion.mp4')).mtimeMs >= Date.parse(R.started)
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\[/g, '&#91;').replace(/\]/g, '&#93;')
const verdict = VERDICT ? fs.readFileSync(VERDICT, 'utf8').trim() : ''

const head = `Checked commit \`${R.commit.slice(0, 7) || 'unknown'}\`${R.only ? ` (only: ${R.only.join(', ')})` : ''}, ${R.finished.replace('T', ' ').slice(0, 16)} UTC.`
const summary = failed.length ? `**${total - failed.length} of ${total} checks passed.** Failed:` : `**All ${total} checks passed.**`

for (const f of [MD, HTML]) if (f) fs.mkdirSync(path.dirname(path.resolve(f)), { recursive: true })

if (MD) {
  // paths relative to the report, which is how gh pr-artifact matches them to --attach files
  const rel = f => './' + path.relative(path.dirname(path.resolve(MD)), f)
  const lines = [`# verify-site proof`, '', head, '', summary, '']
  failed.forEach(r => lines.push(`- ${r.name}: ${r.detail}`))
  lines.push('', '## Look verdict', '', verdict || '_No verdict in this report. The agent or reviewer judges the look against the rules in `.claude/skills/verify-site/SKILL.md` and publishes it separately._', '')
  lines.push('## Every view, desktop and phone', '', `![Proof sheet: every view on desktop and phone, plus drawings](${rel(path.join(CHECKS, 'proof-sheet.png'))})`, '')
  if (motion) lines.push('## Motion', '', 'One shape change, then a drawn circle forming and leaving (real time).', '', `![](${rel(path.join(MOTION, 'motion.mp4'))})`, '', `![Frames 1.5 s apart](${rel(path.join(MOTION, 'contact-sheet.png'))})`, '')
  lines.push('<details><summary>All checks</summary>', '', '| | Check | Detail |', '|---|---|---|', ...R.results.map(r => `| ${r.pass ? 'pass' : '**FAIL**'} | ${esc(r.name)} | ${esc(r.detail).replace(/\|/g, '\\|')} |`), '', '</details>')
  fs.writeFileSync(MD, lines.join('\n') + '\n'); console.log(`Markdown: ${MD}`)
}

if (HTML) {
  // the proxy in agent sessions caps a request near 1 MB, so images go in as modest JPEGs
  const jpg = (f, w) => { const out = f.replace(/\.png$/, `.${w}.jpg`); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', f, '-vf', `scale=${w}:-1`, '-q:v', '6', out]); return 'data:image/jpeg;base64,' + fs.readFileSync(out).toString('base64') }
  const img = (f, w, alt) => has(f) ? `<img alt="${esc(alt)}" src="${jpg(f, w)}">` : ''
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(NAME)}</title><style>
body{margin:0;padding:28px;background:#0b0c0d;color:#c4cbd0;font:15px/1.55 system-ui,sans-serif}h1,h2{color:#eef1f3;font-weight:400}h1{font-size:24px;margin:0 0 6px}h2{font-size:18px;margin:32px 0 10px}
img{display:block;max-width:100%;border:1px solid #1f2427;border-radius:6px}code{color:#f3c98b}.fail{color:#f08a7a}table{border-collapse:collapse;font-size:13px}td{padding:4px 10px;border-top:1px solid #1a1e21;vertical-align:top}
.v{max-width:760px}</style></head><body>
<h1>verify-site proof</h1><p>${marked.parseInline(head)}</p><p>${marked.parseInline(summary)}</p>
${failed.length ? '<ul>' + failed.map(r => `<li class="fail">${esc(r.name)}: ${esc(r.detail)}</li>`).join('') + '</ul>' : ''}
<h2>Look verdict</h2><div class="v">${verdict ? marked.parse(verdict) : '<p>No verdict in this report.</p>'}</div>
<h2>Every view, desktop and phone</h2>${img(path.join(CHECKS, 'proof-sheet.png'), 1600, 'Proof sheet')}
${motion ? `<h2>Motion, frames 1.5 s apart</h2><p>The video itself is too large to inline here. It is in the project files.</p>${img(path.join(MOTION, 'contact-sheet.png'), 1400, 'Motion contact sheet')}` : ''}
<h2>All checks</h2><table>${R.results.map(r => `<tr><td class="${r.pass ? '' : 'fail'}">${r.pass ? 'pass' : 'FAIL'}</td><td>${esc(r.name)}</td><td>${esc(r.detail)}</td></tr>`).join('')}</table>
</body></html>`
  fs.writeFileSync(HTML, body); console.log(`HTML: ${HTML} (${(body.length / 1e6).toFixed(2)} MB)`)
  if (body.length > 950e3) console.warn('Warning: over about 0.95 MB, which the agent proxy may refuse. Lower the image widths.')
  if (PR) {
    const req = path.join(path.dirname(HTML), 'artifact-request.json')
    // the Artifacts tab lists only artifacts tied to the PR's current head (or to no commit), so tie it to the head
    const headSha = execFileSync('gh', ['api', `repos/${REPO}/pulls/${PR}`, '--jq', '.head.sha'], { encoding: 'utf8' }).trim()
    if (R.commit && R.commit !== headSha) console.warn(`Warning: checked commit ${R.commit.slice(0, 7)} is not the PR head ${headSha.slice(0, 7)}. The report says which commit was checked.`)
    fs.writeFileSync(req, JSON.stringify({ type: 'embedded_html', body, commit_oid: headSha }))
    const out = execFileSync('gh', ['api', '-X', 'PUT', `repos/${REPO}/pulls/${PR}/artifacts/${encodeURIComponent(NAME)}`, '--input', req, '--jq', '.number'], { encoding: 'utf8' }).trim()
    console.log(`Published artifact ${out} "${NAME}": https://github.com/${REPO}/pull/${PR}/artifacts/${out}`)
  }
}
