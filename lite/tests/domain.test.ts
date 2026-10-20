import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { duplicateDocument, quoteToInvoice } from '../src/domain/docs'
import { bumpCounter, findNumberClash, formatNumber, nextNumber, parseSeq } from '../src/domain/numbering'
import { validateDocument } from '../src/domain/validation'
import { backupFileName, buildBackup, ImportError, mergeData, parseBackup } from '../src/storage/backup'
import { openKv } from '../src/storage/db'
import { emptyData } from '../src/storage/defaults'
import { commonNotes, learnFromDoc, suggestClients, suggestConcepts } from '../src/intel/suggestions'
import type { AppData, Doc } from '../src/domain/types'
import { line, mkDoc, settings } from './helpers'

const full = (extra: Partial<Doc> = {}) =>
  mkDoc('invoice', [line('Servicio', '1', '100')], {
    number: 'F-2026-0001', issueDate: '2026-03-01',
    recipient: { name: 'Cliente SL', taxId: 'B12345674', address: 'Calle 1', postalCode: '28001', city: 'Madrid', province: 'Madrid', country: 'ES', email: '', phone: '' },
    ...extra,
  })

describe('numeración', () => {
  it('formatea, parsea y es correlativa por serie y año', () => {
    const s = settings()
    expect(formatNumber(s.invoiceNumbering, 2026, 7)).toBe('F-2026-0007')
    expect(parseSeq('F-2026-0007', s.invoiceNumbering, 2026)).toBe(7)
    expect(parseSeq('F-2025-0007', s.invoiceNumbering, 2026)).toBeNull()
    expect(nextNumber(s, [], 'invoice', '2026-01-10')).toBe('F-2026-0001')
    const d = full({ number: 'F-2026-0005', status: 'issued' })
    expect(nextNumber(s, [d], 'invoice', '2026-05-01')).toBe('F-2026-0006')
    expect(nextNumber(s, [d], 'invoice', '2027-01-02')).toBe('F-2027-0001') // reinicio anual
    expect(nextNumber(s, [d], 'quote', '2026-05-01')).toBe('P-2026-0001') // series separadas
  })
  it('borrar un documento emitido no libera su número', () => {
    let s = settings()
    s = bumpCounter(s, 'invoice', 'F-2026-0009', '2026-02-02')
    expect(nextNumber(s, [], 'invoice', '2026-03-03')).toBe('F-2026-0010')
    expect(bumpCounter(s, 'invoice', 'F-2026-0003', '2026-02-02')).toBe(s) // nunca baja
  })
  it('detecta números repetidos entre documentos no borrador', () => {
    const a = full({ status: 'issued' })
    expect(findNumberClash([a], { ...full(), id: 'otro' })).toBe(a)
    expect(findNumberClash([{ ...a, status: 'draft' }], { ...full(), id: 'otro' })).toBeUndefined()
  })
})

describe('conversión y duplicado', () => {
  it('presupuesto → factura no altera el presupuesto', () => {
    const s = settings()
    const q = mkDoc('quote', [line('Obra', '2', '500', '10')], { number: 'P-2026-0001', status: 'generated', quoteOutcome: 'accepted', notes: 'Validez 30 días' })
    const snapshot = JSON.stringify(q)
    const inv = quoteToInvoice(q, s, [q])
    expect(JSON.stringify(q)).toBe(snapshot)
    expect(inv).toMatchObject({ kind: 'invoice', status: 'draft', sourceQuoteId: q.id, number: 'F-' + new Date().getFullYear() + '-0001', notes: '' })
    expect(inv.lines[0]).toMatchObject({ description: 'Obra', quantity: '2', unitPrice: '500', vat: '10' })
    expect(inv.lines[0].id).not.toBe(q.lines[0].id)
    expect(inv.id).not.toBe(q.id)
  })
  it('duplicar crea borrador nuevo con número nuevo', () => {
    const d = full({ status: 'issued', issuedAt: 'x', downloadedAt: 'y' })
    const c = duplicateDocument(d, settings(), [d])
    expect(c).toMatchObject({ status: 'draft', kind: 'invoice' })
    expect(c.issuedAt).toBeUndefined()
    expect(c.number).not.toBe(d.number)
  })
})

describe('validación', () => {
  it('factura completa válida', () => expect(validateDocument(full(), []).errors).toEqual([]))
  it('factura exige NIF y domicilio del cliente salvo simplificada', () => {
    const d = full({ recipient: { ...full().recipient, taxId: '', address: '' } })
    expect(validateDocument(d, []).errors.map((e) => e.field)).toEqual(expect.arrayContaining(['recipient.taxId', 'recipient.address']))
    const s = { ...d, simplified: true, recipient: { ...d.recipient, name: '' } }
    expect(validateDocument(s, []).errors).toEqual([])
  })
  it('presupuesto solo exige nombre de cliente y emisor', () => {
    const q = mkDoc('quote', [line('a', '1', '10')])
    expect(validateDocument(q, []).errors.map((e) => e.field)).toEqual(['recipient.name'])
  })
  it('exención sin causa: error en factura, aviso en presupuesto', () => {
    const f = full({ lines: [line('a', '1', '10', 'E')] })
    expect(validateDocument(f, []).errors.map((e) => e.field)).toContain('exemptionNote')
    expect(validateDocument({ ...f, kind: 'quote' }, []).warnings.map((e) => e.field)).toContain('exemptionNote')
  })
  it('heurísticas no bloquean: NIF con dígito erróneo, total negativo, cantidad 0, duplicado, simplificada > 400 €', () => {
    const d = full({ recipient: { ...full().recipient, taxId: '12345678A' }, lines: [line('a', '0', '10'), line('b', '1', '-500')] })
    const v = validateDocument(d, [])
    expect(v.errors).toEqual([])
    expect(v.warnings.map((w) => w.field)).toEqual(expect.arrayContaining(['recipient.taxId', 'line.0.quantity', 'lines']))
    const a = full({ id: 'a', status: 'issued' })
    expect(validateDocument(full({ id: 'b', number: 'F-2026-0002' }), [a]).warnings.map((w) => w.field)).toContain('duplicate')
    expect(validateDocument(full({ simplified: true, lines: [line('x', '1', '400')] }), []).warnings.map((w) => w.field)).toContain('simplified')
  })
  it('errores de formato en líneas', () => {
    const v = validateDocument(full({ lines: [line('a', 'x', '10.5.5', '21', '150')] }), [])
    expect(v.errors.map((e) => e.field)).toEqual(expect.arrayContaining(['line.0.quantity', 'line.0.unitPrice', 'line.0.discount']))
  })
})

describe('sugerencias locales', () => {
  const base = (): AppData => ({ ...emptyData(), settings: settings() })
  it('no inventa nada cuando no hay historial', () => {
    expect(suggestClients([], 'a')).toEqual([])
    expect(suggestConcepts([], 'a')).toEqual([])
  })
  it('aprende cliente y conceptos, sin fusionar clientes distintos con nombre parecido', () => {
    let data = base()
    const d1 = full({ lines: [line('Diseño de página web', '1', '800'), line('Mantenimiento mensual', '1', '60', '10')] })
    data = { ...data, ...learnFromDoc(data, d1) }
    const d2 = full({ id: 'otro', recipient: { ...d1.recipient, name: 'Cliente SL Norte', taxId: 'A58818501' }, lines: [line('diseño de pagina web', '1', '900')] })
    data = { ...data, ...learnFromDoc(data, d2) }
    expect(data.clients.map((c) => c.name).sort()).toEqual(['Cliente SL', 'Cliente SL Norte'])
    const concept = data.concepts.find((c) => c.key === 'diseno de pagina web')!
    expect(concept).toMatchObject({ unitPrice: '900', uses: 2 }) // último precio usado
    expect(suggestConcepts(data.concepts, 'DISE')[0].description).toBe('diseño de pagina web')
    expect(suggestConcepts(data.concepts, 'mant')[0]).toMatchObject({ unitPrice: '60', vat: '10' })
    expect(suggestClients(data.clients, 'cliente sl n')[0].name).toBe('Cliente SL Norte')
    expect(suggestClients(data.clients, 'A5881')[0].taxId).toBe('A58818501')
    // mismo NIF → misma ficha actualizada
    const d3 = full({ recipient: { ...d1.recipient, address: 'Nueva calle 9' } })
    data = { ...data, ...learnFromDoc(data, d3) }
    expect(data.clients).toHaveLength(2)
    expect(data.clients.find((c) => c.taxId === 'B12345674')).toMatchObject({ address: 'Nueva calle 9', uses: 2 })
  })
  it('notas habituales', () => {
    const ds = [full({ notes: 'A' }), full({ notes: 'B' }), full({ notes: 'A' }), full({ notes: '' }), mkDoc('quote', [], { notes: 'Q' })]
    expect(commonNotes(ds, 'invoice')).toEqual(['A', 'B'])
  })
})

describe('copia de seguridad', () => {
  const sample = (): AppData => {
    const s = bumpCounter(settings(), 'invoice', 'F-2026-0003', '2026-03-01')
    const d = full({ status: 'issued', number: 'F-2026-0003' })
    const base: AppData = { settings: s, docs: [d], clients: [], concepts: [] }
    return { ...base, ...learnFromDoc(base, d) }
  }
  it('ida y vuelta sin pérdida', () => {
    const data = sample()
    const parsed = parseBackup(JSON.stringify(buildBackup(data)))
    expect(parsed.data).toEqual(data)
    expect(parsed.discarded).toBe(0)
    expect(backupFileName()).toMatch(/^copia-facturas-\d{4}-\d{2}-\d{2}\.json$/)
  })
  it('rechaza archivos incorrectos con mensajes claros', () => {
    expect(() => parseBackup('no json')).toThrow(ImportError)
    expect(() => parseBackup('{"app":"otra"}')).toThrow(/no es una copia/)
    expect(() => parseBackup(JSON.stringify({ app: 'presupuestos-facturas-lite', schemaVersion: 99, data: {} }))).toThrow(/más reciente/)
    expect(() => parseBackup(JSON.stringify({ app: 'presupuestos-facturas-lite', schemaVersion: 0, data: {} }))).toThrow(/versión/)
  })
  it('sanea datos hostiles y descarta registros ilegibles', () => {
    const b = buildBackup(sample())
    const raw = JSON.parse(JSON.stringify(b))
    raw.data.docs.push({ id: 'x', kind: 'weird' }, 42, null)
    raw.data.docs[0].notes = { evil: true }
    raw.data.docs[0].lines[0].vat = '99'
    raw.data.settings.logo = 'javascript:alert(1)'
    const p = parseBackup(JSON.stringify(raw))
    expect(p.discarded).toBe(3)
    expect(p.data.docs[0].notes).toBe('')
    expect(p.data.docs[0].lines[0].vat).toBe('21')
    expect(p.data.settings.logo).toBeUndefined()
  })
  it('fusionar no destruye: conserva lo existente, añade lo nuevo y no pisa facturas emitidas', () => {
    const cur = sample()
    const inc = sample()
    inc.docs = [{ ...inc.docs[0], id: cur.docs[0].id, notes: 'cambiada', updatedAt: '2999-01-01T00:00:00Z' }, full({ id: 'nueva', number: 'F-2026-0004', status: 'issued' }), full({ id: 'choque', number: 'F-2026-0003', status: 'issued' })]
    const r = mergeData(cur, inc)
    expect(r.data.docs.find((d) => d.id === cur.docs[0].id)!.notes).toBe('')
    expect(r.addedDocs).toBe(1)
    expect(r.conflicts).toHaveLength(1)
    expect(r.data.docs.map((d) => d.id)).not.toContain('choque')
    expect(r.data.settings.counters['invoice:F-2026']).toBe(4)
  })
})

describe('persistencia IndexedDB', () => {
  it('guarda y recupera tras reabrir la base (simula recargar)', async () => {
    const kv = await openKv()
    expect(kv.mode).toBe('indexeddb')
    const data = { docs: [full()], n: 1 }
    await kv.setMany({ docs: data.docs, n: data.n })
    const kv2 = await openKv()
    expect(await kv2.get('docs')).toEqual(data.docs)
    await kv2.clear()
    expect(await kv2.get('docs')).toBeUndefined()
  })
})
