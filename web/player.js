// The job on screen: loads it, follows it live, replays it, and draws the timeline at the bottom of the window.
import { $, LANES, h, hint, icon, laneName, laneOf, mark, num, s, span, tipAt, tipOff } from './ui.js'
import { data, get, isLive } from './net.js'
import { lang, t } from './text.js'
import { phrase } from './words.js'

let J = null, view = null
export const job = () => J
/** The page that shows the job: { load(j), paint(j, scroll) }. */
export const watch = (v) => { view = v }
export function close() { if (!J) return; clearTimeout(J.timer); clearTimeout(J.beat); J.sizes?.disconnect(); for (const u of J.urls.values()) URL.revokeObjectURL(u); J = null; const b = $('bar'); if (b) b.hidden = true }

export async function open(key, want) {
  if (J?.key === key && J.view) { view?.load(J); return Number.isInteger(want) ? jump(want) : paint(J, true) }
  close()
  const j = J = { key, steps: [], rev: 0, at: 0, live: false, playing: false, speed: 1, urls: new Map(), part: null, children: [] }
  await pull(j); if (J !== j) return
  chapters(j)
  // a long conversation opens on its last request, not on a thousand steps at once
  if (j.row.kind === 'session' && j.steps.length > 250 && j.chapters.length > 1) j.part = Number.isInteger(want) ? partOf(j, want) : j.chapters.at(-1).n
  cut(j)
  j.live = isLive(j.row) && !Number.isInteger(want)
  j.at = Number.isInteger(want) ? Math.max(0, j.view.findIndex((x) => x.n === want)) : j.view.length - 1
  bar(j); view?.load(j); paint(j, true); loop(j)
}
export function jump(n) {
  const j = J; if (!j?.view) return
  if (!j.view.some((x) => x.n === n)) { j.part = j.part === null ? null : partOf(j, n); cut(j); view?.load(j) }
  j.live = false; stop(); j.at = Math.max(0, j.view.findIndex((x) => x.n === n)); paint(j, true)
}
export function part(n) { const j = J; stop(); j.part = n; cut(j); j.at = j.view.length - 1; view?.load(j); paint(j, true) }

const chapters = (j) => { j.chapters = j.steps.filter((x) => x?.kind === 'you') }
const partOf = (j, n) => j.chapters.findLast((c) => c.n <= n)?.n ?? j.chapters[0]?.n ?? null
async function pull(j) {
  const r = await get(`run/${j.key}?since=${j.rev}`)
  for (const x of r.steps) j.steps[x.n] = x
  Object.assign(j, { rev: r.rev, row: r.row || j.row, task: r.task, children: r.children })
  if (!j.row) throw new Error('gone')
  return r.steps.length
}
function loop(j) {
  j.timer = setTimeout(async () => {
    if (J !== j) return
    const row = data.rows.get(j.key)
    if (row && (isLive(row) || row.state !== j.row.state || row.steps !== j.row.steps)) {
      try {
        const was = j.row.state, n = await pull(j); if (J !== j) return
        if (n || was !== j.row.state) {
          const end = j.at >= j.view.length - 1
          chapters(j); cut(j)
          if (j.live || (end && !j.playing)) j.at = j.view.length - 1
          if (!isLive(j.row)) j.live = false
          view?.grow?.(j); paint(j, j.live)
        }
      } catch { /* the next turn tries again */ }
    }
    loop(j)
  }, 1200)
}

/** The steps on view, and a time axis where long silences are shortened. */
function cut(j) {
  const next = j.part === null ? Infinity : j.chapters.find((c) => c.n > j.part)?.n ?? Infinity
  j.view = j.steps.filter((x) => x && x.n >= (j.part ?? 0) && x.n < next)
  const pts = []; let cur = null, acc = 0
  for (const x of [...j.view].sort((a, b) => a.t - b.t)) {
    if (cur === null) { cur = x.t; pts.push([cur, 0]) }
    if (x.t > cur) { acc += Math.min(x.t - cur, 12); cur = x.t; pts.push([cur, acc]) }
    if (x.end > cur) { acc += x.end - cur; cur = x.end; pts.push([cur, acc]) }
  }
  j.pts = pts; j.long = acc || 1
}
function place(j, time) {
  const p = j.pts; if (!p.length) return 0
  let a = 0, b = p.length - 1
  while (a < b) { const m = (a + b + 1) >> 1; if (p[m][0] <= time) a = m; else b = m - 1 }
  const q = p[a + 1], v = q ? p[a][1] + (q[1] - p[a][1]) * Math.min(1, Math.max(0, time - p[a][0]) / (q[0] - p[a][0] || 1)) : p[a][1]
  return v / j.long
}

// ---------- the bar at the bottom
function bar(j) {
  const box = $('bar'); box.hidden = false
  box.replaceChildren(h('div', { class: 'keys' },
    h('button', { id: 'k-play', class: 'main', onclick: () => (j.playing ? stop() : play(j)) }),
    h('button', { class: 'round', 'aria-label': t('prev'), title: t('prev'), onclick: () => move(j, -1) }, icon('prev')),
    h('button', { class: 'round', 'aria-label': t('next'), title: t('next'), onclick: () => move(j, 1) }, icon('next')),
    h('div', { class: 'seg', role: 'group', 'aria-label': t('speed') }, [1, 4, 16].map((v) => h('button', { 'aria-pressed': String(v === j.speed), onclick: (e) => { j.speed = v; for (const b of e.target.parentNode.children) b.setAttribute('aria-pressed', String(b === e.target)) } }, `×${v}`))),
    h('b', { id: 'k-clock' }), h('span', { id: 'k-pos' }),
    h('button', { id: 'k-bad', class: 'soft bad', onclick: () => nextBad(j) }, icon('error'), t('nextBad')),
    h('button', { id: 'k-live', class: 'soft', onclick: () => { stop(); j.live = true; j.at = j.view.length - 1; paint(j, true) } }, h('i', { class: 'pulse' }), t('live'))),
  h('div', { class: 'lanes' }, h('div', { class: 'names' }, LANES.map((l) => hint(h('span', { tabindex: 0 }, icon(l, `k-${l}`)), () => laneName(l)))),
    h('canvas', { id: 'track', role: 'slider', tabindex: 0, 'aria-label': t('timeline'), 'aria-valuemin': 1 })))
  const c = $('track')
  c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); stop(); j.live = false; seek(j, e) })
  c.addEventListener('pointermove', (e) => { const x = near(j, e); if (e.buttons) seek(j, e); if (x) tipAt(h('div', {}, h('b', {}, phrase(x, lang).slice(0, 160)), h('small', {}, mark(x.t - j.view[0].t), x.end > x.t ? ` · ${span(x.end - x.t)}` : '', x.error ? ` · ${t('causes')[x.why][0]}` : '')), e.clientX, e.clientY); else tipOff() })
  c.addEventListener('pointerleave', tipOff)
  c.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowRight: 1, PageUp: -10, PageDown: 10, Home: -1e9, End: 1e9 }[e.key]; if (d) { e.preventDefault(); move(j, d) } })
  j.sizes?.disconnect(); j.sizes = new ResizeObserver(() => { if (J === j) track(j) }); j.sizes.observe(c)
}
// a canvas cannot read the page's colours: a hidden element works them out for the current theme
const css = (n) => { const e = $('tip'), was = e.style.color; e.style.color = `var(${n})`; const v = getComputedStyle(e).color; e.style.color = was; return v }
function track(j) {
  const c = $('track'); if (!c?.clientWidth) return
  const w = c.clientWidth, H = c.clientHeight, d = devicePixelRatio || 1, g = c.getContext('2d'), row = H / 5
  if (c.width !== Math.round(w * d) || c.height !== Math.round(H * d)) { c.width = Math.round(w * d); c.height = Math.round(H * d) }
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, H)
  g.fillStyle = css('--line'); for (let i = 0; i < 5; i++) g.fillRect(0, Math.round(row * i + row / 2), w, 1)
  const col = LANES.map((l) => css(`--${l}`)), red = css('--bad'), W = w - 10, end = j.view.at(-1)?.t
  j.spots = []
  j.view.forEach((x, i) => {
    const l = laneOf(x.kind), a = 5 + place(j, x.t) * W
    if (x.kind === 'you' && j.part === null) { g.fillStyle = css('--dim'); g.fillRect(a, 0, 1, H) }
    if (l < 0) return
    const bw = Math.max(3, 5 + place(j, x.end ?? end) * W - a - 1)
    g.globalAlpha = i <= j.at ? 1 : 0.28; g.fillStyle = x.error ? red : col[l]
    g.beginPath(); g.roundRect(a, row * l + 1.5, bw, row - 3, 2.5); g.fill()
    if (x.error) g.fillRect(a, 0, 1.5, H)
    j.spots.push([a, a + bw, l, i])
  })
  g.globalAlpha = 1
  const now = j.view[j.at]; if (now) { g.fillStyle = css('--ink'); const x = 5 + place(j, now.t) * W; g.fillRect(x - 1, 0, 2, H); g.beginPath(); g.moveTo(x - 6, 0); g.lineTo(x + 6, 0); g.lineTo(x, 7); g.fill() }
  c.setAttribute('aria-valuemax', j.view.length); c.setAttribute('aria-valuenow', j.at + 1); c.setAttribute('aria-valuetext', now ? phrase(now, lang).slice(0, 120) : '')
}
function near(j, e) {
  const b = $('track').getBoundingClientRect(), x = e.clientX - b.left, l = Math.floor((e.clientY - b.top) / (b.height / 5)); let best = null, far = 12
  for (const [a, z, lane, i] of j.spots || []) { const d = (x < a ? a - x : x > z ? x - z : 0) + (lane === l ? 0 : 6); if (d < far) { far = d; best = i } }
  return best === null ? null : j.view[best]
}
function seek(j, e) {
  const hit = near(j, e); let i = hit ? j.view.indexOf(hit) : -1
  if (i < 0) { const b = $('track').getBoundingClientRect(), k = (e.clientX - b.left - 5) / (b.width - 10); i = Math.max(0, j.view.findLastIndex((x) => place(j, x.t) <= k)) }
  if (i !== j.at) { j.at = i; paint(j, true) }
}

// ---------- moving
export function paint(j, scroll) {
  if (J !== j || !j.view) return
  const x = j.view[j.at], bad = j.view.some((y) => y.error)
  track(j); view?.paint(j, scroll)
  $('k-clock').textContent = x ? mark(x.t - j.view[0].t) : '0:00'
  $('k-pos').textContent = t('stepOf', { n: num(j.at + 1), m: num(j.view.length) })
  $('k-play').replaceChildren(icon(j.playing ? 'pause' : 'play'), j.playing ? t('pause') : t('replay'))
  $('k-bad').hidden = !bad; $('k-live').hidden = !isLive(j.row); $('k-live').setAttribute('aria-pressed', String(j.live))
}
function play(j) {
  j.live = false; j.playing = true
  if (j.at >= j.view.length - 1) j.at = 0
  paint(j, true)
  const turn = () => {
    if (J !== j || !j.playing) return
    if (j.at >= j.view.length - 1) return stop()
    j.at++; paint(j, true)
    j.beat = setTimeout(turn, (j.view[j.at].error ? 1700 : 800) / j.speed)
  }
  j.beat = setTimeout(turn, 500)
}
export function stop() { const j = J; if (!j) return; const was = j.playing; j.playing = false; clearTimeout(j.beat); if (was) paint(j, false) }
export function at(i) { const j = J; stop(); j.live = false; j.at = i; paint(j, false) }
function move(j, d) { stop(); j.live = false; j.at = Math.max(0, Math.min(j.view.length - 1, j.at + d)); paint(j, true) }
function nextBad(j) { stop(); j.live = false; const i = j.view.findIndex((x, k) => k > j.at && x.error); j.at = i >= 0 ? i : j.view.findIndex((x) => x.error); paint(j, true) }
export const redraw = () => { if (J?.view) { bar(J); view?.load(J); paint(J, true) } }
