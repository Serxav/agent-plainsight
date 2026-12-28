// «Journey»: one conversation as a trip. You ask, Claude shares the work out, the agents do it, side by side when they
// worked at the same time, and come back with what they found. It can be played, with the camera following the work.
import { $, dayKey, dayName, faceOf, h, hint, hour, icon, many, nameOf, seg, span, titleOf, trail, usd } from './ui.js'
import { bad, data, get, isLive, sorted } from './net.js'
import { t } from './text.js'
import { across, best, canvas, road } from './canvas.js'
import { team } from './flow.js'
import { worry } from './today.js'
import * as pages from './pages.js'

const W = 218, H = 92, GX = 58, GY = 18, SIDE = 262, BAR = 44, REDUCED = matchMedia('(prefers-reduced-motion: reduce)')
let cv = null, how = 'draw', most = 5, tour = null, form = '', seen = null

export const busy = () => !!tour
export function leave() { tour?.stop(); tour = null; cv?.end(); cv = null; form = ''; seen = null }

/** The conversation in turns: what was asked, the agents that went out in waves, and the answer. */
export function turnsOf(run, row, all) {
  const near = all.filter((x) => x.kind === 'agent' && (x.session === row.key || (!x.session && x.project === row.project && x.start >= row.start && x.start <= row.end)))
  const calls = new Map(run.steps.filter((x) => x.kind === 'agent' && x.id).map((x) => [x.id, x])), runs = run.steps.filter((x) => x.kind === 'run')
  const turns = [], at = (n) => turns.findLast((u) => u.n <= n) || turns[0]
  for (const x of run.steps) {
    if (x.kind === 'you' || !turns.length) turns.push({ n: x.n, t: x.t, ask: x.kind === 'you' ? x.what : '', steps: 0, said: null, waves: [], kids: [] })
    const u = turns.at(-1); if (x.kind === 'you') continue
    if (x.verb === 'say') u.said = x; else u.steps++
  }
  const under = new Map()
  for (const k of near) {
    // sent by Claude, by another agent, or by a program that Claude ran at that moment
    const step = calls.get(k.call) || (!k.session && runs.find((x) => k.start >= x.t - 1 && k.start <= (x.end || x.t + 60)))
    if (step) { at(step.n).kids.push(k); continue }
    const parent = k.call && near.find((p) => p !== k && p.sent?.includes(k.call))
    if (parent) under.set(parent.key, [...(under.get(parent.key) || []), k])
    else if (k.session) turns.findLast((u) => u.t <= k.start)?.kids.push(k)
  }
  const line = (k, up = null) => [{ k, up }, ...(under.get(k.key) || []).flatMap((x) => line(x, k))]
  for (const u of turns) {
    let until = 0
    // in one column, everybody was at work at the same moment
    for (const k of u.kids.sort((a, b) => a.start - b.start)) { const end = isLive(k) ? Infinity : k.end; if (u.waves.length && k.start < until) { u.waves.at(-1).push(...line(k)); until = Math.min(until, end) } else { u.waves.push(line(k)); until = end } }
  }
  return turns
}

const short = (x, n) => { const s = String(x || '').replace(/[*`#]/g, '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1).replace(/\s\S*$/, '')}…` : s }
const linesOf = (u, cols) => { const out = []; for (let i = 0; i < Math.max(1, u.waves.length); i += cols) out.push(u.waves.slice(i, i + cols)); return out }
const tallOf = (waves) => (waves.length ? 46 + Math.max(...waves.map((w) => w.length)) * (H + GY) : 0)
/** Each request in its own box: with the request and the answer at the sides or, in a narrow window, above and below. */
function ways(turns) {
  const most = Math.max(1, ...turns.map((u) => u.waves.length))
  return [1, 2, 3, 4, 5, 6].filter((c) => c <= most).flatMap((cols) => [true, false].map((side) => [`${cols}/${side}`, 32 + cols * (W + GX) + (side ? 2 * SIDE + 60 : 0),
    turns.reduce((a, u) => a + 18 + 58 + (side ? 0 : 2 * (H + 34)) + linesOf(u, cols).reduce((b, l) => b + Math.max(side ? H : BAR, BAR + tallOf(l)) + 26, 0), 0)]))
}

export async function journey(root, go, again) {
  const list = sorted().filter((r) => r.kind === 'session' && r.by !== 'codex' && r.steps > 1).slice(0, 200)
  if (how === 'list' || !list.length) { leave(); root.className = 'boss'; return pages.boss(root, go, again, switcher(root, go)) }
  const sent = new Set(sorted().map((x) => x.session)), talk = pages.talk
  if (!list.some((r) => r.key === talk.key)) { talk.key = (list.find((r) => isLive(r) && sent.has(r.key)) || list.find((r) => sent.has(r.key)) || list.find((r) => r.counts[4]) || list[0]).key; most = 5 }
  const row = data.rows.get(talk.key), all = sorted(), mark = `${row.key}/${row.steps}/${row.state}/${all.filter((x) => x.session === row.key).map((x) => `${x.steps}${x.state}`)}/${most}`
  if (again && (tour || mark === seen)) return
  const run = await get(`run/${row.key}`).catch(() => null); if (!run || row.key !== talk.key || how !== 'draw' || !/^#\/boss/.test(location.hash) || (again && tour)) return
  const kept = again && cv?.held(), was = form, turns = turnsOf(run, row, all), shown = turns.slice(-most), sends = turns.reduce((a, u) => a + u.waves.flat().length, 0)
  leave(); seen = mark; root.className = 'trip'
  root.replaceChildren(h('header', { class: 'fhead' }, h('span', { class: 'face big' }, icon('flow')), h('div', { class: 'ft' }, h('h1', {}, titleOf(row)), h('p', {}, sends ? t('jnLine', { asks: many('jnAsks', turns.filter((u) => u.ask).length), agents: many('toAgents', sends) }) : t('noneSent'))),
    h('div', { class: 'ftools' }, h('select', { 'aria-label': t('conversation'), onchange: (e) => { talk.key = e.target.value; most = 5; journey(root, go) } }, list.map((x) => h('option', { value: x.key, selected: x.key === row.key }, `${titleOf(x)} · ${dayName(dayKey(x.updated), true)}`)))),
    switcher(root, go)),
  h('div', { id: 'board', class: 'board' }), h('p', { id: 'now', class: 'now' }))
  let parts = null
  const make = () => { form = best(cv.size(), ways(shown)); parts = draw(row, shown, form, turns.length - shown.length, () => { most += 10; journey(root, go) }) }
  const resized = () => { if (!cv || !parts || best(cv.size(), ways(shown)) === form) return false; tour?.stop(); tour = null; cv.end(); $('board').replaceChildren(); cv = canvas($('board'), resized); make(); rest(); return true }
  const rest = () => $('now').replaceChildren(h('button', { id: 'j-play', class: 'main', onclick: () => play(parts, rest) }, icon('play'), t('jnPlay')), h('span', {}, t('jnHint')), h('a', { href: `#/job/${row.key}` }, t('fullJob')))
  cv = canvas($('board'), resized); make(); rest()
  if (kept && was === form) cv.hold(kept)
}
const switcher = (root, go) => seg([['draw', t('jnDraw')], ['list', t('jnList')]], how, (v) => { how = v; delete root.dataset.boss; root.replaceChildren(); journey(root, go) })

function draw(row, turns, form, before, earlier) {
  const [c, s] = form.split('/'), cols = Number(c), side = s === 'true', width = 32 + cols * (W + GX) + (side ? 2 * SIDE + 60 : 0), trades = new Map(team().map((m) => [m.type, m.trade])), parts = []
  let y = 0
  if (before > 0) { cv.put('before', h('button', { class: 'soft', onclick: earlier }, t('jnMore', { n: before })), 0, 0, 260, 36); y = 54 }
  turns.forEach((u, i) => {
    const top = y, lines = linesOf(u, cols), x0 = 16 + (side ? SIDE + 30 : 0), part = { box: null, ask: null, bars: [], waves: [], said: null }
    y += 46
    const words = (id, cls, face, title, text, x, yy, href) => cv.put(id, h('a', { class: `node words ${cls}`, href }, h('span', { class: `face ${cls === 'ask' ? 'white' : ''}` }, icon(face)), h('div', {}, h('small', {}, title), h('p', {}, short(text, 110)))), x, yy, side ? SIDE : cols * (W + GX) - 4, H)
    if (!side) { part.ask = words(`ask${i}`, 'ask', 'you', t('jnYou'), u.ask || t('jnNoAsk'), x0, y, `#/job/${row.key}/${u.n}`); y += H + 34 }
    lines.forEach((waves, j) => {
      const by = y + (side ? (H - BAR) / 2 : 0), wide = cols * (W + GX) - 4, last = j === lines.length - 1, id = `bar${i}-${j}`
      const live = isLive(row) && last && u === turns.at(-1)
      cv.put(id, h('a', { class: `node bar ${live ? 'work' : ''}`, href: `#/job/${row.key}/${u.n}` }, h('span', { class: 'face white' }, icon('boss')), h('b', {}, 'Claude'), h('small', {}, j ? t('jnOn') : many('jnDid', u.steps))), x0, by, wide, BAR)
      part.bars.push(id)
      if (side && !j) { part.ask = words(`ask${i}`, 'ask', 'you', t('jnYou'), u.ask || t('jnNoAsk'), 16, y, `#/job/${row.key}/${u.n}`); cv.line(`to-bar${i}`, across(16 + SIDE, by + BAR / 2, x0 - 4, by + BAR / 2), 'to') }
      if (!side && !j) cv.line(`to-bar${i}`, `M${x0 + 40} ${y - 34}V${by - 4}`, 'to')
      waves.forEach((wave, w) => {
        const wx = x0 + 26 + w * (W + GX), ids = []
        wave.forEach(({ k, up }, n) => {
          const ny = by + BAR + 46 + n * (H + GY), mid = ny + H / 2, look = !bad(k) && worry(k), st = isLive(k) ? 'work' : bad(k) ? 'bad' : look ? 'warn' : 'ok'
          const e = h('a', { class: `node hand ${st}`, href: `#/flow/${encodeURIComponent(k.type)}/${k.key}` }, h('span', { class: `face t-${trades.get(k.type) || 'make'}` }, icon(faceOf(k.type))), h('div', {}, h('b', {}, titleOf(k)), h('small', {}, `${nameOf(k.type)} · ${span(k.active)}`), trail(k.trail, { width: 150, height: 12 })), h('i', { class: `badge b-${st}` }, st === 'warn' ? '!' : icon(st === 'ok' ? 'done' : st === 'work' ? 'open' : 'error')))
          cv.put(k.key, hint(e, () => h('div', {}, h('b', {}, `${nameOf(k.type)} · ${usd(k.usd)}`), h('small', {}, short(look ? t('toWhy')[look.why][0].replace('{n}', look.times) : k.said || t(`h_${k.state}`), 220)))), wx, ny, W, H)
          if (up) cv.line(`s-${k.key}`, `M${wx + 28} ${ny - GY}V${ny - 4}`, 'to')
          else {
            cv.line(`s-${k.key}`, road([[wx - 20, by + BAR], [wx - 20, mid], [wx - 3, mid]]), 'to')
            if (!isLive(k)) cv.line(`r-${k.key}`, road([[wx + W, mid], [wx + W + 16, mid], [wx + W + 16, by + BAR + 4]]), `to back ${st}`)
          }
          ids.push({ id: k.key, k, up: up?.key, st })
        })
        part.waves.push({ bar: id, ids, box: [wx - 40, by - 24, W + 80, BAR + 46 + wave.length * (H + GY) + 24] })
      })
      if (last && u.said) {
        const text = [u.said.what, `#/job/${row.key}/${u.said.n}`]
        if (side) { part.said = words(`said${i}`, 'said', 'report', t('jnSaid'), text[0], x0 + wide + 30, y, text[1]); cv.line(`to-said${i}`, across(x0 + wide, by + BAR / 2, x0 + wide + 26, by + BAR / 2), 'to') }
        else { y += BAR + tallOf(waves) + 34; part.said = words(`said${i}`, 'said', 'report', t('jnSaid'), text[0], x0, y, text[1]); cv.line(`to-said${i}`, `M${x0 + wide - 12} ${by + BAR - 8}V${y - 4}`, 'to'); y += H - BAR - tallOf(waves) }
      }
      if (j) cv.line(`on${i}-${j}`, road([[x0 - 14, part.y], [x0 - 14, by + BAR / 2], [x0 - 4, by + BAR / 2]], 8), 'to')
      part.y = by + BAR / 2
      y += Math.max(side ? H : BAR, (side ? (H - BAR) / 2 : 0) + BAR + tallOf(waves)) + 12
    })
    y += 2; part.i = i; part.u = u; part.box = [0, top, width, y - top]
    cv.zone('z-trip', 0, top, width, y - top, t('jnAsked', { when: `${dayName(dayKey(u.t), true)}, ${hour(u.t)}` }))
    y += 18; parts.push(part)
  })
  cv.fit()
  return parts
}

/** Plays the trip: everything starts dark and lights up as the work reaches it. Stopping shows it all again. */
async function play(parts, rest) {
  let on = true
  const here = cv, me = { stop() { on = false; here.host.classList.remove('touring'); for (const e of here.host.querySelectorAll('.lit,.going')) e.classList.remove('lit', 'going'); if (tour === me) tour = null } }
  tour?.stop(); tour = me
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), slow = !REDUCED.matches, lit = (id) => (here.node(id) || here.path(id))?.classList.add('lit')
  const tell = (...x) => $('now').replaceChildren(h('button', { id: 'j-play', class: 'main', onclick: () => { me.stop(); here.fit(500); rest() } }, icon('pause'), t('jnStop')), h('span', {}, x))
  const fly = async (ids, ms, cls) => { await Promise.all(ids.filter((id) => here.path(id)).map((id) => here.spark(id, slow ? ms : 0, cls, () => on))); if (on) ids.forEach(lit) }
  here.host.classList.add('touring')
  for (const p of parts) {
    if (!on) return
    here.zones(p.box[1])?.forEach((e) => e.classList.add('lit'))
    const first = p.waves[0]?.box
    here.look(first ? [p.box[0], p.box[1], Math.min(p.box[2], first[0] + first[2] - p.box[0]), first[1] + first[3] - p.box[1]] : p.box, slow ? 900 : 0); await wait(400); if (!on) return
    lit(`ask${p.i}`); tell(h('b', {}, t('jnYou')), ' ', short(p.u.ask, 150)); await wait(1300); if (!on) return
    await fly([`to-bar${p.i}`], 500, 'k-agent'); lit(p.bars[0])
    for (const w of p.waves) {
      if (!on) return
      if (p.bars.indexOf(w.bar) > 0) { const id = `on${p.i}-${p.bars.indexOf(w.bar)}`; await fly([id], 500, 'k-agent') }
      lit(w.bar); if (w !== p.waves[0]) here.look(w.box, slow ? 800 : 0)
      const names = w.ids.map((x) => nameOf(x.k.type))
      tell(h('b', {}, w.ids.length > 1 ? t('jnSends', { n: w.ids.length }) : t('jnSends1')), ' ', names.join(', '))
      await fly(w.ids.filter((x) => !x.up).map((x) => `s-${x.id}`), 700, 'k-agent'); if (!on) return
      for (const x of w.ids) { lit(x.id); here.node(x.id).classList.add('going') }
      w.ids.filter((x) => x.up).forEach((x) => lit(`s-${x.id}`))
      await wait(slow ? 1700 : 500); if (!on) return
      for (const x of w.ids) here.node(x.id).classList.remove('going')
      const back = w.ids.find((x) => x.st !== 'ok') || w.ids[0]
      tell(h('b', {}, nameOf(back.k.type)), ' ', back.st === 'work' ? t('h_working') : back.st === 'warn' ? t('toWhy')[worry(back.k).why][0].replace('{n}', worry(back.k).times) : bad(back.k) ? t(`h_${back.k.state}`) : short(back.k.said, 150))
      await fly(w.ids.map((x) => `r-${x.id}`), 700, back.st === 'ok' ? 'k-write' : 'k-bad'); await wait(slow ? 700 : 300)
    }
    if (!on) return
    if (p.said) { const e = [`to-said${p.i}`]; here.look([p.box[0] + p.box[2] - 560, p.box[1], 560, Math.min(p.box[3], 420)], slow ? 800 : 0); await fly(e, 500, 'k-write'); if (!on) return; lit(`said${p.i}`); tell(h('b', {}, t('jnSaid')), ' ', short(p.u.said.what, 150)); await wait(1500) }
  }
  if (!on) return
  here.fit(slow ? 1000 : 0); await wait(1100); if (!on) return
  me.stop(); rest()
}
