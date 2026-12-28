// The first page: in five seconds, what was done, what needs a look and what it cost.
import { about, dayKey, faceOf, h, icon, many, nameOf, num, pill, span, titleOf, trail, typeOf, usd } from './ui.js'
import { bad, data, inScope, isLive, sorted } from './net.js'
import { lang, t } from './text.js'
import { phrase } from './words.js'
import { spend } from './pages.js'

let when = null
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k])
const midnight = (back) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - back); return d / 1000 }
const RANGE = { day: () => [midnight(0), Infinity], yes: () => [midnight(1), midnight(0)], week: () => [midnight(6), Infinity] }
const inside = ([from, to]) => sorted().filter((r) => r.start < to && r.end >= from && (r.steps > 1 || isLive(r)))
/** Today's jobs, for whoever else counts them: one rule, one number. */
export const todays = () => inside(RANGE.day())
const who = (r) => (r.kind === 'agent' ? typeOf(r) : r.by === 'codex' ? 'Codex' : 'Claude')

/** Why a job needs the person, the most serious reason first; null when it does not. `n` is the step to open. */
export function worry(r, [from, to] = [0, Infinity]) {
  const fall = r.fails.at(-1)?.n ?? null, during = (n) => { const f = r.fails.find((x) => x.n === n); return f && f.t >= from && f.t < to }
  if (r.kind === 'agent' && bad(r)) return { why: r.state, n: r.steps - 1 }
  if (r.kind === 'session' && r.state === 'error') return { why: 'error', n: r.steps - 1 }
  if (r.state === 'quiet') return { why: 'quiet', n: r.steps - 1 }
  if (isLive(r)) return null
  if (r.red !== null && during(r.red)) return { why: 'red', n: r.red }
  if (r.blind != null && r.end >= from && r.end < to) return { why: 'blind', n: r.blind }
  if (r.wall && during(r.wall.n)) return { why: 'wall', n: r.wall.n ?? fall, times: r.wall.times }
  return null
}
const ORDER = ['red', 'error', 'cut', 'quiet', 'blind', 'wall']

function copier(label, done, text) {
  const say = h('span', {}, label), b = h('button', { onclick: async () => {
    try { await navigator.clipboard.writeText(text()); say.textContent = done } catch { say.textContent = t('closed') }
    setTimeout(() => { say.textContent = label }, 2600)
  } }, icon('order'), say)
  return b
}

const num1 = (n) => num(Math.round(n * 10) / 10), DAY = 86400
/** What happened in some days, among the jobs in sight: `jobs` began there. */
function sums(money, from, to) {
  const rows = sorted().filter((r) => r.steps > 1 && r.start >= from && r.start < to), a = dayKey(from), b = dayKey(to - 1), days = new Set(rows.map((r) => dayKey(r.start)))
  return { days: days.size, jobs: rows.length, falls: sorted().reduce((n, r) => n + r.fails.filter((f) => f.t >= from && f.t < to).length, 0), usd: money.reduce((n, x) => { const r = data.rows.get(x[1]); return r && inScope(r) && x[0] >= a && x[0] <= b ? n + x[2] : n }, 0) }
}
/** A usual day: the average of the days with work in the two weeks before. Fewer than three days say nothing. */
function usualDay(money, from) { const s = sums(money, from - 14 * DAY, from); return s.days < 3 ? null : { jobs: s.jobs / s.days, falls: s.falls / s.days, usd: s.usd / s.days } }
function before7(money, from) { const s = sums(money, from - 7 * DAY, from); return s.jobs ? s : null }
/** Agents that stumble at least twice as much as in the month before. With few jobs to compare, it says nothing. */
export function worse(agents, [from, to]) {
  const by = new Map()
  for (const r of agents) { if (isLive(r) || r.start >= to || r.start < from - 30 * DAY) continue; if (!by.has(r.type)) by.set(r.type, [[], []]); by.get(r.type)[r.start >= from ? 0 : 1].push(r) }
  const each = (l) => l.reduce((n, r) => n + r.fails.length, 0) / l.length
  return [...by].filter(([, [a, b]]) => a.length >= 3 && b.length >= 5 && each(a) >= 1 && each(a) >= 2 * each(b)).map(([type, [a, b]]) => {
    const c = {}; for (const r of a) for (const f of r.fails) c[f.why] = (c[f.why] || 0) + 1
    return { type, now: each(a), then: each(b), why: Object.entries(c).sort((x, y) => y[1] - x[1])[0][0] }
  }).sort((x, y) => y.now / (y.then || 0.1) - x.now / (x.then || 0.1))
}

export async function today(root, go) {
  const mode = data.mode, money = await spend().catch(() => [])
  if (mode !== data.mode || !/^(#\/today.*|)$/.test(location.hash)) return
  const at = when || (inside(RANGE.day()).length ? 'day' : 'week'), range = RANGE[at](), rows = inside(range), agents = rows.filter((r) => r.kind === 'agent')
  const first = dayKey(range[0]), before = range[1] === Infinity ? '9' : dayKey(range[1])
  const cost = money.reduce((a, x) => { const r = data.rows.get(x[1]); return r && inScope(r) && x[0] >= first && x[0] < before ? a + x[2] : a }, 0)
  const falls = rows.reduce((a, r) => a + r.fails.filter((f) => f.t >= range[0] && f.t < range[1]).length, 0)
  const look = rows.map((r) => [r, worry(r, range)]).filter((x) => x[1]).sort((a, b) => ORDER.indexOf(a[1].why) - ORDER.indexOf(b[1].why) || b[0].updated - a[0].updated)
  const talks = rows.filter((r) => r.kind === 'session').length, live = rows.filter(isLive), label = t({ day: 'toDay', yes: 'toYes', week: 'toWeek' }[at])
  const title = !rows.length ? t('toNone') : look.length ? many('toLook', look.length) : live.length ? t(live.some((r) => r.kind === 'agent' || r.by === 'codex') ? 'toLive' : 'toLiveC') : t('toOk')
  const lead = rows.length ? t('toLine', { when: label, jobs: [talks && many('toTalks', talks), agents.length && many('toAgents', agents.length)].filter(Boolean).join(` ${t('and')} `), stumbles: many('stumbles', falls), usd: cost > 0 && cost < 0.0005 ? t('tiny') : t('aboutUsd', { usd: usd(cost) }) }) : t('toNoneP')
  const usual = at === 'week' ? before7(money, range[0]) : usualDay(money, range[0]), change = usual && t(at === 'week' ? 'toWeekB' : 'toUsual', { jobs: many('jobz', Math.round(usual.jobs)), stumbles: many('stumbles', Math.round(usual.falls)), usd: usd(usual.usd) }), tired = worse(sorted().filter((r) => r.kind === 'agent'), range)
  const reason = (w) => { const [a, b] = t('toWhy')[w.why]; return [fill(a, { n: w.times }), b] }

  // a job is a conversation with the agents it sent; an agent whose conversation is not here stands by itself
  const heads = rows.filter((r) => r.kind === 'session' || !r.session || !rows.some((x) => x.key === r.session)), kids = (r) => agents.filter((a) => a.session === r.key).sort((a, b) => a.start - b.start)
  const summary = () => [`${title}. ${lead}`, ...(look.length ? ['', `${t('toLook')}:`, ...look.map(([r, w]) => `- ${titleOf(r)} (${who(r)}): ${reason(w)[0]}`)] : []), '', `${t('toDone')}:`, ...heads.map((r) => `- ${titleOf(r)}${r.said ? `: ${r.said}` : ''}`)].join('\n')

  const alarm = ([r, w]) => { const [a, b] = reason(w).map((x) => (r.by === 'codex' ? x.replace('Claude', 'Codex') : x)), step = r.fails.find((f) => f.n === w.n); return h('article', { class: `alarm w-${w.why}` },
    h('header', {}, h('span', { class: 'face' }, icon(r.kind === 'agent' ? faceOf(r.type) : 'boss')), h('div', {}, h('b', {}, titleOf(r)), h('small', {}, `${who(r)} · ${r.project}`))),
    h('h3', {}, a), h('p', { class: 'dim' }, b), w.why === 'red' && r.said && h('p', { class: 'quote' }, h('small', {}, t('toSaid')), ' ', r.said),
    h('div', { class: 'acts' }, h('a', { class: 'button', href: `#/job/${r.key}/${w.n}` }, icon('look'), t('seeMoment')), copier(t('toAsk', { a: r.by === 'codex' ? 'Codex' : 'Claude' }), t('toAsked', { a: r.by === 'codex' ? 'Codex' : 'Claude Code' }), () => fill(t('toMsg')[w.why], { who: who(r), job: titleOf(r), n: w.times, what: step ? phrase(step, lang) : '' })))) }
  const busy = (r) => h('a', { class: 'busy', href: r.kind === 'agent' ? `#/flow/${encodeURIComponent(r.type)}/${r.key}` : `#/job/${r.key}` }, h('i', { class: 'pulse' }), h('b', {}, titleOf(r)), h('span', {}, r.last ? phrase(r.last, lang).split('\n')[0] : ''), h('small', {}, who(r)))
  const work = (r) => { const team = kids(r), all = [r, ...team], sum = (f) => all.reduce((a, x) => a + f(x), 0); return h('article', { class: 'did-it' },
    h('a', { class: 'body', href: `#/job/${r.key}` }, h('header', {}, h('h3', {}, titleOf(r)), pill(r.state)), h('p', {}, r.said || t(isLive(r) ? 'stillWorking' : 'toNoSaid')), trail(r.trail, { width: 520, height: 20 }),
      h('small', {}, [r.by === 'codex' ? 'Codex' : null, r.project, team.length ? many('toAgents', team.length) : null, sum((x) => x.files) ? many('filez', sum((x) => x.files)) : null, span(r.active), about(sum((x) => x.usd))].filter(Boolean).join(' · '))),
    team.length > 0 && h('div', { class: 'crew' }, team.slice(0, 12).map((k) => h('a', { href: `#/flow/${encodeURIComponent(k.type)}/${k.key}`, class: worry(k, range) ? 'fell' : '' }, isLive(k) ? h('i', { class: 'pulse' }) : icon(worry(k, range) ? 'stumbles' : 'done'), nameOf(k.type))))) }
  const rest = (n) => n > 0 && h('a', { class: 'more', href: '#/jobs' }, t('toMore', { n }))

  root.replaceChildren(h('div', { class: 'page' },
    h('header', { class: 'top verdict' }, h('h1', { class: look.length ? 'look' : '' }, title), h('p', { class: 'lead' }, lead), rows.length > 0 && change && h('p', { class: 'fine' }, change),
      h('div', { class: 'acts' }, h('div', { class: 'seg', role: 'group' }, [['day', 'toDay'], ['yes', 'toYes'], ['week', 'toWeek']].map(([v, k]) => h('button', { 'aria-pressed': String(v === at), onclick: () => { when = v; today(root, go) } }, t(k)))), rows.length > 0 && copier(t('toCopy'), t('copied'), summary))),
    live.length > 0 && h('section', {}, h('h2', {}, t('workingNow')), h('div', { class: 'now-list' }, live.slice(0, 6).map(busy))),
    look.length > 0 && h('section', {}, h('h2', {}, t('toLook')), h('div', { class: 'alarms' }, look.slice(0, 6).map(alarm)), rest(look.length - 6)),
    tired.length > 0 && h('section', {}, h('h2', {}, t('toWorse')), h('div', { class: 'now-list' }, tired.slice(0, 3).map((x) => h('a', { class: 'busy', href: '#/compare' }, icon('stumbles', 'k-bad'), h('b', {}, nameOf(x.type)), h('span', {}, t('toWorseP', { a: num1(x.now), b: num1(x.then) })), h('small', {}, t('causes')[x.why][0]))))),
    heads.length > 0 && h('section', {}, h('h2', {}, t('toDone')), h('div', { class: 'work-list' }, heads.slice(0, 8).map(work)), rest(heads.length - 8))))
}
