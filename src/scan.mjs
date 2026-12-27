// Finds every project, session and agent that Claude Code has left on this computer. Read only, no network.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SESSION = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const AGENT = /^agent-([\w-]+)\.jsonl$/
const QUIET = 20 * 60   // seconds without news before a working agent is shown as quiet

export const claudeHome = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return null } }
const entries = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }) } catch { return [] } }
const stat = (f) => { try { return fs.statSync(f) } catch { return null } }
const alive = (pid) => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }

/** Sessions open right now: id -> { status, name, cwd }. Only <pid>.json files are read. */
export function openSessions(home = claudeHome()) {
  const open = new Map()
  for (const e of entries(path.join(home, 'sessions'))) {
    if (!/^\d+\.json$/.test(e.name)) continue
    const s = readJson(path.join(home, 'sessions', e.name))
    if (s && SESSION.test(s.sessionId) && Number.isInteger(s.pid) && s.pid > 0 && alive(s.pid)) open.set(s.sessionId, { status: s.status || null, name: s.name || null, cwd: s.cwd || null })
  }
  return open
}

function agentFiles(dir, depth = 0) {
  const found = []
  for (const e of entries(dir)) {
    const m = e.isFile() && e.name.match(AGENT)
    if (m) found.push([m[1], path.join(dir, e.name)])
    else if (e.isDirectory() && depth < 3) found.push(...agentFiles(path.join(dir, e.name), depth + 1))
  }
  return found
}

/** Every session and agent, newest first. Looks at names and dates only: it does not open the traces. */
export function scan(home = claudeHome()) {
  const base = path.join(home, 'projects'), open = openSessions(home)
  const sessions = [], agents = []
  for (const p of entries(base)) {
    if (!p.isDirectory()) continue
    const dir = path.join(base, p.name)
    for (const e of entries(dir)) {
      const id = e.name.replace(/\.jsonl$/, '')
      if (!SESSION.test(id)) continue
      if (e.isFile()) {
        const s = stat(path.join(dir, e.name))
        if (s) sessions.push({ id, project: p.name, file: path.join(dir, e.name), size: s.size, updated: s.mtimeMs / 1000, open: open.get(id) || null })
      } else if (e.isDirectory()) {
        for (const [agent, file] of agentFiles(path.join(dir, id, 'subagents'))) {
          const s = stat(file); if (!s) continue
          const m = readJson(file.replace(/\.jsonl$/, '.meta.json')) || {}
          agents.push({ id: agent, session: id, project: p.name, file, size: s.size, updated: s.mtimeMs / 1000, sessionOpen: open.has(id),
            title: m.description || null, type: m.agentType || null, model: m.model || null, call: m.toolUseId || null, depth: m.spawnDepth || 1,
            finished: typeof m.finished === 'boolean' ? m.finished : null })
        }
      }
    }
  }
  const newest = (a, b) => b.updated - a.updated
  return { sessions: sessions.sort(newest), agents: agents.sort(newest) }
}

/** The title Claude Code gave a session. It is written again and again, so the end of the file is enough. */
export function sessionTitle(file, bytes = 256 * 1024) {
  let fd, text
  try {
    fd = fs.openSync(file, 'r')
    const { size } = fs.fstatSync(fd), buf = Buffer.alloc(Math.min(size, bytes))
    fs.readSync(fd, buf, 0, buf.length, size - buf.length); text = buf.toString('utf8')
  } catch { return null } finally { if (fd !== undefined) fs.closeSync(fd) }
  let ai = null, custom = null
  for (const l of text.split('\n')) {
    if (!l.includes('-title"')) continue
    let d; try { d = JSON.parse(l) } catch { continue }
    if (d.type === 'custom-title') custom = d.customTitle
    if (d.type === 'ai-title') ai = d.aiTitle
  }
  return custom || ai
}

/**
 * How an agent is doing: working, quiet, done, error, cut (its session closed before it finished) or unknown.
 * The last message does not tell: most agents that finish well end on a tool call. Claude Code's own mark does.
 */
export function state(agent, trace, now = Date.now() / 1000) {
  if (trace.apiError) return 'error'
  if (agent.finished) return 'done'
  if (agent.sessionOpen) return agent.finished === null && trace.ended ? 'done' : now - agent.updated > QUIET ? 'quiet' : 'working'
  if (agent.finished === false) return 'cut'
  return trace.ended ? 'done' : 'unknown'   // older versions of Claude Code did not leave the mark
}
