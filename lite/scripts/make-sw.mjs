// Post-build: genera dist/sw.js con la lista exacta de archivos a precachear y una versión derivada de su contenido.
// Si cambia cualquier archivo, cambia la versión → el navegador instala el SW nuevo y la app avisa al usuario.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]))
const skip = new Set(['sw.js', '.htaccess'])
const files = walk(dist)
  .map((f) => path.relative(dist, f).split(path.sep).join('/'))
  .filter((f) => !skip.has(f))
  // Trozos opcionales de jsPDF (html(), SVG) que esta app nunca carga: no se precachean.
  .filter((f) => !/assets\/(html2canvas|purify|index\.es)-/.test(f))
  .sort()
const hash = crypto.createHash('sha256')
for (const f of files) hash.update(f).update(fs.readFileSync(path.join(dist, f)))
const version = hash.digest('hex').slice(0, 12)

const sw = `/* Generado por scripts/make-sw.mjs — no editar. */
const VERSION = ${JSON.stringify(version)}
const CACHE = 'facturas-lite-' + VERSION
const ASSETS = ${JSON.stringify(['./', ...files], null, 2)}

self.addEventListener('install', (e) => {
  // No se llama a skipWaiting() aquí: la página decide cuándo activar la versión nueva (evita cambiar de versión a mitad de una edición).
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((a) => new Request(a, { cache: 'reload' })))))
})

self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting() })

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('facturas-lite-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return
  if (req.mode === 'navigate') {
    // Red primero (versión fresca); sin conexión, la app en caché.
    e.respondWith(fetch(req).catch(() => caches.match('./index.html').then((r) => r || caches.match('./'))))
    return
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req)))
})
`
fs.writeFileSync(path.join(dist, 'sw.js'), sw)
console.log(`sw.js generado: versión ${version}, ${files.length} archivos precacheados`)
