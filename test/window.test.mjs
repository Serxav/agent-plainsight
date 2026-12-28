// The window's server, the example and the door for Claude, all with invented agents.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { after, before, test } from 'node:test'
import { sample } from '../src/sample.mjs'
import { serve } from '../src/server.mjs'
import { Store, definition, doubts } from '../src/store.mjs'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'plainsight-test-'))
process.env.PLAINSIGHT_HOME = tmp
let s, w
const get = (p, headers = { 'x-plainsight-key': w.key }) => fetch(`${w.base}/api/${p}`, { headers })
const post = (p, body) => fetch(`${w.base}/api/${p}`, { method: 'POST', headers: { 'x-plainsight-key': w.key }, body: JSON.stringify(body) })
const settled = async () => { for (;;) { const r = await (await get('state')).json(); if (r.rows.length && !r.pending) return r; await new Promise((ok) => setTimeout(ok, 30)) } }
before(async () => { s = sample('en'); w = await serve({ home: s.home }); await settled() })
after(() => { w.close(); s.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

test('only this computer, with the key, gets an answer', async () => {
  assert.equal((await get('state', {})).status, 401)
  assert.equal((await get('state', { 'x-plainsight-key': 'x'.repeat(48) })).status, 401)
  const other = await new Promise((ok) => http.get(w.base, { headers: { host: 'evil.example' } }, (r) => ok(r.statusCode)))
  assert.equal(other, 403)
  assert.equal((await get('run/..%2f..%2fetc')).status, 400)
  assert.equal((await fetch(`${w.base}/../package.json`)).status, 404)
  const home = await fetch(w.base); assert.match(home.headers.get('content-security-policy'), /default-src 'none'/)
  assert.equal(fs.statSync(path.join(tmp, 'window.json')).mode & 0o077, 0)
})

test('the example has every state, and an agent that keeps working', async () => {
  const { rows } = await settled(), states = new Set(rows.map((r) => r.state))
  for (const x of ['working', 'done', 'error']) assert.ok(states.has(x), x)
  const live = rows.find((r) => r.kind === 'agent' && r.state === 'working')
  await new Promise((ok) => setTimeout(ok, 6500))
  assert.ok((await (await get(`run/${live.key}`)).json()).steps.length > live.steps)
})

test('one job: steps, picture, children and only what is new', async () => {
  const { rows } = await settled(), job = rows.find((r) => /basket/.test(r.title))
  const r = await (await get(`run/${job.key}`)).json()
  assert.equal(r.steps.filter((x) => x.why === 'tests').length, 2)
  const img = await get(`image/${job.key}/${r.steps.find((x) => x.image).n}`)
  assert.equal(img.headers.get('content-type'), 'image/png')
  assert.equal((await get(`image/${job.key}/0`)).status, 404)
  assert.equal((await (await get(`run/${job.key}?since=${r.rev}`)).json()).steps.length, 0)
  assert.equal((await (await get(`run/${job.session}`)).json()).children.length, 6)
  assert.equal((await post('reveal', { key: job.key, step: 0 })).status, 404, 'a file it only read is never opened')
})

test('an agent that says it finished with its last tests failing is pointed out', async () => {
  const { rows } = await settled(), by = (re) => rows.find((r) => re.test(r.title))
  const r = by(/before opening/); assert.equal(r.state, 'done'); assert.equal(r.red, 3); assert.match(r.said, /ready to open/)
  assert.equal(by(/basket/).red, null, 'it failed twice, but the last tests passed')
  const test = { n: 0, verb: 'test', kind: 'run', end: 1, error: 'x', why: 'tests' }
  assert.equal(doubts([test]).red, 0)
  assert.equal(doubts([test, { n: 1, verb: 'run', kind: 'run', end: 2, what: 'bash ci.sh', detail: 'bash ci.sh && npm test' }]).red, null, 'they passed later, inside another command')
  const fall = (n, what, why) => ({ n, verb: 'does', what, error: 'x', why })
  assert.equal(doubts([0, 1, 2].map((n) => fall(n, 'a', 'program'))).wall, null)
  assert.deepEqual(doubts([fall(0, 'a'), fall(1, 'b'), fall(2, 'a'), fall(3, 'a'), fall(4, 'a')]).wall, { n: 4, times: 4 })
})

test('money: an answer repeated in a continued conversation is paid once', async () => {
  const home = fs.mkdtempSync(path.join(tmp, 'home-')), dir = path.join(home, 'projects/-x'); fs.mkdirSync(dir, { recursive: true })
  const line = JSON.stringify({ type: 'assistant', timestamp: '2026-12-01T10:00:00Z', cwd: '/x', message: { id: 'same', model: 'claude-opus-5-6', content: [{ type: 'text', text: 'hi' }], usage: { output_tokens: 1e6 } } }) + '\n'
  const other = line.replace('same', 'other').replace('opus-5-6', 'sonnet-5-6')
  for (const n of [1, 2]) fs.writeFileSync(path.join(dir, `11111111-2222-4333-8444-55555555555${n}.jsonl`), line + (n === 1 ? other : ''))
  const st = new Store(home); st.refresh(); while (st.pending) await new Promise(setImmediate)
  assert.equal(st.list().rows.length, 2)
  assert.deepEqual(st.spend().map((x) => [x[2], x[4]]).sort((a, b) => b[0] - a[0]), [[20, 'claude-opus-5-6'], [10, 'claude-sonnet-5-6']])
  fs.rmSync(path.join(dir, '11111111-2222-4333-8444-555555555552.jsonl')); st.refresh()
  assert.equal(st.list(st.rev - 1).all, true, 'the window hears that a job is gone')
})

test('Claude lists, reads and takes the window to a moment', async () => {
  const p = spawn(process.execPath, [path.resolve(import.meta.dirname, '../src/mcp.mjs')], { env: { ...process.env, PLAINSIGHT_HOME: tmp }, stdio: ['pipe', 'pipe', 'inherit'] })
  const wait = new Map(); let id = 0
  readline.createInterface({ input: p.stdout }).on('line', (l) => { const m = JSON.parse(l); wait.get(m.id)(m) })
  const ask = (method, params) => new Promise((ok) => { wait.set(++id, ok); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n') })
  const tool = async (name, args) => (await ask('tools/call', { name, arguments: args })).result
  try {
    assert.equal((await ask('initialize', { protocolVersion: '2025-06-18' })).result.serverInfo.name, 'agent-plainsight')
    assert.equal((await ask('tools/list')).result.tools.length, 4)
    assert.match((await tool('list_jobs', { only: 'with_failures' })).content[0].text, /Build the basket/)
    const read = (await tool('read_job', { job: 'basket' })).content[0].text
    assert.match(read, /"step": 6,/); assert.match(read, /the tests found a problem/)
    await get('state')   // a window is looking, so no browser opens
    assert.match((await tool('show_moment', { job: 'basket', step: 6, note: 'Here.' })).content[0].text, /step 6/)
    const { show, claude } = await (await get('state')).json()
    assert.equal(show.n, 5); assert.equal(show.note, 'Here.'); assert.equal(claude, true)
    assert.equal((await tool('read_job', { job: 'zzz' })).isError, true)
    assert.ok((await ask('tools/call', { name: 'constructor' })).error)
  } finally { p.kill() }
})

test('the team: agents as their author wrote them, and the choices that survive a restart', async () => {
  const team = await (await get('team')).json(), r = team.find((x) => x.type === 'reviewer')
  assert.deepEqual(r.tools, ['Read', 'Grep', 'Edit', 'Bash', 'WebFetch']); assert.match(r.body, /Miga/)
  const f = path.join(tmp, 'a.md'); fs.writeFileSync(f, '---\r\nname: "odd-one"\r\ndescription: >\r\n  Two\r\n  lines\r\ntools:\r\n  - Read\r\n  - Bash(git log:*)\r\n---\r\nBody')
  assert.deepEqual({ ...definition(f) }, { type: 'odd-one', about: 'Two lines', model: null, tools: ['Read', 'Bash(git log:*)'], guides: [], body: 'Body' })
  await post('prefs', { lang: 'es', bad: { a: 1 }, __proto__: null }); assert.deepEqual(await (await get('prefs')).json(), { lang: 'es' })
})

test('a conversation started as one agent belongs to that agent', async () => {
  const home = fs.mkdtempSync(path.join(tmp, 'home-')), dir = path.join(home, 'projects/-x'); fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, '11111111-2222-4333-8444-555555555551.jsonl'), [{ type: 'agent-setting', agentSetting: 'painter' }, { type: 'user', timestamp: '2026-12-01T10:00:00Z', cwd: '/x', message: { content: 'Paint' } }].map((x) => JSON.stringify(x)).join('\n') + '\n')
  const st = new Store(home); st.refresh(); while (st.pending) await new Promise(setImmediate)
  const [r] = st.list().rows; assert.equal(r.kind, 'agent'); assert.equal(r.type, 'painter')
})

test('an agent started by itself without a closing answer was cut short', async () => {
  const home = fs.mkdtempSync(path.join(tmp, 'home-')), dir = path.join(home, 'projects/-x'); fs.mkdirSync(dir, { recursive: true })
  const job = (n, stop) => fs.writeFileSync(path.join(dir, `11111111-2222-4333-8444-55555555556${n}.jsonl`), [{ type: 'agent-setting', agentSetting: 'painter' }, { type: 'user', timestamp: '2026-12-01T10:00:00Z', cwd: '/x', message: { content: 'Paint' } },
    { type: 'assistant', timestamp: '2026-12-01T10:00:05Z', message: { id: `m${n}`, model: 'claude-opus-5-6', stop_reason: stop, content: [stop === 'end_turn' ? { type: 'text', text: 'Done' } : { type: 'tool_use', id: `t${n}`, name: 'Read', input: { file_path: '/x/a' } }] } }].map((x) => JSON.stringify(x)).join('\n') + '\n')
  job(1, 'end_turn'); job(2, 'tool_use')
  const st = new Store(home); st.refresh(); while (st.pending) await new Promise(setImmediate)
  assert.deepEqual(Object.fromEntries(st.list().rows.map((r) => [r.key.slice(-1), r.state])), { 1: 'done', 2: 'cut' })
})

test('every agent of the example is joined to the action that sent it', async () => {
  const { rows } = await settled()
  for (const a of rows.filter((r) => r.kind === 'agent')) { const run = await (await get(`run/${a.session}`)).json(); assert.ok(run.steps.some((x) => x.id === a.call), a.title) }
})

test('the engine of the Mac app says its address and leaves when the app closes', { timeout: 10_000 }, async (t) => {
  const p = spawn(process.execPath, [new URL('../src/cli.mjs', import.meta.url).pathname, '--pipe'], { env: { ...process.env, PLAINSIGHT_HOME: path.join(tmp, 'app'), CLAUDE_CONFIG_DIR: path.join(tmp, 'none') } }); t.after(() => p.kill())
  const [said] = await once(p.stdout, 'data'); assert.match(JSON.parse(said).url, /^http:\/\/127\.0\.0\.1:\d+\/#/)
  p.stdin.end(); const [code] = await once(p, 'exit'); assert.equal(code, 0)
})
