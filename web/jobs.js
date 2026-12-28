// «Jobs»: the list on the left; on the right one job, step by step, with every stumble explained.
import { $, LANES, MODELS, about, dayKey, dayName, dialog, h, hint, hour, icon, laneOf, many, mark, num, pill, prose, seg, span, titleOf, trail, typeOf, usd } from './ui.js'
import { bad, data, image, isLive, post, sorted } from './net.js'
import { lang, t } from './text.js'
import { phrase } from './words.js'
import * as player from './player.js'

const F = { q: '', kind: 'all', bad: false, max: 80, only: false }
let nodes = new Map()

export function draw(root, key, n) {
  const all = sorted(); if (!$('list')) {
    const kinds = h('div'), again = () => kinds.replaceChildren(seg([['all', t('kindAll')], ['agent', t('kindAgent')], ['session', t('kindSession')]], F.kind, (v) => { F.kind = v; F.max = 80; again(); list() }))
    root.replaceChildren(h('div', { class: 'split' }, h('section', { class: 'picker' }, h('input', { type: 'search', placeholder: t('search'), 'aria-label': t('search'), value: F.q, oninput: (e) => { F.q = e.target.value; F.max = 80; list() } }), kinds,
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: F.bad, onchange: (e) => { F.bad = e.target.checked; list() } }), t('onlyBad')), h('div', { id: 'list' })), h('section', { id: 'job' })))
    again()
  }
  const target = key || player.job()?.key || all[0]?.key
  if (!target) return $('job').replaceChildren(h('p', { class: 'wait' }, t('none')))
  $('list').dataset.key = target; list()
  player.watch({ load, grow: (j) => { top(j); rows(j) }, paint })
  player.open(target, n).catch(() => $('job')?.replaceChildren(h('p', { class: 'wait' }, t('lost'))))
}
export function list() {
  const box = $('list'); if (!box) return
  const q = F.q.toLowerCase(), found = sorted().filter((r) => (F.kind === 'all' || r.kind === F.kind) && (!F.bad || r.fails.length || bad(r)) && (!q || `${titleOf(r)} ${r.project} ${r.type || ''} ${typeOf(r)} ${r.task}`.toLowerCase().includes(q)))
  const out = [], keep = box.scrollTop; let day = null
  for (const r of found.slice(0, F.max)) {
    const d = dayKey(r.updated); if (d !== day) out.push(h('h3', { class: 'day' }, dayName(day = d)))
    out.push(h('a', { class: 'item', href: `#/job/${r.key}`, 'aria-current': r.key === box.dataset.key ? 'true' : null }, h('span', { class: `dot st-${r.state}` }, isLive(r) ? h('i', { class: 'pulse' }) : icon(r.state)), h('b', {}, titleOf(r)), h('small', {}, `${hour(r.updated)} · ${r.kind === 'agent' ? typeOf(r) : t('conversation')}`), h('small', { class: 'r' }, span(r.active)), trail(r.trail, { width: 224, height: 18 })))
  }
  box.replaceChildren(...(found.length ? out : [h('p', { class: 'dim' }, t('none'))]), found.length > F.max ? h('button', { onclick: () => { F.max += 200; list() } }, t('more', { n: Math.min(200, found.length - F.max) })) : '')
  box.scrollTop = keep
}
export function summary(r) {
  const words = ['Read', 'Web', 'Run', 'Write', 'Agent'].map((w, i) => { const n = r.counts[i]; return n ? (n === 1 ? t(`sum1${w}`) : t(`sum${w}`, { n: num(n) })) : null }).filter(Boolean)
  if (!words.length) return t('sumNone')
  const x = words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} ${t('and')} ${words.at(-1)}`
  return `${x[0].toUpperCase()}${x.slice(1)}.`
}

function load(j) {
  const r = j.row, box = $('job'); if (!box) return
  const parent = data.rows.get(r.session), kids = j.children.map((k) => data.rows.get(k)).filter(Boolean).sort((a, b) => a.start - b.start), end = !isLive(r) && j.view.findLast((x) => x.verb === 'say')
  box.replaceChildren(h('header', { class: 'jobhead' }, h('div', { class: 'jobname' }, h('h1', {}, titleOf(r)), h('div', { id: 'j-state' })),
    h('p', { class: 'dim' }, r.kind === 'agent' ? typeOf(r) : t('conversation'), ' · ', r.project, parent && [' · ', t('sentBy'), ' ', h('a', { href: `#/job/${parent.key}` }, titleOf(parent))]),
    h('dl', { id: 'j-facts', class: 'facts' }),
    h('div', { class: 'acts' }, r.kind === 'agent' && h('a', { class: 'button', href: `#/flow/${encodeURIComponent(r.type)}/${r.key}` }, icon('flow'), t('flow')), j.task && h('button', { onclick: () => dialog(r.kind === 'agent' ? t('asked') : t('askedYou'), prose(j.part === null ? j.task : j.steps[j.part].what), true) }, icon('order'), r.kind === 'agent' ? t('asked') : t('askedYou')), end && h('button', { onclick: () => dialog(t('delivered'), prose(end.what), true) }, icon('report'), t('delivered')),
      r.files > 0 && h('button', { onclick: () => files(j) }, icon('files'), `${t('filesLeft')} (${num(r.files)})`)),
    j.chapters.length > 1 && h('label', { class: 'part' }, h('span', {}, t('chapter')), h('select', { onchange: (e) => player.part(e.target.value === '' ? null : Number(e.target.value)) }, h('option', { value: '' }, t('wholeC')), j.chapters.map((c, i) => h('option', { value: c.n, selected: c.n === j.part }, `${i + 1}. ${c.what.split('\n')[0].slice(0, 90)}`)))),
    kids.length > 0 && h('div', { class: 'crew' }, kids.slice(0, 24).map((a) => h('a', { href: `#/job/${a.key}`, class: `st-${a.state}` }, icon(a.state === 'working' ? 'open' : a.state), titleOf(a))))),
  h('div', { class: 'two' }, h('section', { class: 'steps' }, h('header', {}, h('h2', {}, t('steps')), h('label', { id: 'j-only', class: 'check' }, h('input', { type: 'checkbox', checked: F.only, onchange: (e) => { F.only = e.target.checked; rows(j); player.paint(j, true) } }), t('onlyStumbles'))), h('div', { id: 'rows', class: 'rows' })), h('section', { id: 'detail', class: 'detail', 'aria-live': 'polite' })))
  top(j); rows(j)
}
function files(j) {
  const list = [...new Map(j.steps.filter((x) => x?.kind === 'write' && x.target && !x.error).map((x) => [x.target, x])).values()]
  dialog(t('filesLeft'), h('ul', { class: 'files' }, list.map((x) => h('li', {}, h('code', {}, x.target), data.mode === 'mine' && h('button', { class: 'soft', onclick: (e) => { const b = e.currentTarget; post('reveal', { key: j.key, step: x.n }).catch(() => { b.disabled = true }) } }, icon('folder'), t('showFile'))))), true)
}
function top(j) {
  const r = j.row, fact = (name, value, help) => { const e = h('div', {}, h('dt', {}, name), h('dd', {}, value)); return help ? hint(e, () => help) : e }
  if (!$('j-state')) return
  $('j-state').replaceChildren(pill(r.state))
  $('j-facts').replaceChildren(fact(t('time'), span(r.active), t('timeHelp')), fact(t('actions'), num(r.counts.reduce((a, b) => a + b, 0)), summary(r)), fact(t('stumblesL'), num(r.fails.length)), fact(t('cost'), r.priced ? about(r.usd) : `${t('noPrice')} ${usd(r.usd)}`, t('costHelp')), r.model ? fact(t('model'), MODELS(r.model)) : '')
}
function rows(j) {
  const box = $('rows'); if (!box) return
  const keep = box.scrollTop; nodes = new Map()
  box.replaceChildren(...(F.only ? j.view.filter((x) => x.error) : j.view).map((x) => {
    const l = laneOf(x.kind), e = h('button', { class: `step k-${l >= 0 ? LANES[l] : x.kind} ${x.error ? 'fell' : ''} ${x.kind}`, onclick: () => player.at(j.view.indexOf(x)) }, h('time', {}, mark(x.t - j.view[0].t)), icon(x.kind), h('span', {}, phrase(x, lang).split('\n')[0]),
      x.error ? h('em', {}, t('causes')[x.why][0]) : x.end - x.t >= 5 ? h('small', {}, span(x.end - x.t)) : !x.end && isLive(j.row) ? h('i', { class: 'pulse' }) : null)
    nodes.set(x.n, e); return e
  }))
  box.scrollTop = keep; $('j-only').hidden = !j.view.some((x) => x.error)
}
function paint(j, scroll) {
  const box = $('rows'); if (!box) return
  const x = j.view[j.at]; box.querySelector('[aria-current]')?.removeAttribute('aria-current')
  const e = x && nodes.get(x.n); if (e) { e.setAttribute('aria-current', 'step'); if (scroll) box.scrollTop = e.offsetTop - box.clientHeight / 2 + e.clientHeight / 2 }
  detail(j, x)
}
function detail(j, x) {
  const box = $('detail'); if (!x) return box.replaceChildren()
  const sign = `${j.key}.${x.n}.${x.rev}`; if (box.dataset.sign === sign) return
  box.dataset.sign = sign; box.scrollTop = 0
  const why = x.error && t('causes')[x.why], child = x.kind === 'agent' && data.rows.get(j.children.find((k) => data.rows.get(k)?.call === x.id)), long = x.verb === 'say' || x.verb === 'request'
  box.replaceChildren(...[h('p', { class: 'eyebrow' }, icon(x.kind), t('stepOf', { n: num(j.at + 1), m: num(j.view.length) }), ' · ', t('howLong', { t: mark(x.t - j.view[0].t) })), long ? prose(x.what) : h('h2', {}, phrase(x, lang)),
    x.tool && h('p', { class: 'dim' }, x.end ? t('took', { t: span(x.end - x.t) }) : isLive(j.row) ? t('running') : ''), child && h('a', { class: 'button', href: `#/job/${child.key}` }, t('seeJob')),
    why && h('div', { class: 'why' }, h('h3', {}, icon('error'), why[0]), h('dl', {}, h('dt', {}, t('means')), h('dd', {}, why[1]), h('dt', {}, t('doit')), h('dd', {}, why[2]))),
    x.image && h('figure', {}, h('img', { alt: t('seen'), id: 'shot' }), h('figcaption', {}, t('seen'))), x.error && h('details', { open: true }, h('summary', {}, t('whatErr')), h('pre', {}, x.error)), x.detail && h('details', {}, h('summary', {}, t('whatCmd')), h('pre', {}, x.detail))].filter(Boolean))
  if (x.image) picture(j, x.n)
}
async function picture(j, n) {
  try {
    if (!j.urls.has(n)) j.urls.set(n, await image(j.key, n))
    const img = $('shot'); if (player.job() !== j || !img || j.view[j.at]?.n !== n) return
    img.src = j.urls.get(n); img.onclick = () => dialog(t('seen'), h('img', { src: img.src, alt: t('seen') }), true)
  } catch { $('shot')?.closest('figure')?.remove() }
}
