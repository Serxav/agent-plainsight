// Talks to the window's own server, and keeps what it said.
const KEY = 'ps-key'
if (/^#[0-9a-f]{48}$/.test(location.hash)) { sessionStorage.setItem(KEY, location.hash.slice(1)); history.replaceState(null, '', '/#/today') }

/** The person's choices. They live in a small file on this computer, because the address changes at each start. */
export const prefs = {}
export const loadPrefs = async () => { try { Object.assign(prefs, await get('prefs')) } catch { /* the window works without them */ } }
export function setPref(k, v) { if (v === null) delete prefs[k]; else prefs[k] = v; post('prefs', { [k]: v }).catch(() => {}) }

export const data = { team: [], scope: '', rows: new Map(), rev: 0, pending: 0, total: 0, claude: false, show: null, ready: false, mode: 'mine' }
const call = async (path, init = {}) => {
  const r = await fetch(`/api/${path}${path.includes('?') ? '&' : '?'}mode=${data.mode}`, { ...init, headers: { 'x-plainsight-key': sessionStorage.getItem(KEY) || '' } })
  if (!r.ok) throw Object.assign(new Error(String(r.status)), { status: r.status })
  return r
}
export const get = async (path) => (await call(path)).json()
export const post = async (path, body) => (await call(path, { method: 'POST', body: JSON.stringify(body) })).json()
export async function image(key, n) { return URL.createObjectURL(await (await call(`image/${key}/${n}`)).blob()) }

/** Asks what changed. Answers { changed: rows, first } or null when the example was swapped meanwhile. */
export async function refresh() {
  const mode = data.mode, r = await get(`state?since=${data.rev}`)
  if (mode !== data.mode) return null
  const before = new Map(), first = !data.ready
  if (r.all) { const keep = new Set(r.rows.map((x) => x.key)); for (const k of data.rows.keys()) if (!keep.has(k)) data.rows.delete(k) }
  for (const row of r.rows) { before.set(row.key, data.rows.get(row.key)); data.rows.set(row.key, row) }
  const pendingChanged = data.pending !== r.pending, claudeChanged = data.claude !== r.claude
  Object.assign(data, { rev: r.rev, pending: r.pending, total: r.total, claude: r.claude, show: r.show, ready: true })
  return { changed: r.rows, before, first, pendingChanged, claudeChanged }
}
export function swap(mode) { Object.assign(data, { mode, team: [], scope: '', rows: new Map(), rev: 0, ready: false, pending: 0 }) }
export const inScope = (r) => !data.scope || r.project === data.scope
export const sorted = () => [...data.rows.values()].filter(inScope).sort((a, b) => b.updated - a.updated)
export const isLive = (r) => r?.state === 'working'
export const bad = (r) => r.state === 'error' || r.state === 'cut'
