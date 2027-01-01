// Line-art engine for jowch.github.io: fine lines on a Fourier series that bend from shape to shape.
// Drag on it to draw; the next shape is built from your drawing.
(function(){
class Shim { constructor(p){ this.props = p || {}; this.state = {}; } setState(o, cb){ Object.assign(this.state, o); if (this.onState) this.onState(this.state); cb && cb(); } }
class LineArt extends Shim {
  constructor(p){
    super(p);
    this.M = 360; this.t = 0; this.last = 0; this.ang = 0; this.spin = 0;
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
    // the last three seconds of mouse movement: hashed into the seed, and read for a few gesture features
    const sts = (this.strokes || []).filter(st => this.t - st.end <= 60); this.strokes = [];
    const multi = sts.some(st => st.len > 0);
    const tr = []; const loop = false; let h = (Date.now() % 100000000) >>> 0, speed = 0, wind = 0, len = 0;
    for (let q = 0; q < tr.length; q++) { h = Math.imul(h ^ ((tr[q][0] >> 3) * 73856093 ^ (tr[q][1] >> 3) * 19349663), 0x5bd1e995) >>> 0;
      if (q > 0) { const dx = tr[q][0] - tr[q-1][0], dy = tr[q][1] - tr[q-1][1]; len += Math.hypot(dx, dy); if (q > 1) { const px = tr[q-1][0] - tr[q-2][0], py = tr[q-1][1] - tr[q-2][1]; if ((dx || dy) && (px || py)) wind += Math.atan2(px * dy - py * dx, px * dx + py * dy); } } }
    const gest = tr.length >= 12 && len > 150; if (gest) { speed = len / Math.max(0.5, tr[tr.length - 1][2] - tr[0][2]); wind /= Math.PI * 2; }
    const seed = h; this.seed = seed;
    const M = this.M, TAU = Math.PI * 2, base = new Float32Array(M * 2);
    const src = this.props.rules || 'Mix';
    const classic = ['superformula', 'superformula', 'ellipse', 'polygon', 'rose', 'lissajous', 'circle'];
    this.gest = gest;
    const kinds = src === 'Invented formulas' ? ['formula', 'formula', 'epicycles'] : src === 'Cellular automata' ? ['automaton'] : src === 'Classic shapes' ? classic : ['formula', 'formula', 'epicycles', 'automaton'];
    let kind = 'curve';
    let label = '', gens = null, shapes = null, lawForce = null;
    const f2 = (v) => (+v).toFixed(2);
    const polar = (f) => { let mx = 0; const rs = []; for (let i = 0; i < M; i++) { const r = Math.min(4, Math.max(0, f(TAU * i / M))); rs.push(r); } for (let pass = 0; pass < 3; pass++) { const c = rs.slice(); for (let i = 0; i < M; i++) { let a = 0; for (let w = -3; w <= 3; w++) a += c[(i + w + M) % M]; rs[i] = a / 7; } } rs.forEach(r => { mx = Math.max(mx, r); }); rs.forEach((r, i) => { const ph = TAU * i / M; base[2*i] = Math.cos(ph) * r / mx; base[2*i+1] = Math.sin(ph) * r / mx; }); };
    if (kind === 'curve') {
      // one process: a few circles rolling on circles (a short Fourier series); speeds 1 + m·n give m-fold symmetry
      const m = Math.floor(this.rnd(2, 9)), n = gest ? 2 + Math.min(2, Math.floor(len / 700)) : 1 + Math.floor(this.rnd(1, 4)), amp = gest ? 0.7 + 0.6 * Math.min(1, speed / 900) : 1, fs = [1], as = [1], ps = [0];
      while (fs.length < n) { const f = 1 + m * Math.floor(this.rnd(1, 4)) * (this.rand() < 0.5 ? -1 : 1); if (fs.includes(f) || Math.abs(f) > 16) continue; fs.push(f); as.push(amp * this.rnd(0.12, 0.45) / Math.pow(fs.length - 1, 0.6)); ps.push(this.rnd(0, TAU)); }
      const sy = this.synth(fs.map((f, q) => [f, as[q] * Math.cos(ps[q]), as[q] * Math.sin(ps[q])])); for (let i = 0; i < 2 * M; i++) base[i] = sy.base[i] / sy.mx;
      label = 'z = ' + fs.map((f, q) => (q ? f2(as[q]) + '·' : '') + 'e^(' + (f === 1 ? '' : f === -1 ? '-' : f) + 'iθ)').join(' + ');
    } else if (kind === 'formula') {
      // a tiny grammar: waves, spikes, products and warps of the angle
      const mk = (d) => {
        const r = this.rand();
        if (d <= 0 || r < 0.4) { const k = Math.floor(this.rnd(2, 10)), A = this.rnd(0.1, 0.4), ph = this.rnd(0, TAU);
          return { f: (t) => A * Math.cos(k * t + ph), s: f2(A) + '·cos(' + k + 'θ)' }; }
        if (r < 0.58) { const k = Math.floor(this.rnd(2, 8)), A = this.rnd(0.2, 0.6), pw = Math.floor(this.rnd(2, 7));
          return { f: (t) => A * Math.pow(Math.abs(Math.cos(k * t / 2)), pw), s: f2(A) + '·|cos(' + (k % 2 ? k + 'θ/2' : (k / 2 === 1 ? '' : k / 2) + 'θ') + ')|^' + pw }; }
        if (r < 0.78) { const a = mk(d - 1), b = mk(d - 1); return { f: (t) => 2.2 * a.f(t) * b.f(t), s: '(' + a.s + ')·(' + b.s + ')' }; }
        const a = mk(d - 1), m = Math.floor(this.rnd(1, 6)), B = this.rnd(0.3, 1.2);
        const w = '(θ+' + f2(B) + '·sin(' + (m === 1 ? '' : m) + 'θ))'; return { f: (t) => a.f(t + B * Math.sin(m * t)), s: a.s.replace(/(\d*)θ/g, (x, c) => (c ? c + '·' : '') + w) };
      };
      const terms = []; const nT = this.rand() < 0.5 ? 1 : 2; for (let q = 0; q < nT; q++) terms.push(mk(2));
      const raw = []; for (let i = 0; i < M; i++) { const t = TAU * i / M; raw.push(terms.reduce((a, e) => a + e.f(t), 0)); }
      const lo = Math.min(...raw), hi = Math.max(...raw), span = Math.max(1e-3, hi - lo);
      let q = 0; polar(() => { const v = raw[q++ % M]; return 0.45 + 0.55 * (v - lo) / span; });
      label = 'r = ' + terms.map(e => e.s).join(' + ');
    } else if (kind === 'epicycles') {
      // sum of a few rotating circles; frequencies 1 + m·n give m-fold symmetry
      const m = Math.floor(this.rnd(3, 9)), n = this.rand() < 0.5 ? 2 : 3, fs = [1], as = [1], ps = [0];
      for (let q = 1; q < n; q++) { let nn = 0; do { nn = Math.floor(this.rnd(1, 3)) * (this.rand() < 0.5 ? -1 : 1); } while (fs.includes(1 + m * nn)); fs.push(1 + m * nn); as.push(this.rnd(0.12, 0.42) / q); ps.push(this.rnd(0, TAU)); }
      let mx = 0; for (let i = 0; i < M; i++) { const t = TAU * i / M; let x = 0, y = 0; for (let q = 0; q < n; q++) { x += as[q] * Math.cos(fs[q] * t + ps[q]); y += as[q] * Math.sin(fs[q] * t + ps[q]); } base[2*i] = x; base[2*i+1] = y; mx = Math.max(mx, Math.hypot(x, y)); }
      for (let i = 0; i < 2 * M; i++) base[i] /= mx;
      label = (gest ? 'from your gesture: ' + Math.round(speed) + ' px/s, ' + (wind >= 0 ? '+' : '') + wind.toFixed(1) + ' turns   ·   ' : '') + 'z = ' + fs.map((f, q) => (q ? f2(as[q]) + '·' : '') + 'e^(' + (f === 1 ? '' : f) + 'iθ)').join(' + ');
    } else if (kind === 'automaton') {
      // an elementary cellular automaton on a ring of cells; each line is one generation
      const W = Math.floor(this.rnd(7, 12)), G = Math.floor(this.rnd(12, 24));
      let rule = 0, rows = null, single = false;
      for (let tries = 0; tries < 30; tries++) {
        rule = Math.floor(this.rnd(1, 255)); single = this.rand() < 0.45;
        let row = new Uint8Array(W); if (single) row[W >> 1] = 1; else for (let i = 0; i < W; i++) row[i] = this.rand() < 0.5 ? 1 : 0;
        rows = [row]; for (let g = 1; g < G; g++) { const nx = new Uint8Array(W); for (let i = 0; i < W; i++) { const c = (row[(i - 1 + W) % W] << 2) | (row[i] << 1) | row[(i + 1) % W]; nx[i] = (rule >> c) & 1; } rows.push(nx); row = nx; }
        let dens = 0, change = 0; for (let g = G / 2 | 0; g < G; g++) for (let i = 0; i < W; i++) { dens += rows[g][i]; change += rows[g][i] !== rows[g - 2][i] ? 1 : 0; }
        const cells = (G - (G / 2 | 0)) * W; dens /= cells; change /= cells;
        if (dens > 0.2 && dens < 0.8 && change > 0.1) break;
      }
      // the automaton decides the formula: live cells switch harmonics on, one generation per line
      const m = this.rand() < 0.75 ? Math.floor(this.rnd(2, 7)) : 1, amps = [], phs = [];
      for (let c = 0; c < W; c++) { amps.push(this.rnd(0.5, 1) * 0.5 / Math.pow(c + 1, 1.1) * ((m === 1 ? c + 2 : m * (c + 1)) <= 18 ? 1 : 0)); phs.push(this.rand() < 0.5 ? 0 : Math.PI / (m * (c + 1) + (m === 1 ? 1 : 0))); }
      shapes = new Float32Array(G * M * 2);
      for (let g = 0; g < G; g++) {
        const rs = new Float32Array(M); let lo = 1e9, hi = -1e9;
        for (let i = 0; i < M; i++) { const t = TAU * i / M; let v = 0; for (let c = 0; c < W; c++) if (rows[g][c]) { const k = m === 1 ? c + 2 : m * (c + 1); v += amps[c] * Math.cos(k * t + phs[c]); } rs[i] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
        const span = Math.max(0.35, hi - lo);
        let mx = 0; for (let i = 0; i < M; i++) { const r = 0.55 + 0.45 * (rs[i] - lo) / span; rs[i] = r; mx = Math.max(mx, r); }
        for (let i = 0; i < M; i++) { const ph = TAU * i / M; shapes[(g * M + i) * 2] = Math.cos(ph) * rs[i] / mx; shapes[(g * M + i) * 2 + 1] = Math.sin(ph) * rs[i] / mx; }
      }
      shapes.G = G;
      for (let i = 0; i < 2 * M; i++) base[i] = shapes[i];
      label = 'rule ' + rule + ' picks the waves  ·  ' + W + ' harmonics of ' + (m === 1 ? 'θ' : m + 'θ') + '  ·  ' + G + ' generations  ·  ' + (single ? 'one live cell' : 'random start');
    } else if (kind === 'superformula') {
      const m = Math.floor(this.rnd(2, 9)), n1 = +this.rnd(1.4, 4).toFixed(2), n2 = +this.rnd(0.6, 3.5).toFixed(2), n3 = +this.rnd(0.6, 3.5).toFixed(2);
      polar(ph => Math.pow(Math.pow(Math.abs(Math.cos(m*ph/4)), n2) + Math.pow(Math.abs(Math.sin(m*ph/4)), n3) || 1e-6, -1/n1));
      label = 'superformula  m=' + m + '  n=(' + n1 + ', ' + n2 + ', ' + n3 + ')';
    } else if (kind === 'ellipse') {
      const e = +this.rnd(0.3, 0.75).toFixed(2);
      for (let i = 0; i < M; i++) { const ph = TAU * i / M; base[2*i] = Math.cos(ph); base[2*i+1] = Math.sin(ph) * e; }
      label = 'ellipse  aspect=' + e;
    } else if (kind === 'polygon') {
      const n = Math.floor(this.rnd(3, 8)), soft = +this.rnd(0.18, 0.45).toFixed(2);
      polar(ph => { const sec = TAU / n, a = ((ph % sec) + sec) % sec - sec / 2; return (Math.cos(Math.PI / n) / Math.cos(a)) * (1 - soft) + soft; });
      label = 'polygon  sides=' + n + '  softness=' + soft;
    } else if (kind === 'rose') {
      const k = Math.floor(this.rnd(2, 9)), d = +this.rnd(0.1, 0.4).toFixed(2);
      polar(ph => 1 - d + d * Math.cos(k * ph));
      label = 'rose  petals=' + k + '  depth=' + d;
    } else if (kind === 'lissajous') {
      const a = Math.floor(this.rnd(1, 3)), b = a + 1, ph0 = +this.rnd(0.3, 1.3).toFixed(2);
      for (let i = 0; i < M; i++) { const u = TAU * i / M; base[2*i] = Math.cos(a * u + ph0); base[2*i+1] = Math.sin(b * u) * 0.8; }
      label = 'lissajous  ' + a + ':' + b + '  phase=' + ph0;
    } else {
      for (let i = 0; i < M; i++) { const ph = TAU * i / M; base[2*i] = Math.cos(ph); base[2*i+1] = Math.sin(ph); }
      label = 'circle';
    }
    if (gest) lawForce = 'nested';
    const law = lawForce || this.pick(['nested', 'nested', 'ring', 'geometric']);
    const r0 = +this.rnd(0.12, 0.45).toFixed(2);
    const off = gens || gest ? 0 : law === 'ring' ? +this.rnd(0.3, 0.5).toFixed(2) : (this.rand() < 0.35 ? +this.rnd(0.05, 0.2).toFixed(2) : 0);
    const turn = gest ? +(this.rnd(0.008, 0.025) * (wind < 0 ? -1 : 1)).toFixed(3) : gens ? +(this.rnd(0, 0.012) * (this.rand() < 0.5 ? -1 : 1)).toFixed(3) : +(this.rnd(0.02, 0.1) * (this.rand() < 0.5 ? -1 : 1)).toFixed(3);
    const palettes = this.props.palettes || [[[245,196,122],[224,118,62]], [[232,238,242],[150,190,214]], [[243,214,160],[230,236,240]], [[206,226,234],[120,170,190]], [[240,200,150],[200,120,140]]];
    const pal = this.pick(palettes);
    const cx = inside ? Math.max(-200, Math.min(200, this.mx - this.CX)) : 0, cy = inside ? Math.max(-120, Math.min(120, this.my - this.CY)) : 0;
    let groups = null;
    if (multi) { groups = this.buildGroups(sts); label = 'your drawing (' + sts.length + (sts.length === 1 ? ' stroke' : ' strokes') + ') as one loop of ' + groups[0].K * 2 + ' circles'; }
    return { kind, base, gens, shapes, groups, law, cx, cy, r0, off, turn, pal, rings: this.rand() < 0.7 ? 1 : 2, spin: multi ? 0 : gest && Math.abs(wind) > 0.3 ? Math.sign(wind) * this.rnd(0.025, 0.06) : this.rnd(-0.05, 0.05),
      label: label + '   ·   seed ' + seed };
  }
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
    const u = N > 1 ? j / (N - 1) : 0;
    const mx = this.modX ?? 0.5, my = this.modY ?? 0.5; const r0 = Math.min(0.85, Math.max(0.05, k.r0 * (0.45 + 1.1 * my)));
    let s = k.law === 'nested' ? r0 + (1 - r0) * u : k.law === 'ring' ? 1 - k.off : Math.pow(r0 * 0.6, 1 - u);
    const bend = 0.2 + 1.6 * mx; const turn = k.law === 'ring' ? k.rings * Math.PI * 2 / N * Math.sign(k.turn) : k.turn * bend;
    const offM = k.off * (0.6 + 0.8 * my);
    let ax = 0, ay = 0; if (offM) { for (let q = 0; q < N; q++) { ax += Math.cos(q * turn); ay += Math.sin(q * turn); } ax *= offM / N; ay *= offM / N; }
    const th = j * turn, tw = k.law === 'ring' ? th * (bend - 1) * 0.6 : 0, c = Math.cos(th + tw), sn = Math.sin(th + tw), ox = Math.cos(th) * offM - ax, oy = Math.sin(th) * offM - ay;
    let g0 = null, g1 = null, gf = 0; if (k.gens) { const G = k.gens.G, gg = u * (G - 1), gi = Math.min(G - 2, Math.floor(gg)); gf = gg - gi; g0 = gi * this.M; g1 = g0 + this.M; gf = gf * gf * (3 - 2 * gf); }
    const ca = k.gens ? k.gens.amp * (1 - r0) / Math.max(1, N - 1) : 0;
    let sh0 = -1, sh1 = -1, sf = 0; if (k.shapes) { const G = k.shapes.G, gg = u * (G - 1), gi = Math.min(G - 2, Math.floor(gg)); sf = gg - gi; sf = sf * sf * (3 - 2 * sf); sh0 = gi * this.M * 2; sh1 = sh0 + this.M * 2; }
    for (let i = 0; i < this.M; i++) { if (sh0 >= 0) { this._bx = k.shapes[sh0 + 2*i] * (1 - sf) + k.shapes[sh1 + 2*i] * sf; this._by = k.shapes[sh0 + 2*i + 1] * (1 - sf) + k.shapes[sh1 + 2*i + 1] * sf; } const gv = g0 === null ? 0 : k.gens[g0 + i] * (1 - gf) + k.gens[g1 + i] * gf; if (bt) { const b = Math.min(1, Math.max(0, (gv + 0.15) / 0.3)); bt[i] = g0 === null ? 1 : b * b * (3 - 2 * b); } const gm = s + ca * gv; const bx = (sh0 >= 0 ? this._bx : k.base[2*i]) * gm, by = (sh0 >= 0 ? this._by : k.base[2*i+1]) * gm; out[2*i] = bx * c - by * sn + ox; out[2*i+1] = bx * sn + by * c + oy; }
  }
  ensure(N){
    if (this.N === N) return;
    this.N = N; this.cur = []; this.vel = []; this.tg = []; this.col = []; this.bri = []; this.bt = new Float32Array(this.M); this.dim = new Float32Array(N); this.w = new Float32Array(N * this.M).fill(1); this.w2 = new Float32Array(N * this.M); this.tgp = new Float32Array(this.M * 2);
    for (let j = 0; j < N; j++) { const a = new Float32Array(this.M * 2); this.target(this.key, j, N, a); this.cur.push(a); this.vel.push(new Float32Array(this.M * 2)); this.tg.push(Float32Array.from(a)); this.col.push(this.mix(this.key.pal, j / N)); const b = new Float32Array(this.M); this.target(this.key, j, N, a, b); this.bri.push(b); this.dim[j] = this.key.gens ? 1 : 0; }
  }
  mix(pal, u){ return [0,1,2].map(z => pal[0][z] * (1 - u) + pal[1][z] * u); }
  newKey(){ this.prevKey = this.key; this.key = this.makeKey(); this.keyT = this.t; this.key.t0 = this.t; this.setState({ rule: this.key.label }); this.seedRipple(); }
  endDrag(){
    // a click-and-drag stroke is kept and used for the next shape
    const d = this.drag; this.drag = null; if (!d || d.length < 2) return;
    let len = 0; for (let q = 1; q < d.length; q++) len += Math.hypot(d[q][0] - d[q-1][0], d[q][1] - d[q-1][1]);
    this.strokes = (this.strokes || []).filter(st => this.t - st.end <= 60); this.strokes.push({ pts: d, len, end: this.t });
  }
  seedRipple(){
    // each point switches to the new shape when a ripple from the cursor (or the center) reaches it
    if (!this.cur) return; const N = this.N, M = this.M, R = this.R, ca = Math.cos(this.ang), sa = Math.sin(this.ang);
    const inside = this.mx > -5000, ox = inside ? this.mx : this.CX + (this.ccx || 0), oy = inside ? this.my : this.CY + (this.ccy || 0);
    if (!this.delay || this.delay.length !== N * M) this.delay = new Float32Array(N * M);
    for (let j = 0; j < N; j++) { const p = this.cur[j]; for (let i = 0; i < M; i++) { const x = this.CX + (p[2*i] * ca - p[2*i+1] * sa) * R - ox, y = this.CY + (p[2*i] * sa + p[2*i+1] * ca) * R - oy; this.delay[j * M + i] = Math.sqrt(x*x + y*y) / 320; } }
  }
  seedInk(){
    if (!this.w) return; const N = this.N, M = this.M; this.w.fill(0);
    let j0 = Math.floor(Math.random() * N), i0 = Math.floor(Math.random() * M);
    if (this.mx > -5000 && this.cur) { const R = this.R, ca = Math.cos(this.ang), sa = Math.sin(this.ang); let best = 1e12;
      for (let j = 0; j < N; j++) { const p = this.cur[j]; for (let i = 0; i < M; i++) { const x = this.CX + (p[2*i] * ca - p[2*i+1] * sa) * R - this.mx, y = this.CY + (p[2*i] * sa + p[2*i+1] * ca) * R - this.my, d = x*x + y*y; if (d < best) { best = d; j0 = j; i0 = i; } } } }
    for (let dj = -3; dj <= 3; dj++) for (let di = -5; di <= 5; di++) { const j = j0 + dj; if (j < 0 || j >= N) continue; this.w[j * M + ((i0 + di + M) % M)] = 1; }
  }
  diffuse(dt){
    // Fisher-KPP: the new shape diffuses and grows, so it spreads as a soft front like ink
    const N = this.N, M = this.M, D = 14 * (this.props.diffusion ?? 5), r = 5; let w = this.w, w2 = this.w2;
    const subs = Math.max(1, Math.ceil(dt * D * 4 / 0.8)), h = dt / subs;
    for (let s = 0; s < subs; s++) {
      for (let j = 0; j < N; j++) { const jm = j > 0 ? j - 1 : j, jp = j < N - 1 ? j + 1 : j;
        for (let i = 0; i < M; i++) { const im = i > 0 ? i - 1 : M - 1, ip = i < M - 1 ? i + 1 : 0, c = w[j * M + i];
          const lap = w[j * M + im] + w[j * M + ip] + w[jm * M + i] + w[jp * M + i] - 4 * c;
          w2[j * M + i] = Math.min(1, c + h * (D * lap + r * c * (1 - c))); } }
      const tmp = w; w = w2; w2 = tmp; }
    this.w = w; this.w2 = w2;
  }
  start(){
    if (this.cv === this.boundCv) return;
    this.boundCv = this.cv;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cv.width = this.W * dpr; this.cv.height = this.H * dpr; this.ctx = this.cv.getContext('2d'); this.ctx.scale(dpr, dpr);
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
    const f = (ts) => {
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
    const wave = 2.2, R = this.R, snap = this.still() || !!init;
    const steer = false, part = (this.props.fold ?? 3) > 0; const inside = this.mx > -5000; const gx = inside && steer ? this.mx / this.W : 0.5, gy = inside && steer ? this.my / this.H : 0.5, ke = snap ? 1 : Math.min(1, dt * 1.5); this.modX = (this.modX ?? 0.5) + (gx - (this.modX ?? 0.5)) * ke; this.modY = (this.modY ?? 0.5) + (gy - (this.modY ?? 0.5)) * ke; this.hs = (this.hs || 0) + ((inside && part ? 1 : 0) - (this.hs || 0)) * Math.min(1, dt * 3); if (inside) { if (this.hx < -5000) { this.hx = this.mx; this.hy = this.my; } this.hx += (this.mx - this.hx) * Math.min(1, dt * 6); this.hy += (this.my - this.hy) * Math.min(1, dt * 6); }
    this.spin += (this.key.spin - this.spin) * Math.min(1, dt * 0.5); this.ang += this.spin * dt;
    // mouse trail (for gesture seeds), idle breathing, and a quicker change when you come back
    if (!snap) { const here = this.mx > -5000;
      if (here) { if ((this.awayT || 0) > 6 && this.t - this.keyT > 2) this.newKey(); this.awayT = 0; } else this.awayT = (this.awayT || 0) + dt;
      this.idle = (this.idle || 0) + (((this.awayT || 0) > 3 ? 1 : 0) - (this.idle || 0)) * Math.min(1, dt * 0.5); }
    const breath = 1 + 0.03 * (this.idle || 0) * Math.sin(this.t * Math.PI * 2 / 7);
    const ca = Math.cos(this.ang), sa = Math.sin(this.ang);
    { const fl = (this.props.follow ?? 5) / 10, on = this.mx > -5000 && fl > 0;
      // inside the central box the shape leans toward the cursor; past the box it lets go and drifts home to the center
      let gx = 0, gy = 0, back = true;
      if (on) { const rx = this.mx - this.CX, ry = this.my - this.CY, ex = Math.max(0, Math.abs(rx) - 200) / 160, ey = Math.max(0, Math.abs(ry) - 120) / 160, out = Math.min(1, Math.hypot(ex, ey)), keep = 1 - out * out * (3 - 2 * out);
        gx = Math.max(-200, Math.min(200, rx)) * keep; gy = Math.max(-120, Math.min(120, ry)) * keep; back = keep < 0.5; }
      const ce = snap ? 1 : 1 - Math.exp(-dt * (back ? 0.6 : 0.25 + 1.2 * fl)); this.ccx = (this.ccx ?? 0) + (gx - (this.ccx ?? 0)) * ce; this.ccy = (this.ccy ?? 0) + (gy - (this.ccy ?? 0)) * ce; }
    const diffuseMode = true;
    if (snap || !this.delay || this.delay.length !== this.w.length) this.w.fill(1);
    else { const el = this.t - this.keyT, w = this.w, dl = this.delay; for (let q = 0; q < w.length; q++) { const x = Math.min(1, Math.max(0, (el - dl[q]) / 0.9)); w[q] = x; } }
    const coup = 2, fa = 0.16 * (this.props.fold ?? 3) * (this.hs || 0);
    for (let j = 0; j < N; j++) {
      let k, lw = 1, useB2 = false;
      if (diffuseMode && !snap) {
        k = this.key; const tg = this.tg[j]; this.target(this.key, j, N, tg, this.bt);
        let mn = 1, sum = 0; for (let i = 0; i < this.M; i++) { const v = this.w[j * this.M + i]; mn = Math.min(mn, v); sum += v; } lw = sum / this.M;
        if (mn < 0.999) { const tp = this.tgp; if (!this.bt2 || this.bt2.length !== this.M) this.bt2 = new Float32Array(this.M); this.target(this.prevKey, j, N, tp, this.bt2); for (let i = 0; i < this.M; i++) { const v = this.w[j * this.M + i], e = v * v * (3 - 2 * v); tg[2*i] = tp[2*i] + (tg[2*i] - tp[2*i]) * e; tg[2*i+1] = tp[2*i+1] + (tg[2*i+1] - tp[2*i+1]) * e; } }
        if (lw < 0.5) { k = this.prevKey; useB2 = mn < 0.999; }
      } else {
        const live = snap || this.t - this.keyT >= (j / N) * wave;
        k = live ? this.key : this.prevKey; this.target(k, j, N, this.tg[j], this.bt);
      }
      const tg = this.tg[j], bt = useB2 ? this.bt2 : this.bt;
      { const ox = (this.ccx * ca + this.ccy * sa) / R, oy = (-this.ccx * sa + this.ccy * ca) / R; for (let i = 0; i < this.M * 2; i += 2) { tg[i] = tg[i] * breath + ox; tg[i+1] = tg[i+1] * breath + oy; } }
      if (!this.lk) { this.lk = []; this.lkt = []; } if (this.lk[j] !== k) { this.lk[j] = k; this.lkt[j] = this.t; }
      const br = this.bri[j], up = snap ? 1 : (this.t - this.lkt[j] < 0.7 + 0.9 * ((j * 0.618034) % 1) ? 0 : Math.min(1, dt * 0.7)), dn = snap ? 1 : Math.min(1, dt * 5); for (let i = 0; i < this.M; i++) { const d = bt[i] - br[i]; br[i] += d * (d > 0 ? up : dn); } const dt2 = (k.gens || k.groups ? 1 : 0) - this.dim[j]; this.dim[j] += dt2 * (snap ? 1 : Math.min(1, dt * (dt2 > 0 ? 3 : 1.1)));
      const c = this.mix(k.pal, j / N), cc = this.col[j]; for (let z = 0; z < 3; z++) cc[z] += (c[z] - cc[z]) * (snap ? 1 : Math.min(1, dt * 0.8));
      const cur = this.cur[j], vel = this.vel[j];
      for (let i = 0; i < this.M * 2; i += 2) {
        let tx = tg[i], ty = tg[i+1];
        const sx = this.CX + (tx * ca - ty * sa) * R, sy = this.CY + (tx * sa + ty * ca) * R;
        const dx = sx - this.hx, dy = sy - this.hy, d2 = dx*dx + dy*dy;
        if (this.hs > 0.001 && d2 < 90000) { const a = fa * Math.exp(-d2 / 14000), pull = 1 - 0.18 * Math.exp(-d2 / 9000) * this.hs, co = Math.cos(a), si = Math.sin(a);
          const fx = this.hx + (dx * co - dy * si) * pull - this.CX, fy = this.hy + (dx * si + dy * co) * pull - this.CY; tx = (fx * ca + fy * sa) / R; ty = (-fx * sa + fy * ca) / R; }
        if (snap) { cur[i] = tx; cur[i+1] = ty; vel[i] = vel[i+1] = 0; continue; }
        // disturbances diffuse to neighbouring points and lines (deviation from rest shape is smoothed)
        const ex = cur[i] - tg[i], ey = cur[i+1] - tg[i+1]; let lx = 0, ly = 0;
        if (j > 0 && j < N - 1) { const a = this.cur[j-1], b = this.cur[j+1], ta = this.tg[j-1], tb = this.tg[j+1]; lx = (a[i] - ta[i]) + (b[i] - tb[i]) - 2 * ex; ly = (a[i+1] - ta[i+1]) + (b[i+1] - tb[i+1]) - 2 * ey; }
        const im2 = i >= 2 ? i - 2 : this.M * 2 - 2, ip2 = i + 2 < this.M * 2 ? i + 2 : 0;
        lx += (cur[im2] - tg[im2]) + (cur[ip2] - tg[ip2]) - 2 * ex; ly += (cur[im2+1] - tg[im2+1]) + (cur[ip2+1] - tg[ip2+1]) - 2 * ey;
        vel[i] = (vel[i] + ((tx - cur[i]) * K + lx * coup * K) * dt) * damp; vel[i+1] = (vel[i+1] + ((ty - cur[i+1]) * K + ly * coup * K) * dt) * damp;
        cur[i] += vel[i] * dt; cur[i+1] += vel[i+1] * dt;
      }
    }
  }
  draw(){
    const ctx = this.ctx; if (!ctx || !this.cur) return;
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = this.BG; ctx.fillRect(0, 0, this.W, this.H);
    ctx.globalCompositeOperation = this.props.blend || 'lighter'; ctx.lineWidth = this.props.width ?? 0.8; ctx.lineJoin = 'round';
    const R = this.R, ca = Math.cos(this.ang), sa = Math.sin(this.ang), M = this.M;
    for (let j = 0; j < this.N; j++) {
      const p = this.cur[j], c = this.col[j];
      const rgb = (c[0]|0) + ',' + (c[1]|0) + ',' + (c[2]|0), dim = this.dim[j], br = this.bri[j];
      const X = (q) => this.CX + (p[q] * ca - p[q+1] * sa) * R, Y = (q) => this.CY + (p[q] * sa + p[q+1] * ca) * R;
      // each point has a visibility (br). A line whose visibility is even is one stroke with a continuous alpha;
      // otherwise it is drawn in short runs, each with its own alpha, so brightness never steps
      let mn = 1, mxb = 0; for (let i = 0; i < M; i++) { const v = br[i]; if (v < mn) mn = v; if (v > mxb) mxb = v; }
      if (mxb < 0.004) continue;
      const A = (0.42 * (1 - dim) + 0.34 * dim) * (this.props.alpha ?? 1);
      const run = (i0, i1, al) => {
        ctx.strokeStyle = 'rgba(' + rgb + ',' + al.toFixed(4) + ')'; ctx.beginPath();
        const im = (i0 - 1 + M) % M; let px = X(2 * im), py = Y(2 * im), cx = X(2 * (i0 % M)), cy = Y(2 * (i0 % M));
        ctx.moveTo((px + cx) / 2, (py + cy) / 2);
        for (let i = i0; i < i1; i++) { const q = ((i + 1) % M) * 2, nx = X(q), ny = Y(q); ctx.quadraticCurveTo(cx, cy, (cx + nx) / 2, (cy + ny) / 2); cx = nx; cy = ny; }
        ctx.stroke();
      };
      if (mxb - mn < 0.02) { run(0, M, A * (mn + mxb) / 2); continue; }
      const C = 6;
      for (let i0 = 0; i0 < M; i0 += C) { let s2 = 0; const i1 = Math.min(M, i0 + C); for (let i = i0; i < i1; i++) s2 += br[i]; const v = s2 / (i1 - i0); if (v > 0.01) run(i0, i1, A * v); }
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
    // drawing and steering are for the mouse only; on touch screens the art just plays
    const mouse = (e) => e.pointerType === 'mouse';
    const ev = (e) => ({ clientX: e.clientX, clientY: e.clientY, button: e.button, currentTarget: cv, target: e.target, preventDefault: () => e.preventDefault() });
    host.addEventListener('pointermove', (e) => { if (!mouse(e)) return; if (skip(e) && !this.drag) { h.leave(); return; } h.move(ev(e)); });
    host.addEventListener('pointerleave', (e) => { if (mouse(e)) h.leave(); });
    host.addEventListener('pointerdown', (e) => { if (!mouse(e) || skip(e)) return; h.down(ev(e)); });
    const end = (e) => {
      if (!mouse(e)) return;
      const had = !!this.drag; h.up();
      // with reduced motion nothing animates, so the drawing replaces the shape in one step, 3 s after the last stroke
      if (had && this.still()) { clearTimeout(this.stillT); this.stillT = setTimeout(() => { this.newKey(); this.step(0, true); this.draw(); }, 3000); }
    };
    window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    this.state.playing = true; this.setCanvas(cv);
    document.addEventListener('visibilitychange', () => { const v = !document.hidden; if (v !== this.state.playing) this.setState({ playing: v }, () => { if (this.running()) this.loop(); }); });
    return this;
  }
  resize(W, H){
    this.W = W; this.H = H; const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cv.style.width = W + 'px'; this.cv.style.height = H + 'px';
    this.cv.width = W * dpr; this.cv.height = H * dpr; this.ctx = this.cv.getContext('2d'); this.ctx.scale(dpr, dpr);
    this.draw();
  }
}
window.LineArt = LineArt;
})();
