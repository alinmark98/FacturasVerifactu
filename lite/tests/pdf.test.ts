import { describe, expect, it } from 'vitest'
import { pdfSafe, renderDocPdf, unsupportedChars } from '../src/pdf/buildPdf'
import { buildView } from '../src/pdf/model'
import { mkDoc, line } from './helpers'

async function pdfPages(blob: Blob): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), useSystemFonts: true })
  const pdf = await task.promise
  const out: string[] = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const tc = await (await pdf.getPage(i)).getTextContent()
    out.push(tc.items.map((it) => ('str' in it ? it.str : '')).join(' '))
  }
  return out
}

describe('PDF', () => {
  it('contiene textos españoles, importes y totales correctos', async () => {
    const d = mkDoc('invoice', [line('Diseño de página web — año 2026', '1', '1234.5'), line('Mantenimiento ñoño', '2', '50', '10')], {
      number: 'F-2026-0007', irpf: '15', notes: 'Pago a 30 días. Gracias por su confianza.',
      recipient: { name: 'Cliente Ibáñez S.A.', taxId: 'A58818501', address: 'Calle Alcalá 5', postalCode: '28014', city: 'Madrid', province: 'Madrid', country: 'ES', email: '', phone: '' },
    })
    const pages = await pdfPages(await renderDocPdf(d, '#1d4ed8'))
    const all = pages.join('\n')
    expect(pages.length).toBe(1)
    for (const s of ['FACTURA', 'F-2026-0007', 'Diseño de página web', 'Cliente Ibáñez S.A.', '1.234,50', 'Base imponible', 'Retención IRPF 15 %', 'Pago a 30 días'])
      expect(all, s).toContain(s)
    // base 1.334,50; IVA 21% s/1.234,50 = 259,25 (259,245); 10% s/100 = 10,00; IRPF 15% = 200,175 → 200,18
    const v = buildView(d, '#000')
    expect(v.totals.map((t) => t.value)).toEqual(['1.334,50 €', '259,25 €', '10,00 €', '-200,18 €', '1.403,57 €'])
    expect(all).toContain('1.403,57 €')
    expect(all).toContain('€')
  })

  it('presupuesto se distingue de factura', async () => {
    const d = mkDoc('quote', [line('Servicio', '1', '100')], { number: 'P-2026-0001', recipient: { ...mkDoc('quote', []).recipient, name: 'Ana' } })
    const all = (await pdfPages(await renderDocPdf(d, '#1d4ed8'))).join(' ')
    expect(all).toContain('PRESUPUESTO')
    expect(all).toContain('no es una factura')
    expect(all).not.toMatch(/\bFACTURA\b/)
  })

  it('documentos largos: varias páginas, cabecera repetida, ninguna línea se pierde, totales al final', async () => {
    const lines = Array.from({ length: 120 }, (_, i) => line(`Concepto número ${i + 1} con una descripción bastante larga para forzar el ajuste de línea en la tabla del documento`, '1', '10.00'))
    const d = mkDoc('invoice', lines, { number: 'F-2026-0100', notes: 'Nota final'.repeat(40) })
    const pages = await pdfPages(await renderDocPdf(d, '#0f766e'))
    expect(pages.length).toBeGreaterThan(2)
    const all = pages.join(' ')
    for (let i = 1; i <= 120; i++) expect(all, `línea ${i}`).toContain(`Concepto número ${i} `)
    pages.forEach((p, i) => { expect(p, `cabecera pág ${i + 1}`).toContain('Descripción'); expect(p).toContain(`Página ${i + 1} de ${pages.length}`) })
    expect(pages[pages.length - 1]).toContain('1.452,00 €') // 1200 + 21 %
    expect(pages.slice(0, -1).join(' ')).not.toContain('Base imponible')
  })

  it('importes grandes y descripciones extensas', async () => {
    const d = mkDoc('invoice', [line('X'.repeat(600), '1', '99999999.99')], { number: 'F-1' })
    const all = (await pdfPages(await renderDocPdf(d, '#1d4ed8'))).join(' ')
    expect(all).toContain('99.999.999,99')
    expect(all).toContain('120.999.999,99 €')
  })

  it('caracteres no soportados se degradan sin romper', () => {
    expect(pdfSafe('Łódź “ok” ñ € —')).toBe('Lódz "ok" ñ € —')
    expect(unsupportedChars('Łá')).toEqual(['Ł'])
  })
})
