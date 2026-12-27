#!/usr/bin/env node
// Opens the window:  npx agent-plainsight     (--no-open: only prints the address · --background: leaves when nobody looks)
import { openBrowser } from './browser.mjs'
import { serve } from './server.mjs'

const args = process.argv.slice(2), background = args.includes('--background')
const w = await serve({ idle: background ? 900 : 0 })
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { w.close(); process.exit(0) })
process.on('exit', w.close)
if (!background) {
  console.log(`\n  Agent Plainsight\n\n  ${w.url}\n\n  This address works only on this computer. Press Ctrl+C to close.\n`)
  if (!args.includes('--no-open')) openBrowser(w.url)
}
