// The first pages: what this is, what it answers, what it is good for, and how to begin.
import { $, LANES, copyLine, h, icon, s } from './ui.js'
import { setPref } from './net.js'
import { LINE, LINE_CODEX, lang, setLang, t } from './text.js'

let page = 0, moved = false
export function intro(go, at = 0) {
  page = at; moved = false
  const box = $('intro'), end = (mode) => { setPref('intro', true); box.hidden = true; $('shell').inert = false; go(mode) }
  const pages = [
    () => [h('div', { class: 'hero' }, score()), h('h1', {}, t('i1T')), h('p', {}, t('i1P'))],
    () => [h('h1', {}, t('i2T')), h('div', { class: 'four' }, t('i2').map(([q, a], i) => h('div', {}, icon(['look', 'stumbles', 'unknown', 'spend'][i]), h('h2', {}, q), h('p', {}, a))))],
    () => [h('h1', {}, t('i3T')), h('div', { class: 'uses' }, t('i3').map(([q, a]) => h('div', {}, h('h2', {}, q), h('p', {}, a)))), h('p', {}, t('i3N'))],
    () => [h('h1', {}, t('i4T')), h('p', {}, t('i4P')), h('h2', { class: 'small' }, t('co1')), copyLine(LINE), h('h2', { class: 'small' }, t('co1x')), copyLine(LINE_CODEX)],
  ]
  const draw = () => {
    const last = page === pages.length - 1
    box.replaceChildren(h('div', { class: 'bar' }, h('span', { class: 'brand' }, h('img', { src: 'icon.svg', alt: '' }), t('name')), h('div', { class: 'seg' }, ['en', 'es'].map((l) => h('button', { 'aria-pressed': String(l === lang), onclick: () => { setLang(l); setPref('lang', l); draw() } }, l === 'en' ? 'English' : 'Español'))), h('button', { class: 'quiet', onclick: () => end('mine') }, t('skip'))),
      h('div', { class: 'sheet', 'aria-live': 'polite' }, pages[page]()),
      h('div', { class: 'foot' }, h('div', { class: 'dots', 'aria-label': t('of', { n: page + 1, m: pages.length }) }, pages.map((_, i) => h('button', { 'aria-current': i === page ? 'step' : null, 'aria-label': t('of', { n: i + 1, m: pages.length }), onclick: () => { page = i; draw() } }))),
        page > 0 && h('button', { onclick: () => { page--; draw() } }, t('back')),
        last ? [h('button', { onclick: () => end('sample') }, t('seeSample')), h('button', { class: 'main', onclick: () => end('mine') }, t('start'))] : h('button', { class: 'main', onclick: () => { page++; draw() } }, t('nextP'))))
    if (moved) box.querySelector('.foot .main').focus({ preventScroll: true, focusVisible: false })
    moved = true
  }
  box.hidden = false; $('shell').inert = true; draw()
}
/** The drawing of an invented job, playing itself once: [row, start, length, stumble]. */
function score() {
  const W = 1040, row = 30, g = s('svg', { viewBox: `0 0 ${W} ${row * 5}`, class: 'trail', 'aria-hidden': 'true' })
  for (let l = 0; l < 5; l++) g.append(s('path', { d: `M0 ${row * l + row / 2}H${W}`, class: 'rule' }))
  const marks = [[0, 0, 22], [0, 28, 14], [0, 48, 34], [1, 92, 58], [1, 156, 30], [1, 192, 8, 1], [1, 206, 66], [0, 282, 18], [3, 306, 96], [3, 408, 52], [2, 470, 74, 1], [0, 552, 16], [3, 574, 40], [2, 622, 70], [4, 702, 150], [0, 760, 24], [2, 792, 44], [3, 862, 60], [2, 930, 82], [3, 1020, 20]]
  marks.forEach(([l, x, width, bad], i) => {
    const e = s('rect', { x, y: row * l + 6, width, height: row - 12, rx: 5, class: bad ? 'k-bad' : `k-${LANES[l]}` }); e.style.setProperty('--i', i); g.append(e)
    if (bad) { const v = s('rect', { x, y: 0, width: 2, height: row * 5, class: 'k-bad' }); v.style.setProperty('--i', i); g.append(v) }
  })
  return g
}
