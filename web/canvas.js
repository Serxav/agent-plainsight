// A canvas with pieces joined by lines, to move and zoom like in the workflow editors. It knows nothing about agents.
import { h, s } from './ui.js'
import { t } from './text.js'

const LOW = 0.3, HIGH = 1.7, FIT = 1.2, READ = 0.68, PAD = 28, FOOT = 34
/** The size at which a drawing fits. Below READ the words cannot be read: then only the width has to fit, and the rest is reached by moving. */
const scale = (w, H, bw, bh) => Math.max(LOW, Math.min(FIT, (w - PAD * 2) / bw, Math.max(READ, (H - FOOT - PAD * 2) / bh)))
/** Of several ways to place the same pieces, [name, width, height], the one that reads best in this space. */
export function best([w, H], ways) {
  const worth = ([, bw, bh]) => { const k = scale(w, H, bw, bh); return k - 0.12 * Math.max(0, k * bh / Math.max(1, H - FOOT - PAD * 2) - 1) }
  return ways.reduce((a, b) => (worth(b) > worth(a) + 0.01 ? b : a))[0]
}
/** `resized` is told about a new size, and answers true when it has drawn everything again. */
export function canvas(host, resized) {
  const wires = s('svg', { class: 'wires', 'aria-hidden': 'true' }), world = h('div', { class: 'world' }, wires), view = h('div', { class: 'view' }, world), nodes = new Map(), paths = new Map()
  const tip = s('marker', { id: 'arrow', viewBox: '0 0 8 8', refX: 6.5, refY: 4, markerWidth: 8, markerHeight: 8, markerUnits: 'userSpaceOnUse', orient: 'auto' }, s('path', { d: 'M0 0L8 4L0 8z' })), dot = s('circle', { r: 7, class: 'dot' })
  let k = 1, x = 0, y = 0, moved = false, drag = null, box = null
  const draw = () => { world.style.transform = `translate(${x}px,${y}px) scale(${k})`; view.style.backgroundSize = `${22 * k}px ${22 * k}px`; view.style.backgroundPosition = `${x}px ${y}px` }
  const grow = (a, b, w, H) => { box = box ? [Math.min(box[0], a), Math.min(box[1], b), Math.max(box[2], a + w), Math.max(box[3], b + H)] : [a, b, a + w, b + H] }
  let anim = 0
  /** Moves the view to a place, at once or as a camera would. */
  function glide(k1, x1, y1, ms) {
    cancelAnimationFrame(anim); if (!ms) { k = k1; x = x1; y = y1; return draw() }
    const [k0, x0, y0] = [k, x, y], t0 = performance.now()
    const step = (now) => { const p = Math.min(1, Math.max(0, now - t0) / ms), e = p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2; k = k0 + (k1 - k0) * e; x = x0 + (x1 - x0) * e; y = y0 + (y1 - y0) * e; draw(); if (p < 1) anim = requestAnimationFrame(step) }
    anim = requestAnimationFrame(step)
  }
  function fit(ms = 0) {
    const w = view.clientWidth, H = view.clientHeight; if (!box || !w || !H) return
    const [a, b, c, d] = box; moved = false
    const n = scale(w, H, c - a, d - b); glide(n, (w - (a + c) * n) / 2, Math.max(PAD - b * n, (H - FOOT - (b + d) * n) / 2), ms)
  }
  function zoom(to, px = view.clientWidth / 2, py = view.clientHeight / 2) { const n = Math.max(LOW, Math.min(HIGH, to)); x = px - (px - x) * n / k; y = py - (py - y) * n / k; k = n; moved = true; draw() }
  const spot = (e) => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  view.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('button,a')) return; cancelAnimationFrame(anim); drag = [e.clientX - x, e.clientY - y]; view.setPointerCapture(e.pointerId); view.classList.add('held') })
  view.addEventListener('pointermove', (e) => { if (drag) { x = e.clientX - drag[0]; y = e.clientY - drag[1]; moved = true; draw() } })
  for (const n of ['pointerup', 'pointercancel']) view.addEventListener(n, () => { drag = null; view.classList.remove('held') })
  view.addEventListener('wheel', (e) => { e.preventDefault(); if (e.ctrlKey || e.metaKey) zoom(k * Math.exp(-e.deltaY / 180), ...spot(e)); else { x -= e.deltaX; y -= e.deltaY; moved = true; draw() } }, { passive: false })
  let k0 = 1   // the Mac window reports a pinch in its own way
  view.addEventListener('gesturestart', (e) => { e.preventDefault(); k0 = k }); view.addEventListener('gesturechange', (e) => { e.preventDefault(); zoom(k0 * e.scale, ...spot(e)) })
  host.append(view, h('div', { class: 'zoomer' }, h('button', { 'aria-label': t('zoomIn'), title: t('zoomIn'), onclick: () => zoom(k * 1.2) }, '+'), h('button', { 'aria-label': t('zoomOut'), title: t('zoomOut'), onclick: () => zoom(k / 1.2) }, '−'), h('button', { onclick: () => fit(260) }, t('fit'))))
  const sizes = new ResizeObserver(() => { if (!resized?.() && !moved) fit() }); sizes.observe(view)
  wires.append(tip, dot); dot.style.display = 'none'
  return {
    fit, dot, size: () => [view.clientWidth, view.clientHeight],
    /** Where the person left it, to put it back after drawing again. */
    held: () => (moved ? [k, x, y] : null), hold(at) { [k, x, y] = at; moved = true; draw() },
    end: () => sizes.disconnect(),
    zone(cls, x0, y0, w, H, title, note) { const e = h('div', { class: `zone ${cls}` }), p = h('p', { class: `zone-t ${cls}` }, h('b', {}, title), note && [' ', h('span', {}, note)]); p.style.cssText = `left:${x0 + 8}px;top:${y0 + 8}px;max-width:${w - 16}px`; world.append(p); e.style.cssText = `left:${x0}px;top:${y0}px;width:${w}px;height:${H}px`; world.prepend(e); grow(x0, y0, w, H); return e },
    put(id, e, x0, y0, w, H, room = 0) { e.style.cssText = `left:${x0}px;top:${y0}px;width:${w}px;height:${H}px`; nodes.set(id, e); world.append(e); grow(x0, y0, w, H + room); return e },
    line(id, d, cls = '') { const p = s('path', { d, class: `wire ${cls}` }); paths.set(id, p); wires.insertBefore(p, dot); return p },
    host,
    /** The camera goes to a part of the drawing: [x, y, width, height]. */
    look([a, b, bw, bh], ms) { const w = view.clientWidth, H = view.clientHeight, n = Math.min(HIGH - 0.35, scale(w, H, bw, bh)); glide(n, w / 2 - (a + bw / 2) * n, Math.max(PAD - b * n, (H - FOOT) / 2 - (b + bh / 2) * n), ms) },
    /** A light runs along a line and draws it. Ends early when `on` says no. */
    spark: (id, ms, cls, on) => new Promise((ok) => {
      const p = paths.get(id), len = p.getTotalLength(), c = s('circle', { r: 7, class: `dot ${cls}` }), t0 = performance.now(); if (!ms) return ok()
      wires.append(c); p.classList.add('drawn'); p.style.strokeDasharray = `${len} ${len}`
      const step = (now) => {
        const q = Math.min(1, Math.max(0, now - t0) / ms), e = q < 0.5 ? 2 * q * q : 1 - (2 - 2 * q) ** 2 / 2, at = p.getPointAtLength(len * e)
        p.style.strokeDashoffset = len * (1 - e); c.setAttribute('cx', at.x); c.setAttribute('cy', at.y)
        if (q < 1 && on()) return requestAnimationFrame(step)
        c.remove(); p.classList.remove('drawn'); p.style.strokeDasharray = p.style.strokeDashoffset = ''; ok()
      }
      requestAnimationFrame(step)
    }),
    zones: (y0) => [...world.querySelectorAll('.zone,.zone-t')].filter((e) => Math.abs(parseFloat(e.style.top) - y0) < 12),
    node: (id) => nodes.get(id), path: (id) => paths.get(id), nodes: () => nodes,
    /** Keeps a piece in sight when the card on the right would cover it. */
    reveal(id, right) { const e = nodes.get(id); if (!e) return; const r = e.getBoundingClientRect(), v = view.getBoundingClientRect(), over = r.right + 20 - (v.right - right); if (over > 0) { x -= over; moved = true; draw() } },
  }
}
export const across = (x1, y1, x2, y2) => { const c = Math.max(20, (x2 - x1) / 2); return `M${x1} ${y1}C${x1 + c} ${y1} ${x2 - c} ${y2} ${x2} ${y2}` }
export const down = (x1, y1, x2, y2) => { const c = (y2 - y1) / 2; return `M${x1} ${y1}C${x1} ${y1 + c} ${x2} ${y2 - c} ${x2} ${y2}` }
/** Straight stretches with round corners through the given points. */
export function road(pts, r = 14) {
  const cut = (a, b) => { const n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, m = Math.min(r, n / 2); return [a[0] + (b[0] - a[0]) / n * m, a[1] + (b[1] - a[1]) / n * m] }
  let d = `M${pts[0].join(' ')}`
  for (let i = 1; i < pts.length - 1; i++) d += `L${cut(pts[i], pts[i - 1]).join(' ')}Q${pts[i].join(' ')} ${cut(pts[i], pts[i + 1]).join(' ')}`
  return `${d}L${pts.at(-1).join(' ')}`
}
