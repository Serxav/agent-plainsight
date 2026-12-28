// «Flow»: the team as a workflow. With nobody chosen, the whole team; with an agent, the pieces it is made of,
// and one of its jobs travelling through them at the moment the timeline shows.
import { $, MODELS, about, copyLine, dayKey, dayName, dialog, faceOf, h, hint, icon, laneOf, many, mark, nameOf, num, prose, span, titleOf, usd } from './ui.js'
import { bad, data, inScope, isLive, post, sorted } from './net.js'
import { lang, t } from './text.js'
import { phrase } from './words.js'
import { across, best, canvas, down, road } from './canvas.js'
import * as player from './player.js'

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)')
export const TRADES = ['find', 'make', 'check']
const TOOLS = ['read', 'look', 'web', 'run', 'write', 'team'], KNOWS = ['model', 'notes', 'guides', 'memory'], WATCH = ['permission', 'rules', 'tests', 'clock', 'money']
const COLOR = { read: 'read', look: 'read', web: 'web', run: 'run', write: 'write', team: 'agent' }
const pieceOf = (x) => (x.kind === 'agent' ? 'team' : TOOLS.includes(x.kind) ? x.kind : null)
let cv = null, picked = null, raf = 0, me = null, spot = null, form = ''

/** Everybody: the agents that have worked and the ones somebody wrote, each with its jobs. */
/** How to have more agents: they are asked for in Claude Code, and come here by themselves. */
function addAgent() {
  dialog(t('adT'), [h('p', {}, t('adP')), ...t('adWays').flatMap(([title, line]) => [h('h2', { class: 'small' }, title), copyLine(line)]), h('p', { class: 'dim' }, t('adCodex'))])
}
export function team() {
  const all = new Map()
  for (const d of data.team) if (d.project === null ? !data.scope || data.mode !== 'mine' || [...data.rows.values()].some((r) => inScope(r) && r.type === d.type) : data.scope === d.project || (!data.scope && [...data.rows.values()].some((r) => r.type === d.type))) all.set(d.type, { type: d.type, def: d, rows: [] })
  for (const r of sorted()) if (r.kind === 'agent') { if (!all.has(r.type)) all.set(r.type, { type: r.type, def: null, rows: [] }); all.get(r.type).rows.push(r) }
  for (const m of all.values()) m.trade = tradeOf(m)
  return [...all.values()].sort((a, b) => b.rows.length - a.rows.length || a.type.localeCompare(b.type))
}
function tradeOf({ type, def, rows }) {
  const name = type.replace(/[-_]/g, ' ')
  if (/review|audit|\bqa\b|critic|verif|check|test|lint|revis|prob|comprob|supervis/i.test(name)) return 'check'
  if (type === 'codex') return 'make'
  if (/^(Explore|Plan|web-fetch|claude-code-guide)$/.test(type) || /research|analy|investig|market|explor/i.test(name)) return 'find'
  if (/edit|build|writ|engineer|design|artist|develop|creat|constru|escrit/i.test(name)) return 'make'
  if (rows.length) { const c = [0, 0, 0, 0, 0]; for (const r of rows) r.counts.forEach((n, i) => { c[i] += n }); return c[3] / Math.max(1, c[0] + c[1] + c[2] + c[3]) > 0.06 ? 'make' : 'find' }
  return !def?.tools || def.tools.some((x) => /^(Write|Edit)/.test(x)) ? 'make' : 'find'
}
export const aboutOf = (m) => m.def?.about?.split(/(?<=[.!?])\s/)[0].slice(0, 150) || t(`n_${m.trade}`)

export function leave() { cancelAnimationFrame(raf); cv?.end(); cv = null; picked = null; me = null; spot = null }
function board(root, head, resized) {
  cv?.end(); picked = null
  root.replaceChildren(h('header', { class: 'fhead' }, head), h('div', { id: 'board', class: 'board' }), h('p', { id: 'now', class: 'now' }))
  cv = canvas($('board'), resized)
}
const head = (face, title, sub, ...rest) => [h('span', { class: 'face big' }, icon(face)), h('div', { class: 'ft' }, h('h1', {}, title), h('p', { id: 'f-sub' }, sub)), rest]
const badge = (st) => h('i', { class: `badge b-${st}` }, icon(st === 'ok' ? 'done' : st === 'work' ? 'open' : 'error'))

// ---------- the whole team
const W = 214, H = 72, GX = 22, GY = 20
/** The ways to place the team: so many agents side by side, with Claude on the left or, in a narrow window, above. */
function ways(people) {
  const groups = TRADES.map((g) => people.filter((m) => m.trade === g).length).filter(Boolean), most = Math.max(2, ...groups)
  return [4, 3, 5, 6, 2, 1].filter((c) => c <= Math.max(4, most)).flatMap((cols) => [false, true].map((above) => {
    const width = cols * W + (cols - 1) * GX + 32, per = cols > 3 ? 8 : cols > 1 ? 4 : 2
    return [`${cols}/${above ? 'above' : 'left'}`, width + (above ? 34 : 262), (above ? H + 26 : 0) + groups.reduce((a, n) => a + tall(n, cols) + 18, 0) + 48 + 8 / per * 118]
  }))
}
const tall = (n, cols) => { const lines = Math.ceil(n / cols); return 44 + lines * H + (lines - 1) * GY + 16 }
export function drawTeam(root) {
  const people = team(), rows = sorted(), jobs = rows.filter((r) => r.kind === 'agent'), live = rows.filter(isLive).length, kept = !me && cv?.held(), was = form
  leave(); player.close()
  const choose = () => `${data.mode}/${data.scope}/${best(cv.size(), ways(people))}`
  board(root, head('team', t('wholeTeam'), t('teamLine', { jobs: many('jobs', jobs.length), now: live ? t('busyN', { n: live }) : t('nobody') }), h('div', { class: 'ftools' }, h('button', { onclick: addAgent }, icon('plus'), t('adT')))), () => { if (!cv || choose() === form) return false; drawTeam(root); return true })
  $('now').hidden = true
  form = choose()
  const [cols, side] = form.split('/').slice(-2), above = side === 'above', x0 = above ? 34 : 262, width = cols * W + (cols - 1) * GX + 32; let y = above ? H + 26 : 0
  const boss = rows.find((r) => r.kind === 'session' && r.by !== 'codex'), busy = rows.some((r) => r.kind === 'session' && r.by !== 'codex' && isLive(r)), by = above ? 0 : 40
  cv.put('boss', h('a', { class: `node ${busy ? 'work' : ''}`, href: '#/boss' }, h('span', { class: 'face white' }, icon('boss')), h('div', {}, h('b', {}, 'Claude'), h('small', {}, busy ? t('working') : boss ? t('idle') : ''))), 0, by, 190, H)
  const into = []
  if (!people.length) { cv.put('none', h('div', { class: 'nobody' }, h('b', {}, t('noTeamT')), h('p', {}, t('noTeam'))), x0, y + 10, Math.min(460, width), 130); into.push(y + 76); y += 170 }
  for (const g of TRADES) {
    const list = people.filter((m) => m.trade === g); if (!list.length) continue
    const high = tall(list.length, cols)
    cv.zone(`z-${g}`, x0, y, width, high, t(`g_${g}`), t(`n_${g}`))
    list.forEach((m, i) => cv.put(m.type, member(m), x0 + 16 + (i % cols) * (W + GX), y + 42 + Math.floor(i / cols) * (H + GY), W, H))
    into.push(y + 42 + H / 2); y += high + 18
  }
  // the pieces every job goes through, with what really happened
  const falls = {}, uses = [0, 0, 0, 0, 0]; let money = 0
  for (const r of rows) { r.counts.forEach((n, i) => { uses[i] += n }); money += r.usd; for (const f of r.fails) falls[f.why] = (falls[f.why] || 0) + 1 }
  const stopsN = (n) => (n ? many('stopz', n) : t('noStop'))
  const gate = [['order', many('jobz', rows.length)], ['notes', String(data.team.filter((d) => people.some((m) => m.def === d)).length)], ['run', many('timez', uses.reduce((a, b) => a + b, 0))], ['permission', stopsN(falls.permission)], ['rules', stopsN(falls.hook)], ['tests', falls.tests ? many('stumbles', falls.tests) : t('stumbles0')], ['report', many('jobz', rows.filter((r) => r.state === 'done' || r.state === 'open').length)], ['money', usd(money)]]
  const per = cols > 3 ? 8 : cols > 1 ? 4 : 2, step = (width - 32) / per
  cv.zone('z-gate', x0, y, width, 48 + gate.length / per * 118, t('gate'), t('gateN'))
  gate.forEach(([id, small], i) => {
    const gx = x0 + 16 + (i % per) * step + (step - 58) / 2, gy = y + 46 + Math.floor(i / per) * 118, warn = (id === 'permission' && falls.permission) || (id === 'rules' && falls.hook) || (id === 'tests' && falls.tests)
    cv.put(id, piece(id, `sq ${warn ? 'warn' : 'ok'}`, small, () => card(id, null)), gx, gy, 58, 58, 50)
    if (i % per) cv.line(`g${i}`, across(gx - step + 60, gy + 29, gx - 3, gy + 29), 'to')
  })
  into.push(y + 75)
  const spine = above ? 14 : 95, mid = by + H / 2
  into.forEach((ty, i) => cv.line(`b${i}`, !above && i === 0 && Math.abs(ty - mid) < 8 ? `M192 ${mid}H${x0 - 3}` : road([[spine, by + H], [spine, ty], [x0 - 3, ty]], above ? 8 : 14), 'to'))
  if (into.length > 1) cv.put('sends', h('span', { class: 'tag' }, t('sends')), above ? 200 : 30, above ? H / 2 - 11 : 146, 130, 22)
  if (kept && form === was) cv.hold(kept); else cv.fit()
}
function member(m) {
  const last = m.rows[0], live = m.rows.some(isLive), st = live ? 'work' : !last ? 'never' : bad(last) ? 'bad' : 'ok'
  const small = live ? t('working') : !last ? t('never') : st === 'bad' ? t('lastBad') : `${many('jobz', m.rows.length)} · ${dayName(dayKey(last.updated), true)}`
  const e = h('a', { class: `node ${st}`, href: `#/flow/${encodeURIComponent(m.type)}` }, h('span', { class: `face t-${m.trade}` }, icon(faceOf(m.type))), h('div', {}, h('b', {}, nameOf(m.type)), h('small', {}, small)), st !== 'never' && badge(st))
  return hint(e, () => h('div', {}, h('b', {}, nameOf(m.type)), h('small', {}, aboutOf(m))))
}
const piece = (id, cls, small, onclick) => h('button', { class: `piece ${cls}`, onclick }, icon(id === 'team' ? 'agent' : id), h('i', { class: 'badge' }), h('span', { class: 'under' }, h('b', {}, t('parts')[id][0]), h('small', {}, small)))

// ---------- one agent
const MID = 150, S = 84, DOT = 66, AW = 306, AH = 112, LOW = 306, ROW = 122
// how the pieces are placed: in one line, in two, or one group under another. `per` is how many pieces go side by side: knows, works with, watches
const FORMS = { wide: { w: 1513, h: 526, gap: 95, per: [4, 6, 5] }, mid: { w: 978, h: 648, gap: 111, per: [2, 3, 3] }, tall: { w: 456, h: 1350, per: [4, 3, 3] } }
export async function drawAgent(root, type, key, n) {
  const m = team().find((x) => x.type === type); if (!m) return drawTeam(root)
  const same = me?.type === type && cv; me = m
  if (!key || !data.rows.has(key)) key = m.rows[0]?.key
  if (!same || !key) {
    leave(); me = m
    board(root, head(faceOf(type), nameOf(type), aboutOf(m), m.rows.length > 0 && h('div', { class: 'ftools' },
      h('select', { id: 'f-run', 'aria-label': t('which1'), onchange: (e) => { location.hash = `#/flow/${encodeURIComponent(type)}/${e.target.value}` } }, m.rows.slice(0, 200).map((r) => h('option', { value: r.key }, `${titleOf(r)} · ${dayName(dayKey(r.updated), true)}`))),
      h('a', { id: 'f-full', class: 'button' }, t('fullJob')))), remake)
    system(m)
  }
  if (!key) { player.close(); idle(m); return }
  $('f-run').value = key; $('f-full').href = `#/job/${key}`
  player.watch({ load: (j) => { const p = picked; if (p) card(p, j) }, grow: () => {}, paint })
  await player.open(key, n)
}
const choose = () => best(cv.size(), Object.entries(FORMS).map(([name, f]) => [name, f.w, f.h]))
/** The window changed so much that another way of placing the pieces reads better. The job stays at the same moment. */
function remake() {
  if (!cv || !me || choose() === form) return false
  cancelAnimationFrame(raf); cv.end(); $('board').replaceChildren(); picked = spot = null; cv = canvas($('board'), remake); system(me)
  const j = player.job(); if (j) paint(j); else idle(me)
  return true
}
function system(m) {
  form = choose()
  const { w, gap, per } = FORMS[form], tall = form === 'tall', left = tall ? 0 : (w - 978) / 2, ax = left + (tall ? 124 : 212)
  const put = (id, x, y, size, cls, fn = () => card(id, player.job())) => cv.put(id, piece(id, cls, '', fn), x, y, size, size, 50)
  put('order', left, MID - S / 2, S, 'sq')
  const a = h('button', { class: 'hub', onclick: () => card('agent', player.job()) }, h('span', { class: `face big t-${m.trade}` }, icon(faceOf(m.type))), h('div', {}, h('b', {}, nameOf(m.type)), h('small', { id: 'hub-s' }), h('span', { class: 'prog' }, h('i', { id: 'hub-bar' }))))
  cv.put('agent', a, ax, MID - AH / 2, AW, AH)
  cv.line('to-agent', across(left + S, MID, ax - 4, MID), 'to')
  cv.put('bubble', h('div', { class: 'bubble' }), ax - 20, -30, AW + (tall ? 20 : 40), 90)
  const zone = (cls, x, y, wide, n, title, ids, from, note) => {
    const each = (wide - 20) / n, high = 46 + Math.ceil(ids.length / n) * ROW + 22
    cv.zone(cls, x, y, wide, high, title, note)
    ids.forEach((id, i) => {
      const cx = x + 10 + (i % n + 0.5) * each, line = Math.floor(i / n), top = y + 46 + line * ROW, x1 = ax + AW * from, y1 = MID + AH / 2
      put(id, cx - DOT / 2, top, DOT, `ro ${COLOR[id] ? `k-${COLOR[id]}` : ''}`)
      if (tall && ids !== TOOLS) return
      // the second line is reached through the space between two pieces, not across their names
      const lane = cx + each / 2 - 2
      cv.line(id, line ? `${down(x1, y1, lane, y + 42)}V${top + DOT / 2 - 14}Q${lane} ${top + DOT / 2} ${cx + DOT / 2 + 4} ${top + DOT / 2}` : down(x1, y1, cx, y + 42), 'thread')
    })
    return high
  }
  const tools = m.def?.tools, note = m.def ? (tools?.length ? t('only', { list: tools.map((x) => x.replace(/^mcp__/, '').replace(/__/g, ' ')).join(', ') }) : t('anyTool')) : ''
  let fx = [ax + AW + 100, ax + AW + 238, ax + AW + 376], fy = MID - S / 2
  if (tall) {
    let y = LOW - 40
    y += zone('z-hand', 0, y, 430, per[1], t('hands'), TOOLS, 0.5, note) + 14
    y += zone('z-find', 0, y, 430, per[0], t('knows'), KNOWS) + 14
    y += zone('z-check', 0, y, 430, per[2], t('watches'), WATCH) + 44
    fx = [16, 173, 330]; fy = y
    cv.line('to-files', road([[ax + AW, MID], [452, MID], [452, y - 22], [fx[0] + S / 2, y - 22], [fx[0] + S / 2, y - 4]]), 'to')
  } else {
    const wide = per.map((n) => n * gap + 20), space = (w - wide[0] - wide[1] - wide[2]) / 2
    zone('z-find', 0, LOW, wide[0], per[0], t('knows'), KNOWS, 0.2); zone('z-hand', wide[0] + space, LOW, wide[1], per[1], t('hands'), TOOLS, 0.5, note); zone('z-check', w - wide[2], LOW, wide[2], per[2], t('watches'), WATCH, 0.8)
    cv.line('to-files', across(ax + AW, MID, fx[0] - 4, MID), 'to')
  }
  ;['files', 'report', 'you'].forEach((id, i) => { put(id, fx[i], fy, S, id === 'you' ? 'sq white' : 'sq'); if (i) cv.line(`to-${id}`, across(fx[i - 1] + S, fy + S / 2, fx[i] - 4, fy + S / 2), 'to') })
  cv.fit()
}
const set = (id, small, st) => { const e = cv?.node(id); if (!e) return; const cls = `st-${st || 'none'}`; if (e.dataset.st !== cls) { e.classList.remove(e.dataset.st); e.classList.add(cls); e.dataset.st = cls; e.querySelector('.badge').replaceChildren(st === 'ok' ? icon('done') : st === 'warn' || st === 'bad' ? '!' : '') } e.querySelector('small').textContent = small }
function idle(m) { for (const id of [...TOOLS, ...WATCH, ...KNOWS, 'order', 'files', 'report', 'you']) set(id, '', 'off'); facts(m, null); $('hub-s').textContent = t('noJobs'); $('now').textContent = t('noJobs') }
function facts(m, r) {
  set('model', MODELS(r?.model) || m.def?.model || '', r || m.def?.model ? 'ok' : 'off')
  set('notes', m.def ? t('ownN') : t('builtin'), 'ok')
  const g = r?.guides || m.def?.guides?.length || 0; set('guides', g ? num(g) : t('guides0'), g ? 'ok' : 'off')
  set('memory', r?.memory ? t('pages', { n: num(Math.max(1, Math.round(r.memory / 530))) }) : '', r?.memory ? (r.memory > 400_000 ? 'warn' : 'ok') : 'off')
}
const filesOf = (j) => [...new Map(j.view.filter((x) => x.kind === 'write' && x.target && !x.error).map((x) => [x.target, x])).values()]
const endOf = (j) => (isLive(j.row) ? null : j.view.findLast((x) => x.verb === 'say'))

function paint(j) {
  if (!cv || !me) return
  const now = j.view[j.at], over = j.at >= j.view.length - 1, r = j.row, live = isLive(r), here = now ? pieceOf(now) : null
  const n = {}, bads = {}, whys = {}
  for (let i = 0; i <= j.at; i++) { const x = j.view[i], p = pieceOf(x); if (p) { n[p] = (n[p] || 0) + 1; if (x.error) { bads[p] = (bads[p] || 0) + 1; whys[x.why] = (whys[x.why] || 0) + 1 } } }
  set('order', '', 'ok')
  for (const id of TOOLS) { set(id, n[id] ? (bads[id] ? t('withBad', { n: num(n[id]), m: many('failz', bads[id]) }) : many('timez', n[id])) : '', !n[id] ? 'off' : bads[id] ? 'warn' : 'ok'); cv.node(id).classList.toggle('on', id === here); cv.node(id).classList.toggle('fell', id === here && !!now.error) }
  for (const [id, why] of [['permission', 'permission'], ['rules', 'hook']]) set(id, whys[why] ? many('stopz', whys[why]) : t('noStop'), whys[why] ? 'warn' : 'ok')
  const ran = j.view.slice(0, j.at + 1).filter((x) => x.verb === 'test')
  set('tests', ran.length ? (whys.tests ? t('withBad', { n: num(ran.length), m: many('failz', whys.tests) }) : many('timez', ran.length)) : t('files0'), !ran.length ? 'off' : ran.at(-1).error ? 'bad' : 'ok')
  set('clock', span(r.active), 'ok'); set('money', about(r.usd), 'ok'); facts(me, r)
  const files = filesOf(j).filter((x) => x.n <= (now?.n ?? 0)); set('files', files.length ? many('filez', files.length) : t('files0'), files.length ? 'ok' : 'off')
  const end = endOf(j); set('report', over && end ? t('delivered2') : t('notYet'), over && end ? 'ok' : bad(r) && over ? 'bad' : 'off'); set('you', over && end ? t('pending') : '', '')
  const hub = cv.node('agent'); hub.classList.toggle('work', live && j.live); hub.classList.toggle('bad', bad(r) && over); hub.classList.toggle('ok', over && r.state === 'done')
  const doing = j.view.slice(0, j.at + 1).filter((x) => laneOf(x.kind) >= 0).length
  $('hub-s').textContent = over && !live ? `${t(r.state)} · ${span(r.active)}` : t('stepOf', { n: num(j.at + 1), m: num(j.view.length) }); $('hub-bar').style.width = `${(j.at + 1) / Math.max(1, j.view.length) * 100}%`
  const said = j.view.slice(0, j.at + 1).findLast((x) => x.verb === 'say'), b = cv.node('bubble'), text = said ? said.what.replace(/[*`#]/g, '').replace(/\s+/g, ' ') : ''
  b.hidden = !text; b.textContent = text.length > 190 ? `${text.slice(0, 188)}…` : text
  // the sentence under the canvas: what happens now
  const line = $('now'); line.hidden = false
  line.replaceChildren(...(j.playing || !over || live ? [h('b', {}, mark(now ? now.t - j.view[0].t : 0)), h('span', {}, now ? phrase(now, lang).split('\n')[0].slice(0, 170) : ''), now?.error ? h('em', {}, ` · ${t('causes')[now.why][0]}`) : ''] : [h('b', {}, t(r.state)), h('span', {}, bad(r) ? t(`h_${r.state}`) : `${doing ? `${t('rounds', { n: num(doing) })}. ` : ''}${t('pressHint')}`)]), now && h('a', { href: `#/job/${j.key}/${now.n}` }, t('seeMoment')))
  travel(here, !!now?.error, j.speed)
}
/** The dot goes down the line from the agent to the tool it uses. */
function travel(to, fell, speed) {
  cancelAnimationFrame(raf)
  for (const id of TOOLS) { const p = cv.path(id); p.setAttribute('class', `wire thread ${id === to ? `on k-${COLOR[id]} ${fell ? 'fell' : ''}` : ''}`) }
  const p = to && cv.path(to), d = cv.dot; if (!p) { d.style.display = 'none'; spot = null; return }
  const len = p.getTotalLength(), t0 = performance.now(), dur = REDUCED.matches || spot === to ? 0 : Math.min(520, 620 / speed); spot = to
  d.style.display = ''; d.setAttribute('class', `dot k-${COLOR[to]} ${fell ? 'fell' : ''}`)
  const go = () => { const k = dur ? Math.min(1, (performance.now() - t0) / dur) : 1, q = p.getPointAtLength(len * (1 - (1 - k) ** 3)); d.setAttribute('cx', q.x); d.setAttribute('cy', q.y); if (k < 1 && cv) raf = requestAnimationFrame(go) }
  go()
}

// ---------- the card that explains a piece
function card(id, j) {
  $('board').querySelector('.card')?.remove(); cv.node(picked)?.classList.remove('sel')
  picked = id; cv.node(id)?.classList.add('sel')
  const [name, what, why] = t('parts')[id], shut = () => { picked = null; cv.node(id)?.classList.remove('sel'); $('board').querySelector('.card')?.remove() }
  const button = (text, fn) => h('button', { class: 'main', onclick: fn }, text), use = (x) => h('button', { class: `use ${x.error ? 'fell' : ''}`, onclick: () => player.jump(x.n) }, h('time', {}, mark(x.t - j.view[0].t)), h('span', {}, phrase(x, lang).split('\n')[0]))
  const uses = (list) => (list.length ? h('div', { class: 'uses-l' }, list.slice(-8).reverse().map(use)) : h('p', { class: 'dim' }, t('noUse')))
  let mine = []
  if (j) {
    const r = j.row, end = endOf(j), files = filesOf(j)
    mine = { order: () => [h('p', { class: 'quote' }, (j.task || '').slice(0, 260), j.task?.length > 260 ? '…' : ''), button(t('readIt'), () => dialog(name, prose(j.task || ''), true))],
      agent: () => [me.def?.about && h('p', {}, me.def.about.slice(0, 280)), h('p', {}, `${many('jobz', me.rows.length)} · ${usd(me.rows.reduce((a, x) => a + x.usd, 0))}`)],
      notes: () => (me.def?.body ? [button(t('readIt'), () => dialog(`${nameOf(me.type)}: ${name}`, prose(me.def.body), true))] : [h('p', {}, t('builtin'))]),
      report: () => (end ? [h('p', { class: 'quote' }, end.what.slice(0, 260), end.what.length > 260 ? '…' : ''), button(t('readIt'), () => dialog(name, prose(end.what), true))] : [h('p', {}, bad(r) ? t(`h_${r.state}`) : t('notYet'))]),
      files: () => (files.length ? [h('ul', { class: 'files' }, files.map((x) => h('li', {}, h('code', {}, x.target.split(/[\\/]/).slice(-2).join('/')), data.mode === 'mine' && h('button', { class: 'soft', 'aria-label': t('showFile'), title: t('showFile'), onclick: (e) => { const b = e.currentTarget; post('reveal', { key: j.key, step: x.n }).catch(() => { b.disabled = true }) } }, icon('folder')))))] : [h('p', {}, t('files0'))]),
      model: () => [h('p', {}, MODELS(r.model))], memory: () => [h('p', {}, r.memory ? t('pages', { n: num(Math.max(1, Math.round(r.memory / 530))) }) : '')], guides: () => [uses(j.view.filter((x) => x.verb === 'skill'))],
      permission: () => [uses(j.view.filter((x) => x.why === 'permission'))], rules: () => [uses(j.view.filter((x) => x.why === 'hook'))], tests: () => [uses(j.view.filter((x) => x.verb === 'test'))],
      clock: () => [h('p', {}, span(r.active))], money: () => [h('p', {}, about(r.usd)), h('p', { class: 'dim' }, t('costHelp'))], you: () => [] }[id]?.() || [uses(j.view.filter((x) => pieceOf(x) === id))]
  } else if (me?.def?.body && id === 'notes') mine = [button(t('readIt'), () => dialog(name, prose(me.def.body), true))]
  const list = mine.flat().filter(Boolean)
  $('board').append(h('aside', { class: 'card', 'aria-label': name }, h('header', {}, h('span', { class: 'face' }, icon(id === 'team' ? 'agent' : id)), h('h2', {}, name), h('button', { class: 'soft', onclick: shut }, t('close'))), h('p', {}, what),
    list.length > 0 && [h('h3', {}, j ? t('thisJob') : ''), ...list], h('h3', {}, t('why2')), h('p', { class: 'dim' }, why), !j && ['permission', 'rules', 'tests'].includes(id) && h('a', { class: 'button', href: '#/stumbles' }, t('stumbles'))))
  cv.reveal(id, 400)
}
