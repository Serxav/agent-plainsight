// The shell: moves between pages, asks for news, and lets Claude point at things.
import { $, h, icon, num, titleOf, usd, dayKey, tipOff } from './ui.js'
import { bad, data, isLive, refresh, swap } from './net.js'
import { lang, setLang, t } from './text.js'
import * as job from './job.js'
import * as pages from './pages.js'
import { intro } from './intro.js'

const PAGES = ['today', 'jobs', 'stumbles', 'spend', 'connect']
let shown = '', lost = 0, lastPaint = 0, late = null

const route = () => { const [, page, key, n] = location.hash.split('/'); return { page: PAGES.includes(page) || page === 'job' ? page : 'today', key, n: n === undefined ? undefined : Number(n) } }
function go(where) {
  if (where === 'sample' || where === 'mine') { mode(where === 'sample' ? lang : 'mine'); where = 'today' }
  if (location.hash === `#/${where}`) draw(); else location.hash = `#/${where}`
}
function mode(m) { if (data.mode === m) return; job.close(); shown = ''; swap(m); sessionStorage.setItem('ps-mode', m); side(); tick(true) }

function side() {
  const at = route().page, sample = data.mode !== 'mine'
  const alerts = localStorage.getItem('ps-alerts') === '1' && window.Notification?.permission === 'granted'
  $('side').replaceChildren(h('a', { class: 'brand', href: '#/today' }, h('img', { src: 'icon.svg', alt: '' }), h('span', {}, t('name'))),
    h('nav', {}, PAGES.map((p) => h('a', { href: `#/${p}`, 'aria-current': p === at || (at === 'job' && p === 'jobs') ? 'page' : null }, icon(p), t(p)))),
    h('div', { class: 'low' },
      data.pending > 0 && data.ready && h('p', { class: 'fine' }, t('reading', { n: num(data.pending) })),
      sample && h('p', { class: 'fine note' }, t('sampleNote')),
      h('div', { class: 'seg', role: 'group' }, h('button', { 'aria-pressed': String(!sample), onclick: () => go('mine') }, t('mine')), h('button', { 'aria-pressed': String(sample), onclick: () => go('sample') }, t('sample'))),
      h('div', { class: 'tools' },
        window.Notification && h('button', { class: 'round', 'aria-pressed': String(alerts), title: alerts ? t('alertsOn') : t('alertsOff'), 'aria-label': alerts ? t('alertsOn') : t('alertsOff'), onclick: alertsToggle }, icon('bell')),
        h('button', { class: 'round', title: t('theme'), 'aria-label': t('theme'), onclick: () => { const dark = getComputedStyle(document.documentElement).colorScheme.includes('dark'); theme(dark ? 'light' : 'dark'); shown = ''; draw() } }, icon('theme')),
        h('button', { class: 'round', title: t('intro'), 'aria-label': t('intro'), onclick: () => intro(go) }, icon('intro')),
        h('button', { class: 'round word', lang: lang === 'es' ? 'en' : 'es', 'aria-label': lang === 'es' ? 'English' : 'Español', onclick: () => { setLang(lang === 'es' ? 'en' : 'es'); shown = ''; if (data.mode !== 'mine') { mode(lang) ; if (route().page === 'job') location.hash = '#/today' } side(); draw() } }, lang === 'es' ? 'EN' : 'ES'))))
}
const theme = (v) => { localStorage.setItem('ps-theme', v); document.documentElement.dataset.theme = v }

function draw(again) {
  const { page, key, n } = route(), root = $('main'), id = `${data.mode}/${page}/${key || ''}/${n ?? ''}`, moved = id !== shown
  tipOff()
  if (page === 'job') {
    if (!data.ready) return
    if (moved) { shown = id; side(); if (job.current() === key && Number.isInteger(n)) job.jump(n); else { root.scrollTop = 0; job.open(root, key, n, go) } }
    return
  }
  job.close(); shown = id
  if (!data.ready) return root.replaceChildren(h('p', { class: 'wait' }, t('loading')))
  if (moved) root.scrollTop = 0
  const top = root.scrollTop
  if (page === 'today') pages.today(root, go); else if (page === 'jobs') pages.jobs(root, go, again && !moved); else if (page === 'stumbles') pages.stumbles(root, go); else if (page === 'spend') pages.spending(root, go); else pages.connect(root)
  root.scrollTop = top
  if (moved) side()
}

// ---------- news
async function tick(once) {
  try {
    const r = await refresh(); lost = 0; $('toasts').querySelector('.lost')?.remove()
    if (r) {
      if (r.first) { shown = shown.startsWith('x') ? '' : shown; side(); route().page === 'job' ? (shown = '', draw()) : draw() }
      else if (r.changed.length || r.claudeChanged || r.pendingChanged) { if (r.pendingChanged) side(); soon(r) }
      if (!r.first && !data.pending) for (const x of r.changed) tell(r.before.get(x.key), x)
      if (!r.first && r.changed.length) budget()
      pointed()
    }
  } catch (e) { if (++lost === 3) $('toasts').append(h('div', { class: 'toast lost' }, t('closed'))) }
  if (once !== true) setTimeout(tick, document.hidden ? 5000 : 1500)
}
/** While the history is being read there is news all the time: the page is redrawn at most every two seconds, never under the reader's hand. */
function soon() {
  const p = route().page
  if (p === 'job') return
  const again = () => { late = null; if (route().page === 'job') return; if (route().page !== 'jobs' && (document.querySelector('#main :focus-visible, #main details[open]') || !getSelection().isCollapsed)) return; lastPaint = Date.now(); draw(true) }
  if (!late) late = setTimeout(again, Math.max(0, 2000 - (Date.now() - lastPaint)))
}

// ---------- Claude takes the window to a moment
function pointed() {
  const w = data.show
  if (!w || String(w.id) + w.at === sessionStorage.getItem('ps-shown')) return
  sessionStorage.setItem('ps-shown', String(w.id) + w.at)
  if (data.mode !== 'mine') { mode('mine'); }
  $('intro').hidden = true; $('shell').inert = false
  location.hash = `#/job/${w.key}${w.n === null ? '' : `/${w.n}`}`
  const g = $('guide'); g.hidden = !w.note
  g.replaceChildren(h('b', {}, t('claude')), h('p', {}, w.note), h('button', { onclick: () => { g.hidden = true } }, t('gotIt')))
}

// ---------- alerts
async function alertsToggle() {
  if (localStorage.getItem('ps-alerts') === '1' && Notification.permission === 'granted') localStorage.removeItem('ps-alerts')
  else if (await Notification.requestPermission() === 'granted') localStorage.setItem('ps-alerts', '1')
  side()
}
function say(text, href) {
  const e = h(href ? 'a' : 'div', { class: 'toast', href }, text); $('toasts').append(e); setTimeout(() => e.remove(), 9000)
  if (localStorage.getItem('ps-alerts') === '1' && window.Notification?.permission === 'granted' && document.hidden) { const n = new Notification(t('name'), { body: text, icon: 'icon.svg' }); n.onclick = () => { focus(); if (href) location.hash = href; n.close() } }
}
function tell(a, b) {
  if (!a || a.state === b.state || b.kind !== 'agent' || !(isLive(a) || a.state === 'quiet') || isLive(b)) return
  say(`${titleOf(b)}: ${t(b.state === 'error' ? 'aFail' : b.state === 'cut' ? 'aCut' : b.state === 'quiet' ? 'aQuiet' : 'aDone')}`, `#/job/${b.key}`)
}
let asked = 0
async function budget() {
  const limit = Number(localStorage.getItem('ps-limit')), day = dayKey(Date.now() / 1000)
  if (!limit || data.mode !== 'mine' || data.pending || localStorage.getItem('ps-limit-day') === `${day}/${limit}` || Date.now() - asked < 30_000) return
  asked = Date.now()
  const now = (await pages.spend()).filter((x) => x[0] === day).reduce((a, x) => a + x[2], 0)
  if (now > limit) { localStorage.setItem('ps-limit-day', `${day}/${limit}`); say(t('limitHit', { usd: usd(limit), now: usd(now) }), '#/spend') }
}

setLang(lang)
if (localStorage.getItem('ps-theme')) theme(localStorage.getItem('ps-theme'))
const kept = sessionStorage.getItem('ps-mode'); if (kept && kept !== 'mine') swap(lang)
addEventListener('hashchange', () => draw())
side(); draw(); tick()
if (!localStorage.getItem('ps-intro')) intro(go)
