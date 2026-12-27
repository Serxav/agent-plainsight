#!/usr/bin/env node
// Lists the agents on this computer in the terminal:  npm run agents -- [--es] [--all] [id of one agent, to see its steps]
import path from 'node:path'
import { scan, state } from './scan.mjs'
import { Trace } from './trace.mjs'
import { causeText, phrase } from './words.mjs'

const args = process.argv.slice(2), lang = args.includes('--es') ? 'es' : 'en', want = args.find((a) => !a.startsWith('--'))
const T = {
  en: { none: 'No agents found yet.', steps: 'steps', failed: 'failed', more: 'more, with --all', working: 'working', quiet: 'quiet', done: 'done', error: 'error', cut: 'cut short', unknown: 'unknown' },
  es: { none: 'Todavía no hay agentes.', steps: 'pasos', failed: 'fallidos', more: 'más, con --all', working: 'trabajando', quiet: 'sin noticias', done: 'terminado', error: 'error', cut: 'cortado', unknown: 'no se sabe' },
}[lang]
// a trace can hold anything a web page said: no control characters reach the terminal
const clean = (s) => String(s ?? '').replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ')
const time = (s) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`)

const all = scan().agents, chosen = want ? all.filter((a) => a.id.startsWith(want)) : args.includes('--all') ? all : all.slice(0, 20)
if (!chosen.length) console.log(T.none)
for (const a of chosen) {
  const t = new Trace(a.file); t.poll()
  const c = t.totals(), bad = t.failures()
  console.log(`${T[state(a, t)].padEnd(12)} ${clean(a.title || a.type || a.id)}`)
  console.log(`${''.padEnd(12)} ${[a.id.slice(0, 8), clean(path.basename(t.cwd || a.project)), clean(a.type), time((t.last ?? 0) - (t.first ?? 0)), `${t.steps.length} ${T.steps}`, bad.length && `${bad.length} ${T.failed}`, `${c.priced ? '' : '≥ '}$${c.usd.toFixed(3)}`].filter(Boolean).join(' · ')}`)
  if (want) for (const s of t.steps) console.log(`  ${time(s.t - t.first).padStart(12)}  ${clean(phrase(s, lang)).slice(0, 160)}${s.error ? `  ✗ ${causeText(s.why, lang)}` : ''}`)
}
if (all.length > chosen.length && !want) console.log(`\n+${all.length - chosen.length} ${T.more}`)
