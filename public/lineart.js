// Line-art engine for jowch.github.io: fine lines on a Fourier series that bend from shape to shape.
// Drag on it to draw; the next shape is built from your drawing. It also notices clicks, page changes, links and scrolling.
(function(){
class Shim { constructor(p){ this.props = p || {}; this.state = {}; } setState(o, cb){ Object.assign(this.state, o); if (this.onState) this.onState(this.state); cb && cb(); } }
class LineArt extends Shim {
  constructor(p){
    super(p);
    this.M = (p && p.points) || 360; this.t = 0; this.last = 0; this.ang = 0; this.spin = 0;
    this.mx = -9999; this.my = -9999; this.hx = -9999; this.hy = -9999;
    this.state = { playing: true, rule: '' };
    this.setCanvas = (el) => { this.cv = el; if (el) this.start(); };
    this.key = this.makeKey(); this.prevKey = this.key; this.keyT = 0;
    this.state.rule = this.key.label;
  }
  rand(){ let t = (this.seed += 0x6D2B79F5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  rnd(a, b){ return a + this.rand() * (b - a); }
  pick(a){ return a[Math.floor(this.rand() * a.length)]; }
  makeKey(){
    const inside = this.mx > -5000;
    // drawings finished in the last minute become this shape; the seed comes from the clock
    const sts = (this.strokes || []).filter(st => this.t - st.end <= 60); this.strokes = [];
    const multi = sts.some(st => st.len > 0);
    const seed = (Date.now() % 100000000) >>> 0; this.seed = seed;
    const TAU = Math.PI * 2;
    const f2 = (v) => (+v).toFixed(2);
    // one process: a few circles rolling on circles (a short Fourier series); speeds 1 + m·n give m-fold symmetry
    const m = Math.floor(this.rnd(2, 9)), n = 1 + Math.floor(this.rnd(1, 4)), fs = [1], as = [1], ps = [0];
    while (fs.length < n) { const f = 1 + m * Math.floor(this.rnd(1, 4)) * (this.rand() < 0.5 ? -1 : 1); if (fs.includes(f) || Math.abs(f) > 16) continue; fs.push(f); as.push(this.rnd(0.12, 0.45) / Math.pow(fs.length - 1, 0.6)); ps.push(this.rnd(0, TAU)); }
    const co = fs.map((f, q) => [f, as[q] * Math.cos(ps[q]), as[q] * Math.sin(ps[q])]), base = this.loopOf(co);
    let label = 'z = ' + fs.map((f, q) => (q ? f2(as[q]) + '·' : '') + 'e^(' + (f === 1 ? '' : f === -1 ? '-' : f) + 'iθ)').join(' + ');
    const law = this.pick(['nested', 'nested', 'ring', 'geometric']);
    const r0 = +this.rnd(0.12, 0.45).toFixed(2);
    const off = law === 'ring' ? +this.rnd(0.3, 0.5).toFixed(2) : (this.rand() < 0.35 ? +this.rnd(0.05, 0.2).toFixed(2) : 0);
    const turn = +(this.rnd(0.02, 0.1) * (this.rand() < 0.5 ? -1 : 1)).toFixed(3);
    const palettes = this.props.palettes || LineArt.PALETTES;
    const pal = this.pick(palettes);
    const cx = inside ? Math.max(-200, Math.min(200, this.mx - this.CX)) : 0, cy = inside ? Math.max(-120, Math.min(120, this.my - this.CY)) : 0;
    let groups = null;
    if (multi) { groups = this.buildGroups(sts); label = 'your drawing (' + sts.length + (sts.length === 1 ? ' stroke' : ' strokes') + ') as one loop of ' + groups[0].K * 2 + ' circles'; }
    return { co, sts, base, groups, law, cx, cy, r0, off, turn, pal, rings: this.rand() < 0.7 ? 1 : 2, spin: multi ? 0 : this.rnd(-0.05, 0.05),
      label: label + '   ·   seed ' + seed };
  }
  loopOf(co){ const sy = this.synth(co); return sy.base.map(v => v / sy.mx); }
  synth(co, ink){
    // the one engine: a loop made of circles. co = [[speed k, re, im], ...]; returns M points evenly spaced along the loop
    const M = this.M, TAU = Math.PI * 2, K = co.reduce((a, c) => Math.max(a, Math.abs(c[0])), 1), S = Math.max(M, 4 * K + 8), base = new Float32Array(S * 2);
    for (let i = 0; i < S; i++) { const t = TAU * i / S; let x = 0, y = 0; for (const [k, re, im] of co) { const c = Math.cos(k * t), sn = Math.sin(k * t); x += re * c - im * sn; y += re * sn + im * c; } base[2*i] = x; base[2*i+1] = y; }
    const cl = [0]; for (let i = 1; i <= S; i++) { const i0 = (i - 1) % S, i1 = i % S; cl.push(cl[i-1] + Math.hypot(base[2*i1] - base[2*i0], base[2*i1+1] - base[2*i0+1])); }
    const out = new Float32Array(M * 2), vis = new Float32Array(M).fill(1), tq = new Float32Array(M); let s2 = 1, mx = 1e-6;
    for (let q = 0; q < M; q++) { const d = cl[S] * q / M; while (s2 < S && cl[s2] < d) s2++; const i0 = (s2 - 1) % S, i1 = s2 % S, f = (d - cl[s2-1]) / Math.max(1e-9, cl[s2] - cl[s2-1]);
      out[2*q] = base[2*i0] + (base[2*i1] - base[2*i0]) * f; out[2*q+1] = base[2*i0+1] + (base[2*i1+1] - base[2*i0+1]) * f; mx = Math.max(mx, Math.hypot(out[2*q], out[2*q+1])); tq[q] = ((s2 - 1 + f) / S) % 1;
      if (ink) vis[q] = ink[Math.floor((s2 - 1 + f) / S * ink.length) % ink.length]; }
    if (ink) { const v0 = vis.slice(); for (let q = 0; q < M; q++) vis[q] = (v0[(q + M - 1) % M] + 2 * v0[q] + v0[(q + 1) % M]) / 4; }
    return { base: out, vis, mx, tq };
  }
  buildGroups(sts){
    // every stroke, in the order drawn, joined into one path; traced out and back so it closes without a jump,
    // then rebuilt as a Fourier series: one continuous loop that redraws your drawing
    const M = this.M, TAU = Math.PI * 2; let pts = [], pen = [];
    // pen[q] = 1 if the segment arriving at point q was drawn, 0 if it is a pen-up jump between strokes
    sts.forEach(st => { const add = (x, y, first) => { pts.push([x, y]); pen.push(first ? 0 : 1); };
      if (st.len < 25) { const c = st.pts[0]; for (let q = 0; q <= 16; q++) add(c[0] + 11 * Math.cos(TAU * q / 16), c[1] + 11 * Math.sin(TAU * q / 16), q === 0); } else st.pts.forEach((q, i) => add(q[0], q[1], i === 0)); });
    let gx = 0, gy = 0; pts.forEach(q => { gx += q[0]; gy += q[1]; }); gx /= pts.length; gy /= pts.length;
    let rad = 40; pts.forEach(q => { rad = Math.max(rad, Math.hypot(q[0] - gx, q[1] - gy)); });
    pts = pts.map(q => [(q[0] - gx) / rad, (q[1] - gy) / rad]);
    const a = pts[0], b = pts[pts.length - 1];
    const doubled = Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.15;
    if (doubled) { const n = pts.length; for (let q = n - 2; q >= 0; q--) { pts.push(pts[q]); pen.push(pen[q + 1]); } }
    pts.push(pts[0]); pen.push(sts.length > 1 || Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.15 ? 0 : 1); pen[0] = pen[pen.length - 1];
    const cum = [0]; for (let q = 1; q < pts.length; q++) cum.push(cum[q-1] + Math.hypot(pts[q][0] - pts[q-1][0], pts[q][1] - pts[q-1][1]));
    const L = cum[cum.length - 1] || 1, P = 1024, rs = [], ink = []; let sg = 1;
    for (let q = 0; q < P; q++) { const d = L * q / P; while (sg < pts.length - 1 && cum[sg] < d) sg++; const p0 = pts[sg-1], p1 = pts[sg], f = (d - cum[sg-1]) / Math.max(1e-9, cum[sg] - cum[sg-1]); rs.push([p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f]); ink.push(pen[sg]); }
    // more circles for longer, more detailed drawings (the path length is in units of the drawing's radius)
    const K = Math.max(10, Math.min(100, Math.round(L * 4)));
    const co = []; for (let k = -K; k <= K; k++) { if (!k) continue; let re = 0, im = 0; for (let q = 0; q < P; q++) { const th = -TAU * k * q / P, c = Math.cos(th), sn = Math.sin(th); re += rs[q][0] * c - rs[q][1] * sn; im += rs[q][0] * sn + rs[q][1] * c; } co.push([k, re / P, im / P]); }
    const sy = this.synth(co, ink); const out = sy.base, vis = sy.vis; co.sort((a, b) => Math.hypot(b[1], b[2]) - Math.hypot(a[1], a[2]));
    let pl = 0; for (let q = 0; q < M; q++) { const q1 = (q + 1) % M; pl += Math.hypot(out[2*q1] - out[2*q], out[2*q1+1] - out[2*q+1]); }
    // brush width: wide on long sweeping stretches, narrow in tight turns, tapered where the pen lifts
    const wf = new Float32Array(M), tmp = new Float32Array(M);
    for (let q = 0; q < M; q++) { const a0 = (q - 2 + M) % M, a1 = (q + 2) % M; const ax = out[2*q] - out[2*a0], ay = out[2*q+1] - out[2*a0+1], bx = out[2*a1] - out[2*q], by = out[2*a1+1] - out[2*q+1];
      const ang = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)), ds = (Math.hypot(ax, ay) + Math.hypot(bx, by)) / 2 || 1e-6; tmp[q] = 1 / (1 + (ang / ds) * 0.06); }
    for (let q = 0; q < M; q++) { let a2 = 0, v2 = 0; for (let w = -9; w <= 9; w++) { a2 += tmp[(q + w + M) % M]; v2 += vis[(q + w + M) % M]; } const v = v2 / 19; wf[q] = (0.25 + 1.15 * a2 / 19) * (0.35 + 0.65 * v * v) * Math.max(0.35, Math.min(1.1, 22 / pl)); }
    return [{ base: out, vis, wf, tq: sy.tq, co, doubled, cx: 0, cy: 0, w: 1, K, pl, loops: Math.max(12, Math.min(Math.floor(M / 5), Math.round(pl / 0.2))) }];
  }
  tracePhase(k){ return 1.02; }
  target(k, j, N, out, bt){
    if (k.groups) {
      // lines are shared out between strokes; each stroke gets a ribbon of slightly shrunk, slightly turned copies
      let acc = 0, g = k.groups[k.groups.length - 1], g0 = 0, g1 = N;
      for (const gr of k.groups) { const n0 = Math.round(acc * N), n1 = Math.round((acc + gr.w) * N); if (j >= n0 && j < n1) { g = gr; g0 = n0; g1 = n1; break; } acc += gr.w; }
      const u = g1 - g0 > 1 ? (j - g0) / (g1 - g0 - 1) : 0, sc = 0.85 * (1 - 0.04 * u), tw = (u - 0.5) * 0.06, rot = -this.ang + 0.04 * Math.sin(this.t * 0.3);
      const c = Math.cos(tw), sn = Math.sin(tw), cr = Math.cos(rot), sr = Math.sin(rot);
      const M = this.M, lv = j % 4 === 0 ? 1 : 0, wd = (u - 0.5) * 0.045, lp = g.loops || 60, ph = u * Math.PI * 2, eps = 0.06 * Math.max(0.45, Math.min(1, 13 / (g.pl || 13))), rv = this.tracePhase(k);
      for (let i = 0; i < M; i++) { const a = lp * Math.PI * 2 * i / M + ph, wx = eps * Math.cos(a), wy = eps * Math.sin(a); const ip = (i + 1) % M, im = (i - 1 + M) % M; let nx = -(g.base[2*ip+1] - g.base[2*im+1]), ny = g.base[2*ip] - g.base[2*im]; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
        const f = g.wf ? g.wf[i] : 1, bx = (g.base[2*i] + (nx * wd + wx) * f) * sc, by = (g.base[2*i+1] + (ny * wd + wy) * f) * sc; const x = bx * c - by * sn + g.cx * 0.82, y = bx * sn + by * c + g.cy * 0.82; out[2*i] = x * cr - y * sr; out[2*i+1] = x * sr + y * cr; if (bt) { const tqi = g.doubled ? 2 * Math.min(g.tq[i], 1 - g.tq[i]) : g.tq[i]; bt[i] = (g.vis ? g.vis[i] : 0) * Math.min(1, Math.max(0, (rv - tqi) * 60)) * lv; } }
      return;
    }
    // a random shape holds still while it shows, so its lines are worked out once per shape and reused every frame
    if (k.tgN !== N) this.shapeLines(k, N);
    const M2 = this.M * 2; out.set(k.tgc.subarray(j * M2, j * M2 + M2)); if (bt) bt.fill(1);
  }
  shapeLines(k, N){
    const M = this.M, all = new Float32Array(N * M * 2);
    const mx = 0.5, my = 0.5; const r0 = Math.min(0.85, Math.max(0.05, k.r0 * (0.45 + 1.1 * my)));
    const bend = 0.2 + 1.6 * mx; const turn = k.law === 'ring' ? k.rings * Math.PI * 2 / N * Math.sign(k.turn) : k.turn * bend;
    const offM = k.off * (0.6 + 0.8 * my);
    let ax = 0, ay = 0; if (offM) { for (let q = 0; q < N; q++) { ax += Math.cos(q * turn); ay += Math.sin(q * turn); } ax *= offM / N; ay *= offM / N; }
    for (let j = 0; j < N; j++) {
      const u = N > 1 ? j / (N - 1) : 0;
      const s = k.law === 'nested' ? r0 + (1 - r0) * u : k.law === 'ring' ? 1 - k.off : Math.pow(r0 * 0.6, 1 - u);
      const th = j * turn, tw = k.law === 'ring' ? th * (bend - 1) * 0.6 : 0, c = Math.cos(th + tw), sn = Math.sin(th + tw), ox = Math.cos(th) * offM - ax, oy = Math.sin(th) * offM - ay;
      const o = j * M * 2;
      for (let i = 0; i < M; i++) { const bx = k.base[2*i] * s, by = k.base[2*i+1] * s; all[o + 2*i] = bx * c - by * sn + ox; all[o + 2*i+1] = bx * sn + by * c + oy; }
    }
    k.tgc = all; k.tgN = N; k.far = 0; for (let q = 0; q < all.length; q += 2) k.far = Math.max(k.far, Math.hypot(all[q], all[q + 1]));
  }
  ensure(N){
    if (this.N === N) return;
    this.N = N; this.cur = []; this.vel = []; this.tg = []; this.col = []; this.bri = []; this.bt = new Float32Array(this.M); this.dim = new Float32Array(N); this.w = new Float32Array(N * this.M).fill(1); this.w2 = new Float32Array(N * this.M); this.tgp = new Float32Array(this.M * 2);
    for (let j = 0; j < N; j++) { const a = new Float32Array(this.M * 2); this.target(this.key, j, N, a); this.cur.push(a); this.vel.push(new Float32Array(this.M * 2)); this.tg.push(Float32Array.from(a)); this.col.push(this.mix(this.key.pal, j / N)); const b = new Float32Array(this.M); this.target(this.key, j, N, a, b); this.bri.push(b); this.dim[j] = 0; }
  }
  // change how many lines there are, and points on each, without a jump: the new lines start where the old ones are, at a
  // brightness that keeps the total light the same, and then ease to normal. The shape on screen keeps its outline: its
  // turn from line to line is stretched or squeezed, so the whole stack still twists as far
  density(lines, points){
    const N0 = this.N, M0 = this.M, N = lines, M = points; if (N === (this.props.lines ?? 80) && M === M0) return;
    this.props.lines = N; this.M = M;
    for (const k of new Set([this.key, this.prevKey])) { k.base = this.loopOf(k.co); k.tgN = 0; if (N0 && k.law !== 'ring') k.turn *= (N0 - 1) / (N - 1); if (k.groups) k.groups = this.buildGroups(k.sts); }
    if (!N0) return;
    // value of a list of lines (c numbers per point) between the two nearest old lines and points
    const at = (L, c) => Array.from({ length: N }, (_, j) => { const y = N > 1 ? j * (N0 - 1) / (N - 1) : 0, a = Math.min(N0 - 1, y | 0), A = L[a], B = L[Math.min(N0 - 1, a + 1)], v = y - a, out = new Float32Array(M * c);
      for (let i = 0; i < M; i++) { const x = i * M0 / M, p = (x | 0) * c, q = ((x | 0) + 1) % M0 * c, u = x - (x | 0); for (let z = 0; z < c; z++) out[i * c + z] = (A[p + z] * (1 - u) + A[q + z] * u) * (1 - v) + (B[p + z] * (1 - u) + B[q + z] * u) * v; }
      return out; });
    const near = (L) => Array.from({ length: N }, (_, j) => L[Math.round(j * (N0 - 1) / Math.max(1, N - 1))]), flat = (F) => { const o = new Float32Array(N * M); at(Array.from({ length: N0 }, (_, j) => F.subarray(j * M0, j * M0 + M0)), 1).forEach((l, j) => o.set(l, j * M)); return o; };
    this.cur = at(this.cur, 2); this.vel = at(this.vel, 2); this.tg = at(this.tg, 2); this.bri = at(this.bri, 1).map(l => l.map(v => v * N0 / N));
    this.col = near(this.col).map(c => c.slice()); this.dim = Float32Array.from(near(this.dim)); if (this.lk) { this.lk = near(this.lk); this.lkt = near(this.lkt); }
    this.w = flat(this.w); if (this.delay) this.delay = flat(this.delay);
    this.N = N; this.bt = new Float32Array(M); this.tgp = new Float32Array(M * 2); this.al = this.scr = this.lev = null;
    if (this.still()) this.step(0, true);
  }
  mix(pal, u){ return [0,1,2].map(z => pal[0][z] * (1 - u) + pal[1][z] * u); }
  newKey(from){ this.prevKey = this.key; this.key = this.makeKey(); this.keyT = this.t; this.key.t0 = this.t; this.setState({ rule: this.key.label }); this.seedRipple(from); }
  endDrag(){
    // a click-and-drag stroke is kept and used for the next shape
    const d = this.drag; this.drag = null; if (!d || d.length < 2) return;
    let len = 0; for (let q = 1; q < d.length; q++) len += Math.hypot(d[q][0] - d[q-1][0], d[q][1] - d[q-1][1]);
    this.strokes = (this.strokes || []).filter(st => this.t - st.end <= 60); this.strokes.push({ pts: d, len, end: this.t });
  }
  // a click or tap sends one soft push through the lines, outward from where it landed. Each point gets its delay and its
  // direction now, while the art is still where the visitor saw it, and the springs bring it back
  nudge(x, y){
    if (!this.cur || !this.running()) return;
    const N = this.N, M = this.M, R = this.R, ca = Math.cos(this.ang), sa = Math.sin(this.ang), at = new Float32Array(N * M), to = new Float32Array(N * M * 2), boxes = this.boxes(); let d0 = Infinity, d1 = 0, gap = Infinity;
    for (let j = 0; j < N; j++) { const p = this.cur[j]; for (let i = 0; i < M; i++) { const q = j * M + i, dx = this.CX + (p[2*i] * ca - p[2*i+1] * sa) * R - x, dy = this.CY + (p[2*i] * sa + p[2*i+1] * ca) * R - y, d = Math.hypot(dx, dy), e = d + 12;
      if (i % 6 === 0) for (const b of boxes) gap = Math.min(gap, LineArt.apart(b, dx + x, dy + y));
      at[q] = d; d0 = Math.min(d0, d); d1 = Math.max(d1, d); to[2*q] = (dx * ca + dy * sa) / e; to[2*q+1] = (-dx * sa + dy * ca) / e; } }
    // softer where the lines are close to text. A full push moves them by up to about 0.15 of the radius, and pushes of the last 2 s add up
    this.hits = (this.hits || []).filter(h => this.t - h.t < 2); const force = Math.max(0.03, Math.min(1, (gap - 6) / (0.15 * R) - 1.6 * this.hits.reduce((s, h) => s + h.force, 0))); this.hits.push({ t: this.t, force });
    // it reaches the nearest line at once, however far away the click was, and weakens on the way across
    for (let q = 0; q < at.length; q++) { const d = at[q] - d0, f = force * Math.exp(-d / (2.5 * R)); at[q] = 0.2 + d / 600; to[2*q] *= f; to[2*q+1] *= f; }
    this.nudges = (this.nudges || []).slice(-2); this.nudges.push({ at, to, t: this.t, end: 0.4 + (d1 - d0) / 600 });
  }
  push(dt){
    if (!this.nudges || !this.nudges.length) return;
    this.nudges = this.nudges.filter(n => this.t - n.t < n.end && n.at.length === this.N * this.M); const M = this.M;
    for (const n of this.nudges) { const el = this.t - n.t, { at, to } = n;
      for (let j = 0; j < this.N; j++) { const v = this.vel[j]; for (let i = 0; i < M; i++) { const q = j * M + i, x = (el - at[q]) / 0.2; if (x > -1 && x < 1) { const g = LineArt.PUSH * (1 - x * x) * (1 - x * x) * 4.7 * dt; v[2*i] += to[2*q] * g; v[2*i+1] += to[2*q+1] * g; } } } }
  }
  // curiosity: for a while, the side of the shape that faces (x, y) reaches toward it. The newest thing it noticed wins
  look(x, y, secs, wait = 0, much = 1){ this.looks = (this.looks || []).filter(l => this.t < l.to && l.from <= this.t); this.looks.push({ x, y, from: this.t + wait, to: this.t + wait + secs, much }); this.seenT = this.t + wait + secs; }
  // the boxes it must stay out of, as [left, top, right, bottom] on the canvas
  boxes(){ const o = this.cv.getBoundingClientRect(); return (this.props.avoid ? this.props.avoid() : []).map(b => [b.left - o.left, b.top - o.top, b.right - o.left, b.bottom - o.top]); }
  // how far (in px) it can reach toward l before its outline comes closer than 10 px to text or to the open page. The outline is
  // taken as a circle around the shape at its largest breath, and a place it is already close to only counts if the reach brings it closer
  room(l, dx, dy, d, most){
    if (this.t >= (l.seen ?? -1)) { l.seen = this.t + 0.25; l.boxes = this.boxes(); }
    const X = this.CX + (this.ccx || 0), Y = this.CY + (this.ccy || 0), ux = dx / d, uy = dy / d, k = 1.03 * Math.max(this.key.far || 1, this.prevKey.far || 1), r = this.R * k, n = 64, far = LineArt.apart;
    let got = 0;
    for (let g = 4; g <= most + 4; g += 4) { const m = Math.min(g, most);
      for (let i = 0; i < n; i++) { const c = k * Math.cos(i * 2 * Math.PI / n), s = Math.sin(i * 2 * Math.PI / n), x = X + c * this.R * ux - s * r * uy, y = Y + c * this.R * uy + s * r * ux, f = m * LineArt.stretch(c);
        for (const b of l.boxes) { const e = far(b, x + ux * f, y + uy * f); if (e < 10 && e < far(b, x, y) - 0.5) return got; } }
      got = m; }
    return got;
  }
  attend(dt){
    // left alone, it glances at something on the page, 7 to 14 s after the last thing it noticed. While the mouse is on the art, that has all its attention
    if (this.seenT == null) this.seenT = this.t + 5;
    if (this.t - this.seenT > (this.bored ??= 7 + 7 * this.rand())) { this.bored = null; // of a few places, it takes the first one it has room to reach toward, or else the one with the most room
      let best = null; for (const [x, y] of this.props.sights ? this.props.sights() : []) { const dx = x - this.CX, dy = y - this.CY, d = Math.hypot(dx, dy) || 1, g = this.room({}, dx, dy, d, Math.min(0.3 * this.R, d - 30 - 1.08 * this.R)); if (!best || g > best.g) best = { x, y, g }; if (g > 0.15 * this.R) break; }
      if (best && best.g > 0) this.look(best.x, best.y, 1.6 + 1.4 * this.rand(), 0, 0.7); else this.seenT = this.t; }
    let gx = 0, gy = 0; const l = (this.looks || []).filter(l => this.t >= l.from && this.t < l.to).pop();
    if (l && !(this.mx > -5000)) { // never so far that it touches what it looks at
      const dx = l.x - this.CX, dy = l.y - this.CY, d = Math.hypot(dx, dy) || 1, most = Math.min(LineArt.REACH * l.much * this.R, d - 30 - 1.08 * this.R), f = most > 0 ? this.room(l, dx, dy, d, most) / this.R / d : 0; gx = dx * f; gy = dy * f; }
    const k = 1 - Math.exp(-dt * (l ? 6 : 1.6)); this.gx = (this.gx || 0) + (gx - (this.gx || 0)) * k; this.gy = (this.gy || 0) + (gy - (this.gy || 0)) * k;
    // text scrolling past rolls it along, like a wheel against the page
    this.roll = (this.roll || 0) * Math.exp(-dt * 2.5); this.ang += this.roll * dt;
  }
  scrolled(dy){ if (this.running()) this.roll = Math.max(-0.7, Math.min(0.7, (this.roll || 0) - dy * 0.5 / this.R)); }
  // another page opened or closed: change to the next shape now, from the side the visitor clicked on. A change that is under
  // way finishes first, and a drawing keeps its own timing
  turn(){
    const ls = this.strokes && this.strokes[this.strokes.length - 1];
    if (!this.running() || this.drag || (ls && ls.end > this.keyT) || this.key.groups || (this.delay && !this.wDone)) return;
    this.newKey(this.press && this.t - this.press.t < 0.5 ? this.press : null);
  }
  seedRipple(from){
    // each point switches to the new shape when a ripple from the cursor (or the center, or a click) reaches it
    if (!this.cur) return; const N = this.N, M = this.M, R = this.R, ca = Math.cos(this.ang), sa = Math.sin(this.ang);
    const inside = this.mx > -5000, ox = from ? from.x : inside ? this.mx : this.CX + (this.ccx || 0), oy = from ? from.y : inside ? this.my : this.CY + (this.ccy || 0);
    if (!this.delay || this.delay.length !== N * M) this.delay = new Float32Array(N * M);
    for (let j = 0; j < N; j++) { const p = this.cur[j]; for (let i = 0; i < M; i++) { const x = this.CX + (p[2*i] * ca - p[2*i+1] * sa) * R - ox, y = this.CY + (p[2*i] * sa + p[2*i+1] * ca) * R - oy; this.delay[j * M + i] = Math.sqrt(x*x + y*y) / 320; } }
    // from a click it starts at the nearest line right away, and crosses faster, to keep up with the page
    if (from) { let d0 = Infinity; for (const d of this.delay) if (d < d0) d0 = d; for (let q = 0; q < this.delay.length; q++) this.delay[q] = (this.delay[q] - d0) * 2 / 3; }
    let dm = 0; for (let q = 0; q < this.delay.length; q++) if (this.delay[q] > dm) dm = this.delay[q]; this.dmax = dm; this.wDone = false;
  }
  start(){
    if (this.cv === this.boundCv) return;
    this.boundCv = this.cv;
    // draw at the screen's full pixel density (3x on recent iPhones), so the lines are as sharp as the text
    this.setupGl(); this.fitCanvas();
    if (!this.mq) {
      this.mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.onMq = () => { if (this.still()) { this.step(0, true); this.draw(); } else if (this.state.playing) this.loop(); };
      this.mq.addEventListener && this.mq.addEventListener('change', this.onMq);
    }
    if (!this.cur) this.step(0, true);
    this.draw(); if (this.running()) this.loop();
  }
  componentWillUnmount(){ this.io && this.io.disconnect(); cancelAnimationFrame(this.raf); this.raf = 0; this.mq && this.mq.removeEventListener && this.mq.removeEventListener('change', this.onMq); }
  still(){ return !!(this.mq && this.mq.matches); }
  running(){ return this.state.playing && !this.still(); }
  loop(){
    cancelAnimationFrame(this.raf);
    const P = 1000 / 60; let acc = 0, tick = 0;
    const f = (ts) => {
      // about 60 frames a second at most: time since the last screen refresh builds up, and a frame is drawn once a
      // 60th of a second has built up (with 4 ms slack). 120 Hz draws every other refresh, 90 Hz two of every three,
      // 60 Hz every one. Leftover time is capped so it never builds into a burst
      acc += tick ? ts - tick : P; tick = ts;
      if (acc < P - 4) { this.raf = requestAnimationFrame(f); return; }
      acc = Math.min(P, Math.max(0, acc - P));
      if (!this.last) this.last = ts; const dt = Math.min(0.04, (ts - this.last) / 1000); this.last = ts;
      if (this.running()) { this.t += dt; const ch = this.props.change ?? 9, ls = this.strokes && this.strokes[this.strokes.length - 1], pend = ls && ls.end > this.keyT; if (this.drag) {} else if (pend) { if (this.t - ls.end > 3) this.newKey(); } else if (this.t - this.keyT > ch) this.newKey(); this.step(dt); }
      this.draw();
      if (this.running()) this.raf = requestAnimationFrame(f); else { this.raf = 0; this.last = 0; }
    };
    this.raf = requestAnimationFrame(f);
  }
  step(dt, init){
    const N = this.props.lines ?? 80; this.ensure(N);
    const K = 14 / (this.props.softness ?? 5), D = 2 * Math.sqrt(K) * 1.05, damp = Math.exp(-D * dt);
    const R = this.R, snap = this.still() || !!init;
    const part = (this.props.fold ?? 3) > 0; const inside = this.mx > -5000; this.hs = (this.hs || 0) + ((inside && part ? 1 : 0) - (this.hs || 0)) * Math.min(1, dt * 3); if (inside) { if (this.hx < -5000) { this.hx = this.mx; this.hy = this.my; } this.hx += (this.mx - this.hx) * Math.min(1, dt * 6); this.hy += (this.my - this.hy) * Math.min(1, dt * 6); }
    this.spin += (this.key.spin - this.spin) * Math.min(1, dt * (this.t < 3 ? 3 : 0.5)); this.ang += this.spin * dt;
    // idle breathing, and a quicker change when you come back. Right after loading it breathes at once and builds up
    // within a second; once the mouse has been here, it waits 3 s after the mouse leaves and builds up slowly
    if (!snap) { const here = this.mx > -5000;
      if (here) { this.met = true; if ((this.awayT || 0) > 6 && this.t - this.keyT > 2) this.newKey(); this.awayT = 0; } else this.awayT = (this.awayT || 0) + dt;
      this.idle = (this.idle || 0) + ((!this.met || this.awayT > 3 ? 1 : 0) - (this.idle || 0)) * Math.min(1, dt * (this.met ? 0.5 : 3)); }
    const breath = 1 + 0.03 * (this.idle || 0) * Math.sin(this.t * Math.PI * 2 / 7);
    if (!snap) this.attend(dt);
    const ca = Math.cos(this.ang), sa = Math.sin(this.ang);
    { const fl = (this.props.follow ?? 5) / 10, on = this.mx > -5000 && fl > 0;
      // inside the central box the shape leans toward the cursor; past the box it lets go and drifts home to the center.
      // A finger steers only while it is down, so there the shape stays at the edge of the box until the finger lifts
      let gx = 0, gy = 0, back = true;
      if (on) { const rx = this.mx - this.CX, ry = this.my - this.CY, ex = Math.max(0, Math.abs(rx) - 200) / 160, ey = Math.max(0, Math.abs(ry) - 120) / 160, out = this.finger != null ? 0 : Math.min(1, Math.hypot(ex, ey)), keep = 1 - out * out * (3 - 2 * out);
        gx = Math.max(-200, Math.min(200, rx)) * keep; gy = Math.max(-120, Math.min(120, ry)) * keep; back = keep < 0.5; }
      const ce = snap ? 1 : 1 - Math.exp(-dt * (back ? 0.6 : 0.25 + 1.2 * fl)); this.ccx = (this.ccx ?? 0) + (gx - (this.ccx ?? 0)) * ce; this.ccy = (this.ccy ?? 0) + (gy - (this.ccy ?? 0)) * ce; }
    // each point's progress from the old shape to the new one; once the ripple has passed every point, all stay at 1
    const el = this.t - this.keyT;
    if (snap || !this.delay || this.delay.length !== this.w.length) { this.w.fill(1); this.wDone = false; }
    else if (!this.wDone) { const w = this.w, dl = this.delay; for (let q = 0; q < w.length; q++) { const x = Math.min(1, Math.max(0, (el - dl[q]) / 0.9)); w[q] = x; } this.wDone = el - this.dmax >= 0.9; }
    if (!snap) this.push(dt);
    const M = this.M, M2 = M * 2, CX = this.CX, CY = this.CY, hx = this.hx, hy = this.hy, warp = this.hs > 0.001, hs = this.hs;
    // how far it reaches (in radii) and which way, in the shape's own turned frame
    const vx = snap ? 0 : this.gx * ca + this.gy * sa, vy = snap ? 0 : -this.gx * sa + this.gy * ca, gl = Math.hypot(vx, vy), reach = gl > 0.003, ux = vx / (gl || 1), uy = vy / (gl || 1);
    const coup = 2, fa = 0.16 * (this.props.fold ?? 3) * (this.hs || 0);
    for (let j = 0; j < N; j++) {
      let k, lw = 1, useB2 = false;
      if (!snap) {
        k = this.key; const tg = this.tg[j]; this.target(this.key, j, N, tg, this.bt);
        let mn = 1, sum = M; if (!this.wDone) { sum = 0; for (let i = 0; i < M; i++) { const v = this.w[j * M + i]; mn = Math.min(mn, v); sum += v; } } lw = sum / M;
        if (mn < 0.999) { const tp = this.tgp; if (!this.bt2 || this.bt2.length !== this.M) this.bt2 = new Float32Array(this.M); this.target(this.prevKey, j, N, tp, this.bt2); for (let i = 0; i < this.M; i++) { const v = this.w[j * this.M + i], e = v * v * (3 - 2 * v); tg[2*i] = tp[2*i] + (tg[2*i] - tp[2*i]) * e; tg[2*i+1] = tp[2*i+1] + (tg[2*i+1] - tp[2*i+1]) * e; } }
        if (lw < 0.5) { k = this.prevKey; useB2 = mn < 0.999; }
      } else { k = this.key; this.target(k, j, N, this.tg[j], this.bt); }
      const tg = this.tg[j], bt = useB2 ? this.bt2 : this.bt;
      { const ox = (this.ccx * ca + this.ccy * sa) / R, oy = (-this.ccx * sa + this.ccy * ca) / R; for (let i = 0; i < this.M * 2; i += 2) { tg[i] = tg[i] * breath + ox; tg[i+1] = tg[i+1] * breath + oy; } }
      if (reach) for (let i = 0; i < M2; i += 2) { const f = LineArt.stretch(tg[i] * ux + tg[i+1] * uy); tg[i] += vx * f; tg[i+1] += vy * f; }
      if (!this.lk) { this.lk = []; this.lkt = []; } if (this.lk[j] !== k) { this.lk[j] = k; this.lkt[j] = this.t; }
      const br = this.bri[j], up = snap ? 1 : (this.t - this.lkt[j] < 0.7 + 0.9 * ((j * 0.618034) % 1) ? 0 : Math.min(1, dt * 0.7)), dn = snap ? 1 : Math.min(1, dt * 5); for (let i = 0; i < this.M; i++) { const d = bt[i] - br[i]; br[i] += d * (d > 0 ? up : dn); } const dt2 = (k.groups ? 1 : 0) - this.dim[j]; this.dim[j] += dt2 * (snap ? 1 : Math.min(1, dt * (dt2 > 0 ? 3 : 1.1)));
      const u = j / N, p0 = k.pal[0], p1 = k.pal[1], cc = this.col[j], ce = snap ? 1 : Math.min(1, dt * 0.8); for (let z = 0; z < 3; z++) cc[z] += ((p0[z] * (1 - u) + p1[z] * u) - cc[z]) * ce;
      const cur = this.cur[j], vel = this.vel[j], inner = j > 0 && j < N - 1, a = inner ? this.cur[j-1] : null, b = inner ? this.cur[j+1] : null, ta = inner ? this.tg[j-1] : null, tb = inner ? this.tg[j+1] : null;
      for (let i = 0; i < M2; i += 2) {
        let tx = tg[i], ty = tg[i+1];
        if (warp) { const sx = CX + (tx * ca - ty * sa) * R, sy = CY + (tx * sa + ty * ca) * R;
          const dx = sx - hx, dy = sy - hy, d2 = dx*dx + dy*dy;
          if (d2 < 90000) { const an = fa * Math.exp(-d2 / 14000), pull = 1 - 0.18 * Math.exp(-d2 / 9000) * hs, co = Math.cos(an), si = Math.sin(an);
            const fx = hx + (dx * co - dy * si) * pull - CX, fy = hy + (dx * si + dy * co) * pull - CY; tx = (fx * ca + fy * sa) / R; ty = (-fx * sa + fy * ca) / R; } }
        if (snap) { cur[i] = tx; cur[i+1] = ty; vel[i] = vel[i+1] = 0; continue; }
        // disturbances diffuse to neighbouring points and lines (deviation from rest shape is smoothed)
        const ex = cur[i] - tg[i], ey = cur[i+1] - tg[i+1]; let lx = 0, ly = 0;
        if (inner) { lx = (a[i] - ta[i]) + (b[i] - tb[i]) - 2 * ex; ly = (a[i+1] - ta[i+1]) + (b[i+1] - tb[i+1]) - 2 * ey; }
        const im2 = i >= 2 ? i - 2 : M2 - 2, ip2 = i + 2 < M2 ? i + 2 : 0;
        lx += (cur[im2] - tg[im2]) + (cur[ip2] - tg[ip2]) - 2 * ex; ly += (cur[im2+1] - tg[im2+1]) + (cur[ip2+1] - tg[ip2+1]) - 2 * ey;
        vel[i] = (vel[i] + ((tx - cur[i]) * K + lx * coup * K) * dt) * damp; vel[i+1] = (vel[i+1] + ((ty - cur[i+1]) * K + ly * coup * K) * dt) * damp;
        cur[i] += vel[i] * dt; cur[i+1] += vel[i+1] * dt;
      }
    }
  }
  fitCanvas(){
    const dpr = this.dpr = Math.min(3, window.devicePixelRatio || 1); this.cv.width = this.W * dpr; this.cv.height = this.H * dpr;
    if (!this.gl) { this.ctx = this.cv.getContext('2d', { alpha: false }); this.ctx.scale(dpr, dpr); }
  }
  setupGl(){
    // the graphics chip draws every line in one call, with a brightness of its own at every point. The 2D canvas needs a
    // stroke per line and brightness level, hundreds a frame, and dropped to 40 fps on a phone. It stays as the fallback
    // where WebGL 2 is missing, switched off (iOS Lockdown Mode), broken or emulated without a graphics chip
    const open = (cv) => cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true });
    const link = (gl) => { const pr = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, LineArt.VERT], [gl.FRAGMENT_SHADER, LineArt.FRAG]]) { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(pr, sh); }
      gl.linkProgram(pr); return pr; };
    // try it on a spare canvas first, because a canvas that has had a WebGL context can't go back to 2D. Some browsers
    // emulate the chip without saying so, and that is slower than the 2D canvas, so known emulators are refused by name
    const trial = open(document.createElement('canvas')); let good = false;
    if (trial) { const info = trial.getExtension('WEBGL_debug_renderer_info'), name = trial.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : trial.RENDERER);
      good = !/swiftshader|llvmpipe|softpipe|basic render|software/i.test(name) && trial.getProgramParameter(link(trial), trial.LINK_STATUS);
      trial.getExtension('WEBGL_lose_context')?.loseContext(); }
    const gl = this.gl = good ? open(this.cv) : null;
    if (!gl) return;
    const build = () => {
      const pr = link(gl); gl.useProgram(pr); this.un = {}; for (const u of ['turn', 'mid', 'size', 'half_', 'col']) this.un[u] = gl.getUniformLocation(pr, u);
      // one curve piece per point, drawn from that point and its two neighbours: three views of the same buffer, one point apart
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 16, 16 * i); gl.vertexAttribDivisor(i, 1); }
      gl.enable(gl.BLEND);
    };
    build();
    // phones can take the graphics context away while the page is in the background; rebuild it when it comes back
    this.cv.addEventListener('webglcontextlost', (e) => e.preventDefault());
    this.cv.addEventListener('webglcontextrestored', () => { build(); this.draw(); });
  }
  drawGl(){
    const gl = this.gl, N = this.N, M = this.M, P = M + 2, k = this.dpr; if (gl.isContextLost()) return;
    if (!this.pts || this.pts.length !== N * P * 4) { this.pts = new Float32Array(N * P * 4); this.cols = new Float32Array(N * 4); }
    // each line's points, with its last point repeated before the first and its first after the last, to close the loop
    const B = this.pts, C = this.cols; let o = 0;
    for (let j = 0; j < N; j++) {
      const p = this.cur[j], br = this.bri[j], c = this.col[j], d = this.dim[j], f = j * M;
      for (let i = -1; i <= M; i++) { const q = i < 0 ? M - 1 : i < M ? i : 0; B[o++] = p[2*q]; B[o++] = p[2*q+1]; B[o++] = br[q] * this.fade[f + q]; B[o++] = j; }
      C[4*j] = c[0] / 255; C[4*j+1] = c[1] / 255; C[4*j+2] = c[2] / 255; C[4*j+3] = (0.42 * (1 - d) + 0.34 * d) * (this.props.alpha ?? 1);
    }
    const bg = parseInt(this.BG.slice(1), 16), un = this.un;
    gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clearColor((bg >> 16) / 255, (bg >> 8 & 255) / 255, (bg & 255) / 255, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendFunc(gl.ONE, this.props.blend === 'source-over' ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
    gl.uniform2f(un.turn, Math.cos(this.ang) * this.R * k, Math.sin(this.ang) * this.R * k); gl.uniform2f(un.mid, this.CX * k, this.CY * k);
    gl.uniform2f(un.size, this.cv.width, this.cv.height); gl.uniform1f(un.half_, 0.4 * k); gl.uniform4fv(un.col, C);
    gl.bufferData(gl.ARRAY_BUFFER, B, gl.STREAM_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 10, N * P - 2);
  }
  makeRoom(){
    // keep the art airy: where lines crowd together, each one is drawn fainter, so a crossing never fills in.
    // The ink in every small patch (6 px) is added up; lines fade once a patch holds more than it has room for.
    // Dense places still look denser, just never solid. Drawings are left alone: their ribbon is meant to read as a stroke
    const N = this.N, M = this.M, M2 = M * 2;
    let snap = this.still(); if (!this.fade || this.fade.length !== N * M) { this.fade = new Float32Array(N * M).fill(1); snap = true; }
    // the fade eases toward its target, so it needn't be worked out every frame: every other one while things move,
    // every fourth once the shape has settled
    const calm = this.wDone && !(this.hs > 0.01) && this.R === this.roomR; this.roomR = this.R;
    if (!snap && (this.roomN = (this.roomN || 0) + 1) % (calm ? 4 : 2)) return;
    const dt = this.t - (this.roomT ?? this.t), ease = snap ? 1 : 1 - Math.exp(-dt * 10); this.roomT = this.t;
    const k = this.R / 6, half = Math.ceil(1.4 * k + 40), G = 2 * half + 2, top = G - 1.001, width = 0.8 * k / 6;
    // halfway by choice: a dense centre keeps a soft glow, but you can still follow single lines through it.
    // Light lines are painted over each other, not added up, so they can sit closer before they fill in.
    // Small art (beside an open card on a phone) has fewer pixels between its lines, so it gets less room
    const room = (this.props.blend === 'source-over' ? 2 : 1.2) * Math.min(1, this.R / 130);
    if (!this.ink || this.ink.length < G * G) this.ink = new Float32Array(G * G); else this.ink.fill(0);
    const ink = this.ink, fade = this.fade;
    for (let j = 0; j < N; j++) {
      const p = this.cur[j], br = this.bri[j]; let px = p[M2 - 2], py = p[M2 - 1];
      for (let i = 0; i < M; i++) {
        const x = p[2*i], y = p[2*i+1], dx = x - px, dy = y - py, w = Math.sqrt(dx*dx + dy*dy) * width * br[i];
        const gx = Math.min(top, Math.max(0, (x + px) / 2 * k + half)), gy = Math.min(top, Math.max(0, (y + py) / 2 * k + half)), ix = gx | 0, iy = gy | 0, fx = gx - ix, fy = gy - iy, q = iy * G + ix;
        ink[q] += w * (1 - fx) * (1 - fy); ink[q+1] += w * fx * (1 - fy); ink[q+G] += w * (1 - fx) * fy; ink[q+G+1] += w * fx * fy; px = x; py = y;
      }
    }
    for (let j = 0; j < N; j++) {
      const p = this.cur[j], o = j * M, keep = this.dim[j] ** 3; // cubed, so a drawing that is leaving loses its exception before its lines can bunch up
      for (let i = 0; i < M; i++) {
        const gx = Math.min(top, Math.max(0, p[2*i] * k + half)), gy = Math.min(top, Math.max(0, p[2*i+1] * k + half)), ix = gx | 0, iy = gy | 0, fx = gx - ix, fy = gy - iy, q = iy * G + ix;
        const d = (ink[q] * (1 - fx) + ink[q+1] * fx) * (1 - fy) + (ink[q+G] * (1 - fx) + ink[q+G+1] * fx) * fy;
        let v = 1; if (d > room) { v = Math.pow(room / d, 0.55); v += (1 - v) * keep; }
        fade[o + i] += (v - fade[o + i]) * ease;
      }
    }
  }
  draw(){
    const ctx = this.ctx; if (!(ctx || this.gl) || !this.cur) return;
    this.makeRoom(); if (this.gl) return this.drawGl();
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = this.BG; ctx.fillRect(0, 0, this.W, this.H);
    ctx.globalCompositeOperation = this.props.blend || 'lighter'; ctx.lineWidth = 0.8; ctx.lineJoin = 'round';
    const R = this.R, ca = Math.cos(this.ang), sa = Math.sin(this.ang), M = this.M;
    for (let j = 0; j < this.N; j++) {
      const p = this.cur[j], c = this.col[j];
      const rgb = (c[0]|0) + ',' + (c[1]|0) + ',' + (c[2]|0), dim = this.dim[j], br = this.bri[j];
      // each point has a visibility: how far a drawing's pen is down there (br) times the room it has (fade)
      const V = this.al || (this.al = new Float32Array(M)), o = j * M; let mn = 1, mxb = 0; for (let i = 0; i < M; i++) { const v = V[i] = br[i] * this.fade[o + i]; if (v < mn) mn = v; if (v > mxb) mxb = v; }
      if (mxb < 0.004) continue;
      // screen positions, worked out once per point
      const S = this.scr || (this.scr = new Float64Array(M * 2)), CX = this.CX, CY = this.CY;
      for (let q = 0; q < 2 * M; q += 2) { S[q] = CX + (p[q] * ca - p[q+1] * sa) * R; S[q+1] = CY + (p[q] * sa + p[q+1] * ca) * R; }
      const A = (0.42 * (1 - dim) + 0.34 * dim) * (this.props.alpha ?? 1);
      const ink = (al) => { ctx.strokeStyle = 'rgba(' + rgb + ',' + al.toFixed(4) + ')'; ctx.beginPath(); };
      const run = (i0, i1) => {
        const im = (i0 - 1 + M) % M; let px = S[2 * im], py = S[2 * im + 1], cx = S[2 * (i0 % M)], cy = S[2 * (i0 % M) + 1];
        ctx.moveTo((px + cx) / 2, (py + cy) / 2);
        for (let i = i0; i < i1; i++) { const q = ((i + 1) % M) * 2, nx = S[q], ny = S[q + 1]; ctx.quadraticCurveTo(cx, cy, (cx + nx) / 2, (cy + ny) / 2); cx = nx; cy = ny; }
      };
      // a line with an even visibility is one stroke. Otherwise its points are sorted into 16 brightness levels, too close
      // together to see a step, and all the stretches at one level go into one stroke: a handful per line, not one per stretch.
      // Levels above 16 are lines made brighter for a moment by density()
      if (mxb - mn < 0.02) { ink(A * (mn + mxb) / 2); run(0, M); ctx.stroke(); continue; }
      const L = this.lev || (this.lev = new Uint8Array(M)); let seen = 0;
      for (let i = 0; i < M; i++) { const l = (Math.sqrt(V[i]) * 16 + 0.5) | 0; L[i] = l; seen |= 1 << l; }
      for (let l = 1; l <= 24; l++) { if (!(seen & (1 << l))) continue;
        ink(A * l * l / 256); for (let i0 = 0; i0 < M;) { if (L[i0] !== l) { i0++; continue; } let i = i0 + 1; while (i < M && L[i] === l) i++; run(i0, i); i0 = i; } ctx.stroke(); }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  renderVals(){
    const playing = this.state.playing;
    return {
      setCanvas: this.setCanvas, rule: (this.props.caption || 'On') === 'On' ? this.state.rule : '',
      move: (e) => { const r = e.currentTarget.getBoundingClientRect(); this.mx = (e.clientX - r.left) * this.W / r.width; this.my = (e.clientY - r.top) * this.H / r.height;
        if (this.drag) { const lt = this.drag[this.drag.length - 1]; if (Math.hypot(lt[0] - this.mx, lt[1] - this.my) > 1.5) this.drag.push([this.mx, this.my, this.t]); } },
      leave: () => { this.endDrag(); this.mx = this.my = -9999; },
      down: (e) => { if (e.target.closest && e.target.closest('button')) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); this.mx = (e.clientX - r.left) * this.W / r.width; this.my = (e.clientY - r.top) * this.H / r.height; this.drag = [[this.mx, this.my, this.t]]; },
      up: () => this.endDrag(),
      reroll: () => { this.newKey(); if (this.still()) { this.step(0, true); this.draw(); } else if (!this.state.playing) { this.setState({ playing: true }, () => this.loop()); } },
      toggle: () => this.setState({ playing: !playing }, () => { if (this.running()) this.loop(); }),
      toggleLabel: playing ? 'Pause the animation' : 'Play the animation', toggleText: playing ? 'PAUSE' : 'PLAY'
    };
  }

  // mount: canvas element, size in css px, center and radius; host receives the mouse
  mount(cv, host, o){
    this.W = o.W; this.H = o.H; this.CX = o.CX ?? o.W / 2; this.CY = o.CY ?? o.H / 2; this.R = o.R ?? Math.min(o.W, o.H) * 0.41; this.BG = o.BG || '#030405';
    cv.style.width = this.W + 'px'; cv.style.height = this.H + 'px';
    const h = this.renderVals(), ev = (f) => (e) => f({ clientX: e.clientX, clientY: e.clientY, button: e.button, currentTarget: cv, target: e.target, preventDefault: () => e.preventDefault() });
    if (host && o.interactive !== false) {
      host.addEventListener('mousemove', ev(h.move)); host.addEventListener('mouseleave', ev(h.leave));
      host.addEventListener('mousedown', (e) => { if (e.target.closest && e.target.closest('a,button,input')) return; ev(h.down)(e); });
      window.addEventListener('mouseup', ev(h.up));
    }
    this.state.playing = true; this.setCanvas(cv);
    // only animate while on screen, so several artboards can share a page
    if ('IntersectionObserver' in window) { this.io = new IntersectionObserver((es) => { const v = es[0].isIntersecting; if (v !== this.state.playing) this.setState({ playing: v }, () => { if (this.running()) this.loop(); }); }); this.io.observe(cv); }
    return this;
  }
  // full-page use: mouse input and resizing with the window
  mountPage(cv, host, o){
    this.W = o.W; this.H = o.H; this.CX = o.CX; this.CY = o.CY; this.R = o.R; this.BG = o.BG || '#030405';
    cv.style.width = this.W + 'px'; cv.style.height = this.H + 'px';
    const h = this.renderVals(), skip = (e) => e.target.closest && e.target.closest('a,button,input,.card');
    // the mouse steers and draws. A finger (or pen) only steers, from when it lands on the art until it lifts
    const mouse = (e) => e.pointerType === 'mouse';
    const ev = (e) => ({ clientX: e.clientX, clientY: e.clientY, button: e.button, currentTarget: cv, target: e.target, preventDefault: () => e.preventDefault() });
    host.addEventListener('pointermove', (e) => { if (!mouse(e)) { if (e.pointerId === this.finger) h.move(ev(e)); return; } if (skip(e) && !this.drag) { h.leave(); return; } h.move(ev(e)); });
    host.addEventListener('pointerleave', (e) => { if (mouse(e)) h.leave(); });
    host.addEventListener('pointerdown', (e) => {
      if (mouse(e)) { if (!skip(e)) h.down(ev(e)); return; }
      if (e.target !== cv || skip(e) || !e.isPrimary) return;
      this.finger = e.pointerId; h.move(ev(e));
      // the swirl starts under the finger, instead of sweeping over from where the last touch ended
      if (!(this.hs > 0.05)) { this.hx = this.mx; this.hy = this.my; }
    });
    // holding a finger still on the art brings up iOS's text selection magnifier, and user-select: none alone
    // hasn't stopped it in every iOS version (webkit.org bugs 231161 and 296492).
    // The price is that a pinch on the art no longer zooms; one that starts on text still does. Touches at the sides are
    // left to the browser, for its back and forward swipes. While text is open beside the art nothing is blocked (o.hold),
    // because that would also keep a second finger from scrolling the text; user-select: none has to do there
    cv.addEventListener('touchstart', (e) => { const x = e.changedTouches[0].clientX; if (e.cancelable && e.touches.length === 1 && (!o.hold || o.hold()) && x > 24 && x < window.innerWidth - 24) e.preventDefault(); }, { passive: false });
    const end = (e) => {
      if (!mouse(e)) { if (e.pointerId === this.finger) { this.finger = null; h.leave(); } return; }
      const had = !!this.drag; h.up();
      // with reduced motion nothing animates, so the drawing replaces the shape in one step, 3 s after the last stroke
      if (had && this.still()) { clearTimeout(this.stillT); this.stillT = setTimeout(() => { this.newKey(); this.step(0, true); this.draw(); }, 3000); }
    };
    // a click or tap anywhere on the page, but not a drag, a scroll or a long hold
    let at = null;
    host.addEventListener('pointerdown', (e) => { at = e.isPrimary && !e.button ? { x: e.clientX, y: e.clientY, ts: e.timeStamp } : null; }, true);
    host.addEventListener('pointermove', (e) => { if (at && Math.hypot(e.clientX - at.x, e.clientY - at.y) > 8) at = null; });
    host.addEventListener('pointerup', (e) => { const a = at; at = null; if (!a || !e.isPrimary || e.timeStamp - a.ts > 500) return;
      const o = cv.getBoundingClientRect(), x = a.x - o.left, y = a.y - o.top; // on a phone the art scrolls with the page
      this.press = { x, y, t: this.t }; this.nudge(x, y); this.look(x, y, 1.5, 0.5); });
    window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    this.state.playing = true; this.setCanvas(cv);
    document.addEventListener('visibilitychange', () => { const v = !document.hidden; if (v !== this.state.playing) this.setState({ playing: v }, () => { if (this.running()) this.loop(); }); });
    return this;
  }
  resize(W, H){
    this.W = W; this.H = H;
    this.cv.style.width = W + 'px'; this.cv.style.height = H + 'px';
    this.fitCanvas(); this.draw();
  }
}
// the dark look's colours: pale amber, ice and rose, added together on black
LineArt.PALETTES = [[[245,196,122],[224,118,62]], [[232,238,242],[150,190,214]], [[243,214,160],[230,236,240]], [[206,226,234],[120,170,190]], [[240,200,150],[200,120,140]]];
// a, b and c are neighbouring points (x, y, visibility, line number). Each piece is the same curve the 2D canvas draws: from
// halfway a-b to halfway b-c, pulled toward b, in 4 steps. Neighbouring pieces meet edge to edge, so joints don't show
LineArt.VERT = `#version 300 es
precision highp float;
layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c;
uniform vec2 turn, mid, size; uniform float half_; uniform vec4 col[80];
flat out vec3 rgb; out float vis, off;
vec2 px(vec2 p) { return mid + vec2(p.x * turn.x - p.y * turn.y, p.x * turn.y + p.y * turn.x); }
void main() {
  if (a.w != c.w) { gl_Position = vec4(2, 2, 0, 1); return; } // between two lines
  vec2 B = px(b.xy), A = (px(a.xy) + B) * .5, C = (B + px(c.xy)) * .5;
  float t = float(gl_VertexID / 2) / 4., side = float(gl_VertexID % 2) * 2. - 1.;
  vec2 d = mix(B - A, C - B, t) * 2., e = (A - 2. * B + C) * 2.; float len = max(length(d), 1e-4), bend = (d.x * e.y - d.y * e.x) / (len * len * len);
  off = side * (half_ + .75); d /= len;
  if (off * bend > 1.) off = 1. / bend; // on the inside of a tight turn, stop at the turn's centre so the strip doesn't fold over itself
  vec2 p = mix(mix(A, B, t), mix(B, C, t), t) + vec2(-d.y, d.x) * off;
  vec4 k = col[int(b.w)]; rgb = k.rgb; vis = k.a * mix(mix(a.z + b.z, b.z * 2., t), mix(b.z * 2., b.z + c.z, t), t) * .5;
  gl_Position = vec4(p.x / size.x * 2. - 1., 1. - p.y / size.y * 2., 0, 1);
}`;
// how much of this pixel the line covers, from the distance to its middle
LineArt.FRAG = `#version 300 es
precision highp float;
flat in vec3 rgb; in float vis, off; uniform float half_; out vec4 o;
void main() { float a = vis * clamp(min(off + .5, half_) - max(off - .5, -half_), 0., 1.); o = vec4(rgb * a, a); }`;
// how hard a click pushes the lines, in shape radii per second
LineArt.PUSH = 1;
// how far the near side reaches toward something it noticed, in shape radii
LineArt.REACH = 0.45;
// distance from a point to a box, 0 inside it
LineArt.apart = (b, x, y) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3]));
// how much of the reach a point takes part in, from where it sits: -1 the far side, 0 the middle, 1 the near side
LineArt.stretch = (s) => { const q = Math.max(0, 1 + s) / 2; return 0.15 + 0.85 * q * q * q * q; };
window.LineArt = LineArt;
})();
