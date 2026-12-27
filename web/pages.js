// The pages around a job: today, all the jobs, stumbles, spending and connecting Claude.
import { $, MODELS, copyLine, dayKey, dayName, h, hint, hour, icon, many, num, pill, seg, span, titleOf, trail, typeOf, usd } from './ui.js'
import { bad, data, get, isLive, sorted } from './net.js'
import { LINE, lang, t } from './text.js'
import { phrase } from './words.js'

const link = (r, n) => `#/job/${r.key}${n == null ? '' : `/${n}`}`
const since = (days) => (days ? Date.now() / 1000 - days * 86400 : 0)
const doing = (r) => (r.last ? phrase(r.last, lang).split('\n')[0] : '')

function row(r, child) {
  return h('a', { class: `row ${child ? 'child' : ''}`, href: link(r) },
    h('span', { class: `dot st-${r.state}` }, r.state === 'working' ? h('i', { class: 'pulse' }) : icon(r.state)),
    h('span', { class: 'what' }, h('b', {}, titleOf(r)), h('small', {}, [r.kind === 'agent' ? typeOf(r) : t('conversation'), child ? null : r.project, r.state === 'done' || r.state === 'open' ? null : t(r.state)].filter(Boolean).join(' · '))),
    trail(r.trail), h('span', { class: `n ${r.fails.length ? 'some' : ''}` }, r.fails.length ? many('stumbles', r.fails.length) : ''), h('span', { class: 'n' }, span(r.active)), h('span', { class: 'n' }, usd(r.usd)))
}
const blank = (go) => h('div', { class: 'blank' }, h('h1', {}, t('emptyT')), h('p', {}, t('empty')), h('button', { class: 'main', onclick: () => go('sample') }, t('seeSample')))

// ---------- today
export function today(root, go) {
  const all = sorted()
  if (!all.length) return root.replaceChildren(data.pending ? h('p', { class: 'wait' }, t('reading', { n: num(data.pending) })) : blank(go))
  const live = all.filter((r) => isLive(r) || r.state === 'quiet'), agents = live.filter((r) => r.kind === 'agent' && isLive(r)), week = all.filter((r) => r.updated > since(7))
  const falls = week.reduce((a, r) => a + r.fails.filter((f) => f.t > since(7)).length, 0), money = h('span', {}, '…')
  const line = t('week', { jobs: many('jobs', week.length), stumbles: many('stumbles', falls), usd: '\u0000' }).split('\u0000')
  const worth = [...week.filter(bad), ...week.filter((r) => !bad(r) && r.fails.length > 1).sort((a, b) => b.fails.length - a.fails.length)].slice(0, 4)
  const groups = [], used = new Set()
  for (const r of all) {
    const top = r.kind === 'agent' ? data.rows.get(r.session) || r : r
    if (used.has(top.key)) continue
    used.add(top.key); groups.push(top); if (groups.length === 8) break
  }
  root.replaceChildren(h('div', { class: 'page' },
    h('header', { class: 'top' }, h('h1', {}, agents.length > 1 ? t('nowN', { n: agents.length }) : agents.length ? t('now1') : live.some(isLive) ? t('nowS') : t('now0')), h('p', { class: 'lead' }, line[0], money, line[1])),
    live.length > 0 && h('section', {}, h('h2', {}, t('workingNow')), h('div', { class: 'lives' }, live.slice(0, 6).map((r) => h('a', { class: 'live', href: link(r) }, h('div', { class: 'bar' }, pill(r.state), h('small', {}, span(r.active))), h('h3', {}, titleOf(r)), h('p', { class: `doing k-${r.last?.kind || ''}` }, icon(r.last?.kind || 'talk'), h('span', {}, doing(r))), trail(r.trail, { width: 320, height: 40 }))))),
    h('section', {}, h('h2', {}, t('worth')), h('p', { class: 'dim' }, worth.length ? t('worthWhy') : t('noWorth')),
      h('div', { class: 'worths' }, worth.map((r) => { const f = r.fails.at(-1); return h('a', { class: 'worthy', href: link(r, bad(r) ? null : f?.n) }, h('h3', {}, titleOf(r)), h('p', {}, bad(r) ? t(`h_${r.state}`) : `${many('stumbles', r.fails.length)}. ${t('causes')[f.why][0]}.`), trail(r.trail, { width: 240 }), h('span', { class: 'go' }, bad(r) ? t('seeJob') : t('seeMoment'), icon('next'))) }))),
    h('section', {}, h('h2', {}, t('latest')), h('p', { class: 'dim' }, t('latestWhy')),
      h('div', { class: 'table' }, groups.map((g) => [row(g), all.filter((r) => r.session === g.key && r !== g).sort((a, b) => a.start - b.start).slice(-6).map((r) => row(r, true))])),
      h('a', { class: 'button', href: '#/jobs' }, t('all')))))
  spend().then((m) => { const from = dayKey(since(7)); money.textContent = usd(m.filter((x) => x[0] >= from).reduce((a, x) => a + x[2], 0)) }).catch(() => {})
}

// ---------- all the jobs
const F = { q: '', kind: 'all', project: '', bad: false, max: 80 }
export function jobs(root, go, again) {
  if (!data.rows.size) return today(root, go)
  const list = () => {
    const q = F.q.toLowerCase(), found = sorted().filter((r) => (F.kind === 'all' || r.kind === F.kind) && (!F.project || r.project === F.project) && (!F.bad || r.fails.length || bad(r)) && (!q || `${titleOf(r)} ${r.project} ${r.type || ''} ${typeOf(r)} ${r.task}`.toLowerCase().includes(q)))
    const out = []; let day = null
    for (const r of found.slice(0, F.max)) { const d = dayKey(r.updated); if (d !== day) out.push(h('h2', { class: 'day' }, dayName(day = d))); out.push(row(r)) }
    $('found').replaceChildren(...(found.length ? out : [h('p', { class: 'dim' }, t('none'))]), found.length > F.max ? h('button', { onclick: () => { F.max += 200; list() } }, t('more', { n: Math.min(200, found.length - F.max) })) : '')
  }
  if (again && $('found')) return list()
  const projects = [...new Set(sorted().map((r) => r.project))], kinds = h('div')
  const kindSeg = () => kinds.replaceChildren(seg([['all', t('kindAll')], ['agent', t('kindAgent')], ['session', t('kindSession')]], F.kind, (v) => { F.kind = v; kindSeg(); list() }))
  if (!projects.includes(F.project)) F.project = ''
  root.replaceChildren(h('div', { class: 'page' }, h('header', { class: 'top' }, h('h1', {}, t('jobs'))),
    h('div', { class: 'filters' }, h('input', { type: 'search', placeholder: t('search'), 'aria-label': t('search'), value: F.q, oninput: (e) => { F.q = e.target.value; list() } }), kinds,
      h('select', { 'aria-label': t('anyProject'), onchange: (e) => { F.project = e.target.value; list() } }, h('option', { value: '' }, t('anyProject')), projects.map((p) => h('option', { value: p, selected: p === F.project }, p))),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: F.bad, onchange: (e) => { F.bad = e.target.checked; list() } }), t('onlyBad'))),
    h('div', { id: 'found', class: 'table' })))
  kindSeg(); list()
}

const periods = (value, pick) => seg([[7, t('d7')], [30, t('d30')], [0, t('dAll')]], value, pick)

// ---------- stumbles
let stDays = 7
export function stumbles(root, go) {
  if (!data.rows.size) return today(root, go)
  const by = new Map()
  for (const r of data.rows.values()) for (const f of r.fails) if (f.t > since(stDays)) { if (!by.has(f.why)) by.set(f.why, []); by.get(f.why).push([r, f]) }
  const causes = [...by].sort((a, b) => b[1].length - a[1].length), max = causes[0]?.[1].length || 1
  root.replaceChildren(h('div', { class: 'page' }, h('header', { class: 'top' }, h('h1', {}, t('stT')), h('p', { class: 'lead' }, t('stP')), periods(stDays, (v) => { stDays = v; stumbles(root, go) })),
    causes.length ? h('div', { class: 'causes' }, causes.map(([why, list]) => { const [name, means, doit] = t('causes')[why]; return h('article', { class: 'cause' },
      h('div', { class: 'head' }, h('h2', {}, name), h('b', {}, list.length === 1 ? t('time1') : t('times', { n: num(list.length) })), h('span', { class: 'gauge' }, h('i', { style: { width: `${list.length / max * 100}%` } }))),
      h('dl', {}, h('dt', {}, t('means')), h('dd', {}, means), h('dt', {}, t('doit')), h('dd', {}, doit)),
      h('div', { class: 'cases' }, h('h3', {}, t('examples')), list.sort((a, b) => b[1].t - a[1].t).slice(0, 3).map(([r, f]) => h('a', { href: link(r, f.n) }, h('b', {}, phrase(f, lang)), h('small', {}, `${titleOf(r)} · ${dayName(dayKey(f.t), true)}, ${hour(f.t)}`))))) })) : h('p', { class: 'lead' }, t('noStumbles'))))
}

// ---------- spending
let spDays = 30, cache = null
export async function spend() {
  if (!cache || cache.rev !== data.rev || cache.mode !== data.mode) cache = { rev: data.rev, mode: data.mode, list: get('spend') }
  return cache.list
}
export async function spending(root, go) {
  if (!data.rows.size) return today(root, go)
  const mode = data.mode, list = await spend().catch(() => []); if (mode !== data.mode || !location.hash.startsWith('#/spend')) return
  const firstDay = list.reduce((a, x) => (x[0] < a ? x[0] : a), dayKey(Date.now() / 1000)), days = []
  const d = new Date(); d.setHours(12, 0, 0, 0)
  const real = spDays || Math.max(1, Math.round((d - new Date(`${firstDay}T12:00`)) / 86400000) + 1), span0 = spDays || Math.min(180, Math.max(7, real))
  for (let i = span0 - 1; i >= 0; i--) { const x = new Date(d); x.setDate(x.getDate() - i); days.push(dayKey(x / 1000)) }
  const inside = list.filter((x) => !spDays || x[0] >= days[0]), total = inside.reduce((a, x) => a + x[2], 0), perDay = new Map(days.map((k) => [k, 0]))
  for (const x of inside) if (perDay.has(x[0])) perDay.set(x[0], perDay.get(x[0]) + x[2])
  const group = (f) => { const m = new Map(); for (const x of inside) { const r = data.rows.get(x[1]); if (r) { const k = f(r, x[4]); m.set(k, (m.get(k) || 0) + x[2]) } } const a = [...m].sort((p, q) => q[1] - p[1]); return a.length > 7 ? [...a.slice(0, 6), [t('other'), a.slice(6).reduce((n, x) => n + x[1], 0)]] : a }
  const bars = (title, items) => h('section', { class: 'bars' }, h('h2', {}, title), items.map(([k, v]) => h('div', {}, h('span', {}, k), h('b', {}, usd(v)), h('i', { style: { width: `${Math.max(0.5, v / (items[0][1] || 1) * 100)}%` } }))))
  const top = Math.max(...perDay.values(), 0.0001), nice = (() => { const p = 10 ** Math.floor(Math.log10(top)); return [1, 2, 5, 10].map((x) => x * p).find((x) => x >= top) })()
  const limit = h('input', { type: 'number', min: 0, step: 1, value: localStorage.getItem('ps-limit') || '', 'aria-label': t('limit'), onchange: (e) => { const v = Math.max(0, Number(e.target.value) || 0); if (v) localStorage.setItem('ps-limit', v); else localStorage.removeItem('ps-limit') } })
  root.replaceChildren(h('div', { class: 'page' }, h('header', { class: 'top' }, h('h1', {}, t('spT')), h('p', { class: 'lead' }, t('spP')), periods(spDays, (v) => { spDays = v; spending(root, go) })),
    h('section', { class: 'money' }, h('div', { class: 'sum' }, h('span', {}, t('total')), h('strong', {}, `≈ ${usd(total)}`), h('span', {}, `${usd(total / real)} ${t('dayAvg')}`), h('label', {}, t('limit'), h('span', { class: 'amount' }, lang === 'es' ? [limit, '$'] : ['$', limit]))),
      h('figure', {}, h('figcaption', {}, t('perDay')), h('div', { class: 'chart' }, h('div', { class: 'grid' }, [1, 0.5, 0].map((k) => h('span', {}, usd(nice * k)))),
        h('div', { class: 'cols' }, [...perDay].map(([k, v], i) => { const e = h('div', { class: 'col', tabindex: 0, 'aria-label': `${dayName(k)}: ${usd(v)}` }, h('i', { style: { height: `${v / nice * 100}%` } }), (i === 0 || i === days.length - 1 || (days.length <= 7) || (i % Math.ceil(days.length / 6) === 0 && days.length - i > days.length / 9)) && h('small', {}, dayName(k, true))); return hint(e, () => h('div', {}, h('b', {}, usd(v)), h('small', {}, dayName(k)))) }))),
        h('details', {}, h('summary', {}, t('asTable')), h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, t('day')), h('th', {}, t('cost')))), h('tbody', {}, [...perDay].reverse().filter((x) => x[1]).map(([k, v]) => h('tr', {}, h('td', {}, dayName(k)), h('td', {}, usd(v))))))))),
    h('div', { class: 'three' }, bars(t('byProject'), group((r) => r.project)), bars(t('byType'), group((r) => (r.kind === 'agent' ? typeOf(r) : t('mainC')))), bars(t('byModel'), group((r, model) => MODELS(model) || t('unknown'))))))
}

// ---------- connecting Claude
export function connect(root) {
  root.replaceChildren(h('div', { class: 'page narrow' }, h('header', { class: 'top' }, h('h1', {}, t('coT')), h('p', { class: 'lead' }, t('coP'))),
    h('p', { class: `link-state ${data.claude ? 'yes' : ''}` }, icon(data.claude ? 'done' : 'open'), data.claude ? t('coYes') : t('coNo')),
    h('section', {}, h('h2', {}, t('co1')), copyLine(LINE)),
    h('section', {}, h('h2', {}, t('co2')), h('ul', { class: 'asks' }, t('coQ').map((q) => h('li', {}, q)))),
    h('section', {}, h('h2', {}, t('coOpen')), copyLine('/agent-plainsight:plainsight')),
    h('section', {}, h('h2', {}, t('coWhat')), h('p', { class: 'dim' }, t('coWhatP')))))
}
