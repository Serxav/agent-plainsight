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
  plus: 'M12 5v14M5 12h14',
  read: 'M5 4h9l5 5v11H5zM14 4v5h5M8.5 13h7M8.5 16.5h5', web: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18',
  run: 'M4 5h16v14H4zM7.5 9.5l3 2.5l-3 2.5M13 15h4', write: 'M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19zM14 6.5l3.5 3.5', agent: 'M12 4v3M6 7h12v9H6zM9.5 11v1M14.5 11v1M4 11v2M20 11v2M9 20l1-4M15 20l-1-4',
  you: 'M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8M4.5 20c1-4 4-5.5 7.5-5.5s6.5 1.5 7.5 5.5', talk: 'M4 5h16v11H11l-4 4v-4H4z', look: 'M2.5 12C6 6.5 9 5 12 5s6 1.5 9.5 7C18 17.5 15 19 12 19s-6-1.5-9.5-7M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6',
  today: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3.5 2', jobs: 'M4 6h16M4 12h16M4 18h10', stumbles: 'M12 4l9 16H3zM12 10v4.5M12 17v.5', spend: 'M5 20v-7M12 20V5M19 20v-10', connect: 'M9 7V3M15 7V3M6 7h12v4a6 6 0 0 1-12 0zM12 17v4', intro: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 16.5v.5',
  done: 'M5 12.5l4.5 4.5L19 7.5', error: 'M6.5 6.5l11 11M17.5 6.5l-11 11', cut: 'M5 12h4M15 12h4M12 5v14', quiet: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 2', unknown: 'M9 9a3 3 0 1 1 4 2.8c-.8.4-1 1-1 2.2M12 17.5v.5', open: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6',
  flow: 'M4 5h6v5H4zM14 14h6v5h-6zM7 10v3.5a3 3 0 0 0 3 3h4', boss: 'M12 4v16M4 12h16M6.3 6.3l11.4 11.4M17.7 6.3L6.3 17.7', compare: 'M4 20h16M7 16V9M12 16V5M17 16v-4', learn: 'M4 5.5c3-1 6-.5 8 1.5c2-2 5-2.5 8-1.5V18c-3-1-6-.5-8 1.5c-2-2-5-2.5-8-1.5zM12 7v12.5', team: 'M9 5a3 3 0 1 0 0 6a3 3 0 1 0 0-6M3.5 19c.5-3.5 2.5-5 5.5-5s5 1.5 5.5 5M16 6a2.5 2.5 0 1 1 1 5M17 14c2 .5 3.2 2 3.5 4.5',
  order: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6', files: 'M3 6h6l2 2h10v11H3zM9 13.5l2 2l4-4', report: 'M4 5h16v11H11l-4 4v-4H4zM8 9h8M8 12h5', model: 'M7 7h10v10H7zM10 10h4v4h-4zM10 4v3M14 4v3M10 17v3M14 17v3M4 10h3M4 14h3M17 10h3M17 14h3', notes: 'M6 3h12v18H6zM9 3v18M12 8h3M12 12h3', guides: 'M4 5.5c3-1 6-.5 8 1.5c2-2 5-2.5 8-1.5V18c-3-1-6-.5-8 1.5c-2-2-5-2.5-8-1.5zM12 7v12.5', memory: 'M12 4c4 0 7 1 7 2.5S16 9 12 9S5 8 5 6.5S8 4 12 4M5 6.5v11C5 19 8 20 12 20s7-1 7-2.5v-11M5 12c0 1.5 3 2.5 7 2.5s7-1 7-2.5',
  permission: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', rules: 'M12 3l7.5 3v5.5c0 4.5-3 7.5-7.5 9.5c-4.5-2-7.5-5-7.5-9.5V6z', tests: 'M9 4h6M10 4v5l-5 9.5c-.5 1 0 1.5 1 1.5h12c1 0 1.5-.5 1-1.5L14 9V4M8 15h8', money: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M14.8 9c-.6-1-1.6-1.4-2.8-1.4c-1.6 0-2.7.8-2.7 2.1c0 3 5.6 1.5 5.6 4.5c0 1.3-1.2 2.2-2.9 2.2c-1.3 0-2.5-.5-3.1-1.6M12 6v12', clock: 'M12 5a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 9v4l2.5 1.5M10 2.5h4',
  code: 'M8.5 7L3.5 12l5 5M15.5 7l5 5l-5 5M13.5 5l-3 14', lens: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M15.5 15.5L21 21M8 10.5l2 2l3.5-3.5', palette: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2c-.7-1.5.3-3 2-3H18c2 0 3-1.5 3-3.5C21 7 17 3 12 3M8 10v.1M12 7.5v.1M16 10v.1', search: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M15.5 15.5L21 21', chart: 'M5 20v-7M12 20V5M19 20v-10', wave: 'M3 12h4l2.5-7l4 14L16 12h5', map: 'M4 6l5-2l6 2l5-2v14l-5 2l-6-2l-5 2zM9 4v14M15 6v14',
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
/** A price is always an estimate; a tiny one says "less than" instead. */
export const about = (n) => (n > 0 && n < 0.0005 ? usd(n) : `≈ ${usd(n)}`)
export const titleOf = (r) => r.title || r.task?.split('\n')[0].replace(/^(.{0,88})\s.*$/, (all, a) => (all.length > 90 ? `${a}…` : all)) || (r.type && nameOf(r.type)) || t('noTitle')
/** The kinds of agent that come with Claude Code get a name anybody understands; your own keep theirs. */
export const nameOf = (type) => t('types')[type] || (type ? type.replace(/^.*:/, '').replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase()).replace(/\b(qa|ui|ux|vfx|api|seo|ai|ia|css|sql)\b/gi, (w) => w.toUpperCase()) : t('agent'))
export const typeOf = (r) => nameOf(r.type)
const LOOKS = [[/review|audit|revis|qa\b|critic|lint/i, 'lens'], [/test|check|prob/i, 'tests'], [/secur|guard/i, 'rules'], [/photo|image|asset|foto|imag/i, 'look'], [/design|\bui\b|\bux\b|art\b|artist|dise|direct/i, 'palette'], [/anim|vfx|audio|video|motion|sound/i, 'wave'], [/research|market|explor|investig|search|web|fetch|find/i, 'search'], [/math|data|count|cont|analy|cost/i, 'chart'], [/writ|copy|doc|escrit|text/i, 'write'], [/plan|archit/i, 'map'], [/guide|teach/i, 'learn'], [/code|engineer|dev|build|program|constru|front|back/i, 'code']]
export const faceOf = (type) => LOOKS.find(([re]) => re.test(String(type || '').replace(/[-_]/g, ' ')))?.[1] || 'agent'
export const MODELS = (m) => { const o = String(m || '').match(/^gpt-([\d.]+)(?:-([a-z]+))?/); if (o) return `GPT-${o[1]}${o[2] ? ` ${o[2][0].toUpperCase()}${o[2].slice(1)}` : ''}`; const x = String(m || '').match(/([a-z]+)-(\d+)(?:-(\d{1,2}))?(?!\d)/); return x ? `${x[1][0].toUpperCase()}${x[1].slice(1)} ${x[2]}${x[3] ? `.${x[3]}` : ''}` : m || '' }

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
