// Chromium for the checks. Visitors' graphics chips draw the art with WebGL 2; the site falls back to a 2D canvas without one.
// Emulating the chip is slow, so the checks use the fallback, and only the `renderer` group asks for WebGL (gl: true).
// That group also proves that both give the same picture. The site refuses emulated chips by name, so gl: true hides the
// name, and gl: 'emulated' leaves it visible
const { chromium } = require('playwright')
const patch = gl => {
  const get = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (kind, o) {
    if (kind === 'webgl2') return !gl ? null : get.call(this, kind, { ...o, failIfMajorPerformanceCaveat: false, preserveDrawingBuffer: true })
    return get.call(this, kind, o)
  }
  if (gl === true) { const P = WebGL2RenderingContext.prototype, param = P.getParameter; P.getParameter = function (n) { return n === 0x9246 || n === 0x1F01 ? 'a graphics chip' : param.call(this, n) } }
  // the art's pixels at full resolution, whichever way it was drawn
  window.artPixels = () => {
    const cv = document.getElementById('art'), c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height
    const x = c.getContext('2d'); x.drawImage(cv, 0, 0); return x.getImageData(0, 0, c.width, c.height).data
  }
}
// The emulation flags also slow down ordinary pages, 10 times or more on GitHub's machines, so only launch({ gl: true }) uses them
exports.launch = async ({ gl = false } = {}) => {
  const b = await chromium.launch(gl ? { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {}), make = b.newContext.bind(b)
  b.newContext = async ({ gl = false, ...o } = {}) => { const c = await make(o); await c.addInitScript(patch, gl); return c }
  return b
}
