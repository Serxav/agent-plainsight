// The real program from the outside: its server, the example and the door for Claude. All with invented agents.
// Build it first: cd engine && cargo build --release
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { after, before, test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..'), ENGINE = path.join(root, 'engine/target/release', process.platform === 'win32' ? 'agent-plainsight.exe' : 'agent-plainsight')
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'plainsight-test-')))
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms)), dir = (n) => { const d = path.join(tmp, n); fs.mkdirSync(d, { recursive: true }); return d }

/** Starts a window of its own, with its own history, choices and temporary folder. */
async function open(name, home) {
  const env = { ...process.env, PLAINSIGHT_HOME: dir(`${name}-door`), CLAUDE_CONFIG_DIR: home, CODEX_HOME: path.join(home, 'codex'), TMPDIR: dir(`${name}-tmp`), TEMP: dir(`${name}-tmp`), TMP: dir(`${name}-tmp`) }
  const p = spawn(ENGINE, ['--pipe'], { env, stdio: ['pipe', 'pipe', 'inherit'] }), [said] = await once(p.stdout, 'data')
  const [base, key] = JSON.parse(said).url.split('/#')
  const get = (x, headers = { 'x-plainsight-key': key }) => fetch(`${base}/api/${x}`, { headers }), post = (x, body) => fetch(`${base}/api/${x}`, { method: 'POST', headers: { 'x-plainsight-key': key }, body: JSON.stringify(body) })
  const settled = async (mode = 'mine') => { for (const end = Date.now() + 20_000; ;) { assert.ok(Date.now() < end, 'the window never had its jobs ready'); const r = await (await get(`state?mode=${mode}`)).json(); if (r.rows.length && !r.pending) return r; await pause(30) } }
  return { env, base, key, get, post, settled, async end() { p.stdin.end(); const [code] = await once(p, 'exit'); return code } }
}
let w
before(async () => { w = await open('main', dir('empty')); await w.settled('en') })
after(async () => { await w.end(); fs.rmSync(tmp, { recursive: true, force: true }) })
const history = (name, files) => { const home = dir(name), d = dir(path.join(name, 'projects/-x')); files.forEach((lines, i) => fs.writeFileSync(path.join(d, `11111111-2222-4333-8444-55555555555${i}.jsonl`), lines.map((l) => JSON.stringify(l) + '\n').join(''))); return home }

test('only this computer, with the key, gets an answer', async () => {
  assert.equal((await w.get('state', {})).status, 401)
  assert.equal((await w.get('state', { 'x-plainsight-key': 'x'.repeat(48) })).status, 401)
  const ask = (options) => new Promise((ok) => http.get(w.base, options, (r) => ok(r.statusCode)))
  assert.equal(await ask({ headers: { host: 'evil.example' } }), 403)
  assert.equal(await ask({ path: '/../Cargo.toml' }), 404)
  assert.equal((await w.get('run/..%2f..%2fetc')).status, 400)
  const page = await fetch(w.base); assert.match(page.headers.get('content-security-policy'), /default-src 'none'/)
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(w.env.PLAINSIGHT_HOME, 'window.json')).mode & 0o077, 0)
})

test('every file of the window travels inside the program', async () => {
  for (const f of fs.readdirSync(path.join(root, 'web'))) { const r = await fetch(`${w.base}/${f}`); assert.equal(r.status, 200, f); assert.equal(await r.text(), fs.readFileSync(path.join(root, 'web', f), 'utf8'), `${f}: build the engine again`) }
})

test('the example has every state, in both languages, and an agent that keeps working', async () => {
  const { rows } = await w.settled('en'), states = new Set(rows.map((r) => r.state)), es = await w.settled('es')
  for (const x of ['working', 'done', 'error']) assert.ok(states.has(x), x)
  assert.equal(es.rows.length, rows.length)
  const live = rows.find((r) => r.kind === 'agent' && r.state === 'working')
  for (let i = 0; ; i++) { if ((await (await w.get(`run/${live.key}?mode=en`)).json()).steps.length > live.steps) break; assert.ok(i < 100, 'it stopped'); await pause(100) }
})

test('one job: steps, picture, children and only what is new', async () => {
  const { rows } = await w.settled('en'), job = rows.find((r) => /basket/.test(r.title))
  const r = await (await w.get(`run/${job.key}?mode=en`)).json()
  assert.equal(r.steps.filter((x) => x.why === 'tests').length, 2)
  const img = await w.get(`image/${job.key}/${r.steps.find((x) => x.image).n}?mode=en`); assert.equal(img.headers.get('content-type'), 'image/png')
  assert.equal((await w.get(`image/${job.key}/0?mode=en`)).status, 404)
  assert.equal((await (await w.get(`run/${job.key}?mode=en&since=${r.rev}`)).json()).steps.length, 0)
  assert.equal((await (await w.get(`run/${job.session}?mode=en`)).json()).children.length, 6)
  for (const a of rows.filter((x) => x.kind === 'agent' && x.session)) { const run = await (await w.get(`run/${a.session}?mode=en`)).json(); assert.ok(run.steps.some((x) => x.id === a.call), a.title) }
})

test('an agent that says it finished with its last tests failing is pointed out', async () => {
  const { rows } = await w.settled('en'), by = (re) => rows.find((r) => re.test(r.title))
  const r = by(/before opening/); assert.equal(r.state, 'done'); assert.equal(r.red, 3); assert.match(r.said, /ready to open/)
  assert.equal(by(/basket/).red, null, 'it failed twice, but the last tests passed')
})

test('it speaks English until the person chooses another language, whatever the computer speaks', async () => {
  Object.defineProperty(globalThis, 'navigator', { value: { language: 'es-ES' }, configurable: true })
  const words = await import(new URL('../web/text.js', import.meta.url)); assert.equal(words.lang, 'en'); assert.equal(words.t('today'), 'Today')
  globalThis.document = { documentElement: {} }; words.setLang('es'); assert.equal(words.t('today'), 'Hoy')
})

test('the team, and the choices that survive a restart', async () => {
  const r = (await (await w.get('team?mode=en')).json()).find((x) => x.type === 'reviewer')
  assert.deepEqual(r.tools, ['Read', 'Grep', 'Edit', 'Bash', 'WebFetch']); assert.match(r.body, /Miga/)
  await w.post('prefs', { lang: 'es', bad: { a: 1 }, 'NO': 1 }); assert.deepEqual(await (await w.get('prefs')).json(), { lang: 'es' })
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(w.env.PLAINSIGHT_HOME, 'choices.json'))), { lang: 'es' })
})

test('money: an answer repeated in a continued conversation is paid once', async () => {
  const line = (id, model) => ({ type: 'assistant', timestamp: '2026-12-01T10:00:00Z', cwd: '/x', message: { id, model, content: [{ type: 'text', text: 'hi' }], usage: { output_tokens: 1e6 } } })
  const home = history('money', [[line('same', 'claude-opus-5-6'), line('other', 'claude-sonnet-5-6')], [line('same', 'claude-opus-5-6')]]), m = await open('money', home)
  try {
    const { rows, rev } = await m.settled(); assert.equal(rows.length, 2)
    const list = await (await m.get('spend')).json()
    assert.deepEqual(list.map((x) => [x[2], x[4]]).sort((a, b) => b[0] - a[0]), [[20, 'claude-opus-5-6'], [10, 'claude-sonnet-5-6']])
    for (const x of list) assert.ok(Math.abs(x[5] + x[6] + x[7] - x[2]) < 1e-9, 'the parts add up')
    fs.rmSync(path.join(home, 'projects/-x/11111111-2222-4333-8444-555555555551.jsonl'))
    for (let i = 0; ; i++) { const r = await (await m.get(`state?since=${rev}`)).json(); if (r.all && r.rows.length === 1) break; assert.ok(i < 60, 'the window hears that a job is gone'); await pause(100) }
  } finally { await m.end() }
})

test('a conversation started as one agent belongs to it, and without a closing answer it was cut short', async () => {
  const job = (stop) => [{ type: 'agent-setting', agentSetting: 'painter' }, { type: 'user', timestamp: '2026-12-01T10:00:00Z', cwd: '/x', message: { content: 'Paint' } },
    { type: 'assistant', timestamp: '2026-12-01T10:00:05Z', message: { id: stop, model: 'claude-opus-5-6', stop_reason: stop, content: [stop === 'end_turn' ? { type: 'text', text: 'Done' } : { type: 'tool_use', id: 't', name: 'Read', input: { file_path: '/x/a' } }] } }]
  const m = await open('alone', history('alone', [job('end_turn'), job('tool_use')]))
  try { assert.deepEqual((await m.settled()).rows.map((r) => [r.key.slice(-1), r.kind, r.type, r.state]).sort(), [['0', 'agent', 'painter', 'done'], ['1', 'agent', 'painter', 'cut']]) } finally { await m.end() }
})

test('an agent that sends another one says which', async () => {
  const id = '0b1c2d3e-0000-4000-8000-000000000001', home = dir('nested'), d = dir(`nested/projects/-x-bakery/${id}/subagents`), at = (s) => new Date(Date.UTC(2026, 11, 1, 10, 0, s)).toISOString()
  const send = (s, call) => JSON.stringify({ type: 'assistant', timestamp: at(s), cwd: '/x/bakery', message: { id: `m${call}`, model: 'claude-opus-5-6', content: [{ type: 'tool_use', id: call, name: 'Agent', input: { description: 'x' } }], usage: {} } })
  const end = (s) => JSON.stringify({ type: 'assistant', timestamp: at(s), message: { id: `e${s}`, model: 'claude-opus-5-6', content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn', usage: {} } })
  fs.writeFileSync(path.join(home, `projects/-x-bakery/${id}.jsonl`), [JSON.stringify({ type: 'user', timestamp: at(0), message: { content: 'Bake' } }), send(1, 'call_1'), end(30)].join('\n') + '\n')
  for (const [name, call, lines] of [['a1', 'call_1', [send(3, 'call_2'), end(20)]], ['a2', 'call_2', [end(10)]]]) { fs.writeFileSync(path.join(d, `agent-${name}.jsonl`), lines.join('\n') + '\n'); fs.writeFileSync(path.join(d, `agent-${name}.meta.json`), JSON.stringify({ agentType: name, toolUseId: call, finished: true })) }
  const m = await open('nested', home)
  try { const { rows } = await m.settled(), by = (x) => rows.find((r) => r.type === x); assert.deepEqual(by('a1').sent, ['call_2']); assert.equal(by('a2').call, 'call_2'); assert.equal(by('a2').sent, undefined) } finally { await m.end() }
})

test('work done by Codex is read too: steps, stumbles, cost and how it ended', async () => {
  const id = '01a2a357-c8c7-77b0-8dad-0525c25a2e9b', home = dir('codex-home'), d = dir('codex-home/codex/sessions/2026/12/01'), at = (s) => new Date(Date.UTC(2026, 11, 1, 10, 0, s)).toISOString()
  const line = (s, type, payload) => ({ timestamp: at(s), type, payload }), item = (s, x) => line(s, 'event_msg', { type: 'item_completed', started_at_ms: Date.parse(at(s - 2)), completed_at_ms: Date.parse(at(s)), item: x })
  const run = (s, command, exit_code, aggregated_output = '') => item(s, { type: 'CommandExecution', id: `c${s}`, command: ['/bin/zsh', '-lc', command], status: exit_code ? 'failed' : 'completed', exit_code, aggregated_output })
  const used = (s, total) => line(s, 'event_msg', { type: 'token_count', info: { total_token_usage: { total_tokens: total }, last_token_usage: { input_tokens: 100_000, cached_input_tokens: 50_000, cache_write_input_tokens: 10_000, output_tokens: 1000 } } })
  const lines = [line(0, 'session_meta', { source: 'exec', cwd: '/x/bakery' }), line(0, 'turn_context', { model: 'gpt-6.3-astra' }), line(0, 'event_msg', { type: 'task_started' }), item(2, { type: 'UserMessage', content: [{ type: 'text', text: 'Bake the site' }] }),
    run(5, 'rg oven', 1), item(8, { type: 'FileChange', id: 'f', status: 'completed', changes: { '/x/bakery/a.js': { type: 'add' } } }), run(12, 'npm test', 1, '1 failing'), used(13, 101_000), used(13, 101_000), item(15, { type: 'AgentMessage', content: [{ type: 'Text', text: 'All done.' }] }), line(16, 'event_msg', { type: 'task_complete' })]
  fs.writeFileSync(path.join(d, `rollout-2026-12-01T10-00-00-${id}.jsonl`), lines.map((l) => JSON.stringify(l) + '\n').join('')); fs.writeFileSync(path.join(home, 'codex/session_index.jsonl'), JSON.stringify({ id, thread_name: 'The bakery site' }))
  const m = await open('codex', home)
  try {
    const { rows: [r] } = await m.settled()
    assert.deepEqual([r.by, r.kind, r.type, r.title, r.project, r.state, r.said, r.steps, r.files, r.fails.length, r.fails[0].why, r.red], ['codex', 'agent', 'codex', 'The bakery site', 'bakery', 'done', 'All done.', 5, 1, 1, 'tests', 3])
    assert.ok(Math.abs(r.usd - 0.48) < 1e-9, 'a count written twice is paid once'); assert.equal((await (await m.get(`run/${id}`)).json()).task, 'Bake the site')
  } finally { await m.end() }
})

test('Claude lists, reads and takes the window to a moment', async () => {
  const made = path.join(w.env.TMPDIR, fs.readdirSync(w.env.TMPDIR).find((d) => fs.readdirSync(path.join(w.env.TMPDIR, d, 'agents')).includes('reviewer.md'))), home = path.join(tmp, 'copy'); fs.cpSync(made, home, { recursive: true })
  const m = await open('claude', home); await m.settled()
  const p = spawn(ENGINE, ['mcp'], { env: m.env, stdio: ['pipe', 'pipe', 'inherit'] }), wait = new Map(); let id = 0
  readline.createInterface({ input: p.stdout }).on('line', (l) => { const x = JSON.parse(l); wait.get(x.id)(x) })
  const ask = (method, params) => new Promise((ok) => { wait.set(++id, ok); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n') }), tool = async (name, args) => (await ask('tools/call', { name, arguments: args })).result
  try {
    assert.equal((await ask('initialize', { protocolVersion: '2025-06-18' })).result.serverInfo.name, 'agent-plainsight')
    assert.equal((await ask('tools/list')).result.tools.length, 4)
    assert.match((await tool('list_jobs', { only: 'with_failures' })).content[0].text, /Build the basket/)
    assert.match((await tool('list_jobs', {})).content[0].text, /its last tests failed \(step 4\)/)
    const read = (await tool('read_job', { job: 'basket' })).content[0].text
    assert.match(read, /"step": 6,/); assert.match(read, /the tests found a problem/)
    await m.get('state')   // a window is looking, so no browser opens
    assert.match((await tool('show_moment', { job: 'basket', step: 6, note: 'Aquí, ¿ves?' })).content[0].text, /step 6/)
    const { show, claude } = await (await m.get('state')).json()
    assert.equal(show.n, 5); assert.equal(show.note, 'Aquí, ¿ves?'); assert.equal(claude, true)
    assert.equal((await tool('read_job', { job: 'zzz' })).isError, true)
    assert.ok((await ask('tools/call', { name: 'constructor' })).error)
  } finally { p.kill(); await m.end() }
})

test('it leaves when the app closes, and leaves nothing behind', async () => {
  const m = await open('bye', dir('empty')); await m.settled('en'); assert.equal(await m.end(), 0)
  assert.deepEqual(fs.readdirSync(m.env.PLAINSIGHT_HOME), []); assert.deepEqual(fs.readdirSync(m.env.TMPDIR), [])
})

test('the version is the same everywhere', () => {
  const read = (f) => fs.readFileSync(path.join(root, f), 'utf8'), v = read('engine/Cargo.toml').match(/^version = "(.+)"/m)[1]
  assert.equal(JSON.parse(read('.claude-plugin/plugin.json')).version, v); assert.equal(read('bin/agent-plainsight').match(/^version=(.+)$/m)[1], v)
  assert.equal(read('bin/agent-plainsight.cmd').match(/^set "VERSION=(.+?)"/m)[1], v)
})

test('a damaged or hostile history never brings it down', async () => {
  const home = dir('broken'), d = dir('broken/projects/-x'), at = '2026-12-01T10:00:00.000Z', j = (x) => JSON.stringify(x) + '\n'
  const ask = (content, more) => j({ type: 'user', timestamp: at, message: { role: 'user', content }, ...more }), answer = (content, usage = { input_tokens: 5, output_tokens: 5 }) => j({ type: 'assistant', timestamp: at, message: { id: 'm', role: 'assistant', model: 'claude-opus-5-6', content, usage } })
  const files = ['', 'not json\n{"a":', ask('cut short') + '{"type":"assistant","mess', '[]\nnull\n3\n"x"\n{}\n', Buffer.from([0xff, 0xfe, 0, 1, 10, 0xc3, 0x28, 10]), ask('deep') + '{"type":"user","message":' + '['.repeat(100_000) + '\n',
    ask('no such day', { timestamp: 'yesterday' }) + answer([{ type: 'text', text: 'x' }]), ask(null) + answer(null) + answer('text') + answer([null, 3, { type: 'tool_use' }, { type: 'tool_use', id: 7, name: 4, input: 'x' }]),
    ask('impossible count') + answer([{ type: 'text', text: 'x' }], { input_tokens: -5, output_tokens: 1e300, cache_read_input_tokens: 'x' }), ask('whole and well') + answer([{ type: 'text', text: 'fine' }])]
  files.forEach((x, i) => fs.writeFileSync(path.join(d, `11111111-2222-4333-8444-66666666666${i}.jsonl`), x))
  const v = await open('broken', home), { rows } = await v.settled()
  try {
    assert.ok(rows.some((r) => r.task === 'whole and well'), 'the good one is still read')
    for (const r of rows) { assert.equal((await v.get(`run/${r.key}?mode=mine`)).status, 200, r.task); assert.ok(r.usd >= 0 && r.usd < 1, `${r.task}: ${r.usd}`) }
  } finally { assert.equal(await v.end(), 0) }
})
