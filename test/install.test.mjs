// The one-line installers, with a server of our own in place of the published releases.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import { once } from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..'), win = process.platform === 'win32', mac = process.platform === 'darwin'
const name = `agent-plainsight-${win ? 'windows' : mac ? 'macos' : 'linux'}-${process.arch}${win ? '.exe' : ''}`

test('one line installs, updates, refuses a damaged download and removes', { timeout: 100_000 }, async (t) => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'plainsight-install-'))), home = path.join(tmp, 'a home'); fs.mkdirSync(home)
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const files = { [name]: fs.readFileSync(path.join(root, 'engine/target/release', win ? 'agent-plainsight.exe' : 'agent-plainsight')) }
  const run = async (cmd, args, more) => { const p = spawn(cmd, args, { env: { ...process.env, HOME: home, USERPROFILE: home, SHELL: '/bin/zsh', PATH: win ? process.env.PATH : '/usr/bin:/bin:/usr/sbin:/sbin', ...more } }); let said = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { said += d }); const [code] = await once(p, 'close'); return { code, said } }
  if (mac) {
    const made = await run('bash', [path.join(root, 'app/build.sh'), path.join(tmp, 'made')], { ENGINE: path.join(root, 'engine/target/release/agent-plainsight') }); assert.equal(made.code, 0, made.said)
    await run('/usr/bin/ditto', ['-ck', '--keepParent', path.join(tmp, 'made/Agent Plainsight.app'), path.join(tmp, 'app.zip')]); files[`${name}-app.zip`] = fs.readFileSync(path.join(tmp, 'app.zip'))
  }
  files.SHA256SUMS = Object.entries(files).map(([n, b]) => `${crypto.createHash('sha256').update(b).digest('hex')}  ${n}\n`).join('')
  const s = http.createServer((q, r) => (files[q.url.slice(1)] ? r.end(files[q.url.slice(1)]) : r.writeHead(404).end())).listen(0, '127.0.0.1'); await once(s, 'listening'); t.after(() => { s.closeAllConnections(); s.close() })
  const env = { PLAINSIGHT_FROM: `http://127.0.0.1:${s.address().port}` }, install = (...a) => (win ? run('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `Get-Content -Raw '${path.join(root, 'install.ps1')}' | iex`], env) : run('sh', [path.join(root, 'install.sh'), ...a], env))
  const cmd = path.join(home, '.local/bin', win ? 'plainsight.exe' : 'plainsight'), app = path.join(home, 'Applications/Agent Plainsight.app')

  for (let i = 0; i < 2; i++) { const r = await install(); assert.equal(r.code, 0, r.said); assert.match(r.said, /Ready: Agent Plainsight \d/) }   // twice: the second is an update
  assert.match((await run(cmd, ['--version'])).said, /^\d+\.\d+\.\d+/)
  assert.equal(fs.existsSync(app), mac)
  if (!win) assert.equal(fs.readFileSync(path.join(home, '.zshrc'), 'utf8').match(/added by Agent Plainsight/g).length, 1, 'the line for the terminal is added once')

  const before = fs.readFileSync(cmd), good = files[name]; files[name] = Buffer.concat([good, Buffer.from('x')])
  const bad = await install(); assert.notEqual(bad.code, 0); assert.match(bad.said, /damaged/); assert.deepEqual(fs.readFileSync(cmd), before, 'the one that worked stays')

  if (win) return
  fs.appendFileSync(path.join(home, '.zshrc'), 'alias mine=ls\n'); const r = await install('--uninstall'); assert.equal(r.code, 0, r.said)
  assert.equal(fs.existsSync(cmd), false); assert.equal(fs.existsSync(app), false); assert.equal(fs.readFileSync(path.join(home, '.zshrc'), 'utf8').trim(), 'alias mine=ls', 'only its own line goes')
})
