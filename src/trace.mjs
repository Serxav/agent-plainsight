// Follows one trace file that Claude Code writes, and turns it into steps, words and cost. Read only, no network.
import fs from 'node:fs'
import { cause, describe } from './words.mjs'
import { costOf, tokensOf } from './prices.mjs'

const CHUNK = 4 * 1024 * 1024   // some sessions pass 500 MB: never load a whole file
const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b?.type === 'text').map((b) => b.text).join('\n') : '')

/** The start of a text, as a copy: a plain slice would keep the whole original in memory. */
const head = (s, max) => { s = String(s ?? ''); return s.length > max ? Buffer.from(s.slice(0, max)).toString() : s }

export class Trace {
  constructor(file, { chapters = false } = {}) {   // chapters: keep every request as a step (conversations, not agents)
    this.file = file; this.chapters = chapters
    this.reset()
  }

  reset() {
    this.offset = 0; this.rest = []; this.restSize = 0
    this.steps = []; this.byId = new Map(); this.answers = new Map()
    this.first = null; this.last = null; this.task = ''; this.model = null; this.cwd = null
    this.agent = null; this.apiError = null; this.ended = false; this.unpriced = new Set(); this.rev = 0; this.damaged = 0
  }

  /** Reads what is new, up to `max` bytes, so a huge file never blocks the window. True when there is nothing left. */
  poll(max = Infinity) {
    let fd
    try { fd = fs.openSync(this.file, 'r') } catch { return true }
    try {
      const size = fs.fstatSync(fd).size
      if (size < this.offset) this.reset()   // the file was replaced
      const stop = Math.min(size, this.offset + max)
      const buf = Buffer.allocUnsafe(Math.min(CHUNK, Math.max(0, stop - this.offset)))
      while (this.offset < stop) {
        const n = fs.readSync(fd, buf, 0, Math.min(buf.length, stop - this.offset), this.offset)
        if (!n) break
        this.#take(buf.subarray(0, n), this.offset)
        this.offset += n
      }
      return this.offset >= size
    } finally { fs.closeSync(fd) }
  }

  #take(buf, base) {
    let from = 0, nl
    while ((nl = buf.indexOf(10, from)) !== -1) {
      const at = base + from - this.restSize
      const bytes = this.rest.length ? Buffer.concat([...this.rest, buf.subarray(from, nl)]) : buf.subarray(from, nl)
      this.rest = []; this.restSize = 0; from = nl + 1
      if (bytes.length) this.#line(bytes, at)
    }
    if (from < buf.length) { this.rest.push(Buffer.from(buf.subarray(from))); this.restSize += buf.length - from }
  }

  #line(bytes, at) {
    let d; try { d = JSON.parse(bytes.toString('utf8')) } catch { this.damaged++; return }
    if (d?.type === 'agent-setting' && typeof d.agentSetting === 'string') this.agent = d.agentSetting.slice(0, 80)   // started as one agent: claude --agent <name>
    // other kinds of line repeat the same content: counting them would double everything
    if ((d?.type !== 'assistant' && d?.type !== 'user') || !d.message) return
    const t = Date.parse(d.timestamp) / 1000
    if (!Number.isFinite(t)) return
    this.first ??= t; this.last = t; this.cwd ??= d.cwd || null
    const { content } = d.message
    if (d.type === 'assistant') this.#answer(d, t)
    else if (!d.isMeta) this.#request(textOf(content).trim(), t)
    if (!Array.isArray(content)) return
    for (const b of content) {
      if (b?.type === 'tool_use' && !this.byId.has(b.id)) {
        const i = b.input || {}
        this.byId.set(b.id, this.#add({ t, end: null, ...describe(b.name, i), tool: b.name, id: b.id,
          target: i.file_path || i.notebook_path || null, detail: head(i.command || i.file_path || i.url || i.query || i.pattern, 600) }))
      } else if (b?.type === 'text' && d.type === 'assistant' && !d.isApiErrorMessage && b.text?.trim()) {
        this.#add({ t, end: t, kind: 'talk', verb: 'say', what: head(b.text.trim(), 4000) })
      } else if (b?.type === 'tool_result') this.#result(b, t, at, bytes.length)
    }
  }

  /** What the person asked. In a conversation every request opens a chapter; an agent has one task. */
  #request(text, t) {
    if (!text || /^(<(?!pasted_content)[a-z-]+>|\[Request interrupted|This session is being continued)/.test(text)) return
    if (!this.task) this.task = head(text, 30_000)
    if (this.chapters) this.#add({ t, end: t, kind: 'you', verb: 'request', what: head(text, 600) })
  }

  #answer(d, t) {
    const m = d.message
    this.apiError = d.isApiErrorMessage ? { t, text: head(textOf(m.content), 500) } : null   // a later answer means it recovered
    if (d.isApiErrorMessage || !m.model || m.model === '<synthetic>') return
    this.model = m.model
    this.ended = m.stop_reason === 'end_turn'
    if (!m.usage) return
    // one answer is written in several lines with the same id: the last one has the final count
    const usd = costOf(m.model, m.usage)
    if (usd === null) this.unpriced.add(m.model)
    this.answers.set(m.id || d.uuid, { t, model: m.model, usd: usd ?? 0, ...tokensOf(m.usage) })
  }

  #result(b, t, at, length) {
    const s = this.byId.get(b.tool_use_id)
    if (!s || s.end) return
    s.end = t; s.rev = ++this.rev
    if (b.is_error) { const e = textOf(b.content) || 'error'; s.error = head(e, 500); s.why = cause(e, s) }
    // pictures stay on disk: only where they are is kept
    if (Array.isArray(b.content) && b.content.some((x) => x?.type === 'image' && x.source?.type === 'base64')) { s.image = true; Object.defineProperty(s, 'where', { value: [at, length] }) }
  }

  #add(s) { s.n = this.steps.length; s.rev = ++this.rev; this.steps.push(s); return s }

  /** The picture an agent saw in step n, or null. */
  image(n) {
    const s = this.steps[n]
    if (!s?.where) return null
    const buf = Buffer.alloc(s.where[1])
    let fd
    try { fd = fs.openSync(this.file, 'r'); fs.readSync(fd, buf, 0, buf.length, s.where[0]) } catch { return null } finally { if (fd !== undefined) fs.closeSync(fd) }
    let d; try { d = JSON.parse(buf.toString('utf8')) } catch { return null }
    const img = d.message.content.find((x) => x.tool_use_id === s.id)?.content.find((x) => x.type === 'image')
    return img && /^image\/(png|jpeg|webp|gif)$/.test(img.source.media_type) ? { type: img.source.media_type, data: Buffer.from(img.source.data, 'base64') } : null
  }

  totals() {
    const sum = { usd: 0, tokens: 0, out: 0, memory: 0 }
    for (const a of this.answers.values()) { sum.usd += a.usd; sum.tokens += a.prompt + a.out; sum.out += a.out; sum.memory = a.prompt }
    return { ...sum, priced: !this.unpriced.size }
  }

  failures() { return this.steps.filter((s) => s.error) }

  /** Seconds of real work: long silences between one step and the next are left out. */
  active(gap = 300) {
    let total = 0, prev = null
    for (const s of this.steps) {
      if (prev !== null && s.t > prev) total += Math.min(s.t - prev, gap)
      prev = Math.max(prev ?? 0, s.t, Math.min(s.end ?? s.t, s.t + 3600))
      if (s.end > s.t) total += Math.min(s.end - s.t, 3600)
    }
    return total
  }

  /** Seconds with at least one tool running. Tools that run side by side are not added twice. */
  busy() {
    let total = 0, until = 0
    for (const s of this.steps.filter((x) => x.tool && x.end).sort((a, b) => a.t - b.t)) {
      total += Math.max(0, s.end - Math.max(s.t, until)); until = Math.max(until, s.end)
    }
    return total
  }
}
