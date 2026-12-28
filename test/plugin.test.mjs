// The plugin as people get it: its launcher, the first download, and Claude Code starting it.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { once } from 'node:events'
import { after, test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..'), win = process.platform === 'win32', tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'plainsight-plugin-')))
after(async () => {   // Windows lets go of files a moment after a program ends
  for (let i = 0; ; i++) try { return fs.rmSync(tmp, { recursive: true, force: true }) } catch (e) { if (i === 40) throw e; await new Promise((ok) => setTimeout(ok, 250)) }
})
const claude = spawnSync('claude', ['--version'], { shell: win }).status === 0

const codex = spawnSync('codex', ['--version'], { shell: win }).status === 0

test('every file says the same version', () => {
  const read = (f) => fs.readFileSync(path.join(root, f), 'utf8'), { version } = JSON.parse(read('.claude-plugin/plugin.json'))
  assert.equal(JSON.parse(read('.codex-plugin/plugin.json')).version, version)
  assert.equal(/^version = "(.+)"/m.exec(read('engine/Cargo.toml'))[1], version)
  assert.equal(/^version=(.+)$/m.exec(read('bin/agent-plainsight'))[1], version)
  assert.equal(/VERSION=([\d.]+)"/.exec(read('bin/agent-plainsight.cmd'))[1], version)
})

test('the launcher starts the engine built here', () => {
  const r = win ? spawnSync('cmd', ['/c', path.join(root, 'bin/agent-plainsight.cmd'), '--version'], { encoding: 'utf8' }) : spawnSync(path.join(root, 'bin/agent-plainsight'), ['--version'], { encoding: 'utf8' })
  assert.equal(r.stdout.trim(), JSON.parse(fs.readFileSync(path.join(root, '.claude-plugin/plugin.json'), 'utf8')).version)
})

test('on Windows, only an engine with the published fingerprint is kept', { skip: !win }, async (t) => {
  const exe = fs.readFileSync(path.join(root, 'engine/target/release/agent-plainsight.exe')), name = 'agent-plainsight-windows-x64.exe'; let sum = '0'.repeat(64)
  const s = http.createServer((q, r) => (q.url === `/${name}` ? r.end(exe) : q.url === '/SHA256SUMS' ? r.end(`${sum}  ${name}\n`) : r.writeHead(404).end())).listen(0, '127.0.0.1'); await once(s, 'listening'); t.after(() => s.close())
  const get = async (to, base = `http://127.0.0.1:${s.address().port}`) => { const p = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'bin/get-engine.ps1'), '-Version', '0', '-To', to, '-From', base]); let said = ''; p.stderr.on('data', (d) => { said += d }); const [code] = await once(p, 'close'); return code ? said : 'kept' }
  const to = path.join(tmp, 'a b', 'engine.exe')
  assert.match(await get(to), /damaged/); assert.deepEqual(fs.readdirSync(path.dirname(to)), [], 'a damaged download leaves nothing')
  assert.match(await get(to, `http://127.0.0.1:${s.address().port}/none`), /404/)
  sum = crypto.createHash('sha256').update(exe).digest('hex')
  assert.equal(await get(to), 'kept'); assert.deepEqual(fs.readdirSync(path.dirname(to)), ['engine.exe'])
  assert.equal(spawnSync(to, ['--version']).status, 0)
})

test('Claude Code starts the plugin', { skip: !claude && 'Claude Code is not installed', timeout: 60_000 }, () => {
  // without an account it stops right after starting the plugins, which is all this needs: nothing is asked to a model
  const env = { ...process.env, HOME: tmp, USERPROFILE: tmp, CLAUDE_CONFIG_DIR: path.join(tmp, 'claude'), PLAINSIGHT_HOME: path.join(tmp, 'door') }
  for (const k of Object.keys(env)) if (/^(ANTHROPIC_|CLAUDE_CODE|CLAUDECODE)/.test(k)) delete env[k]
  const r = spawnSync('claude', ['-p', 'hello', '--plugin-dir', win ? `"${root}"` : root, '--output-format', 'stream-json', '--verbose'], { env, cwd: tmp, shell: win, encoding: 'utf8', input: '', timeout: 50_000 })
  const start = r.stdout.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)).find((m) => m.type === 'system' && m.subtype === 'init')
  assert.ok(start, r.stdout.slice(0, 500) + r.stderr.slice(0, 500))
  assert.equal(start.mcp_servers.find((s) => /plainsight/.test(s.name))?.status, 'connected')
})

test('Codex installs the plugin and starts it', { skip: !codex && 'Codex is not installed', timeout: 90_000 }, async (t) => {
  // a copy with only what people download, and a Codex of its own: no account, and nothing is asked to a model
  const home = path.join(tmp, 'codex'), copy = path.join(tmp, 'copy'), env = { ...process.env, CODEX_HOME: home, PLAINSIGHT_HOME: path.join(tmp, 'codex-door') }, q = (x) => (win ? `"${x}"` : x); fs.mkdirSync(home)
  for (const d of ['.claude-plugin', '.codex-plugin', 'bin', 'skills']) fs.cpSync(path.join(root, d), path.join(copy, d), { recursive: true })
  const exe = win ? 'agent-plainsight.exe' : 'agent-plainsight', built = path.join(copy, 'engine/target/release'); fs.mkdirSync(built, { recursive: true }); fs.copyFileSync(path.join(root, 'engine/target/release', exe), path.join(built, exe))
  for (const a of [['marketplace', 'add', q(copy)], ['add', 'agent-plainsight@plainsight']]) { const r = spawnSync('codex', ['plugin', ...a], { env, shell: win, encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout + r.stderr) }
  const p = spawn('codex', ['app-server'], { env, shell: win, stdio: ['pipe', 'pipe', 'ignore'] }), wait = new Map(); t.after(async () => { const gone = once(p, 'close'); p.stdin.end(); await gone })
  let rest = ''; p.stdout.on('data', (d) => { const l = (rest + d).split('\n'); rest = l.pop(); for (const x of l) if (x.startsWith('{')) { const m = JSON.parse(x); wait.get(m.id)?.(m) } })
  const ask = (id, method, params) => new Promise((ok) => { wait.set(id, ok); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n') })
  await ask(1, 'initialize', { clientInfo: { name: 'test', version: '1' } }); p.stdin.write('{"jsonrpc":"2.0","method":"initialized"}\n')
  const { result } = await ask(2, 'mcpServerStatus/list', {})
  assert.deepEqual(Object.keys(result.data.find((s) => s.name === 'plainsight')?.tools || {}).sort(), ['list_jobs', 'open_window', 'read_job', 'show_moment'])
})
