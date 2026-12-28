// Invented agents, so anyone can try the window before having any of their own. A made-up bakery opens its online shop.
// It writes traces in the same shape Claude Code does, in a temporary folder, and one agent keeps working while you watch.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

const CWD = '/home/ana/miga-bakery'
const uuid = (n) => `5a3b1e00-0000-4000-8000-${String(n).padStart(12, '0')}`

/** A small drawing of the invented shop, so there is a picture to look at. */
function picture(broken) {
  const W = 640, H = 400, px = Buffer.alloc(W * H * 3)
  const box = (x, y, w, h, c) => { for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) for (let i = Math.max(0, x); i < Math.min(W, x + w); i++) px.set(c, (j * W + i) * 3) }
  const loaf = (cx, cy, rx, ry, c) => { for (let j = -ry; j <= ry; j++) for (let i = -rx; i <= rx; i++) if ((i / rx) ** 2 + (j / ry) ** 2 <= 1) box(cx + i, cy + j, 1, 1, c) }
  box(0, 0, W, H, [250, 246, 238]); box(0, 0, W, 46, [92, 52, 31]); box(24, 16, 90, 14, [250, 246, 238])
  for (let k = 0; k < 3; k++) box(440 + k * 62, 19, 44, 8, [214, 178, 138])
  box(24, 72, 270, 22, [60, 38, 26]); box(24, 104, 210, 10, [160, 135, 115]); box(24, 132, 110, 32, [196, 92, 40])
  loaf(470, 122, 112, 50, [205, 140, 74]); for (let k = -2; k < 3; k++) box(466 + k * 36, 92, 7, 58, [236, 192, 136])
  for (let k = 0; k < 3; k++) {
    const x = 24 + k * (broken ? 232 : 203)
    box(x, 206, 186, 168, [255, 255, 255]); loaf(x + 93, 262, 56, 32, [[222, 168, 98], [176, 108, 58], [232, 190, 120]][k]); box(x + 16, 320, 100, 10, [60, 38, 26]); box(x + 16, 342, 50, 10, [196, 92, 40])
  }
  const raw = Buffer.alloc((W * 3 + 1) * H)
  for (let j = 0; j < H; j++) px.copy(raw, j * (W * 3 + 1) + 1, j * W * 3, (j + 1) * W * 3)
  const part = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([len, b, crc]) }
  const head = Buffer.alloc(13); head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', zlib.deflateSync(raw)), part('IEND', Buffer.alloc(0))]).toString('base64')
}

/** Writes one trace. Steps: ['say', text] | ['ask', text] | [tool, input, seconds, result?, isError?] */
/** The number that joins an agent with the action that sent it. */
const callOf = (session, title) => `call_${crypto.createHash('sha1').update(session + title).digest('hex').slice(0, 12)}`
class Writer {
  constructor(file, start, model) { this.file = file; this.t = start; this.model = model; this.lines = []; this.n = 0; this.memory = 9000 }
  line(d) { this.lines.push(JSON.stringify({ timestamp: new Date(this.t * 1000).toISOString(), cwd: CWD, ...d })) }
  answer(content, stop = 'tool_use', out = 420) {
    this.memory += 1400; this.n++
    this.line({ type: 'assistant', message: { id: `msg_${path.basename(this.file)}_${this.n}`, model: this.model, content: [content], stop_reason: stop,
      usage: { input_tokens: 40, cache_read_input_tokens: this.memory, cache_creation_input_tokens: 1400, output_tokens: out } } })
  }
  ask(text) { this.line({ type: 'user', message: { content: text } }); this.t += 3 }
  begin(tool, input) { this.id = tool === 'Agent' ? callOf(path.basename(this.file, '.jsonl'), input.description) : `toolu_${path.basename(this.file)}_${this.n}`; this.answer({ type: 'tool_use', id: this.id, name: tool, input }) }
  result(content = 'ok', error = false) { this.line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: this.id, content, is_error: error }] } }) }
  step([tool, a, secs = 4, result, error]) {
    if (tool === 'say') { this.answer({ type: 'text', text: a }, 'end_turn', 600); this.t += 5; return }
    if (tool === 'ask') return this.ask(a)
    if (tool === 'fail') { this.line({ type: 'assistant', isApiErrorMessage: true, message: { model: '<synthetic>', content: [{ type: 'text', text: a }] } }); return }
    if (tool === 'wait') { this.t += a; return }
    this.begin(tool, a); this.t += secs; this.result(result, error); this.t += 2
  }
  flush() { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.appendFileSync(this.file, this.lines.join('\n') + '\n'); this.lines = []; fs.utimesSync(this.file, this.t, Math.min(this.t, Date.now() / 1000)) }
}

const STORY = {
  en: {
    shop: 'Open the online shop', shopAsk: 'Let people order bread from our website. Make it easy on a phone.', shopAsk2: 'The checkout looks odd on my phone, can you look at it?', shopEnd: 'The shop is almost ready. The checkout is still being tested on a phone.',
    news: 'Christmas newsletter', newsAsk: 'Write the Christmas newsletter with our three star products.', newsEnd: 'The newsletter is ready in news/christmas.md.',
    hours: 'New opening hours', hoursAsk: 'We now close on Mondays. Change it everywhere.', hoursEnd: 'Opening hours changed in four places.',
    allergens: 'Allergen list', allergensAsk: 'Add the allergens of every bread to its page.', allergensEnd: 'Every bread now shows its allergens.',
    explore: ['Understand the website', 'Find out how the website is built and where the bread pages come from. Do not change anything.', 'The website has 14 pages. Breads live in **data/breads.json**, so the shop can use the same list.'],
    prices: ['Compare delivery prices', 'Find what three delivery companies charge for 2 kg inside the city.', 'Best option: **CityBike**, €4.20 per order. One company does not publish its prices.'],
    pages: ['Build the basket and checkout', 'Build the basket and the checkout, using the bread list the website already has.', 'Basket and checkout work. 18 tests pass.'],
    phone: ['Test the shop on a phone', 'Open the shop as on a phone, place a pretend order, and fix what looks wrong.'],
    photos: ['Prepare the bread photos', 'Make the photos lighter without losing quality.'],
    review: ['Check the shop before opening', 'Go through the whole shop and say if it can open.', 'Everything checked. The shop is ready to open.'],
    copy: ['Write the bread descriptions', 'Write two warm sentences for each bread.', 'Twelve descriptions written.'], check: ['Check spelling and links', 'Look for spelling mistakes and broken links.', 'Two mistakes fixed. All links work.'],
    d: { tests: 'Run the shop tests', build: 'Build the website', serve: 'Open the shop in a test browser', order: 'Place a pretend order', shrink: 'Make 12 photos lighter', links: 'Check every link' }, team: { finder: ['researcher', 'Looks things up on the internet and compares them.', 'WebSearch, WebFetch, Read, Write'], builder: ['shop-builder', 'Builds the pages of the shop and checks that they work.', null], phone: ['phone-tester', 'Uses the shop as a customer would, on a phone.', 'Read, Edit, Bash'], photos: ['photo-editor', 'Prepares the photos of the bread.', 'Read, Bash, Glob'], writer: ['writer', 'Writes the texts of the bakery, warm and short.', 'Read, Write, Edit'], check: ['reviewer', 'Checks spelling, links and allergens before anything is published.', 'Read, Grep, Edit, Bash, WebFetch'], book: ['bookkeeper', 'Adds up the orders of the month.', 'Read, Write'] }, notes: 'You work for Miga, a small neighbourhood bakery.\n\n- Use simple words.\n- Never change prices without asking.\n- Say what you checked and what you did not.', api: 'API Error: 529 The service is overloaded. Try again later.',
  },
  es: {
    shop: 'Abrir la tienda por internet', shopAsk: 'Quiero que se pueda pedir pan desde nuestra web. Que sea fácil desde el móvil.', shopAsk2: 'El pago se ve raro en mi móvil, ¿puedes mirarlo?', shopEnd: 'La tienda está casi lista. Falta terminar de probar el pago en un móvil.',
    news: 'Boletín de Navidad', newsAsk: 'Escribe el boletín de Navidad con nuestros tres productos estrella.', newsEnd: 'El boletín está listo en news/christmas.md.',
    hours: 'Nuevo horario', hoursAsk: 'Ahora cerramos los lunes. Cámbialo en todas partes.', hoursEnd: 'Horario cambiado en cuatro sitios.',
    allergens: 'Lista de alérgenos', allergensAsk: 'Añade los alérgenos de cada pan a su página.', allergensEnd: 'Cada pan muestra ya sus alérgenos.',
    explore: ['Entender cómo está hecha la web', 'Averigua cómo está hecha la web y de dónde salen las páginas de los panes. No cambies nada.', 'La web tiene 14 páginas. Los panes están en **data/breads.json**, así que la tienda puede usar la misma lista.'],
    prices: ['Comparar precios de reparto', 'Busca cuánto cobran tres empresas de reparto por 2 kg dentro de la ciudad.', 'La mejor opción: **CityBike**, 4,20 € por pedido. Una empresa no publica sus precios.'],
    pages: ['Crear la cesta y el pago', 'Crea la cesta y el pago usando la lista de panes que ya tiene la web.', 'La cesta y el pago funcionan. Pasan 18 pruebas.'],
    phone: ['Probar la tienda en un móvil', 'Abre la tienda como en un móvil, haz un pedido de mentira y arregla lo que se vea mal.'],
    photos: ['Preparar las fotos de los panes', 'Haz que las fotos pesen menos sin perder calidad.'],
    review: ['Revisar la tienda antes de abrir', 'Recorre toda la tienda y di si se puede abrir.', 'Todo revisado. La tienda está lista para abrir.'],
    copy: ['Escribir las descripciones', 'Escribe dos frases cálidas para cada pan.', 'Doce descripciones escritas.'], check: ['Revisar ortografía y enlaces', 'Busca faltas de ortografía y enlaces rotos.', 'Dos faltas corregidas. Todos los enlaces funcionan.'],
    d: { tests: 'Pasar las pruebas de la tienda', build: 'Montar la web', serve: 'Abrir la tienda en un navegador de prueba', order: 'Hacer un pedido de mentira', shrink: 'Aligerar 12 fotos', links: 'Comprobar todos los enlaces' }, team: { finder: ['investigadora', 'Busca cosas en internet y las compara.', 'WebSearch, WebFetch, Read, Write'], builder: ['constructor-de-la-tienda', 'Construye las páginas de la tienda y comprueba que funcionan.', null], phone: ['probador-de-móvil', 'Usa la tienda como un cliente, desde un móvil.', 'Read, Edit, Bash'], photos: ['editor-de-fotos', 'Prepara las fotos de los panes.', 'Read, Bash, Glob'], writer: ['escritora', 'Escribe los textos de la panadería, cálidos y cortos.', 'Read, Write, Edit'], check: ['revisor', 'Revisa ortografía, enlaces y alérgenos antes de publicar nada.', 'Read, Grep, Edit, Bash, WebFetch'], book: ['contable', 'Suma los pedidos del mes.', 'Read, Write'] }, notes: 'Trabajas para Miga, una pequeña panadería de barrio.\n\n- Usa palabras sencillas.\n- Nunca cambies precios sin preguntar.\n- Di qué comprobaste y qué no.', api: 'API Error: 529 El servicio está saturado. Prueba más tarde.',
  },
}

export function sample(lang = 'en') {
  const S = STORY[lang] || STORY.en, home = fs.mkdtempSync(path.join(os.tmpdir(), 'plainsight-sample-')), dir = path.join(home, 'projects/-home-ana-miga-bakery')
  const now = Date.now() / 1000, OPUS = 'claude-opus-5-6', SONNET = 'claude-sonnet-5-6', HAIKU = 'claude-haiku-5-5'
  const f = (p) => ({ file_path: `${CWD}/${p}` }), read = (p, s = 2) => ['Read', f(p), s], write = (p, s = 6) => ['Write', f(p), s], edit = (p, s = 4) => ['Edit', f(p), s]
  const run = (command, description, s, result, bad) => ['Bash', { command, description }, s, result, bad]
  const look = (p, broken) => ['Read', f(p), 3, [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: picture(broken) } }]]
  const session = (n, title, start, steps) => {
    const w = new Writer(path.join(dir, `${uuid(n)}.jsonl`), start, OPUS)
    for (const s of steps) w.step(s)
    w.lines.push(JSON.stringify({ type: 'ai-title', aiTitle: title, sessionId: uuid(n) })); w.flush(); return w
  }
  const agent = (n, [title, task, end], type, model, start, steps, finished = true) => {
    const id = `a${crypto.createHash('sha1').update(`${n}${title}`).digest('hex').slice(0, 15)}`, file = path.join(dir, uuid(n), 'subagents', `agent-${id}.jsonl`)
    const w = new Writer(file, start, model); w.ask(task)
    for (const s of steps) w.step(s)
    if (end) w.step(['say', end])
    w.flush()
    fs.writeFileSync(file.replace('.jsonl', '.meta.json'), JSON.stringify({ agentType: type, description: title, toolUseId: callOf(uuid(n), title), spawnDepth: 1, finished }))
    return w
  }
  const send = ([description], s = 2) => ['Agent', { description }, s], day = 86400

  session(4, S.allergens, now - 9 * day, [['ask', S.allergensAsk], read('data/breads.json'), send(S.check, 160), ...Array.from({ length: 9 }, (_, i) => edit(`pages/bread-${i + 1}.html`)), run('npm test', S.d.tests, 21), ['say', S.allergensEnd]])
  agent(4, S.check, S.team.check[0], HAIKU, now - 9 * day + 20, [read('pages/index.html'), ['Grep', { pattern: 'href=' }, 2], run('node check-links.js', S.d.links, 34), edit('pages/about.html')])
  session(3, S.hours, now - 5 * day, [['ask', S.hoursAsk], ['Grep', { pattern: 'Monday' }, 2], edit('pages/index.html'), edit('pages/contact.html'), edit('data/shop.json', 3), ['Edit', f('pages/footer.html'), 1, 'String to replace not found in file.', true], read('pages/footer.html'), edit('pages/footer.html'), run('git commit -am "Close on Mondays"', '', 2), ['say', S.hoursEnd]])
  session(2, S.news, now - 2 * day, [['ask', S.newsAsk], read('data/breads.json'), send(S.copy, 90), send(S.check, 80), write('news/christmas.md', 14), ['say', S.newsEnd]])
  agent(2, S.copy, S.team.writer[0], SONNET, now - 2 * day + 15, [read('data/breads.json'), read('news/autumn.md'), write('news/descriptions.md', 30), edit('news/descriptions.md')])
  agent(2, S.check, S.team.check[0], HAIKU, now - 2 * day + 110, [read('news/christmas.md'), ['WebFetch', { url: 'https://miga-bakery.example/shop' }, 3, 'Request failed with status code 404', true], run('node check-links.js', S.d.links, 22), edit('news/christmas.md')])

  const s0 = now - 47 * 60
  session(1, S.shop, s0, [['ask', S.shopAsk], read('README.md'), send(S.explore, 130), send(S.prices, 210), send(S.pages, 900), send(S.photos, 60), send(S.review, 80), ['wait', 320], ['ask', S.shopAsk2], send(S.phone), ['say', S.shopEnd]])
  agent(1, S.explore, 'Explore', HAIKU, s0 + 12, [['Glob', { pattern: 'pages/**/*.html' }, 1], read('package.json'), read('data/breads.json'), read('pages/index.html'), read('pages/bread.html'), ['Grep', { pattern: 'price' }, 2], read('build.js'), look('photos/home.png'), run('npm run build', S.d.build, 18)])
  agent(1, S.prices, S.team.finder[0], SONNET, s0 + 150, [['WebSearch', { query: 'bike delivery prices 2 kg city' }, 5], ['WebFetch', { url: 'https://citybike.example/prices' }, 6], ['WebFetch', { url: 'https://fastvan.example/rates' }, 4, 'Request failed with status code 403', true], ['WebSearch', { query: 'FastVan delivery rates small shop' }, 5], ['WebFetch', { url: 'https://parcelo.example/city' }, 7], ['WebFetch', { url: 'https://help.fastvan.example/faq' }, 5], write('notes/delivery.md', 8)])
  agent(1, S.pages, S.team.builder[0], OPUS, s0 + 380, [read('data/breads.json'), read('pages/bread.html'), write('shop/basket.js', 22), write('shop/checkout.js', 34), write('shop/checkout.test.js', 18), run('npm test', S.d.tests, 25, 'Exit code 1\n2 failing\n  1) adds the delivery price\n  2) refuses an empty basket', true),
    read('shop/basket.js'), edit('shop/basket.js', 9), run('npm test', S.d.tests, 26, 'Exit code 1\n1 failing\n  1) refuses an empty basket', true), edit('shop/checkout.js', 11), run('npm test', S.d.tests, 24), run('npm run build', S.d.build, 19), look('photos/shop.png'), edit('shop/style.css', 7), look('photos/shop-2.png'), run('git commit -am "Basket and checkout"', '', 2)])
  agent(1, S.photos, S.team.photos[0], HAIKU, s0 + 1500, [['Glob', { pattern: 'photos/*.jpg' }, 1], ['Read', f('photos/rye.jpg'), 1, 'File does not exist.', true], run('ls photos', '', 1), run('node shrink.js photos', S.d.shrink, 40), ['fail', S.api]])
  agent(1, S.review, S.team.check[0], HAIKU, s0 + 1620, [read('shop/basket.js'), read('shop/checkout.js'), run('node check-links.js', S.d.links, 19), run('npm test', S.d.tests, 24, 'Exit code 1\n1 failing\n  1) shows the allergens before paying', true), edit('shop/checkout.js', 8)])
  const live = agent(1, S.phone, S.team.phone[0], OPUS, now - 150, [read('shop/checkout.js'), run('npm run dev', S.d.serve, 14), look('photos/phone-1.png', true), read('shop/style.css'), edit('shop/style.css', 9), run('node order.js', S.d.order, 21, 'Exit code 1\nError: the pay button is outside the screen', true), edit('shop/checkout.js', 8), look('photos/phone-2.png', true), edit('shop/style.css', 6)], false)

  fs.mkdirSync(path.join(home, 'agents'))
  for (const [name, about, tools] of Object.values(S.team)) fs.writeFileSync(path.join(home, 'agents', `${name}.md`), `---\nname: ${name}\ndescription: ${about}\n${tools ? `tools: ${tools}\n` : ''}---\n\n${S.notes}\n`)
  fs.mkdirSync(path.join(home, 'sessions'))
  fs.writeFileSync(path.join(home, 'sessions', `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: uuid(1), status: 'busy', cwd: CWD }))
  const loop = [run('node order.js', S.d.order), look('photos/phone-3.png'), read('shop/checkout.js'), edit('shop/style.css'), run('npm test', S.d.tests), read('shop/style.css'), edit('shop/checkout.js')]
  let turn = 0
  const tick = setInterval(() => {
    live.t = Date.now() / 1000
    const s = loop[(turn >> 1) % loop.length]
    if (turn++ % 2) live.result(s[3]); else live.begin(s[0], s[1])
    try { live.flush() } catch { clearInterval(tick) }
    if (turn > 600) clearInterval(tick)
  }, 3500)
  tick.unref()
  return { home, close() { clearInterval(tick); fs.rmSync(home, { recursive: true, force: true }) } }
}
