import { spawn } from 'node:child_process'

/** Opens an address in the person's browser, on any system. */
export function openBrowser(url) {
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]] : ['xdg-open', [url]]
  const p = spawn(cmd, args, { stdio: 'ignore', detached: true })
  p.on('error', () => {})   // no browser here: the address is still printed
  p.unref()
}
