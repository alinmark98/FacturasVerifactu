// Comprueba que el build funciona publicado en una subcarpeta (p. ej. midominio.com/facturas/) y sin servidor de rutas.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer'
// La CSP se lee de public/.htaccess y se aplica igual que lo haría Hostinger, para detectar bloqueos antes de publicar.
const htaccess = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', '.htaccess'), 'utf8')
const csp = /Content-Security-Policy "([^"]+)"/.exec(htaccess)?.[1]
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/facturas\//, '')
  const f = path.join(dist, rel === '' ? 'index.html' : rel)
  if (!req.url.startsWith('/facturas/') || !fs.existsSync(f)) { res.statusCode = 404; return res.end('404') }
  res.setHeader('content-type', types[path.extname(f)] ?? 'application/octet-stream'); if (csp) res.setHeader('Content-Security-Policy', csp); res.end(fs.readFileSync(f))
}).listen(4998)
const b = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] })
const p = await b.newPage()
const bad = []
const violations = []
p.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text().slice(0, 160)) })
p.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`) })
await p.goto('http://localhost:4998/facturas/', { waitUntil: 'networkidle0' })
const ok = !!(await p.$('[data-testid="new-invoice"]'))
const font = await p.evaluate(() => document.fonts.check('16px Inter'))
// Flujo con CSP activa: presupuesto → PDF → imprimir (iframe blob) debe funcionar sin violaciones.
const dir = fs.mkdtempSync(path.join(path.dirname(dist), 'csp-dl-'))
await (await p.createCDPSession()).send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir })
await p.type('[data-testid="onboarding"] input', 'Emisor CSP')
await p.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Guardar mis datos')).click())
await new Promise((r) => setTimeout(r, 500))
await p.goto('http://localhost:4998/facturas/#/nuevo/presupuesto', { waitUntil: 'networkidle0' })
const idOf = (t) => p.evaluate((x) => [...document.querySelectorAll('label')].find((l) => l.textContent.trim().startsWith(x))?.htmlFor, t)
await p.type(`[id="${await idOf('Nombre o razón social')}"]`, 'Cliente CSP')
await p.type(`[id="${await idOf('Concepto 1')}"]`, 'Servicio')
await p.type('input[placeholder="0,00"]', '100')
await p.click('[data-testid="primary-action"]')
let pdf = null
for (let i = 0; i < 40 && !pdf; i++) { await new Promise((r) => setTimeout(r, 250)); pdf = fs.readdirSync(dir).find((f) => f.endsWith('.pdf')) }
fs.rmSync(dir, { recursive: true, force: true })
console.log(pdf && violations.length === 0 ? 'PASS' : 'FAIL', 'con la CSP de .htaccess: PDF', pdf ? 'descargado' : 'NO descargado', '| violaciones CSP:', violations.join(' || ') || 'ninguna')
console.log(ok && bad.length === 0 ? 'PASS' : 'FAIL', 'subcarpeta /facturas/ →', ok ? 'app montada' : 'app NO montada', '| fuente Inter:', font, '| respuestas >=400:', bad.join(', ') || 'ninguna')
await b.close(); server.close()
process.exit(ok && bad.length === 0 && pdf && violations.length === 0 ? 0 : 1)
