// Utilidad de revisión visual: rasteriza la primera página de un PDF a PNG con pdf.js dentro de Chrome.
// Uso: node scripts/render-pdf.mjs entrada.pdf salida.png [pagina]
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const [, , input, output, pageArg] = process.argv
const pdfBytes = fs.readFileSync(input)
const server = http.createServer((req, res) => {
  if (req.url === '/') { res.setHeader('content-type', 'text/html'); return res.end('<canvas id=c></canvas>') }
  if (req.url === '/doc.pdf') return res.end(pdfBytes)
  const f = path.join(root, 'node_modules/pdfjs-dist/build', req.url.slice(1))
  if (fs.existsSync(f)) { res.setHeader('content-type', 'text/javascript'); return res.end(fs.readFileSync(f)) }
  res.statusCode = 404; res.end()
}).listen(4999)
const b = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] })
const p = await b.newPage()
await p.goto('http://localhost:4999/')
await p.evaluate(async (pageNo) => {
  const pdfjs = await import('/pdf.min.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
  const pdf = await pdfjs.getDocument('/doc.pdf').promise
  const page = await pdf.getPage(pageNo)
  const vp = page.getViewport({ scale: 1.4 })
  const c = document.getElementById('c'); c.width = vp.width; c.height = vp.height
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise
}, Number(pageArg || 1))
await (await p.$('#c')).screenshot({ path: output })
await b.close(); server.close()
