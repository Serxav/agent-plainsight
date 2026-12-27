// The window's own small server. Only this computer reaches it (127.0.0.1), and only with the key made at each start.
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sample } from './sample.mjs'
import { Store } from './store.mjs'

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '../web')
export const VERSION = JSON.parse(fs.readFileSync(path.join(here, '../package.json'), 'utf8')).version
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }
const KEY = /^[0-9a-f-]{36}(\.[\w-]{1,80})?$/
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

/** Where a running window writes its address, readable only by its owner, so Claude can find it. */
export const doorFile = () => path.join(process.env.PLAINSIGHT_HOME || path.join(os.homedir(), '.agent-plainsight'), 'window.json')
const prefsFile = () => path.join(path.dirname(doorFile()), 'choices.json')
const prefs = () => { try { const p = JSON.parse(fs.readFileSync(prefsFile(), 'utf8')); return p && typeof p === 'object' && !Array.isArray(p) ? p : {} } catch { return {} } }

export async function serve({ home, port = 0, idle = 0, door = true } = {}) {
  const key = crypto.randomBytes(24).toString('hex'), keyBytes = Buffer.from(key)
  const mine = new Store(home).start(), samples = new Map()
  let host = '', show = null, seen = 0, connected = 0
  const stores = (mode) => {
    if (mode !== 'en' && mode !== 'es') return mine
    if (!samples.has(mode)) { const s = sample(mode); samples.set(mode, { ...s, store: new Store(s.home).start(1000) }) }
    return samples.get(mode).store
  }

  const files = Object.fromEntries(fs.readdirSync(web).filter((f) => TYPES[path.extname(f)]).map((f) => [f === 'index.html' ? '/' : `/${f}`, path.join(web, f)]))
  files['/words.js'] = path.join(here, 'words.mjs')

  const send = (res, code, body, type = 'application/json; charset=utf-8') => {
    res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin', 'content-security-policy': CSP })
    res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body))
  }
  const allowed = (req) => { const k = Buffer.from(String(req.headers['x-plainsight-key'] || '')); return k.length === keyBytes.length && crypto.timingSafeEqual(k, keyBytes) }
  const bodyOf = async (req) => { let s = ''; for await (const c of req) { s += c; if (s.length > 20_000) throw new Error('too long') } return JSON.parse(s || '{}') }

  async function api(req, res, url) {
    const [, , what, id, extra] = url.pathname.split('/'), store = stores(url.searchParams.get('mode')), since = Number(url.searchParams.get('since')) || 0
    if (id !== undefined && !KEY.test(id)) return send(res, 400, { error: 'bad id' })
    if (req.headers['x-plainsight-from'] === 'claude') connected = Date.now()

    if (req.method === 'POST') {
      const b = await bodyOf(req)
      if (what === 'prefs') {
        // the address changes at each start, so a browser would forget: the choices of the window live in a small file
        const now = prefs()
        for (const [k, v] of Object.entries(b)) if (/^[a-z-]{1,24}$/.test(k)) { if (v === null) delete now[k]; else if (['string', 'number', 'boolean'].includes(typeof v)) now[k] = typeof v === 'string' ? v.slice(0, 200) : v }
        fs.mkdirSync(path.dirname(prefsFile()), { recursive: true, mode: 0o700 }); fs.writeFileSync(prefsFile(), JSON.stringify(now), { mode: 0o600 })
        return send(res, 200, now)
      }
      if (what === 'show') {
        const row = b.key ? store.row(b.key) : store.find(b.find)
        if (!row) return send(res, 404, { error: 'not found' })
        const n = Number.isInteger(b.step) && b.step >= 0 && b.step < row.steps ? b.step : b.failure ? row.fails.at(-1)?.n ?? null : null
        show = { id: (show?.id || 0) + 1, key: row.key, n, note: String(b.note || '').slice(0, 600), at: Date.now() }
        return send(res, 200, { key: row.key, title: row.title, step: n, watching: Date.now() - seen < 6000 })
      }
      if (what === 'reveal') {
        // only a file that this very agent wrote, never a path the page makes up
        const t = store === mine && KEY.test(b.key) && await store.trace(b.key), file = t && t.steps[b.step]?.kind === 'write' && t.steps[b.step].target
        if (!file || !path.isAbsolute(file) || !fs.existsSync(file)) return send(res, 404, { error: 'not found' })
        const [cmd, args] = process.platform === 'darwin' ? ['open', ['-R', file]] : process.platform === 'win32' ? ['explorer.exe', [`/select,${file}`]] : ['xdg-open', [path.dirname(file)]]
        execFile(cmd, args, () => {})
        return send(res, 200, {})
      }
      return send(res, 404, { error: 'not found' })
    }
    if (req.method !== 'GET') return send(res, 405, { error: 'method' })

    if (what === 'state') {
      if (req.headers['x-plainsight-from'] !== 'claude') seen = Date.now()
      return send(res, 200, { ...store.list(since), show: show && Date.now() - show.at < 120_000 ? show : null, claude: connected > 0, now: Date.now() / 1000 })
    }
    if (what === 'team') return send(res, 200, store.team())
    if (what === 'prefs') return send(res, 200, prefs())
    if (what === 'spend') return send(res, 200, store.spend())
    if (what === 'find') { const r = store.find(url.searchParams.get('q')); return r ? send(res, 200, { key: r.key }) : send(res, 404, { error: 'not found' }) }
    if (what === 'about') return send(res, 200, { version: VERSION, root: path.join(here, '..') })
    if (what === 'run' && id) {
      const t = await store.trace(id), row = store.row(id)
      if (!t) return send(res, 404, { error: 'not found' })
      const list = store.list(), one = list.rows.find((r) => r.key === id) || null
      return send(res, 200, { rev: t.rev, row: one, task: t.task, state: row?.state, steps: t.steps.filter((s) => s.rev > since), children: list.rows.filter((r) => r.session === id && r.key !== id).map((r) => r.key) })
    }
    if (what === 'image' && id) {
      const img = (await store.trace(id))?.image(Number(extra))
      return img ? send(res, 200, img.data, img.type) : send(res, 404, { error: 'not found' })
    }
    return send(res, 404, { error: 'not found' })
  }

  const server = http.createServer(async (req, res) => {
    try {
      // another website could point its own name at 127.0.0.1: only our exact address is served
      if (req.headers.host !== host) return send(res, 403, { error: 'host' })
      const url = new URL(req.url, `http://${host}`)
      if (url.pathname.startsWith('/api/')) return allowed(req) ? await api(req, res, url) : send(res, 401, { error: 'key' })
      const f = req.method === 'GET' && files[url.pathname]
      return f ? send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)] || TYPES['.js']) : send(res, 404, 'not found', 'text/plain')
    } catch (e) { if (!res.headersSent) send(res, 500, { error: 'failed' }); else res.end(); if (process.env.PLAINSIGHT_DEBUG) console.error(e) }
  })
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok) })
  host = `127.0.0.1:${server.address().port}`
  const url = `http://${host}/#${key}`

  if (door) {
    const f = doorFile()
    fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 })
    fs.writeFileSync(`${f}.${process.pid}`, JSON.stringify({ base: `http://${host}`, key, pid: process.pid, version: VERSION }), { mode: 0o600 }); fs.renameSync(`${f}.${process.pid}`, f)
  }
  let closed = false
  const close = () => {
    if (closed) return
    closed = true; mine.stop(); clearInterval(watch)
    for (const s of samples.values()) { s.store.stop(); s.close() }
    if (door) try { if (JSON.parse(fs.readFileSync(doorFile(), 'utf8')).pid === process.pid) fs.unlinkSync(doorFile()) } catch { /* already gone */ }
    server.close(); server.closeAllConnections()
  }
  // opened by Claude in the background: it leaves by itself when nobody looks any more
  const born = Date.now()
  const watch = idle ? setInterval(() => { if (Date.now() - Math.max(seen, connected, born) > idle * 1000) { close(); process.exit(0) } }, 5000) : null
  return { url, key, base: `http://${host}`, close }
}
