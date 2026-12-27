// Small helpers. Text always goes in as text, never as HTML: a trace can hold anything a web page said.
import { lang, t } from './text.js'

export const $ = (id) => document.getElementById(id)
export function h(tag, props, ...kids) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue
    if (k === 'class') e.className = v
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else if (k === 'style') for (const [a, b] of Object.entries(v)) e.style.setProperty(a, b)
    else e.setAttribute(k, v === true ? '' : v)
  }
  e.append(...kids.flat(9).filter((x) => x != null && x !== false && x !== ''))
  return e
}
export function s(tag, props, ...kids) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [k, v] of Object.entries(props || {})) e.setAttribute(k, v)
  e.append(...kids); return e
}

const PATHS = {
  read: 'M5 4h9l5 5v11H5zM14 4v5h5M8.5 13h7M8.5 16.5h5', web: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18',
  run: 'M4 5h16v14H4zM7.5 9.5l3 2.5l-3 2.5M13 15h4', write: 'M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19zM14 6.5l3.5 3.5', agent: 'M12 4v3M6 7h12v9H6zM9.5 11v1M14.5 11v1M4 11v2M20 11v2M9 20l1-4M15 20l-1-4',
  you: 'M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8M4.5 20c1-4 4-5.5 7.5-5.5s6.5 1.5 7.5 5.5', talk: 'M4 5h16v11H11l-4 4v-4H4z', look: 'M2.5 12C6 6.5 9 5 12 5s6 1.5 9.5 7C18 17.5 15 19 12 19s-6-1.5-9.5-7M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6',
  today: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3.5 2', jobs: 'M4 6h16M4 12h16M4 18h10', stumbles: 'M12 4l9 16H3zM12 10v4.5M12 17v.5', spend: 'M5 20v-7M12 20V5M19 20v-10', connect: 'M9 7V3M15 7V3M6 7h12v4a6 6 0 0 1-12 0zM12 17v4', intro: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 16.5v.5',
  done: 'M5 12.5l4.5 4.5L19 7.5', error: 'M6.5 6.5l11 11M17.5 6.5l-11 11', cut: 'M5 12h4M15 12h4M12 5v14', quiet: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 2', unknown: 'M9 9a3 3 0 1 1 4 2.8c-.8.4-1 1-1 2.2M12 17.5v.5', open: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6',
  play: 'M7 4.5v15l12-7.5z', pause: 'M8 5v14M16 5v14', prev: 'M15 5l-7 7l7 7', next: 'M9 5l7 7l-7 7', bell: 'M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15zM10 21h4', theme: 'M12 4a8 8 0 1 0 0 16zM12 4a8 8 0 0 1 0 16', back: 'M11 5l-7 7l7 7M4 12h16', folder: 'M3 6h6l2 2h10v11H3z',
}
export const icon = (name, cls = '') => s('svg', { viewBox: '0 0 24 24', class: `i ${cls}`, 'aria-hidden': 'true' }, s('path', { d: PATHS[name] || PATHS.unknown }))

const loc = () => (lang === 'es' ? 'es-ES' : 'en-US')
export const num = (n) => n.toLocaleString(loc())
export const usd = (n) => { const d = n >= 100 ? 0 : n >= 0.995 || n === 0 ? 2 : n >= 0.0095 ? 2 : 3; const v = n.toLocaleString(loc(), { minimumFractionDigits: d, maximumFractionDigits: d }); return n > 0 && n < 0.0005 ? (lang === 'es' ? '< 0,001 $' : '< $0.001') : lang === 'es' ? `${v} $` : `$${v}` }
export const span = (x) => { x = Math.max(0, Math.round(x)); if (x < 60) return `${x} s`; const m = Math.floor(x / 60); return m < 60 ? `${m} min${m < 10 && x % 60 ? ` ${x % 60} s` : ''}` : `${Math.floor(m / 60)} h ${m % 60} min` }
export const mark = (x) => { x = Math.max(0, Math.floor(x)); const m = Math.floor(x / 60), hh = Math.floor(m / 60); return `${hh ? `${hh}:${String(m % 60).padStart(2, '0')}` : m}:${String(x % 60).padStart(2, '0')}` }
export const hour = (x) => new Date(x * 1000).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' })
export const dayKey = (x) => { const d = new Date(x * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export function dayName(key, short) {
  if (!short && key === dayKey(Date.now() / 1000)) return t('todayD')
  if (!short && key === dayKey(Date.now() / 1000 - 86400)) return t('yesterday')
  const [y, m, d] = key.split('-').map(Number), o = short ? { day: 'numeric', month: 'short' } : { weekday: 'long', day: 'numeric', month: 'long' }
  const v = new Date(y, m - 1, d).toLocaleDateString(loc(), o); return v[0].toUpperCase() + v.slice(1)
}
export const many = (k, n) => (n === 0 && t(`${k}0`) ? t(`${k}0`) : n === 1 ? t(`${k}1`) : t(`${k}N`, { n: num(n) }))
export const titleOf = (r) => r.title || r.task?.split('\n')[0].slice(0, 90) || r.type || r.key.slice(0, 8)
/** The kinds of agent that come with Claude Code get a name anybody understands; your own keep theirs. */
export const typeOf = (r) => t('types')[r.type] || r.type || t('agent')
export const MODELS = (m) => { const x = String(m || '').match(/([a-z]+)-(\d+)(?:-(\d{1,2}))?(?!\d)/); return x ? `${x[1][0].toUpperCase()}${x[1].slice(1)} ${x[2]}${x[3] ? `.${x[3]}` : ''}` : m || '' }

export const LANES = ['read', 'web', 'run', 'write', 'agent']
export const laneOf = (kind) => LANES.indexOf(kind === 'look' ? 'read' : kind)
export const laneName = (l) => t(l === 'agent' ? 'agentL' : l)

export const pill = (state) => { const e = h('span', { class: `pill st-${state}` }, state === 'working' ? h('i', { class: 'pulse' }) : icon(state), t(state)); hint(e, () => t(`h_${state}`)); return e }

/** The signature of the window: a whole job as a small score. Five rows, one mark per step, stumbles in red. */
export function trail(marks, { width = 200, height = 26 } = {}) {
  const g = s('svg', { viewBox: `0 0 ${width} ${height}`, class: 'trail', 'aria-hidden': 'true', width, height })
  const n = Math.max(marks.length, 24), w = width / n, row = height / 5
  for (let l = 0; l < 5; l++) g.append(s('path', { d: `M0 ${row * l + row / 2}H${width}`, class: 'rule' }))
  ;[...marks].forEach((m, i) => {
    const bad = m < 'a', l = m.toLowerCase().charCodeAt(0) - 97
    g.append(s('rect', bad ? { x: i * w, y: 0, width: Math.max(1.5, w - 1), height, rx: 1, class: 'k-bad' } : { x: i * w, y: row * l + 0.5, width: Math.max(1.2, w - Math.min(1, w * 0.25)), height: row - 1, rx: 1, class: `k-${LANES[l]}` }))
  })
  return g
}

/** Agents write in Markdown. Only the simplest of it is drawn, and links stay as plain text. */
export function prose(text) {
  const out = h('div', { class: 'prose' })
  const inline = (x) => x.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((p) => (/^\*\*.+\*\*$/.test(p) ? h('b', {}, p.slice(2, -2)) : /^`.+`$/.test(p) ? h('code', {}, p.slice(1, -1)) : p))
  let list = null, code = null
  for (const l of String(text).split('\n')) {
    if (/^\s*```/.test(l)) { if (code) code = null; else out.append(code = h('pre')); list = null; continue }
    if (code) { code.append(l + '\n'); continue }
    const item = l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/), head = l.match(/^#{1,6}\s+(.*)/)
    if (item) { if (!list) out.append(list = h(/^\s*\d/.test(l) ? 'ol' : 'ul')); list.append(h('li', {}, inline(item[1]))); continue }
    list = null
    if (head) out.append(h('h4', {}, inline(head[1]))); else if (l.trim()) out.append(h('p', {}, inline(l)))
  }
  return out
}

/** One tip for the whole window: shown on hover and on keyboard focus. */
export function hint(e, content) {
  const on = (ev) => tipAt(typeof content === 'function' ? content() : content, ev.clientX || e.getBoundingClientRect().left + 20, ev.clientY || e.getBoundingClientRect().bottom)
  e.addEventListener('mouseenter', on); e.addEventListener('mousemove', on); e.addEventListener('focus', on)
  e.addEventListener('mouseleave', tipOff); e.addEventListener('blur', tipOff)
  return e
}
export function tipAt(content, x, y) {
  const tip = $('tip'); tip.replaceChildren(content); tip.hidden = false
  const b = tip.getBoundingClientRect()
  tip.style.left = `${Math.max(8, Math.min(innerWidth - b.width - 8, x + 14))}px`; tip.style.top = `${y + 20 + b.height > innerHeight ? Math.max(8, y - b.height - 12) : y + 18}px`
}
export const tipOff = () => { $('tip').hidden = true }

export function dialog(title, body, wide) {
  const d = $('dialog'); d.className = wide ? 'wide' : ''
  d.replaceChildren(h('header', {}, h('h2', {}, title), h('button', { class: 'quiet', onclick: () => d.close() }, t('close'))), h('div', { class: 'in' }, body))
  d.onclick = (e) => { if (e.target === d) d.close() }
  d.showModal()
}
export function copyLine(text) {
  const b = h('button', { onclick: async () => { try { await navigator.clipboard.writeText(text) } catch { getSelection().selectAllChildren(c) } b.textContent = t('copied'); setTimeout(() => { b.textContent = t('copy') }, 1800) } }, t('copy')), c = h('code', {}, text)
  return h('div', { class: 'copy' }, c, b)
}
export const seg = (items, value, pick) => h('div', { class: 'seg', role: 'group' }, items.map(([v, label]) => h('button', { 'aria-pressed': String(v === value), onclick: () => pick(v) }, label)))
