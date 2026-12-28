// «Flow»: the team as a workflow. With nobody chosen, the whole team; with an agent, the pieces it is made of,
// and one of its jobs travelling through them at the moment the timeline shows.
import { $, MODELS, dayKey, dayName, dialog, faceOf, h, hint, icon, laneOf, many, mark, nameOf, num, prose, span, titleOf, usd } from './ui.js'
import { bad, data, inScope, isLive, post, sorted } from './net.js'
import { lang, t } from './text.js'
import { phrase } from './words.js'
import { across, canvas, down, road } from './canvas.js'
import * as player from './player.js'

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)')
export const TRADES = ['find', 'make', 'check']
const TOOLS = ['read', 'look', 'web', 'run', 'write', 'team'], KNOWS = ['model', 'notes', 'guides', 'memory'], WATCH = ['permission', 'rules', 'tests', 'clock', 'money']
const COLOR = { read: 'read', look: 'read', web: 'web', run: 'run', write: 'write', team: 'agent' }
const pieceOf = (x) => (x.kind === 'agent' ? 'team' : TOOLS.includes(x.kind) ? x.kind : null)
let cv = null, picked = null, raf = 0, me = null, spot = null

/** Everybody: the agents that have worked and the ones somebody wrote, each with its jobs. */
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
function board(root, head) {
  cv?.end(); picked = null
  root.replaceChildren(h('header', { class: 'fhead' }, head), h('div', { id: 'board', class: 'board' }), h('p', { id: 'now', class: 'now' }))
  cv = canvas($('board'))
}
const head = (face, title, sub, ...rest) => [h('span', { class: 'face big' }, icon(face)), h('div', { class: 'ft' }, h('h1', {}, title), h('p', { id: 'f-sub' }, sub)), rest]
const badge = (st) => h('i', { class: `badge b-${st}` }, icon(st === 'ok' ? 'done' : st === 'work' ? 'open' : 'error'))

// ---------- the whole team
const W = 214, H = 64, GX = 26, GY = 22, COLS = 4
export function drawTeam(root) {
  leave(); player.close()
  const people = team(), rows = sorted(), jobs = rows.filter((r) => r.kind === 'agent'), live = jobs.filter(isLive).length
  board(root, head('team', t('wholeTeam'), t('teamLine', { jobs: many('jobs', jobs.length), now: live ? t('busyN', { n: live }) : t('nobody') })))
  $('now').hidden = true
  const x0 = 270, width = COLS * W + (COLS - 1) * GX + 32; let y = 0
  const boss = rows.find((r) => r.kind === 'session' && r.by !== 'codex'), busy = rows.some((r) => r.kind === 'session' && r.by !== 'codex' && isLive(r))
  cv.put('boss', h('a', { class: `node ${busy ? 'work' : ''}`, href: '#/boss' }, h('span', { class: 'face white' }, icon('boss')), h('div', {}, h('b', {}, 'Claude'), h('small', {}, busy ? t('working') : boss ? t('idle') : ''))), 0, 40, 190, H)
  const into = []
  if (!people.length) { cv.put('none', h('div', { class: 'nobody' }, h('b', {}, t('noTeamT')), h('p', {}, t('noTeam'))), x0, 10, 460, 130); into.push(72); y = 170 }
  for (const g of TRADES) {
    const list = people.filter((m) => m.trade === g); if (!list.length) continue
    const lines = Math.ceil(list.length / COLS), high = 46 + lines * H + (lines - 1) * GY + 20
    cv.zone(`z-${g}`, x0, y, width, high, t(`g_${g}`), t(`n_${g}`))
    list.forEach((m, i) => cv.put(m.type, member(m), x0 + 16 + (i % COLS) * (W + GX), y + 44 + Math.floor(i / COLS) * (H + GY), W, H))
    into.push(y + 44 + H / 2); y += high + 20
  }
  // the pieces every job goes through, with what really happened
  const falls = {}, uses = [0, 0, 0, 0, 0]; let money = 0
  for (const r of rows) { r.counts.forEach((n, i) => { uses[i] += n }); money += r.usd; for (const f of r.fails) falls[f.why] = (falls[f.why] || 0) + 1 }
  const stopsN = (n) => (n ? many('stopz', n) : t('noStop'))
  const gate = [['order', many('jobz', rows.length)], ['notes', String(data.team.filter((d) => people.some((m) => m.def === d)).length)], ['run', many('timez', uses.reduce((a, b) => a + b, 0))], ['permission', stopsN(falls.permission)], ['rules', stopsN(falls.hook)], ['tests', falls.tests ? many('stumbles', falls.tests) : t('stumbles0')], ['report', many('jobz', rows.filter((r) => r.state === 'done' || r.state === 'open').length)], ['money', usd(money)]]
  cv.zone('z-gate', x0, y, width, 166, t('gate'), t('gateN'))
  const step = (width - 32) / gate.length
  gate.forEach(([id, small], i) => {
    const gx = x0 + 16 + i * step + (step - 58) / 2, warn = (id === 'permission' && falls.permission) || (id === 'rules' && falls.hook) || (id === 'tests' && falls.tests)
    cv.put(id, piece(id, `sq ${warn ? 'warn' : 'ok'}`, small, () => card(id, null)), gx, y + 46, 58, 58, 50)
    if (i) cv.line(`g${i}`, across(gx - step + 60, y + 75, gx - 3, y + 75), 'to')
  })
  into.push(y + 78)
  into.forEach((ty, i) => cv.line(`b${i}`, i === 0 && Math.abs(ty - 72) < 8 ? `M192 72H${x0 - 3}` : road([[95, 40 + H], [95, ty], [x0 - 3, ty]]), 'to'))
  if (into.length > 1) cv.put('sends', h('span', { class: 'tag' }, t('sends')), 30, 150, 130, 22)
  cv.fit()
}
function member(m) {
  const last = m.rows[0], live = m.rows.some(isLive), st = live ? 'work' : !last ? 'never' : bad(last) ? 'bad' : 'ok'
  const small = live ? t('working') : !last ? t('never') : st === 'bad' ? t('lastBad') : `${many('jobz', m.rows.length)} · ${dayName(dayKey(last.updated), true)}`
  const e = h('a', { class: `node ${st}`, href: `#/flow/${encodeURIComponent(m.type)}` }, h('span', { class: `face t-${m.trade}` }, icon(faceOf(m.type))), h('div', {}, h('b', {}, nameOf(m.type)), h('small', {}, small)), st !== 'never' && badge(st))
  return hint(e, () => h('div', {}, h('b', {}, nameOf(m.type)), h('small', {}, aboutOf(m))))
}
const piece = (id, cls, small, onclick) => h('button', { class: `piece ${cls}`, onclick }, icon(id === 'team' ? 'agent' : id), h('i', { class: 'badge' }), h('span', { class: 'under' }, h('b', {}, t('parts')[id][0]), h('small', {}, small)))

// ---------- one agent
const MID = 150, S = 84, DOT = 66, AX = 212, AW = 306, AH = 112, GAP = 95, LOW = 306
export async function drawAgent(root, type, key, n) {
  const m = team().find((x) => x.type === type); if (!m) return drawTeam(root)
  const same = me?.type === type && cv; me = m
  if (!key || !data.rows.has(key)) key = m.rows[0]?.key
  if (!same || !key) {
    leave(); me = m
    board(root, head(faceOf(type), nameOf(type), aboutOf(m), m.rows.length > 0 && h('div', { class: 'ftools' },
      h('select', { id: 'f-run', 'aria-label': t('which1'), onchange: (e) => { location.hash = `#/flow/${encodeURIComponent(type)}/${e.target.value}` } }, m.rows.slice(0, 200).map((r) => h('option', { value: r.key }, `${titleOf(r)} · ${dayName(dayKey(r.updated), true)}`))),
      h('a', { id: 'f-full', class: 'button' }, t('fullJob')))))
    system(m)
  }
  if (!key) { player.close(); idle(m); return }
  $('f-run').value = key; $('f-full').href = `#/job/${key}`
  player.watch({ load: (j) => { const p = picked; if (p) card(p, j) }, grow: () => {}, paint })
  await player.open(key, n)
}
function system(m) {
  const knowW = KNOWS.length * GAP + 20, toolW = TOOLS.length * GAP + 20, watchW = WATCH.length * GAP + 20, all = knowW + toolW + watchW + 28, left = (all - (AX + AW + 460)) / 2
  const at = (x) => left + x
  const put = (id, x, y, size, cls, fn = () => card(id, player.job())) => cv.put(id, piece(id, cls, '', fn), x, y, size, size, 50)
  put('order', at(0), MID - S / 2, S, 'sq')
  const a = h('button', { class: 'hub', onclick: () => card('agent', player.job()) }, h('span', { class: `face big t-${m.trade}` }, icon(faceOf(m.type))), h('div', {}, h('b', {}, nameOf(m.type)), h('small', { id: 'hub-s' }), h('span', { class: 'prog' }, h('i', { id: 'hub-bar' }))))
  cv.put('agent', a, at(AX), MID - AH / 2, AW, AH)
  put('files', at(AX + AW + 100), MID - S / 2, S, 'sq'); put('report', at(AX + AW + 238), MID - S / 2, S, 'sq'); put('you', at(AX + AW + 376), MID - S / 2, S, 'sq white')
  cv.line('to-agent', across(at(S), MID, at(AX) - 4, MID), 'to'); cv.line('to-files', across(at(AX + AW), MID, at(AX + AW + 100) - 4, MID), 'to')
  cv.line('to-report', across(at(AX + AW + 100 + S), MID, at(AX + AW + 238) - 4, MID), 'to'); cv.line('to-you', across(at(AX + AW + 238 + S), MID, at(AX + AW + 376) - 4, MID), 'to')
  cv.put('bubble', h('div', { class: 'bubble' }), at(AX) - 20, -30, AW + 40, 90)
  const zone = (cls, x, w, title, ids, from, note) => {
    cv.zone(cls, x, LOW, w, 190, title, note)
    ids.forEach((id, i) => { const cx = x + 10 + i * GAP + (GAP - DOT) / 2; put(id, cx, LOW + 46, DOT, `ro ${COLOR[id] ? `k-${COLOR[id]}` : ''}`); cv.line(id, down(at(AX) + AW * from, MID + AH / 2, cx + DOT / 2, LOW + 42), 'thread') })
  }
  const tools = m.def?.tools
  zone('z-find', 0, knowW, t('knows'), KNOWS, 0.2)
  zone('z-hand', knowW + 14, toolW, t('hands'), TOOLS, 0.5, m.def ? (tools?.length ? t('only', { list: tools.map((x) => x.replace(/^mcp__/, '').replace(/__/g, ' ')).join(', ') }) : t('anyTool')) : '')
  zone('z-check', knowW + toolW + 28, watchW, t('watches'), WATCH, 0.8)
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
  set('clock', span(r.active), 'ok'); set('money', `≈ ${usd(r.usd)}`, 'ok'); facts(me, r)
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
      clock: () => [h('p', {}, span(r.active))], money: () => [h('p', {}, `≈ ${usd(r.usd)}`), h('p', { class: 'dim' }, t('costHelp'))], you: () => [] }[id]?.() || [uses(j.view.filter((x) => pieceOf(x) === id))]
  } else if (me?.def?.body && id === 'notes') mine = [button(t('readIt'), () => dialog(name, prose(me.def.body), true))]
  const list = mine.flat().filter(Boolean)
  $('board').append(h('aside', { class: 'card', 'aria-label': name }, h('header', {}, h('span', { class: 'face' }, icon(id === 'team' ? 'agent' : id)), h('h2', {}, name), h('button', { class: 'soft', onclick: shut }, t('close'))), h('p', {}, what),
    list.length > 0 && [h('h3', {}, j ? t('thisJob') : ''), ...list], h('h3', {}, t('why2')), h('p', { class: 'dim' }, why), !j && ['permission', 'rules', 'tests'].includes(id) && h('a', { class: 'button', href: '#/stumbles' }, t('stumbles'))))
  cv.reveal(id, 400)
}
