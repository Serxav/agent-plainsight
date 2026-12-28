// The shell: the team on the left, the pages above, the timeline below. It asks for news and lets Claude point at things.
import { $, copyLine, dayKey, dialog, faceOf, h, icon, many, nameOf, num, tipOff, titleOf, usd } from './ui.js'
import { data, get, isLive, loadPrefs, post, prefs, refresh, setPref, swap } from './net.js'
import { lang, setLang, t } from './text.js'
import * as flow from './flow.js'
import * as jobs from './jobs.js'
import * as pages from './pages.js'
import * as player from './player.js'
import { intro } from './intro.js'
import { today, todays } from './today.js'
import * as trip from './journey.js'

const PAGES = ['today', 'flow', 'boss', 'jobs', 'spend', 'compare', 'stumbles', 'learn', 'connect']
const TABS = [['today'], ['flow'], ['boss'], ['jobs'], ['spend', 'compare', 'stumbles']], HELP = ['learn', 'connect']   // five places; the last one, and help, have rooms
const native = window.webkit?.messageHandlers?.plainsight   // inside the Mac app
let shown = '', lost = 0, lastPaint = 0, late = null, teamAt = 0

const route = () => { const [, page, a, b, c] = location.hash.split('/'); if (page === 'job') return { page: 'jobs', key: a, n: b === undefined ? undefined : Number(b) }; return { page: PAGES.includes(page) ? page : 'today', type: page === 'flow' && a ? decodeURIComponent(a) : null, key: b, n: c === undefined ? undefined : Number(c) } }
function go(where) {
  if (where === 'sample' || where === 'mine') { mode(where === 'sample' ? lang : 'mine'); where = 'today' }
  if (location.hash === `#/${where}`) { shown = ''; draw() } else location.hash = `#/${where}`
}
function mode(m) { if (data.mode === m) return; player.close(); flow.leave(); shown = ''; teamAt = 0; swap(m); data.scope = m === 'mine' ? prefs.project || '' : ''; sessionStorage.setItem('ps-mode', m); side(); news() }

// ---------- the frame
function side() {
  const { page, type } = route(), sample = data.mode !== 'mine', people = data.ready ? flow.team() : [], projects = [...new Set([...data.rows.values()].map((r) => r.project))].sort((a, b) => a.localeCompare(b)), box = $('side'), keep = box.querySelector('.team')?.scrollTop || 0
  const line = (href, face, name, on, live, cls = '') => h('a', { href, class: cls, 'aria-current': on ? 'page' : null }, h('span', { class: 'face' }, icon(face)), h('span', { class: 'nm' }, name), live && h('i', { class: 'pulse' }))
  const fresh = todays(), live = fresh.filter(isLive).length, n = fresh.filter((r) => r.kind === 'agent').length, talks = fresh.length - n
  box.replaceChildren(h('a', { class: 'brand', href: '#/today' }, h('img', { src: 'icon.svg', alt: '' }), t('name')),
    projects.length < 2 ? '' : h('select', { 'aria-label': t('which'), onchange: (e) => { data.scope = e.target.value; setPref('project', data.scope || null); player.close(); shown = ''; if (type) location.hash = '#/flow'; side(); draw() } }, h('option', { value: '' }, t('allProjects')), projects.map((p) => h('option', { value: p, selected: p === data.scope }, p))),
    h('nav', { class: 'team', 'aria-label': t('wholeTeam') }, line('#/today', 'today', t('today'), page === 'today'), line('#/flow', 'team', t('wholeTeam'), page === 'flow' && !type), line('#/boss', 'boss', t('director'), page === 'boss', [...data.rows.values()].some((r) => isLive(r) && r.kind === 'session')),
      flow.TRADES.map((g) => { const list = people.filter((m) => m.trade === g); return list.length ? [h('h3', {}, t(`g_${g}`)), list.map((m) => line(`#/flow/${encodeURIComponent(m.type)}`, faceOf(m.type), nameOf(m.type), type === m.type, m.rows.some(isLive), m.rows.length ? '' : 'never'))] : null })),
    h('div', { class: 'low' }, fresher(), data.pending > 0 && data.ready ? h('p', { class: 'fine' }, t('reading', { n: num(data.pending) })) : h('p', { class: 'fine' }, live ? t('busyN', { n: live }) : t('nobody'), h('br'), `${t('todayD')}: ${[talks && many('toTalks', talks), n && many('toAgents', n)].filter(Boolean).join(` ${t('and')} `) || t('jobsN', { n: 0 })}`),
      sample && h('p', { class: 'fine note' }, t('sampleNote')),
      h('div', { class: 'seg', role: 'group' }, h('button', { 'aria-pressed': String(!sample), onclick: () => go('mine') }, t('mine')), h('button', { 'aria-pressed': String(sample), onclick: () => go('sample') }, t('sample')))))
  box.querySelector('.team').scrollTop = keep
}
function tabs() {
  const at = route().page, other = lang === 'es' ? 'en' : 'es', on = !!prefs.alerts
  const rooms = [...TABS, HELP].find((x) => x.includes(at))
  $('rooms').replaceChildren(...(rooms.length < 2 ? [] : rooms.map((p) => h('a', { href: `#/${p}`, 'aria-current': p === at ? 'page' : null }, t(p)))), rooms === HELP ? h('button', { class: 'soft', onclick: () => intro(go) }, t('intro')) : '')
  $('tabs').replaceChildren(...TABS.map((x) => h('a', { href: `#/${x[0]}`, 'aria-current': x.includes(at) ? 'page' : null }, t(`tab_${x[0]}`))), h('span', { class: 'gap' }),
    (native || window.Notification) && h('button', { class: 'round', 'aria-pressed': String(on), title: on ? t('alertsOn') : t('alertsOff'), 'aria-label': on ? t('alertsOn') : t('alertsOff'), onclick: alertsToggle }, icon('bell')),
    h('button', { class: 'round', title: t('theme'), 'aria-label': t('theme'), onclick: () => { theme((document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark' ? 'light' : 'dark'); player.redraw() } }, icon('theme')),
    h('a', { class: 'round', href: '#/learn', title: t('help'), 'aria-label': t('help'), 'aria-current': HELP.includes(at) ? 'page' : null }, icon('intro')),
    h('button', { class: 'round word', lang: other, 'aria-label': other === 'en' ? 'English' : 'Español', onclick: () => speak(other) }, other.toUpperCase()))
  $('tabs').querySelector('[aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' })
}
export function speak(l) { setLang(l); setPref('lang', l); player.close(); flow.leave(); shown = ''; $('main').replaceChildren(); if (data.mode !== 'mine') { mode(l); location.hash = '#/today' } side(); tabs(); draw() }
const theme = (v) => { setPref('theme', v); document.documentElement.dataset.theme = v; native?.postMessage({ kind: 'theme', text: v }) }

function draw(again) {
  const { page, type, key, n } = route(), root = $('main'), id = `${data.mode}/${data.scope}/${page}/${type || ''}/${key || ''}/${n ?? ''}`, moved = id !== shown, was = shown.split('/')[2]
  tipOff()
  if (!data.ready) return root.replaceChildren(h('p', { class: 'wait' }, t('loading')))
  if (moved) { shown = id; tabs(); side(); if (was !== page) { root.replaceChildren(); root.scrollTop = 0; delete root.dataset.boss }; root.className = page }
  if (page !== 'flow') flow.leave()
  if (page !== 'boss') trip.leave()
  if (page !== 'flow' && page !== 'jobs') player.close()
  if (!data.rows.size) { player.close(); flow.leave(); return root.replaceChildren(data.pending ? h('p', { class: 'wait' }, t('reading', { n: num(data.pending) })) : h('div', { class: 'blank' }, h('h1', {}, t('emptyT')), h('p', {}, t('empty')), h('button', { class: 'main', onclick: () => go('sample') }, t('seeSample')))) }
  if (page === 'flow') { if (type) { if (moved) flow.drawAgent(root, type, key, n).catch(() => {}) } else flow.drawTeam(root); return }
  if (page === 'jobs') return moved || !$('list') ? jobs.draw(root, key, n) : jobs.list()
  const top = root.scrollTop
  ;({ today, boss: trip.journey, stumbles: pages.stumbles, compare: pages.compare, spend: pages.spending, learn: pages.learn, connect: pages.connect })[page](root, go, again && !moved)
  if (!moved && page !== 'boss') root.scrollTop = top
}

// ---------- news
async function news() {
  const r = await refresh(); if (!r) return
  if (Date.now() - teamAt > 10_000 || r.first) { teamAt = Date.now(); const m = data.mode, list = await get('team').catch(() => []); if (m !== data.mode) return; data.team = list }
  if (r.first) { shown = ''; side(); tabs(); draw() }
  else if (r.changed.length || r.claudeChanged || r.pendingChanged) { side(); soon() }
  if (!r.first && !data.pending) for (const x of r.changed) tell(r.before.get(x.key), x)
  if (!r.first && r.changed.length) budget()
  pointed()
}
async function tick() {
  try { await news(); lost = 0; $('toasts').querySelector('.lost')?.remove() } catch { if (++lost === 3) $('toasts').append(h('div', { class: 'toast lost' }, t('closed'))) }
  setTimeout(tick, document.hidden ? 5000 : 1500)
}
/** News arrive all the time while the history is read: pages are redrawn at most every two seconds, never under the reader's hand. */
function soon() {
  const redraw = () => {
    late = null
    const { page, type } = route()
    if (page === 'learn' || (page === 'boss' && (trip.busy() || document.querySelector('.view.held'))) || (page === 'flow' && (type || document.querySelector('.board .card, .view.held')))) return
    if (page !== 'jobs' && (document.querySelector('#main :focus-visible, #main details[open]') || !getSelection().isCollapsed)) return
    lastPaint = Date.now(); draw(true)
  }
  if (!late) late = setTimeout(redraw, Math.max(0, 2000 - (Date.now() - lastPaint)))
}

// ---------- a new version
const up = { v: null, alone: true, state: '' }
async function look() {
  if (prefs.updates !== false) try { const r = await get('update'); if (r.latest !== up.v) { Object.assign(up, { v: r.latest, alone: r.alone, state: '' }); side() } } catch { /* another day */ }
  setTimeout(look, 3_600_000)   // the program itself asks outside only once a day
}
function fresher() {
  if (!up.v || prefs.updates === false) return ''
  return h('div', { class: 'fresher', role: 'status' }, h('p', {}, up.state === 'going' ? t('upGoing') : up.state === 'failed' ? t('upFailed') : t('upNew', { v: up.v })),
    up.state !== 'going' && h('button', { class: 'main', onclick: up.alone ? update : () => dialog(t('upNew', { v: up.v }), [h('p', {}, t('upPlugin')), h('h2', { class: 'small' }, 'Claude Code'), copyLine('claude plugin marketplace update plainsight; claude plugin update agent-plainsight@plainsight'), h('h2', { class: 'small' }, 'Codex'), copyLine('codex plugin marketplace upgrade plainsight; codex plugin add agent-plainsight@plainsight')]) }, up.state === 'failed' ? t('upAgain') : t('upDo')))
}
async function update() {
  up.state = 'going'; side()
  try { await post('update', {}) } catch { up.state = 'failed'; return side() }
  if (native) return native.postMessage({ kind: 'restart' })
  for (let i = 0; i < 60; i++) {   // the new version answers at the same address
    await new Promise((ok) => setTimeout(ok, 500))
    try { if ((await get('about')).version === up.v) return location.reload() } catch { /* not yet */ }
  }
  up.state = 'failed'; side()
}

// ---------- Claude takes the window to a moment
function pointed() {
  const w = data.show, id = w && String(w.id) + w.at
  if (!w || id === sessionStorage.getItem('ps-shown')) return
  sessionStorage.setItem('ps-shown', id)
  if (data.mode !== 'mine') mode('mine')
  const row = data.rows.get(w.key); if (row && data.scope && row.project !== data.scope) data.scope = ''
  $('intro').hidden = true; $('shell').inert = false
  location.hash = `#/job/${w.key}${w.n === null ? '' : `/${w.n}`}`
  const g = $('guide'); g.hidden = !w.note
  g.replaceChildren(h('b', {}, t('noteT')), h('p', {}, w.note), h('button', { onclick: () => { g.hidden = true } }, t('gotIt')))
  native?.postMessage({ kind: 'front' })
}

// ---------- alerts
async function alertsToggle() {
  if (prefs.alerts) setPref('alerts', null)
  else if (native || await Notification.requestPermission() === 'granted') setPref('alerts', true)
  if (prefs.alerts) native?.postMessage({ kind: 'ask', text: t('alertsNo') })   // now, and not when the first alert is due
  tabs()
}
function say(text, href) {
  const e = h(href ? 'a' : 'div', { class: 'toast', href }, text); $('toasts').append(e); setTimeout(() => e.remove(), 9000)
  if (!prefs.alerts) return
  if (native) native.postMessage({ kind: 'alert', text })
  else if (document.hidden && window.Notification?.permission === 'granted') { const n = new Notification(t('name'), { body: text, icon: 'icon.svg' }); n.onclick = () => { focus(); if (href) location.hash = href; n.close() } }
}
function tell(a, b) {
  if (!a || a.state === b.state || b.kind !== 'agent' || !(isLive(a) || a.state === 'quiet') || isLive(b)) return
  say(`${titleOf(b)}: ${t(b.state === 'error' ? 'aFail' : b.state === 'cut' ? 'aCut' : b.state === 'quiet' ? 'aQuiet' : 'aDone')}`, `#/job/${b.key}`)
}
let asked = 0
async function budget() {
  const limit = Number(prefs.limit), day = dayKey(Date.now() / 1000)
  if (!limit || data.mode !== 'mine' || data.pending || prefs['limit-day'] === `${day}/${limit}` || Date.now() - asked < 30_000) return
  asked = Date.now()
  const now = (await pages.spend()).filter((x) => x[0] === day).reduce((a, x) => a + x[2], 0)
  if (now > limit) { setPref('limit-day', `${day}/${limit}`); say(t('limitHit', { usd: usd(limit), now: usd(now) }), '#/spend') }
}

await loadPrefs()
setLang(prefs.lang === 'es' || prefs.lang === 'en' ? prefs.lang : lang)
if (prefs.theme === 'light' || prefs.theme === 'dark') { document.documentElement.dataset.theme = prefs.theme; native?.postMessage({ kind: 'theme', text: prefs.theme }) }
const kept = sessionStorage.getItem('ps-mode'); if (kept && kept !== 'mine') swap(lang); else data.scope = prefs.project || ''
addEventListener('hashchange', () => draw())
side(); tabs(); draw(); tick(); look()
if (!prefs.intro) intro(go)
