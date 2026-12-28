// The other pages: Claude directing, stumbles, comparing agents, spending, learning and connecting.
import { MODELS, about, copyLine, dayKey, dayName, faceOf, h, hint, hour, icon, many, nameOf, num, pill, seg, span, titleOf, trail, typeOf, usd } from './ui.js'
import { bad, data, get, inScope, isLive, prefs, setPref, sorted } from './net.js'
import { team } from './flow.js'
import { LINE, LINE_CODEX, lang, t } from './text.js'
import { phrase } from './words.js'

const link = (r, n) => `#/job/${r.key}${n == null ? '' : `/${n}`}`
const since = (days) => (days ? Date.now() / 1000 - days * 86400 : 0)

const periods = (value, pick) => seg([[7, t('d7')], [30, t('d30')], [0, t('dAll')]], value, pick)

// ---------- stumbles
let stDays = 7
export function stumbles(root, go) {
  const by = new Map()
  for (const r of sorted()) for (const f of r.fails) if (f.t > since(stDays)) { if (!by.has(f.why)) by.set(f.why, []); by.get(f.why).push([r, f]) }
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
  const mode = data.mode, list = (await spend().catch(() => [])).filter((x) => { const r = data.rows.get(x[1]); return r && inScope(r) }); if (mode !== data.mode || !location.hash.startsWith('#/spend')) return
  const firstDay = list.reduce((a, x) => (x[0] < a ? x[0] : a), dayKey(Date.now() / 1000)), days = []
  const d = new Date(); d.setHours(12, 0, 0, 0)
  const real = spDays || Math.max(1, Math.round((d - new Date(`${firstDay}T12:00`)) / 86400000) + 1), span0 = spDays || Math.min(180, Math.max(7, real))
  for (let i = span0 - 1; i >= 0; i--) { const x = new Date(d); x.setDate(x.getDate() - i); days.push(dayKey(x / 1000)) }
  const inside = list.filter((x) => !spDays || x[0] >= days[0]), total = inside.reduce((a, x) => a + x[2], 0), perDay = new Map(days.map((k) => [k, 0]))
  for (const x of inside) if (perDay.has(x[0])) perDay.set(x[0], perDay.get(x[0]) + x[2])
  const group = (f) => { const m = new Map(); for (const x of inside) { const r = data.rows.get(x[1]); if (r) { const k = f(r, x[4]); m.set(k, (m.get(k) || 0) + x[2]) } } const a = [...m].sort((p, q) => q[1] - p[1]); return a.length > 7 ? [...a.slice(0, 6), [t('other'), a.slice(6).reduce((n, x) => n + x[1], 0)]] : a }
  const bars = (title, items) => h('section', { class: 'bars' }, h('h2', {}, title), items.map(([k, v]) => h('div', {}, h('span', {}, k), h('b', {}, usd(v)), h('i', { style: { width: `${Math.max(0.5, v / (items[0][1] || 1) * 100)}%` } }))))
  const parts = [['spAgain', 5], ['spNew', 6], ['spOut', 7]].map(([k, i]) => [t(k), inside.reduce((a, x) => a + (x[i] || 0), 0)]).sort((a, b) => b[1] - a[1]), again = total ? Math.round(inside.reduce((a, x) => a + (x[5] || 0), 0) / total * 100) : 0
  const top = Math.max(...perDay.values(), 0.0001), nice = (() => { const p = 10 ** Math.floor(Math.log10(top)); return [1, 2, 5, 10].map((x) => x * p).find((x) => x >= top) })()
  const limit = h('input', { type: 'number', min: 0, step: 1, value: prefs.limit || '', 'aria-label': t('limit'), onchange: (e) => { const v = Math.max(0, Number(e.target.value) || 0); setPref('limit', v || null) } })
  root.replaceChildren(h('div', { class: 'page' }, h('header', { class: 'top' }, h('h1', {}, t('spT')), h('p', { class: 'lead' }, t('spP')), periods(spDays, (v) => { spDays = v; spending(root, go) })),
    h('section', { class: 'money' }, h('div', { class: 'sum' }, h('span', {}, t('total')), h('strong', {}, about(total)), h('span', {}, `${usd(total / real)} ${t('dayAvg')}`), h('label', {}, t('limit'), h('span', { class: 'amount' }, lang === 'es' ? [limit, '$'] : ['$', limit]))),
      h('figure', {}, h('figcaption', {}, t('perDay')), h('div', { class: 'chart' }, h('div', { class: 'grid' }, [1, 0.5, 0].map((k) => h('span', {}, usd(nice * k)))),
        h('div', { class: 'cols' }, [...perDay].map(([k, v], i) => { const e = h('div', { class: 'col', tabindex: 0, 'aria-label': `${dayName(k)}: ${usd(v)}` }, h('i', { style: { height: `${v / nice * 100}%` } }), (i === 0 || i === days.length - 1 || (days.length <= 7) || (i % Math.ceil(days.length / 6) === 0 && days.length - i > days.length / 9)) && h('small', {}, dayName(k, true))); return hint(e, () => h('div', {}, h('b', {}, usd(v)), h('small', {}, dayName(k)))) }))),
        h('details', {}, h('summary', {}, t('asTable')), h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, t('day')), h('th', {}, t('cost')))), h('tbody', {}, [...perDay].reverse().filter((x) => x[1]).map(([k, v]) => h('tr', {}, h('td', {}, dayName(k)), h('td', {}, usd(v))))))))),
    total > 0 && h('div', { class: 'three' }, h('div', { class: 'wide' }, bars(t('spWhat'), parts), again >= 40 && h('p', { class: 'dim' }, t('spTip', { n: again })))),
    h('div', { class: 'three' }, bars(t('byProject'), group((r) => r.project)), bars(t('byType'), group((r) => (r.kind === 'agent' ? typeOf(r) : r.by === 'codex' ? 'Codex' : t('mainC')))), bars(t('byModel'), group((r, model) => MODELS(model) || t('unknown'))))))
}

// ---------- connecting Claude or Codex
export function connect(root) {
  root.replaceChildren(h('div', { class: 'page narrow' }, h('header', { class: 'top' }, h('h1', {}, t('coT')), h('p', { class: 'lead' }, t('coP'))),
    h('p', { class: `link-state ${data.claude ? 'yes' : ''}` }, icon(data.claude ? 'done' : 'open'), data.claude ? t('coYes') : t('coNo')),
    h('section', {}, h('h2', {}, t('co1')), copyLine(LINE)),
    h('section', {}, h('h2', {}, t('co1x')), copyLine(LINE_CODEX)),
    h('section', {}, h('h2', {}, t('co2')), h('ul', { class: 'asks' }, t('coQ').map((q) => h('li', {}, q)))),
    h('section', {}, h('h2', {}, t('coOpen')), copyLine('/agent-plainsight:plainsight')),
    h('section', {}, h('h2', {}, t('coWhat')), h('p', { class: 'dim' }, t('coWhatP'))),
    h('section', {}, h('h2', {}, t('upT')), h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: prefs.updates !== false, onchange: (e) => setPref('updates', e.target.checked ? null : false) }), t('upTell')), h('p', { class: 'dim' }, t('upTellP')))))
}

// ---------- Claude directing: its own work on the left, the agents it sent on the right
export const talk = { key: null }
export async function boss(root, go, again, extra) {
  const list = sorted().filter((r) => r.kind === 'session' && r.by !== 'codex' && r.steps > 1).slice(0, 200)
  if (!list.length) return root.replaceChildren(h('p', { class: 'wait' }, t('noBoss')))
  if (!list.some((r) => r.key === talk.key)) talk.key = (list.find(isLive) || list.find((r) => r.counts[4]) || list[0]).key
  const key = talk.key, r = data.rows.get(key); if (again && root.dataset.boss === `${key}/${r.steps}/${r.state}`) return
  const run = await get(`run/${key}`).catch(() => null); if (!run || key !== talk.key || !location.hash.startsWith('#/boss')) return
  root.dataset.boss = `${key}/${r.steps}/${r.state}`
  const kids = sorted().filter((x) => x.kind === 'agent' && (x.session === key || (!x.session && x.project === r.project && x.start >= r.start && x.start <= r.end))), used = new Set(), blocks = []
  let now = null
  for (const x of run.steps) {
    if (x.kind === 'you' || x.verb === 'say') { now = null; if (x.kind === 'you') blocks.push({ you: x }); continue }
    if (!now || now.kids.length || x.t - now.end > 600) blocks.push(now = { steps: [], kids: [], end: x.t })
    now.steps.push(x); now.end = Math.max(now.end, x.end || x.t)
    for (const k of kids) if (!used.has(k.key) && (k.session ? k.call === x.id : x.kind === 'run' && k.start >= x.t - 1 && k.start <= (x.end || x.t + 60))) { used.add(k.key); now.kids.push(k) }
  }
  const work = (b) => { const n = b.steps.length, more = h('div', { class: 'did' }); const fill = (all) => more.replaceChildren(...(all ? b.steps : b.steps.slice(0, 3)).map((x) => h('a', { href: `#/job/${key}/${x.n}`, class: x.error ? 'fell' : '' }, icon(x.kind), h('span', {}, phrase(x, lang).split('\n')[0]))), !all && n > 3 ? h('button', { class: 'soft', onclick: () => fill(true) }, t('seeAll', { n: num(n) })) : ''); fill(false); return h('article', { class: 'block' }, h('header', {}, h('b', {}, t(n === 1 ? 'bossW1' : 'bossW', { n: num(n), t: span(b.end - b.steps[0].t) })), h('time', {}, hour(b.steps[0].t))), more) }
  const sent = (k) => h('a', { class: `block sent ${bad(k) ? 'fell' : ''}`, href: `#/flow/${encodeURIComponent(k.type)}/${k.key}` }, h('header', {}, h('span', { class: 'face' }, icon(faceOf(k.type))), h('div', {}, h('b', {}, titleOf(k)), h('small', {}, `${typeOf(k)} · ${span(k.active)} · ${usd(k.usd)}`)), pill(k.state)), trail(k.trail, { width: 420, height: 22 }))
  const show = blocks.slice(-80)
  root.replaceChildren(h('div', { class: 'page' }, h('header', { class: 'top' }, h('h1', {}, t('bossT')), h('p', { class: 'lead' }, t('bossP')), extra, h('select', { 'aria-label': t('conversation'), onchange: (e) => { talk.key = e.target.value; boss(root, go, false, extra) } }, list.map((x) => h('option', { value: x.key, selected: x.key === key }, `${titleOf(x)} · ${dayName(dayKey(x.updated), true)}`)))),
    h('div', { class: 'relay' }, h('div', { class: 'who' }, h('span', { class: 'face white' }, icon('boss')), h('b', {}, 'Claude'), pill(r.state)), h('div', { class: 'who' }, h('span', { class: 'face' }, icon('team')), h('b', {}, t('kindAgent')), h('small', {}, used.size ? many('jobz', used.size) : t('noneSent'))),
      show.map((b) => (b.you ? h('p', { class: 'asked' }, t('youAsk'), ' ', h('b', {}, b.you.what.split('\n')[0].slice(0, 160)), ' · ', hour(b.you.t)) : [work(b), h('div', { class: 'sents' }, b.kids.map(sent))])))))
  if (isLive(r)) root.scrollTop = root.scrollHeight
}

// ---------- comparing agents
let cmDays = 30, order = 1
export function compare(root, go) {
  const list = team().map((m) => { const rows = m.rows.filter((r) => r.updated > since(cmDays)), over = rows.filter((r) => !isLive(r)), n = rows.length, sum = (f) => rows.reduce((a, r) => a + f(r), 0); return { m, n, cut: over.filter(bad).length, over: over.length, falls: sum((r) => r.fails.length) / n, time: sum((r) => r.active) / n, cost: sum((r) => r.usd) / n, total: sum((r) => r.usd), rows } }).filter((x) => x.n)
  const good = (x) => (x.over ? (x.over - x.cut) / x.over : 1), cols = [['c_jobs', (x) => x.n, num], ['c_done', good, (v) => `${Math.round(v * 100)} %`], ['c_falls', (x) => x.falls, (v) => num(Math.round(v * 10) / 10)], ['c_time', (x) => x.time, span], ['c_cost', (x) => x.cost, usd], ['c_total', (x) => x.total, usd]]
  const by = Math.abs(order) - 1; list.sort((a, b) => (cols[by][1](b) - cols[by][1](a)) * Math.sign(order))
  const sure = list.filter((x) => x.n >= 3), top = (f) => [...sure].sort((a, b) => f(b) - f(a))[0], says = [], all = list.reduce((a, x) => a + x.total, 0)
  const f = top((x) => x.falls); if (f?.falls >= 0.5) { const c = {}; for (const r of f.rows) for (const y of r.fails) c[y.why] = (c[y.why] || 0) + 1; says.push([f, t('cmFall', { a: nameOf(f.m.type), n: num(Math.round(f.falls * 10) / 10), why: t('causes')[Object.entries(c).sort((a, b) => b[1] - a[1])[0][0]][0].toLowerCase() })]) }
  const c = top((x) => x.cut / x.n); if (c?.cut) says.push([c, t('cmCut', { a: nameOf(c.m.type), n: num(c.cut), m: num(c.over) })])
  const m = [...list].sort((a, b) => b.total - a.total)[0]; if (m && list.length > 2 && m.total / all >= 0.25) says.push([m, t('cmCost', { a: nameOf(m.m.type), n: Math.round(m.total / all * 100) })])
  root.replaceChildren(h('div', { class: 'page' }, h('header', { class: 'top' }, h('h1', {}, t('cmT')), h('p', { class: 'lead' }, t('cmP')), periods(cmDays, (v) => { cmDays = v; compare(root, go) })),
    says.length ? h('div', { class: 'says' }, says.map(([x, text]) => h('a', { href: `#/flow/${encodeURIComponent(x.m.type)}` }, h('span', { class: 'face' }, icon(faceOf(x.m.type))), h('p', {}, text)))) : h('p', { class: 'dim' }, t('cmNone')),
    list.length > 0 && h('table', { class: 'yard' }, h('thead', {}, h('tr', {}, h('th', {}, t('agent')), cols.map(([k], i) => h('th', { 'aria-sort': by === i ? (order > 0 ? 'descending' : 'ascending') : null }, h('button', { onclick: () => { order = by === i ? -order : i + 1; compare(root, go) } }, t(k), by === i ? (order > 0 ? ' ↓' : ' ↑') : ''))))),
      h('tbody', {}, list.map((x) => h('tr', {}, h('th', {}, h('a', { href: `#/flow/${encodeURIComponent(x.m.type)}` }, h('span', { class: 'face' }, icon(faceOf(x.m.type))), h('span', {}, nameOf(x.m.type), x.n < 3 && h('small', {}, t('cmFew'))))), cols.map(([k, get, show]) => { const v = get(x), big = Math.max(...list.map(get)) || 1; return h('td', {}, show(v), h('i', { class: k === 'c_falls' ? 'red' : '', style: { width: `${v / big * 100}%` } })) })))))))
}

// ---------- learning what each piece is
export function learn(root) {
  const part = (id) => { const [name, what, why] = t('parts')[id]; return h('details', {}, h('summary', {}, h('span', { class: 'face' }, icon(id === 'team' ? 'agent' : id)), h('span', {}, h('b', {}, name), h('small', {}, what))), h('p', {}, why)) }
  root.replaceChildren(h('div', { class: 'page narrow' }, h('header', { class: 'top' }, h('h1', {}, t('leT')), h('p', { class: 'lead' }, t('leP'))),
    [['le1', ['order', 'agent']], ['le2', ['model', 'notes', 'guides', 'memory']], ['le3', ['read', 'look', 'web', 'run', 'write', 'team']], ['le4', ['permission', 'rules', 'tests', 'clock', 'money']], ['le5', ['files', 'report', 'you']]].map(([k, ids]) => h('section', { class: 'lesson' }, h('h2', {}, t(k)), ids.map(part)))))
}
