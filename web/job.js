// One job: the map of its journey, its timeline, and every step in plain words.
import { $, LANES, MODELS, dialog, h, hint, icon, laneName, laneOf, mark, num, pill, prose, s, span, tipAt, tipOff, titleOf, typeOf, usd } from './ui.js'
import { data, get, image, isLive, post } from './net.js'
import { lang, t } from './text.js'
import { phrase } from './words.js'

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)')
let J = null   // the job on screen
export const current = () => J?.key

export function close() { if (!J) return; clearTimeout(J.timer); cancelAnimationFrame(J.raf); J.sizes?.disconnect(); for (const u of J.urls.values()) URL.revokeObjectURL(u); J = null }

export async function open(root, key, want, go) {
  close()
  const j = J = { key, go, steps: [], rev: 0, at: 0, live: false, playing: false, speed: 1, urls: new Map(), onlyBad: false, part: null, root }
  root.replaceChildren(h('p', { class: 'wait' }, t('loading')))
  try { await pull(j) } catch (e) { if (J === j) root.replaceChildren(h('div', { class: 'blank' }, h('h1', {}, t('lost')), h('button', { onclick: () => go('today') }, t('back')))); return }
  if (J !== j) return
  j.chapters = j.steps.filter((x) => x.kind === 'you')
  // a long conversation opens on its last request, not on a thousand steps at once
  if (j.row.kind === 'session' && j.steps.length > 250 && j.chapters.length > 1) j.part = Number.isInteger(want) ? partOf(j, want) : j.chapters.at(-1).n
  cut(j)
  j.live = isLive(j.row) && !Number.isInteger(want)
  const last = j.view.length - 1
  j.at = Number.isInteger(want) ? Math.max(0, j.view.findIndex((x) => x.n === want)) : last
  build(j); paint(j, true)
  loop(j)
}
/** Moves an open job to one step. */
export function jump(n) {
  const j = J; if (!j?.view) return
  if (j.part !== null || !j.view.some((x) => x.n === n)) { const p = j.part === null ? null : partOf(j, n); if (p !== j.part) { j.part = p; cut(j); build(j) } }
  j.live = false; stop(j); j.at = Math.max(0, j.view.findIndex((x) => x.n === n)); paint(j, true)
}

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
    if (row && (isLive(row) || row.rev !== j.seen || row.state !== j.row.state || row.steps !== j.row.steps)) {
      try {
        const was = j.row.state, n = await pull(j); if (J !== j) return
        if (n || was !== j.row.state) { const end = j.at >= j.view.length - 1; j.chapters = j.steps.filter((x) => x.kind === 'you'); cut(j); if (j.live || (end && !j.playing)) j.at = j.view.length - 1; if (!isLive(j.row)) j.live = false; heads(j); rows(j); paint(j, j.live) }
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

export function summary(r) {
  const words = ['Read', 'Web', 'Run', 'Write', 'Agent'].map((w, i) => { const n = r.counts[i]; return n ? (n === 1 ? t(`sum1${w}`) : t(`sum${w}`, { n: num(n) })) : null }).filter(Boolean)
  if (!words.length) return t('sumNone')
  const x = words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} ${t('and')} ${words.at(-1)}`
  return `${x[0].toUpperCase()}${x.slice(1)}.`
}

function build(j) {
  const { row: r } = j
  const parent = r.kind === 'agent' && data.rows.get(r.session)
  j.root.replaceChildren(h('div', { class: 'job' },
    h('header', { class: 'jobhead' },
      h('button', { class: 'quiet back', onclick: () => history.length > 1 ? history.back() : j.go('jobs') }, icon('back'), t('back')),
      h('div', { class: 'jobname' }, h('h1', {}, titleOf(r)), h('div', { id: 'j-state' })),
      h('p', { class: 'under' }, r.kind === 'agent' ? typeOf(r) : t('conversation'), ' · ', r.project, parent && [' · ', t('sentBy'), ' ', h('a', { href: `#/job/${parent.key}` }, titleOf(parent))]),
      h('dl', { id: 'j-facts', class: 'facts' })),
    r.kind === 'session' && j.chapters.length > 1 && h('label', { class: 'part' }, h('span', {}, t('chapter')),
      h('select', { onchange: (e) => { j.part = e.target.value === '' ? null : Number(e.target.value); stop(j); cut(j); j.at = j.view.length - 1; build(j); paint(j, true) } },
        h('option', { value: '' }, t('wholeC')), j.chapters.map((c, i) => h('option', { value: c.n, selected: c.n === j.part }, `${i + 1}. ${c.what.split('\n')[0].slice(0, 90)}`)))),
    h('section', { id: 'map', class: 'map' }),
    h('section', { class: 'time', 'aria-label': t('timeline') },
      h('div', { class: 'keys' },
        h('button', { id: 'k-play', class: 'main', onclick: () => (j.playing ? stop(j) : play(j)) }),
        h('button', { class: 'round', 'aria-label': t('prev'), title: t('prev'), onclick: () => move(j, -1) }, icon('prev')),
        h('button', { class: 'round', 'aria-label': t('next'), title: t('next'), onclick: () => move(j, 1) }, icon('next')),
        h('button', { id: 'k-bad', class: 'soft bad', onclick: () => nextBad(j) }, icon('error'), t('nextBad')),
        h('button', { id: 'k-live', class: 'soft', onclick: () => { stop(j); j.live = true; j.at = j.view.length - 1; paint(j, true) } }, h('i', { class: 'pulse' }), t('live')),
        h('span', { id: 'k-pos' }),
        h('div', { class: 'seg', role: 'group', 'aria-label': t('speed') }, [1, 2, 4].map((v) => h('button', { 'data-v': v, 'aria-pressed': String(v === j.speed), onclick: (e) => { j.speed = v; for (const b of e.target.parentNode.children) b.setAttribute('aria-pressed', String(b === e.target)) } }, `×${v}`)))),
      h('div', { class: 'lanes' }, h('div', { class: 'names' }, LANES.map((l) => h('span', {}, icon(l, `k-${l}`), laneName(l)))),
        h('canvas', { id: 'track', role: 'slider', tabindex: 0, 'aria-label': t('timeline'), 'aria-valuemin': 1 })),
      h('p', { class: 'fine' }, t('timeHelp'))),
    h('div', { class: 'two' },
      h('section', { class: 'steps' }, h('header', {}, h('h2', {}, t('steps')), h('label', { id: 'j-only', class: 'check' }, h('input', { type: 'checkbox', checked: j.onlyBad, onchange: (e) => { j.onlyBad = e.target.checked; rows(j); paint(j, true) } }), t('onlyStumbles'))), h('div', { id: 'rows', class: 'rows' })),
      h('section', { id: 'detail', class: 'detail', 'aria-live': 'polite' }))))
  heads(j); rows(j); map(j)
  const c = $('track')
  c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); stop(j); j.live = false; seek(j, e) })
  c.addEventListener('pointermove', (e) => { const x = near(j, e); if (e.buttons) seek(j, e); if (x) tipAt(h('div', {}, h('b', {}, phrase(x, lang).slice(0, 160)), h('small', {}, mark(x.t - j.view[0].t), x.end > x.t ? ` · ${span(x.end - x.t)}` : '', x.error ? ` · ${t('causes')[x.why][0]}` : '')), e.clientX, e.clientY); else tipOff() })
  c.addEventListener('pointerleave', tipOff)
  c.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowRight: 1, PageUp: -10, PageDown: 10, Home: -1e9, End: 1e9 }[e.key]; if (d) { e.preventDefault(); move(j, d) } })
  j.sizes?.disconnect(); j.sizes = new ResizeObserver(() => { if (J === j) { wires(j); track(j) } }); j.sizes.observe($('map')); j.sizes.observe(c)
}

function heads(j) {
  const r = j.row, fact = (name, value, help) => { const e = h('div', {}, h('dt', {}, name), h('dd', {}, value)); return help ? hint(e, () => help) : e }
  $('j-state').replaceChildren(pill(r.state))
  $('j-facts').replaceChildren(fact(t('time'), span(r.active)), fact(t('actions'), num(r.counts.reduce((a, b) => a + b, 0)), summary(r)),
    fact(t('stumblesL'), num(r.fails.length)), fact(t('cost'), `${r.priced ? '≈' : t('noPrice')} ${usd(r.usd)}`, t('costHelp')), r.model && fact(t('model'), MODELS(r.model)))
}

// ---------- the map
function map(j) {
  const r = j.row, box = $('map'), agents = j.children.map((k) => data.rows.get(k)).filter(Boolean)
  const lane = (l, i) => hint(h('div', { class: `stop k-${l}`, 'data-lane': i, tabindex: 0 }, h('span', { class: 'disc' }, icon(l)), h('div', {}, h('b', {}, laneName(l)), h('p', {})), h('output', {})), () => t(`e_${l === 'agent' ? 'agent' : l}`))
  box.replaceChildren(s('svg', { class: 'wires', 'aria-hidden': 'true' }),
    h('article', { class: 'card ask' }, h('h3', {}, r.kind === 'agent' ? t('asked') : t('askedYou')), h('p', {}, ''), h('button', { class: 'link', onclick: () => dialog(r.kind === 'agent' ? t('asked') : t('askedYou'), prose(taskOf(j)), true) }, t('whole'))),
    h('div', { class: 'hub' }, h('span', { class: 'who' }, icon(r.kind === 'agent' ? 'agent' : 'talk')), h('b', {}, r.kind === 'agent' ? typeOf(r) : 'Claude'), h('small', {}, MODELS(r.model)), h('p', { class: 'saying' })),
    h('div', { class: 'stops' }, LANES.map(lane)),
    h('article', { class: 'card gave' }, h('h3', {}, t('delivered')), h('div', { class: 'answer' })))
  if (agents.length && j.part === null) box.append(h('div', { class: 'crew' }, agents.sort((a, b) => a.start - b.start).slice(0, 24).map((a) => h('a', { href: `#/job/${a.key}`, class: `st-${a.state}` }, icon(a.state === 'working' ? 'open' : a.state), titleOf(a)))))
  wires(j)
}
const taskOf = (j) => (j.part !== null ? j.steps[j.part].what : j.task) || ''

function wires(j) {
  const box = $('map'), g = box?.querySelector('.wires'); if (!g) return
  const b = box.getBoundingClientRect(), rect = (q) => { const e = box.querySelector(q).getBoundingClientRect(); return { l: e.left - b.left, r: e.right - b.left, t: e.top - b.top, m: e.top - b.top + e.height / 2 } }
  g.setAttribute('viewBox', `0 0 ${b.width} ${b.height}`)
  const ask = rect('.ask'), who = rect('.who'), gave = rect('.gave')
  j.flat = who.l < ask.r   // narrow screens stack the cards: no lines there
  if (j.flat) { g.replaceChildren(); j.wire = null; return }
  const curve = (x1, y1, x2, y2) => `M${x1} ${y1}C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`
  const stops = [...box.querySelectorAll('.stop')].map((e) => { const q = e.getBoundingClientRect(); return { l: q.left - b.left, r: q.right - b.left, m: q.top - b.top + q.height / 2 } })
  j.wire = { out: stops.map((x, i) => s('path', { d: curve(who.r + 6, who.m, x.l - 4, x.m), class: `wire k-${LANES[i]}` })), end: stops.map((x, i) => s('path', { d: curve(x.r + 4, x.m, gave.l - 6, who.m), class: `wire k-${LANES[i]}` })) }
  j.token = s('circle', { r: 6, class: 'token', cx: who.r + 6, cy: who.m })
  g.replaceChildren(s('path', { d: `M${ask.r + 4} ${who.m}H${who.l - 6}`, class: 'wire on' }), ...j.wire.out, ...j.wire.end, j.token)
  light(j)
}
/** What the map says at the current step: counts so far, the stop in use, and a stumble if it is one. */
function light(j) {
  const box = $('map'); if (!box) return
  const now = j.view[j.at], lane = now ? laneOf(now.kind) : -1, seen = [0, 0, 0, 0, 0], fell = [0, 0, 0, 0, 0], latest = []
  for (let i = 0; i <= j.at; i++) { const x = j.view[i], l = laneOf(x.kind); if (l >= 0) { seen[l]++; latest[l] = x; if (x.error) fell[l]++ } }
  const total = [0, 0, 0, 0, 0]; for (const x of j.view) { const l = laneOf(x.kind); if (l >= 0) total[l]++ }
  box.querySelectorAll('.stop').forEach((e, i) => {
    e.classList.toggle('on', i === lane); e.classList.toggle('fell', i === lane && !!now.error); e.classList.toggle('never', !total[i])
    e.querySelector('p').textContent = latest[i] ? phrase(latest[i], lang) : ''
    e.querySelector('output').textContent = total[i] ? num(seen[i]) : ''
    j.wire?.out[i].classList.toggle('on', i === lane); j.wire?.out[i].classList.toggle('fell', i === lane && !!now.error); j.wire?.out[i].classList.toggle('used', !!seen[i])
    j.wire?.end[i].classList.toggle('used', j.at === j.view.length - 1 && !!seen[i] && j.row.state !== 'working')
  })
  box.querySelector('.ask p').textContent = taskOf(j).slice(0, 420)
  box.querySelector('.saying').textContent = now && lane < 0 && (j.at < j.view.length - 1 || isLive(j.row)) ? phrase(now, lang).split('\n')[0].slice(0, 130) : ''
  const end = j.view.findLast((x) => x.verb === 'say'), over = j.at === j.view.length - 1, live = isLive(j.row), out = box.querySelector('.answer'), r = j.row
  const last = !live && end ? end : null
  const files = [...new Map(j.view.filter((x) => x.kind === 'write' && x.target && !x.error).map((x) => [x.target, x])).values()]
  const sign = [over, last?.n, r.state, files.length, live].join()
  if (out.dataset.sign !== sign) {
    out.dataset.sign = sign
    out.parentNode.classList.toggle('dimmed', !over)
    out.replaceChildren(r.state === 'error' ? h('p', { class: 'badline' }, icon('error'), t('h_error')) : r.state === 'cut' ? h('p', { class: 'badline' }, icon('cut'), t('h_cut')) : '',
      last ? h('div', { class: `clip ${last.what.length > 260 || last.what.split('\n').length > 7 ? 'long' : ''}` }, prose(last.what.slice(0, 900))) : h('p', { class: 'dim' }, live ? t('stillWorking') : r.state === 'done' || r.state === 'open' ? t('nothing') : ''),
      h('div', { class: 'acts' }, last && (last.what.length > 260 || last.what.split('\n').length > 7) && h('button', { class: 'link', onclick: () => dialog(t('delivered'), prose(last.what), true) }, t('whole')),
        files.length > 0 && h('button', { class: 'link', onclick: () => dialog(t('filesLeft'), h('ul', { class: 'files' }, files.map((x) => h('li', {}, h('code', {}, x.target), data.mode === 'mine' && h('button', { class: 'soft', onclick: (e) => post('reveal', { key: j.key, step: x.n }).catch(() => { e.target.disabled = true }) }, icon('folder'), t('showFile')))))) }, `${t('filesLeft')} (${files.length})`)))
  }
  if (j.token) j.token.setAttribute('class', `token ${lane >= 0 ? `k-${LANES[lane]}` : ''} ${now?.error ? 'fell' : ''}`)
}
/** The dot travels from the agent to the stop where the step happens. */
function travel(j, ms) {
  cancelAnimationFrame(j.raf)
  const now = j.view[j.at], l = now ? laneOf(now.kind) : -1, path = l >= 0 ? j.wire?.out[l] : null
  if (!j.token) return
  if (!path) { const p = j.wire?.out[0]?.getPointAtLength(0); if (p) { j.token.setAttribute('cx', p.x); j.token.setAttribute('cy', p.y) } return }
  const len = path.getTotalLength(), t0 = performance.now(), dur = REDUCED.matches ? 0 : Math.min(ms, 520)
  const put = () => {
    const k = dur ? Math.min(1, (performance.now() - t0) / dur) : 1, p = path.getPointAtLength(len * (1 - (1 - k) ** 3))
    j.token.setAttribute('cx', p.x); j.token.setAttribute('cy', p.y)
    if (k < 1 && J === j) j.raf = requestAnimationFrame(put)
  }
  put()
}

// ---------- the timeline
// a canvas cannot read the page's colours: a hidden element works them out for the current theme
const css = (n) => { const e = $('tip'), was = e.style.color; e.style.color = `var(${n})`; const v = getComputedStyle(e).color; e.style.color = was; return v }
function track(j) {
  const c = $('track'); if (!c) return
  const w = c.clientWidth, H = c.clientHeight, d = devicePixelRatio || 1, g = c.getContext('2d'), row = H / 5
  if (c.width !== Math.round(w * d) || c.height !== Math.round(H * d)) { c.width = Math.round(w * d); c.height = Math.round(H * d) }
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, H)
  g.fillStyle = css('--line'); for (let i = 0; i < 5; i++) g.fillRect(0, Math.round(row * i + row / 2), w, 1)
  const col = LANES.map((l) => css(`--${l}`)), red = css('--bad'), W = w - 10
  j.spots = []
  j.view.forEach((x, i) => {
    const l = laneOf(x.kind), a = 5 + place(j, x.t) * W
    if (x.kind === 'you' && j.part === null) { g.fillStyle = css('--dim'); g.fillRect(a, 0, 1, H) }
    if (l < 0) return
    const b = 5 + place(j, x.end ?? j.view.at(-1).t) * W, bw = Math.max(3, b - a - 1)
    g.globalAlpha = i <= j.at ? 1 : 0.28; g.fillStyle = x.error ? red : col[l]
    g.beginPath(); g.roundRect(a, row * l + 3, bw, row - 6, 2.5); g.fill()
    if (x.error) g.fillRect(a, 0, 1.5, H)
    j.spots.push([a, a + bw, l, i])
  })
  g.globalAlpha = 1
  const now = j.view[j.at]; if (now) { g.fillStyle = css('--ink'); const x = 5 + place(j, now.t) * W; g.fillRect(x - 1, 0, 2, H); g.beginPath(); g.arc(x, 3, 4, 0, 7); g.fill() }
  c.setAttribute('aria-valuemax', j.view.length); c.setAttribute('aria-valuenow', j.at + 1); c.setAttribute('aria-valuetext', now ? phrase(now, lang).slice(0, 120) : '')
}
function near(j, e) {
  const b = $('track').getBoundingClientRect(), x = e.clientX - b.left, l = Math.floor((e.clientY - b.top) / (b.height / 5)); let best = null, far = 12
  for (const [a, z, lane, i] of j.spots || []) { const d = (x < a ? a - x : x > z ? x - z : 0) + (lane === l ? 0 : 6); if (d < far || (d === far && lane === l)) { far = d; best = i } }
  return best === null ? null : j.view[best]
}
function seek(j, e) {
  const hit = near(j, e); let i = hit ? j.view.indexOf(hit) : -1
  if (i < 0) { const b = $('track').getBoundingClientRect(), k = (e.clientX - b.left - 5) / (b.width - 10); i = Math.max(0, j.view.findLastIndex((x) => place(j, x.t) <= k)) }
  if (i !== j.at) { j.at = i; paint(j, true) }
}

// ---------- the steps
function rows(j) {
  const box = $('rows'); if (!box) return
  const top = box.scrollTop, list = j.onlyBad ? j.view.filter((x) => x.error) : j.view
  j.nodes = new Map()
  box.replaceChildren(...list.map((x) => {
    const l = laneOf(x.kind), e = h('button', { class: `step k-${l >= 0 ? LANES[l] : x.kind} ${x.error ? 'fell' : ''} ${x.kind}`, onclick: () => { stop(j); j.live = false; j.at = j.view.indexOf(x); paint(j, false) } },
      h('time', {}, mark(x.t - j.view[0].t)), icon(x.kind), h('span', {}, phrase(x, lang).split('\n')[0]), x.error ? h('em', {}, t('causes')[x.why][0]) : x.end - x.t >= 5 ? h('small', {}, span(x.end - x.t)) : !x.end && isLive(j.row) ? h('i', { class: 'pulse' }) : null)
    j.nodes.set(x.n, e); return e
  }))
  box.scrollTop = top
  const n = j.view.filter((x) => x.error).length
  $('j-only').hidden = $('k-bad').hidden = !n
}

function detail(j) {
  const x = j.view[j.at], box = $('detail'); if (!x) return box.replaceChildren()
  const sign = `${x.n}.${x.rev}`; if (box.dataset.sign === sign) return
  box.dataset.sign = sign
  const why = x.error && t('causes')[x.why], child = x.kind === 'agent' && j.children.map((k) => data.rows.get(k)).find((r) => r?.title && r.title === x.what && Math.abs(r.start - x.t) < 600)
  const long = x.verb === 'say' || x.verb === 'request'
  box.replaceChildren(...[h('p', { class: 'eyebrow' }, icon(x.kind), t('stepOf', { n: num(j.at + 1), m: num(j.view.length) }), ' · ', t('howLong', { t: mark(x.t - j.view[0].t) })),
    long ? prose(x.what) : h('h2', {}, phrase(x, lang)),
    x.tool && h('p', { class: 'dim' }, x.end ? t('took', { t: span(x.end - x.t) }) : isLive(j.row) ? t('running') : ''),
    child && h('a', { class: 'button', href: `#/job/${child.key}` }, t('seeJob')),
    why && h('div', { class: 'why' }, h('h3', {}, icon('error'), why[0]), h('dl', {}, h('dt', {}, t('means')), h('dd', {}, why[1]), h('dt', {}, t('doit')), h('dd', {}, why[2]))),
    x.image && h('figure', {}, h('img', { alt: t('seen'), id: 'shot' }), h('figcaption', {}, t('seen'))),
    x.error && h('details', { open: true }, h('summary', {}, t('whatErr')), h('pre', {}, x.error)),
    x.detail && h('details', {}, h('summary', {}, t('whatCmd')), h('pre', {}, x.detail))].filter(Boolean))
  if (x.image) picture(j, x.n)
}
async function picture(j, n) {
  try {
    if (!j.urls.has(n)) j.urls.set(n, await image(j.key, n))
    const img = $('shot'); if (J !== j) return
    if (img && j.view[j.at]?.n === n) { img.src = j.urls.get(n); img.onclick = () => dialog(t('seen'), h('img', { src: img.src, alt: t('seen') }), true) }
  } catch { $('shot')?.closest('figure')?.remove() }
}

// ---------- moving
function paint(j, scroll) {
  if (J !== j) return
  light(j); track(j); detail(j); travel(j, 620 / j.speed)
  const x = j.view[j.at]
  j.root.querySelector('.step[aria-current]')?.removeAttribute('aria-current')
  const e = x && j.nodes.get(x.n)
  if (e) { e.setAttribute('aria-current', 'step'); if (scroll) { const b = $('rows'); b.scrollTop = e.offsetTop - b.offsetTop - b.clientHeight / 2 + e.clientHeight / 2 } }
  $('k-pos').textContent = x ? `${t('stepOf', { n: num(j.at + 1), m: num(j.view.length) })} · ${mark(x.t - j.view[0].t)}` : ''
  $('k-play').replaceChildren(icon(j.playing ? 'pause' : 'play'), j.playing ? t('pause') : t('replay'))
  $('k-live').hidden = !isLive(j.row); $('k-live').setAttribute('aria-pressed', String(j.live))
}
function play(j) {
  j.live = false; j.playing = true
  if (j.at >= j.view.length - 1) j.at = 0
  paint(j, true)
  const turn = () => {
    if (J !== j || !j.playing) return
    if (j.at >= j.view.length - 1) { stop(j); return paint(j, true) }
    j.at++; paint(j, true)
    j.beat = setTimeout(turn, (j.view[j.at].error ? 1500 : 720) / j.speed)
  }
  j.beat = setTimeout(turn, 500)
}
function stop(j) { const was = j.playing; j.playing = false; clearTimeout(j.beat); if (was) paint(j, false) }
function move(j, d) { stop(j); j.live = false; j.at = Math.max(0, Math.min(j.view.length - 1, j.at + d)); paint(j, true) }
function nextBad(j) { stop(j); j.live = false; const i = j.view.findIndex((x, k) => k > j.at && x.error); j.at = i >= 0 ? i : j.view.findIndex((x) => x.error); paint(j, true) }
