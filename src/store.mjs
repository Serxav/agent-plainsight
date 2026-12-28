// Keeps a short summary of every agent and conversation. Works in small slices, so the window never waits for a big file.
import fs from 'node:fs'
import path from 'node:path'
import { claudeHome, scan, sessionTitle, state } from './scan.mjs'
import { Trace } from './trace.mjs'

const SLICE = 8 * 1024 * 1024, KEEP = 4
const TRAIL = 120                     // how many marks the small drawing of a job has at most
export const LANES = ['read', 'web', 'run', 'write', 'agent']
export const laneOf = (kind) => LANES.indexOf(kind === 'look' ? 'read' : kind)

/** The small drawing of a job: one letter per step, lane 0-4, capital letter when it failed. */
function trail(steps) {
  const marks = steps.filter((s) => laneOf(s.kind) >= 0).map((s) => (s.error ? 'ABCDE' : 'abcde')[laneOf(s.kind)])
  if (marks.length <= TRAIL) return marks.join('')
  const out = []
  for (let i = 0; i < TRAIL; i++) {
    const part = marks.slice(Math.floor(i * marks.length / TRAIL), Math.floor((i + 1) * marks.length / TRAIL))
    out.push(part.find((m) => m < 'a') || part[0])   // a failure is never hidden by its neighbours
  }
  return out.join('')
}

const last = (steps) => { const s = steps.findLast((x) => x.kind !== 'you'); return s ? { verb: s.verb, what: s.what.slice(0, 160), kind: s.kind } : null }

/** The last thing it said, without Markdown marks: what the person would read first. */
const said = (steps) => brief((steps.findLast((s) => s.verb === 'say')?.what || '').replace(/```[\s\S]*?(```|$)/g, ' ').replace(/^\s*(#{1,6}|[-*•]|\d+[.)])\s+/gm, '').replace(/\*\*|`/g, '').replace(/\s+/g, ' ').trim())
const brief = (s, max = 300) => (s.length <= max ? s : `${s.slice(0, max).replace(/\s+\S*$/, '')}…`)

const CHECKS = /test|spec\b|jest|check|verif|valid|prueba|comprob/i
/** What deserves a look although the agent says it finished: its last tests failed, or it kept hitting the same wall. */
export function doubts(steps) {
  const test = steps.findLast((s) => s.verb === 'test' && s.end), same = new Map()
  let wall = null
  // any later check that went well, under whatever name, clears it: better to stay silent than to accuse wrongly
  const again = test && steps.some((s) => s.n > test.n && s.kind === 'run' && s.end && !s.error && CHECKS.test(`${s.what} ${s.detail || ''}`))
  for (const s of steps) if (s.error) { const k = `${s.verb} ${s.what}`, w = { n: s.n, times: (same.get(k)?.times || 0) + 1 }; same.set(k, w); if (w.times >= 4 && w.times >= (wall?.times || 0)) wall = w }
  return { red: test?.why === 'tests' && !again ? test.n : null, wall }
}

function notes(dir, depth = 0) {
  let found = []
  try {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isFile() && e.name.endsWith('.md')) found.push(path.join(dir, e.name))
      else if (e.isDirectory() && depth < 3) found = found.concat(notes(path.join(dir, e.name), depth + 1))
    }
  } catch { /* most projects have none */ }
  return found.slice(0, 200)
}
/** One agent as its author wrote it: a short header between --- lines, then its instructions. */
export function definition(file) {
  let text; try { if (fs.statSync(file).size > 500_000) return null; text = fs.readFileSync(file, 'utf8') } catch { return null }
  const m = text.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/); if (!m) return null
  const head = {}; let key = null
  for (const l of m[1].split(/\r?\n/)) {
    const k = l.match(/^([\w-]+):\s*(.*)$/)
    if (k) { key = k[1]; head[key] = /^[|>][+-]?$/.test(k[2]) ? '' : k[2] } else if (key && /^\s+\S/.test(l)) head[key] += `${/^\s*-\s/.test(l) ? ',' : ' '}${l.trim().replace(/^-\s+/, '')}`
  }
  const plain = (s) => String(s || '').trim().replace(/^(["'])([\s\S]*)\1$/, '$2').trim(), items = (s) => plain(s).replace(/^\[|\]$/g, '').split(',').map(plain).filter(Boolean)
  const type = plain(head.name); if (!type) return null
  return { type, about: plain(head.description).replace(/\\n/g, ' ').slice(0, 600), model: plain(head.model) || null, tools: head.tools === undefined ? null : items(head.tools).slice(0, 80), guides: items(head.skills).slice(0, 40), body: m[2].trim().slice(0, 30_000) }
}

export class Store {
  constructor(home = claudeHome()) {
    this.home = home; this.rows = new Map(); this.traces = new Map(); this.queue = []; this.rev = 1; this.reading = null
    this.total = 0; this.timer = null
  }

  start(every = 2000) { this.refresh(); this.timer = setInterval(() => this.refresh(), every); this.timer.unref?.(); return this }
  stop() { clearInterval(this.timer); this.timer = null; this.queue = [] }

  /** Looks for new or changed files. Opening none of them, it is cheap enough to repeat every two seconds. */
  refresh() {
    const { sessions, agents } = scan(this.home), seen = new Set()
    const files = [...agents.map((a) => ({ ...a, kind: 'agent' })), ...sessions.map((s) => ({ ...s, kind: 'session', sessionOpen: !!s.open }))]
    const queued = new Set(this.queue.map((q) => q.key))
    for (const f of files) {
      const key = f.kind === 'agent' ? `${f.session}.${f.id}` : f.id
      seen.add(key)
      const row = this.rows.get(key), stamp = `${f.size}:${f.updated}:${f.finished}:${f.title}`
      if (row?.stamp === stamp) {
        const s = this.#state(f, row)
        if (s !== row.state) { row.state = s; row.rev = ++this.rev }
      } else if (this.reading?.key !== key) {
        if (queued.has(key)) this.queue.splice(this.queue.findIndex((q) => q.key === key), 1)
        this.queue.push({ key, stamp, f })
      }
    }
    for (const k of this.rows.keys()) if (!seen.has(k)) { this.rows.delete(k); this.traces.delete(k); this.rev++; this.gone = this.rev }
    this.queue.sort((a, b) => b.f.updated - a.f.updated)
    this.total = files.length
    if (!this.reading && this.queue.length) this.#work()
  }

  #work() {
    const job = this.reading = this.queue.shift()
    if (!job) return
    const known = this.traces.get(job.key) || new Trace(job.f.file, { chapters: job.f.kind === 'session' })
    const slice = () => {
      let done = true
      try { done = known.poll(SLICE) } catch { /* the file went away: the next look removes it */ }
      if (!done) return setImmediate(slice)
      this.#keep(job.key, known)
      this.#summary(job, known)
      this.reading = null
      if (this.queue.length) setImmediate(() => { if (!this.reading) this.#work() })
    }
    setImmediate(slice)
  }

  #keep(key, trace) {
    this.traces.delete(key); this.traces.set(key, trace)
    if (this.traces.size > KEEP) this.traces.delete(this.traces.keys().next().value)
  }

  #state(f, row) {
    if (f.kind === 'agent') return state(f, row)
    if (f.open) return f.open.status === 'busy' ? 'working' : 'open'
    if (row.apiError) return 'error'
    return row.kind === 'agent' && !row.ended ? 'cut' : 'done'   // an agent started by itself always closes with an answer
  }

  #summary({ key, stamp, f }, t) {
    const sum = t.totals(), counts = [0, 0, 0, 0, 0], fails = [], files = new Set()
    for (const s of t.steps) {
      const lane = laneOf(s.kind)
      if (lane >= 0) counts[lane]++
      if (s.kind === 'write' && s.target && !s.error) files.add(s.target)
      if (s.error) fails.push({ n: s.n, t: s.t, verb: s.verb, what: s.what, why: s.why })
    }
    const row = {
      key, stamp, kind: t.agent ? 'agent' : f.kind, session: f.kind === 'agent' ? f.session : null, call: f.call || null, apiError: t.apiError, ended: t.ended,
      title: f.kind === 'agent' ? f.title : sessionTitle(f.file) || f.open?.name || null, task: t.task.slice(0, 240), type: f.type || t.agent || (f.kind === 'agent' ? 'general-purpose' : null), model: t.model || f.model || null,
      project: path.basename(t.cwd || '') || f.project, cwd: t.cwd, start: t.first, end: t.last, updated: f.updated, active: t.active(),
      steps: t.steps.length, counts, files: files.size, fails, trail: trail(t.steps), last: last(t.steps), said: said(t.steps), ...doubts(t.steps), usd: sum.usd, tokens: sum.tokens, memory: sum.memory, guides: t.steps.filter((s) => s.verb === 'skill').length, priced: sum.priced,
      money: [...t.answers].map(([id, a]) => [id, a.t, a.usd, a.prompt + a.out, a.model]), rev: ++this.rev,
    }
    row.state = this.#state(f, row)
    this.rows.set(key, row)
  }

  get pending() { return this.queue.length + (this.reading ? 1 : 0) }

  /** What changed after `since`. Conversations where nothing happened are left out. */
  list(since = 0) {
    const rows = []
    for (const r of this.rows.values()) {
      if (r.rev <= since || !r.steps) continue
      const { stamp, money, rev, apiError, ended, cwd, ...row } = r
      rows.push({ ...row, apiError: apiError?.text || null })
    }
    return { rev: this.rev, all: !since || (this.gone || 0) > since, pending: this.pending, total: this.total, rows }
  }

  /** Money by day, row and model: a conversation can change model halfway. Continued conversations repeat old answers: each one is paid once, where it appeared first. */
  spend() {
    const seen = new Set(), out = []
    for (const r of [...this.rows.values()].sort((a, b) => (a.start ?? 0) - (b.start ?? 0))) {
      const days = new Map()
      for (const [id, t, usd, tokens, model] of r.money) {
        if (seen.has(id)) continue
        seen.add(id)
        const d = new Date(t * 1000), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        const k = `${day} ${model}`, v = days.get(k) || [day, r.key, 0, 0, model]; v[2] += usd; v[3] += tokens; days.set(k, v)
      }
      out.push(...days.values())
    }
    return out
  }

  /** The whole trace of one row, up to date. Null while a big one is still being read. */
  async trace(key) {
    const row = this.rows.get(key)
    let t = this.traces.get(key)
    if (!t) {
      const f = this.#file(key); if (!f) return null
      t = new Trace(f, { chapters: !key.includes('.') })
    }
    while (!t.poll(SLICE)) await new Promise(setImmediate)
    if (row) this.#keep(key, t)
    return t
  }

  #file(key) {
    const [sid, agent] = key.split('.'), { sessions, agents } = scan(this.home)
    return (agent ? agents.find((a) => a.session === sid && a.id === agent) : sessions.find((s) => s.id === sid))?.file
  }

  /** The agents this person has written: .claude/agents of every project seen, and the ones that serve everywhere. */
  team() {
    if (this.defs && Date.now() - this.defs.at < 10_000) return this.defs.list
    const list = [], places = new Map([[path.join(this.home, 'agents'), null]])
    for (const r of this.rows.values()) if (r.cwd && path.isAbsolute(r.cwd)) places.set(path.join(r.cwd, '.claude/agents'), path.basename(r.cwd))
    for (const [dir, project] of places) for (const file of notes(dir)) { const d = definition(file); if (d) list.push({ ...d, project }) }
    this.defs = { at: Date.now(), list }
    return list
  }

  row(key) { return this.rows.get(key) || null }

  /** Finds a row by key, by the start of its id, or by words of its title. */
  find(text) {
    const q = String(text || '').toLowerCase().trim(), rows = [...this.rows.values()].filter((r) => r.steps).sort((a, b) => b.updated - a.updated)
    if (!q) return rows.find((r) => r.kind === 'agent') || rows[0] || null
    return this.rows.get(q) || rows.find((r) => r.key.split('.').pop().startsWith(q)) || rows.find((r) => `${r.title || ''} ${r.type || ''}`.toLowerCase().includes(q)) || null
  }
}
