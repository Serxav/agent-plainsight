// Turns what an agent does into words that need no programming knowledge.
// A step keeps a verb and an object, never a finished sentence, so the window can show it in any language.

const PHRASES = {
  en: {
    look: 'Looks at the picture {}', read: 'Reads {}', write: 'Writes {}', edit: 'Changes {}', find: 'Searches for “{}”',
    list: 'Looks through the files', page: 'Opens the page {}', web: 'Searches the web: {}', ask: 'Asks another agent: {}',
    skill: 'Follows the guide {}', plan: 'Updates its to-do list', question: 'Asks you something', deliver: 'Hands in its work', gear: 'Gets a tool it needs', tool: 'Uses {}',
    test: 'Runs the tests', install: 'Installs what the project needs', save: 'Saves a version of the work',
    publish: 'Uploads the work', run: 'Runs {}', does: '{}', say: '{}', request: 'You asked: {}',
  },
  es: {
    look: 'Mira la imagen {}', read: 'Lee {}', write: 'Escribe {}', edit: 'Cambia {}', find: 'Busca «{}»',
    list: 'Mira qué archivos hay', page: 'Abre la página {}', web: 'Busca en internet: {}', ask: 'Encarga a otro agente: {}',
    skill: 'Sigue la guía {}', plan: 'Pone al día su lista de tareas', question: 'Te pregunta algo', deliver: 'Entrega su trabajo', gear: 'Prepara una herramienta que necesita', tool: 'Usa {}',
    test: 'Pasa las pruebas', install: 'Instala lo que necesita el proyecto', save: 'Guarda una versión del trabajo',
    publish: 'Sube el trabajo', run: 'Ejecuta {}', does: '{}', say: '{}', request: 'Pediste: {}',
  },
}
const CAUSES = {
  en: { permission: 'it needed a permission it did not have', hook: 'a rule of yours stopped it', missing: 'the file does not exist', stale: 'the file had changed or was not read first', tests: 'the tests found a problem', timeout: 'it took too long', network: 'the internet or a website failed', declined: 'you said no', program: 'a program failed', other: 'another reason' },
  es: { permission: 'necesitaba un permiso que no tenía', hook: 'lo paró una norma tuya', missing: 'el archivo no existe', stale: 'el archivo había cambiado o no lo había leído antes', tests: 'las pruebas encontraron un problema', timeout: 'tardó demasiado', network: 'falló internet o una página', declined: 'dijiste que no', program: 'falló un programa', other: 'otra causa' },
}

const short = (p) => String(p || '').split(/[\\/]/).filter(Boolean).slice(-2).join('/')
const line = (s, max = 140) => { const t = String(s ?? '').slice(0, 2000).trim().split('\n')[0]; return t.length > max ? t.slice(0, max - 1) + '…' : t }
const isImage = (p) => /\.(png|jpe?g|webp|gif)$/i.test(p || '')

/** One tool call -> { kind, verb, what }. kind decides icon and colour: read, look, write, run, web, agent, talk, you. */
export function describe(name, input) {
  const i = input && typeof input === 'object' ? input : {}
  const s = (kind, verb, what = '') => ({ kind, verb, what: line(what) })
  switch (name) {
    case 'Read': return isImage(i.file_path) ? s('look', 'look', short(i.file_path)) : s('read', 'read', short(i.file_path))
    case 'Write': return s('write', 'write', short(i.file_path))
    case 'Edit': case 'MultiEdit': return s('write', 'edit', short(i.file_path))
    case 'NotebookEdit': return s('write', 'edit', short(i.notebook_path))
    case 'Grep': case 'Glob': return s('read', 'find', i.pattern)
    case 'WebFetch': return s('web', 'page', i.url)
    case 'WebSearch': return s('web', 'web', i.query)
    case 'Agent': case 'Task': return s('agent', 'ask', i.description || i.subagent_type)
    case 'Skill': return s('read', 'skill', i.skill)
    case 'TodoWrite': case 'TaskCreate': case 'TaskUpdate': return s('talk', 'plan')
    case 'AskUserQuestion': return s('talk', 'question')
    case 'SubagentHandback': return s('talk', 'deliver')
    case 'ToolSearch': return s('run', 'gear')
    case 'Bash': case 'PowerShell': return command(i, s)
  }
  if (name?.startsWith('mcp__')) {
    const [, server, ...tool] = name.split('__')
    return s('run', 'tool', `${server.replace(/_/g, ' ')}: ${tool.join(' ').replace(/_/g, ' ')}`)
  }
  return s('run', 'tool', name || '?')
}

function command(i, s) {
  const c = String(i.command || '').trim().replace(/^cd\s+(?:"[^"]*"|'[^']*'|\S+)\s*&&\s*/, '')
  if (/^git push\b/.test(c)) return s('write', 'publish')
  if (/^git (add\b[\s\S]*&&\s*git )?commit\b/.test(c)) return s('write', 'save')
  if (isTest(c)) return s('run', 'test')
  if (/^(npm (i|ci|install)|pnpm (i|install|add)|yarn (install|add)|bun (install|add)|pip3? install|uv (sync|add)|brew install|cargo add)\b/.test(c)) return s('run', 'install')
  const read = c.match(/^(?:cat|head|tail|less)\s+(?:-\S+\s+)*([^\s|;&<>-][^\s|;&<>]*)\s*$/)
  if (read) return s('read', 'read', short(read[1]))
  if (/^(ls|tree|find)\b/.test(c) && !i.description) return s('read', 'list')
  // Claude writes a short description of most commands: it says it better than the command itself
  if (i.description) return s('run', 'does', i.description)
  return s('run', 'run', c)
}
const isTest = (c) => /^(npx |bunx )?(npm (run )?test|pnpm (run )?test|yarn test|bun test|node --test|pytest|python3? -m pytest|vitest|jest|cargo test|go test)\b/.test(c)

/** Groups errors, so the same stumble is recognised when it happens twice. */
export function cause(error, step = {}) {
  const e = String(error || '')
  if (/user doesn't want to proceed|user rejected|denied by the user/i.test(e)) return 'declined'
  // a program that ran and failed can print anything, so its own signs come first
  if (/^Exit code \d/.test(e)) {
    if (step.verb === 'test') return 'tests'
    if (/^Exit code 143\b|timed out/i.test(e)) return 'timeout'
    return /No such file|ENOENT/i.test(e) ? 'missing' : 'program'
  }
  if (/hook (error|blocked|denied)|blocked by .*hook/i.test(e)) return 'hook'
  if (/requires? approval|requested permissions|haven't granted|permission .*denied|was blocked/i.test(e)) return 'permission'
  if (/has not been read yet|modified since read|String to replace not found/i.test(e)) return 'stale'
  if (/does not exist|No such file|ENOENT/i.test(e)) return 'missing'
  if (/timed out|timeout/i.test(e)) return 'timeout'
  if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|status code [45]\d\d|fetch failed|maxContentLength/i.test(e)) return 'network'
  return /Traceback|Error:/.test(e) ? 'program' : 'other'
}

const pick = (table, lang) => table[lang] || table.en
export const phrase = (step, lang = 'en') => (pick(PHRASES, lang)[step.verb] || '{}').replace('{}', () => step.what || '')
export const causeText = (why, lang = 'en') => pick(CAUSES, lang)[why] || pick(CAUSES, lang).other
