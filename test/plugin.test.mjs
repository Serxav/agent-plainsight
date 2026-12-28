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
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const claude = spawnSync('claude', ['--version'], { shell: win }).status === 0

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
