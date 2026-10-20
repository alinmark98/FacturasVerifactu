// Pruebas de extremo a extremo con Puppeteer contra el build de producción (vite preview).
// Uso: npm run build && npm run e2e     (salida: e2e-output/ con capturas y descargas)
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'e2e-output')
fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(out, { recursive: true })
const PORT = 4173
const BASE = `http://localhost:${PORT}/`

const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok: !!ok, extra })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const server = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' })
for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE)).ok) break } catch { /* aún no */ } await sleep(200) }

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] })
const consoleErrors = []
const externalRequests = []

async function newPage(viewport = { width: 1366, height: 900 }, dl = out) {
  const ctx = browser.defaultBrowserContext()
  await ctx.overridePermissions(new URL(BASE).origin, ['automatic-downloads']).catch(() => {})
  const page = await ctx.newPage()
  await page.setViewport(viewport)
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message))
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:')) externalRequests.push(u) })
  const cdp = await page.createCDPSession()
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl })
  return page
}

const idOf = (page, label) => page.evaluate((t) => {
  const l = [...document.querySelectorAll('label')].find((x) => x.textContent.trim().startsWith(t))
  return l ? l.htmlFor : null
}, label)
async function fill(page, label, value) {
  const id = await idOf(page, label)
  if (!id) throw new Error(`Campo no encontrado: ${label}`)
  const sel = `[id="${id}"]`
  await page.click(sel, { clickCount: 3 })
  await page.keyboard.press('Backspace')
  if (value) await page.type(sel, value)
}
// Clic real (de confianza): Chrome exige un gesto de usuario para permitir descargas automáticas.
const click = async (page, text, tag = 'button') => {
  const h = (await page.evaluateHandle((t, tg) => [...document.querySelectorAll(tg)].find((x) => x.textContent.trim().includes(t) && !x.disabled) ?? null, text, tag)).asElement()
  if (!h) throw new Error(`No hay ${tag} con texto «${text}»`)
  await h.click()
}
async function waitDownload(dir, ext, before = new Set()) {
  for (let i = 0; i < 60; i++) {
    const f = fs.readdirSync(dir).find((x) => x.endsWith(ext) && !before.has(x))
    if (f && !fs.existsSync(path.join(dir, f + '.crdownload'))) return path.join(dir, f)
    await sleep(250)
  }
  return null
}
async function pdfText(file) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), useSystemFonts: true }).promise
  let t = ''
  for (let i = 1; i <= pdf.numPages; i++) t += (await (await pdf.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ') + '\n'
  return t
}
const totalText = (page) => page.$eval('[data-testid="grand-total"]', (e) => e.textContent.trim())
const pick = async (page) => { await page.waitForSelector('[role="listbox"] [role="option"]'); await page.keyboard.press('Enter') }

try {
  let page = await newPage()
  await page.goto(BASE, { waitUntil: 'networkidle0' })
  // Chrome limita las descargas automáticas repetidas por pestaña: cada descarga se prueba en una pestaña nueva (mismo almacenamiento).
  const fresh = async () => { await sleep(1200); const url = page.url(); await page.close(); page = await newPage(); await page.goto(url, { waitUntil: 'networkidle0' }) }

  // 1 ── Primer uso: configuración del emisor
  check('Home muestra onboarding y dos acciones principales', !!(await page.$('[data-testid="onboarding"]')) && !!(await page.$('[data-testid="new-quote"]')) && !!(await page.$('[data-testid="new-invoice"]')))
  await page.screenshot({ path: path.join(out, '01-home-vacia.png') })
  await fill(page, 'Nombre o razón social', 'Taller Ñandú S.L.')
  await fill(page, 'NIF / ID fiscal', 'B12345674')
  await fill(page, 'Dirección', 'Calle Mayor 1')
  await fill(page, 'C. postal', '28001')
  await fill(page, 'Localidad', 'Madrid')
  await click(page, 'Guardar mis datos')
  await page.waitForFunction(() => !document.querySelector('[data-testid="onboarding"]'))
  check('Onboarding se guarda y desaparece', true)

  // 2 ── Presupuesto nuevo
  await page.click('[data-testid="new-quote"]')
  await page.waitForSelector('[data-testid="grand-total"]')
  await fill(page, 'Nombre o razón social', 'Ana Pérez')
  await page.keyboard.press('Escape')
  await fill(page, 'Concepto 1', 'Diseño de página web')
  await page.keyboard.press('Escape')
  await fill(page, 'Precio unitario', '800')
  await click(page, 'Añadir concepto')
  await fill(page, 'Concepto 2', 'Mantenimiento mensual')
  await page.keyboard.press('Escape')
  const prices = await page.$$('input[inputmode="decimal"][placeholder="0,00"]')
  await prices[1].click()
  await prices[1].type('60,5')
  await sleep(300)
  check('Total del presupuesto calculado al instante (860,50 + 21 % = 1.041,21 €)', (await totalText(page)) === '1.041,21 €', await totalText(page))
  const previewText = await page.$eval('[data-testid="doc-preview"]', (e) => e.innerText)
  check('Vista previa muestra concepto, cliente y total', previewText.includes('Diseño de página web') && previewText.includes('Ana Pérez') && previewText.includes('1.041,21 €'))
  await page.screenshot({ path: path.join(out, '02-editor-presupuesto.png'), fullPage: true })

  // 3 ── PDF del presupuesto
  const before = new Set(fs.readdirSync(out))
  await page.click('[data-testid="primary-action"]')
  const qpdf = await waitDownload(out, '.pdf', before)
  check('Se descarga el PDF del presupuesto', !!qpdf, qpdf ? path.basename(qpdf) : '')
  if (qpdf) {
    const t = await pdfText(qpdf)
    check('PDF presupuesto: contiene PRESUPUESTO, cliente, concepto y total', ['PRESUPUESTO', 'Ana Pérez', 'Diseño de página web', '1.041,21 €', 'Taller Ñandú S.L.'].every((s) => t.includes(s)))
    check('PDF presupuesto: no se presenta como factura', !/\bFACTURA\b/.test(t) && t.includes('no es una factura'))
  }

  // 4 ── Persistencia tras recargar y en pestaña nueva
  await page.goto(BASE + '#/', { waitUntil: 'networkidle0' })
  await page.reload({ waitUntil: 'networkidle0' })
  check('Tras recargar, el documento sigue en la lista', (await page.$$('[data-testid="doc-row"]')).length === 1)
  const page2 = await newPage()
  await page2.goto(BASE, { waitUntil: 'networkidle0' })
  check('Una pestaña nueva del mismo origen ve el documento', (await page2.$$('[data-testid="doc-row"]')).length === 1)
  await page2.close()

  // 5 ── Factura con autocompletado de cliente y de concepto
  await page.click('[data-testid="new-invoice"]')
  await page.waitForSelector('[data-testid="grand-total"]')
  await fill(page, 'Nombre o razón social', 'ana')
  await pick(page)
  const nif = await page.$eval(`[id="${await idOf(page, 'NIF / ID fiscal')}"]`, (e) => e.value)
  check('Autocompletar cliente rellena sus datos', (await page.$eval(`[id="${await idOf(page, 'Nombre o razón social')}"]`, (e) => e.value)) === 'Ana Pérez', `nif="${nif}"`)
  // el presupuesto no tenía NIF/dirección: se completan ahora y se aprenden
  await fill(page, 'NIF / ID fiscal', '12345678Z')
  await fill(page, 'Dirección', 'Calle Luna 3')
  await fill(page, 'Concepto 1', 'diseñ')
  await pick(page)
  const priceVal = await page.$eval('input[inputmode="decimal"][placeholder="0,00"]', (e) => e.value)
  check('Sugerencia de concepto propone el precio anterior (800) de forma visible', priceVal === '800' && (await page.evaluate(() => document.body.innerText.includes('Rellenado con tu historial'))))
  await fill(page, 'Retención de IRPF', '').catch(() => {})
  await click(page, '15 %')
  await sleep(300)
  check('Total factura con IRPF 15 % (800 + 168 − 120 = 848,00 €)', (await totalText(page)) === '848,00 €', await totalText(page))
  await page.screenshot({ path: path.join(out, '03-editor-factura.png'), fullPage: true })

  // 6 ── Emitir factura
  await fresh()
  const before2 = new Set(fs.readdirSync(out))
  await page.click('[data-testid="primary-action"]')
  await page.waitForSelector('[role="dialog"]')
  await click(page, 'Emitir y descargar')
  const ipdf = await waitDownload(out, '.pdf', before2)
  if (!ipdf) { console.log('DEBUG toasts:', await page.$eval('[role="status"]', (e) => e.innerText).catch(() => '-'), '| consola:', consoleErrors.join(' | ')); await page.screenshot({ path: path.join(out, 'debug-emitir.png') }) }
  check('Se emite la factura y se descarga el PDF', !!ipdf)
  if (ipdf) {
    const t = await pdfText(ipdf)
    check('PDF factura: FACTURA, NIF cliente, IRPF y total correctos', ['FACTURA', '12345678Z', 'Retención IRPF 15 %', '848,00 €', 'IVA 21 %'].every((s) => t.includes(s)), '')
    check('PDF factura: sin menciones de registro/envío', !/verifactu|aeat|registrad/i.test(t))
  }
  await sleep(300)
  check('La factura emitida queda bloqueada', await page.evaluate(() => document.body.innerText.includes('Factura emitida') && !!document.querySelector('fieldset[disabled]')))
  check('Estado visible: Emitida', await page.evaluate(() => /Emitida/.test(document.body.innerText)))

  // 7 ── Convertir presupuesto → factura (el presupuesto no cambia)
  await page.goto(BASE + '#/', { waitUntil: 'networkidle0' })
  const rows = await page.$$eval('[data-testid="doc-row"]', (r) => r.map((x) => x.innerText))
  check('Lista con presupuesto y factura', rows.length === 2, rows.map((r) => r.replace(/\n+/g, ' | ')).join(' // '))
  const quoteHref = await page.$$eval('[data-testid="doc-row"]', (r) => r.find((x) => x.innerText.includes('P-'))?.getAttribute('href'))
  await page.goto(BASE + quoteHref, { waitUntil: 'networkidle0' })
  await click(page, 'Más')
  await click(page, 'Convertir en factura')
  await page.waitForSelector('[role="dialog"]')
  await click(page, 'Crear borrador de factura')
  await page.waitForFunction(() => /Factura/.test(document.querySelector('h1')?.textContent ?? ''))
  await sleep(300)
  check('Conversión crea borrador de factura con los conceptos y el total del presupuesto', (await totalText(page)) === '1.041,21 €' && (await page.evaluate(() => document.body.innerText.includes('Creada desde'))))
  await page.goto(BASE + '#/', { waitUntil: 'networkidle0' })
  check('Ahora hay 3 documentos y el presupuesto sigue intacto', (await page.$$('[data-testid="doc-row"]')).length === 3)

  // 8 ── Duplicar
  await page.$$eval('button[aria-label^="Acciones de P-"]', (b) => b[0].click())
  await click(page, 'Duplicar')
  await page.waitForSelector('[data-testid="grand-total"]')
  await sleep(300)
  check('Duplicar abre un borrador nuevo con el mismo total', (await totalText(page)) === '1.041,21 €')

  // 9 ── Exportar / borrar / importar
  await page.goto(BASE + '#/ajustes', { waitUntil: 'networkidle0' })
  await fresh()
  const before3 = new Set(fs.readdirSync(out))
  await click(page, 'Descargar copia')
  const bak = await waitDownload(out, '.json', before3)
  check('Se descarga la copia JSON', !!bak)
  const parsed = bak ? JSON.parse(fs.readFileSync(bak, 'utf8')) : null
  check('La copia lleva versión y datos', parsed?.schemaVersion === 1 && parsed.data.docs.length === 4 && parsed.data.clients.length >= 1 && parsed.data.concepts.length >= 2, parsed ? `docs=${parsed.data.docs.length}` : '')
  await click(page, 'Borrar todos mis datos')
  await page.waitForSelector('[role="dialog"]')
  await click(page, 'Borrar todo', '[role="dialog"] button')
  await sleep(500)
  await page.goto(BASE + '#/', { waitUntil: 'networkidle0' })
  check('Tras borrar no hay documentos', (await page.$$('[data-testid="doc-row"]')).length === 0)
  // importación errónea
  fs.writeFileSync(path.join(out, 'malo.json'), '{"hola":1}')
  await page.goto(BASE + '#/ajustes', { waitUntil: 'networkidle0' })
  await (await page.$('#import-file')).uploadFile(path.join(out, 'malo.json'))
  await page.waitForFunction(() => document.body.innerText.includes('no es una copia'))
  check('Importar un archivo inválido muestra un error claro y no altera nada', true)
  await (await page.$('#import-file')).uploadFile(bak)
  await page.waitForSelector('[role="dialog"]')
  await click(page, 'Fusionar')
  await sleep(500)
  await page.goto(BASE + '#/', { waitUntil: 'networkidle0' })
  check('Importar la copia restaura los 4 documentos', (await page.$$('[data-testid="doc-row"]')).length === 4)
  // la numeración no reutiliza el número de la factura emitida tras restaurar
  await page.click('[data-testid="new-invoice"]')
  await page.waitForSelector('[data-testid="grand-total"]')
  const num = await page.$eval(`[id="${await idOf(page, 'Número')}"]`, (e) => e.value)
  check('El siguiente número de factura no reutiliza uno emitido', /F-\d{4}-0003$/.test(num), num)

  // 10 ── Documento largo (varias páginas) desde la UI
  await page.evaluate(() => { location.hash = '#/nuevo/presupuesto' })
  await page.waitForSelector('[data-testid="grand-total"]')
  await fill(page, 'Nombre o razón social', 'Cliente Largo SL')
  await page.keyboard.press('Escape')
  for (let i = 1; i <= 30; i++) {
    if (i > 1) await click(page, 'Añadir concepto')
    await fill(page, `Concepto ${i}`, `Servicio número ${i} de una lista larga de conceptos`)
    await page.keyboard.press('Escape')
    const inputs = await page.$$('input[inputmode="decimal"][placeholder="0,00"]')
    await inputs[i - 1].click()
    await inputs[i - 1].type('10')
  }
  await sleep(300)
  check('30 conceptos × 10 € → 363,00 €', (await totalText(page)) === '363,00 €', await totalText(page))
  await fresh()
  const before4 = new Set(fs.readdirSync(out))
  await page.click('[data-testid="primary-action"]')
  const long = await waitDownload(out, '.pdf', before4)
  if (long) {
    const t = await pdfText(long)
    const pages = (t.match(/Página \d+ de \d+/g) ?? []).length
    check('PDF largo: varias páginas, 30 líneas y total', pages >= 2 && Array.from({ length: 30 }, (_, i) => `Servicio número ${i + 1} `).every((s) => t.includes(s)) && t.includes('363,00 €'), `${pages} páginas`)
  } else check('PDF largo descargado', false)

  // 11 ── Móvil
  const m = await newPage({ width: 390, height: 844 })
  await m.goto(BASE + '#/nuevo/factura', { waitUntil: 'networkidle0' })
  await m.waitForSelector('[data-testid="grand-total"]')
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  check('Móvil: editor sin desbordamiento horizontal', overflow <= 1, `exceso ${overflow}px`)
  await m.screenshot({ path: path.join(out, '04-movil-editor.png') })
  await click(m, 'Vista previa')
  await sleep(300)
  check('Móvil: se puede abrir la vista previa', await m.evaluate(() => !!document.querySelector('[data-testid="doc-preview"]') && document.querySelector('[data-testid="doc-preview"]').offsetParent !== null))
  check('Móvil: la vista previa se escala al ancho de pantalla', await m.evaluate(() => document.querySelector('[data-testid="doc-preview"]').clientWidth <= window.innerWidth))
  await m.screenshot({ path: path.join(out, '05-movil-preview.png') })
  await m.goto(BASE + '#/', { waitUntil: 'networkidle0' })
  check('Móvil: home sin desbordamiento', (await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1)
  await m.screenshot({ path: path.join(out, '06-movil-home.png') })
  const t = await newPage({ width: 820, height: 1180 })
  await t.goto(BASE + '#/nuevo/presupuesto', { waitUntil: 'networkidle0' })
  check('Tablet: editor sin desbordamiento', (await t.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1)
  await t.screenshot({ path: path.join(out, '07-tablet-editor.png') })

  // 12 ── Teclado y accesibilidad básica
  await page.goto(BASE + '#/nuevo/factura', { waitUntil: 'networkidle0' })
  await page.waitForSelector('[data-testid="grand-total"]')
  const unlabeled = await page.evaluate(() => [...document.querySelectorAll('input:not([type=hidden]):not(.sr-only), select, textarea')].filter((el) => !el.labels?.length && !el.getAttribute('aria-label')).map((el) => el.outerHTML.slice(0, 80)))
  check('Todos los campos tienen etiqueta accesible', unlabeled.length === 0, unlabeled.join(' | '))
  await page.focus('body')
  const seq = []
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); seq.push(await page.evaluate(() => document.activeElement?.tagName)) }
  check('Navegación por teclado avanza por controles reales', seq.every((x) => x && x !== 'BODY'), seq.join(','))
  const lang = await page.evaluate(() => document.documentElement.lang)
  check('html lang="es"', lang === 'es')

  // 12b ── Sin conexión (service worker) y publicación en subcarpeta
  const off = await newPage()
  await off.goto(BASE, { waitUntil: 'networkidle0' })
  await off.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await sleep(1500)
  await off.setOfflineMode(true)
  await off.reload({ waitUntil: 'domcontentloaded' })
  await off.waitForSelector('[data-testid="new-quote"]', { timeout: 8000 }).catch(() => {})
  check('Sin conexión: la app abre desde caché tras la primera carga', !!(await off.$('[data-testid="new-quote"]')))
  await off.setOfflineMode(false)

  // 13 ── Errores de consola y peticiones externas
  check('Sin errores de consola', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
  check('Ninguna petición a servicios externos', externalRequests.length === 0, externalRequests.slice(0, 3).join(' | '))
} catch (e) {
  check('Ejecución sin excepciones', false, e.stack || String(e))
} finally {
  await browser.close()
  server.kill()
  const failed = results.filter((r) => !r.ok)
  fs.writeFileSync(path.join(out, 'resultado.json'), JSON.stringify(results, null, 2))
  console.log(`\n${results.length - failed.length}/${results.length} comprobaciones superadas`)
  process.exit(failed.length ? 1 : 0)
}
