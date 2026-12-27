// Every trace here is invented.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { costOf, family } from '../src/prices.mjs'
import { scan, sessionTitle, state } from '../src/scan.mjs'
import { Trace } from '../src/trace.mjs'
import { cause, describe, phrase } from '../src/words.mjs'

const SID = '11111111-2222-4333-8444-555555555555'
const at = (s) => new Date(1.8e12 + s * 1000).toISOString()
const says = (s, id, content, extra = {}) => ({ type: 'assistant', timestamp: at(s), cwd: '/work/bakery', message: { id, model: 'claude-opus-5-6', content, stop_reason: 'tool_use', usage: { input_tokens: 1000, output_tokens: 100 }, ...extra } })
const uses = (id, name, input) => ({ type: 'tool_use', id, name, input })
const gets = (s, id, content, is_error) => ({ type: 'user', timestamp: at(s), message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] } })
const task = { type: 'user', timestamp: at(0), cwd: '/work/bakery', message: { content: 'Añade el pan de espelta 🍞' } }
const PIXEL = 'iVBORw0KGgo='

const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'plainsight-')); t.after(() => fs.rmSync(d, { recursive: true })); return d }
const write = (f, lines) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, lines.map((l) => JSON.stringify(l) + '\n').join('')); return f }
const read = (f) => { const t = new Trace(f); t.poll(); return t }

test('a trace becomes task, steps, failures and cost', (t) => {
  const tr = read(write(path.join(tmp(t), 'a.jsonl'), [task,
    says(1, 'm1', [{ type: 'text', text: 'I will look.' }]),
    says(1, 'm1', [uses('t1', 'Read', { file_path: '/work/bakery/src/menu.js' })]),   // same answer, second line
    { type: 'api-request-blob', timestamp: at(1), message: { content: [uses('t9', 'Read', {})] } },
    gets(3, 't1', 'File does not exist.', true),
    says(4, 'm2', [{ type: 'text', text: 'Done.' }], { stop_reason: 'end_turn' })]))
  assert.equal(tr.task, 'Añade el pan de espelta 🍞')
  assert.deepEqual(tr.steps.map((s) => phrase(s)), ['I will look.', 'Reads src/menu.js', 'Done.'])
  assert.equal(tr.failures()[0].why, 'missing')
  assert.equal(tr.busy(), 2)
  assert.ok(Math.abs(tr.totals().usd - 2 * (1000 * 4 + 100 * 20) / 1e6) < 1e-12, 'one answer in two lines is paid once')
})

test('reading in tiny pieces, or while it is being written, gives the same result', (t) => {
  const f = write(path.join(tmp(t), 'a.jsonl'), [task, says(1, 'm1', [uses('t1', 'Bash', { command: 'npm test' })]), gets(9, 't1', 'Exit code 1\n2 failing', true)])
  const whole = read(f), bits = new Trace(f)
  let turns = 0; while (!bits.poll(7)) turns++
  assert.ok(turns > 10)
  assert.deepEqual(bits.steps, whole.steps)
  assert.equal(bits.task, whole.task)
  assert.equal(whole.steps[0].why, 'tests')
  const more = JSON.stringify(says(10, 'm2', [{ type: 'text', text: 'Listo, ñandú' }])) + '\n'
  const cut = Buffer.from(more).indexOf(Buffer.from('ñ')) + 1   // in the middle of a letter
  fs.appendFileSync(f, Buffer.from(more).subarray(0, cut)); bits.poll(); assert.equal(bits.steps.length, 1)
  fs.appendFileSync(f, Buffer.from(more).subarray(cut)); bits.poll(); assert.equal(bits.steps[1].what, 'Listo, ñandú')
})

test('pictures are read back from disk', (t) => {
  const f = write(path.join(tmp(t), 'a.jsonl'), [task, says(1, 'm1', [uses('t1', 'Read', { file_path: 'x/cake.png' })]),
    gets(2, 't1', [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PIXEL } }])])
  const tr = new Trace(f); while (!tr.poll(11));
  assert.equal(tr.steps[0].kind, 'look')
  assert.deepEqual(tr.image(0), { type: 'image/png', data: Buffer.from(PIXEL, 'base64') })
  assert.equal(tr.image(5), null)
})

test('damaged lines are counted and skipped', (t) => {
  const f = write(path.join(tmp(t), 'a.jsonl'), [task]); fs.appendFileSync(f, '{broken\nnull\n' + JSON.stringify(says(1, 'm', [null, { type: 'text', text: 'ok' }])) + '\n')
  const tr = read(f)
  assert.equal(tr.damaged, 1); assert.equal(tr.steps.length, 1)
})

test('prices', () => {
  assert.equal(family('us.anthropic.claude-opus-4-5-20251101-v1:0'), 'opus-4-5')
  assert.equal(family('claude-sonnet-4-20250514'), 'sonnet-4')
  assert.equal(costOf('claude-future-9', { input_tokens: 5 }), null)
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`)
  near(costOf('claude-haiku-5-5', { input_tokens: 100_000 }), 0.01)
  near(costOf('claude-haiku-5-5', { input_tokens: 1, cache_read_input_tokens: 100_000 }), 0.0050005)
  near(costOf('claude-opus-5-6', { cache_creation_input_tokens: 2e6, cache_creation: { ephemeral_1h_input_tokens: 1e6 } }), 13)
  near(costOf('claude-opus-5-6', { input_tokens: 1e6, speed: 'fast', server_tool_use: { web_search_requests: 2 } }), 8.02)
})

test('words and causes', () => {
  const es = (n, i) => phrase(describe(n, i), 'es')
  assert.equal(es('Bash', { command: 'cd "/a b" && npm test' }), 'Pasa las pruebas')
  assert.equal(es('Bash', { command: 'cat src/menu.js' }), 'Lee src/menu.js')
  assert.equal(es('Read', { file_path: 'src/$&.js' }), 'Lee src/$&.js')
  assert.equal(es('Bash', { command: 'x', description: 'Count words' }), 'Count words')
  assert.equal(es('mcp__my_shop__list_orders', {}), 'Usa my shop: list orders')
  assert.equal(es('Read', null), 'Lee ')
  assert.equal(cause("The user doesn't want to proceed with this tool use."), 'declined')
  assert.equal(cause('File has not been read yet.'), 'stale')
})

test('finds agents of any project and knows how they are doing', (t) => {
  const home = tmp(t), dir = path.join(home, 'projects/-work-bakery')
  write(path.join(dir, `${SID}.jsonl`), [task, { type: 'custom-title', customTitle: 'Spelt bread' }, { type: 'ai-title', aiTitle: 'Bread' }])
  const sub = path.join(dir, SID, 'subagents')
  const agent = (id, meta, lines) => { write(path.join(sub, `agent-${id}.jsonl`), lines); if (meta) fs.writeFileSync(path.join(sub, `agent-${id}.meta.json`), JSON.stringify(meta)) }
  const mid = [task, says(1, 'm1', [uses('t1', 'Read', {})])]
  agent('a1', { description: 'Price the bread', agentType: 'Explore', finished: true, toolUseId: 'x' }, mid)
  agent('a2', { finished: false }, mid)
  agent('a3', null, mid)
  agent('a4', { finished: true }, [...mid, { ...says(2, 'm2', [{ type: 'text', text: 'API Error' }]), isApiErrorMessage: true }])
  agent('nested/a5', null, mid)   // not a valid agent file name at this level
  fs.mkdirSync(path.join(home, 'sessions'))
  const look = () => { const s = scan(home); return { ...s, by: Object.fromEntries(s.agents.map((a) => [a.id, [state(a, read(a.file)), a]])) } }
  let r = look()
  assert.equal(r.sessions.length, 1); assert.equal(sessionTitle(r.sessions[0].file), 'Spelt bread')
  assert.equal(r.by.a1[1].title, 'Price the bread'); assert.equal(r.by.a1[1].session, SID)
  assert.deepEqual(['a1', 'a2', 'a3', 'a4'].map((k) => r.by[k][0]), ['done', 'cut', 'unknown', 'error'])
  fs.writeFileSync(path.join(home, 'sessions/1.json'), JSON.stringify({ pid: process.pid, sessionId: SID, status: 'busy' }))
  r = look()
  assert.equal(r.by.a2[0], 'working'); assert.equal(r.sessions[0].open.status, 'busy')
  assert.equal(state({ ...r.by.a2[1], updated: 0 }, read(r.by.a2[1].file)), 'quiet')
  assert.deepEqual(scan(path.join(home, 'nothing')), { sessions: [], agents: [] })
})
