import { useState, useRef, useCallback } from 'react'
import { Link } from 'react-router-dom'
import {
  generateGuestInvoice,
  downloadPdf,
  downloadXml,
  type GuestInvoiceRequest,
} from '../../api/public'

// ── Types ─────────────────────────────────────────────────────────────────────

interface LineInput {
  id: string
  description: string
  quantity: string
  unitPrice: string
  taxRate: string
  discountRate: string
  withholdingRate: string
}

interface FormData {
  // Emisor
  issuerName: string
  issuerTaxId: string
  issuerTradeName: string
  issuerAddress: string
  issuerPostalCode: string
  issuerCity: string
  issuerProvinceCode: string
  issuerIban: string
  issuerEmail: string
  // Factura
  invoiceNumber: string
  seriesCode: string
  issueDate: string
  invoiceType: 'F1' | 'F2'
  // Receptor
  customerName: string
  customerTaxId: string
  customerAddress: string
  // Extras
  notes: string
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const newLine = (): LineInput => ({
  id: crypto.randomUUID(),
  description: '',
  quantity: '1',
  unitPrice: '',
  taxRate: '21',
  discountRate: '0',
  withholdingRate: '0',
})

const today = () => new Date().toISOString().slice(0, 10)

function computeLine(l: LineInput) {
  const qty        = parseFloat(l.quantity)      || 0
  const unitPrice  = parseFloat(l.unitPrice)     || 0
  const taxRate    = parseFloat(l.taxRate)        || 0
  const discRate   = parseFloat(l.discountRate)  || 0
  const withhRate  = parseFloat(l.withholdingRate) || 0
  const gross      = qty * unitPrice
  const discount   = Math.round(gross * discRate / 100 * 100) / 100
  const taxable    = gross - discount
  const tax        = Math.round(taxable * taxRate / 100 * 100) / 100
  const withholding = Math.round(taxable * withhRate / 100 * 100) / 100
  const total      = taxable + tax - withholding
  return { gross, discount, taxable, tax, withholding, total }
}

const fmt = (n: number) =>
  n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'

// ── Component ─────────────────────────────────────────────────────────────────

const initial: FormData = {
  issuerName: '', issuerTaxId: '', issuerTradeName: '',
  issuerAddress: '', issuerPostalCode: '', issuerCity: '',
  issuerProvinceCode: '', issuerIban: '', issuerEmail: '',
  invoiceNumber: '001', seriesCode: 'FACT',
  issueDate: today(), invoiceType: 'F1',
  customerName: '', customerTaxId: '', customerAddress: '',
  notes: '',
}

export default function QuickInvoicePage() {
  const [form, setForm]       = useState<FormData>(initial)
  const [lines, setLines]     = useState<LineInput[]>([newLine()])
  const [logoBase64, setLogo] = useState<string | null>(null)
  const [logoPreview, setLogoPreview] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState<string | null>(null)
  const [result, setResult]   = useState<{ pdfBase64: string; xml: string; fileName: string } | null>(null)
  const logoRef               = useRef<HTMLInputElement>(null)

  // ── Field updaters ─────────────────────────────────────────────────────────

  const set = useCallback(
    (field: keyof FormData) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm(f => ({ ...f, [field]: e.target.value })),
    []
  )

  const updateLine = (id: string, field: keyof LineInput, value: string) =>
    setLines(ls => ls.map(l => (l.id === id ? { ...l, [field]: value } : l)))

  const addLine    = () => setLines(ls => [...ls, newLine()])
  const removeLine = (id: string) => setLines(ls => ls.length > 1 ? ls.filter(l => l.id !== id) : ls)

  // ── Logo ───────────────────────────────────────────────────────────────────

  const onLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 1_000_000) { setError('El logo no puede superar 1 MB.'); return }
    const reader = new FileReader()
    reader.onload = ev => {
      const b64 = ev.target?.result as string
      setLogo(b64)
      setLogoPreview(b64)
    }
    reader.readAsDataURL(file)
  }

  // ── Totals ─────────────────────────────────────────────────────────────────

  const computed       = lines.map(computeLine)
  const totalTaxable   = computed.reduce((s, c) => s + c.taxable, 0)
  const totalTax       = computed.reduce((s, c) => s + c.tax, 0)
  const totalWithh     = computed.reduce((s, c) => s + c.withholding, 0)
  const totalAmount    = computed.reduce((s, c) => s + c.total, 0)
  const taxGroups      = lines.reduce((g, l, i) => {
    const rate = `IVA ${l.taxRate}%`
    g[rate] = (g[rate] ?? 0) + computed[i].tax
    return g
  }, {} as Record<string, number>)

  // ── Submit ─────────────────────────────────────────────────────────────────

  const handleGenerate = async () => {
    setError(null)
    setLoading(true)
    setResult(null)
    try {
      const payload: GuestInvoiceRequest = {
        invoiceNumber: form.invoiceNumber.trim(),
        seriesCode:    form.seriesCode.trim(),
        issueDate:     new Date(form.issueDate).toISOString(),
        invoiceType:   form.invoiceType,
        issuer: {
          taxId:        form.issuerTaxId.trim(),
          name:         form.issuerName.trim(),
          tradeName:    form.issuerTradeName.trim() || undefined,
          address:      form.issuerAddress.trim(),
          postalCode:   form.issuerPostalCode.trim(),
          city:         form.issuerCity.trim(),
          provinceCode: form.issuerProvinceCode.trim(),
          iban:         form.issuerIban.trim() || undefined,
          email:        form.issuerEmail.trim() || undefined,
        },
        customer: {
          name:    form.customerName.trim(),
          taxId:   form.customerTaxId.trim() || undefined,
          address: form.customerAddress.trim() || undefined,
        },
        lines: lines.map(l => ({
          description:         l.description.trim(),
          quantity:            parseFloat(l.quantity) || 0,
          unitPriceWithoutTax: parseFloat(l.unitPrice) || 0,
          taxType:             'IVA',
          taxRate:             parseFloat(l.taxRate) || 0,
          discountRate:        parseFloat(l.discountRate) || 0,
          withholdingRate:     parseFloat(l.withholdingRate) || 0,
        })),
        notes:      form.notes.trim() || undefined,
        logoBase64: logoBase64 ?? undefined,
      }
      const res = await generateGuestInvoice(payload)
      setResult(res)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error al generar la factura.')
    } finally {
      setLoading(false)
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Nav */}
      <nav className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between sticky top-0 z-10 shadow-sm">
        <span className="text-xl font-bold text-blue-700">facturas<span className="text-gray-400">.app</span></span>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-gray-500 hidden sm:block">Sin registro · PDF + Facturae XML gratuitos</span>
          <Link to="/login" className="text-blue-700 font-medium hover:underline">Iniciar sesión</Link>
        </div>
      </nav>

      <div className="max-w-5xl mx-auto px-4 py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Crea tu factura</h1>
          <p className="text-gray-500 text-sm mt-1">Sin registro · Descarga tu PDF y XML Facturae al instante</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* ── FORM ── */}
          <div className="lg:col-span-2 space-y-5">

            {/* Logo */}
            <Section title="Logo (opcional)">
              <div
                className="border-2 border-dashed border-gray-200 rounded-lg p-4 text-center cursor-pointer hover:border-blue-400 transition-colors"
                onClick={() => logoRef.current?.click()}
              >
                {logoPreview
                  ? <img src={logoPreview} alt="Logo" className="h-16 mx-auto object-contain" />
                  : <p className="text-gray-400 text-sm">Haz clic para subir tu logo (PNG/JPG, máx. 1 MB)</p>
                }
              </div>
              <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={onLogoChange} />
              {logoPreview && (
                <button
                  className="text-xs text-red-500 hover:underline mt-1"
                  onClick={() => { setLogo(null); setLogoPreview(null) }}
                >
                  Eliminar logo
                </button>
              )}
            </Section>

            {/* Emisor */}
            <Section title="Tus datos (Emisor)">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="NIF / CIF *" value={form.issuerTaxId} onChange={set('issuerTaxId')} placeholder="B12345678" />
                <Field label="Nombre / Razón social *" value={form.issuerName} onChange={set('issuerName')} placeholder="Mi Empresa SL" />
                <Field label="Nombre comercial" value={form.issuerTradeName} onChange={set('issuerTradeName')} placeholder="Opcional" />
                <Field label="Dirección *" value={form.issuerAddress} onChange={set('issuerAddress')} placeholder="Calle Mayor 1" />
                <Field label="Código postal *" value={form.issuerPostalCode} onChange={set('issuerPostalCode')} placeholder="28001" />
                <Field label="Ciudad *" value={form.issuerCity} onChange={set('issuerCity')} placeholder="Madrid" />
                <Field label="Cód. provincia *" value={form.issuerProvinceCode} onChange={set('issuerProvinceCode')} placeholder="28" />
                <Field label="IBAN (pago)" value={form.issuerIban} onChange={set('issuerIban')} placeholder="ES91 2100..." />
                <Field label="Email" value={form.issuerEmail} onChange={set('issuerEmail')} placeholder="info@empresa.com" />
              </div>
            </Section>

            {/* Datos de la factura */}
            <Section title="Datos de la factura">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-xs font-medium text-gray-600 block mb-1">Tipo *</label>
                  <select
                    value={form.invoiceType}
                    onChange={set('invoiceType')}
                    className="w-full border border-gray-200 rounded-md px-2 py-1.5 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="F1">F1 – Completa</option>
                    <option value="F2">F2 – Simplificada</option>
                  </select>
                </div>
                <Field label="Serie *" value={form.seriesCode} onChange={set('seriesCode')} placeholder="FACT" />
                <Field label="Número *" value={form.invoiceNumber} onChange={set('invoiceNumber')} placeholder="001" />
                <div>
                  <label className="text-xs font-medium text-gray-600 block mb-1">Fecha *</label>
                  <input
                    type="date"
                    value={form.issueDate}
                    onChange={set('issueDate')}
                    className="w-full border border-gray-200 rounded-md px-2 py-1.5 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            </Section>

            {/* Receptor */}
            <Section title={`Receptor ${form.invoiceType === 'F1' ? '' : '(opcional para F2)'}`}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {form.invoiceType === 'F1' && (
                  <Field label="NIF / CIF *" value={form.customerTaxId} onChange={set('customerTaxId')} placeholder="A98765432" />
                )}
                <Field label={`Nombre ${form.invoiceType === 'F1' ? '*' : ''}`} value={form.customerName} onChange={set('customerName')} placeholder="Cliente SA" />
                <Field label="Dirección" value={form.customerAddress} onChange={set('customerAddress')} placeholder="Av. Principal 5" />
              </div>
            </Section>

            {/* Líneas */}
            <Section title="Líneas">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-blue-700 text-white">
                      {['Descripción', 'Cant.', 'P. Unit. (s/IVA)', 'IVA %', 'Desc. %', 'IRPF %', 'Total', ''].map(h => (
                        <th key={h} className="px-2 py-2 text-left font-medium">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l, i) => {
                      const c = computed[i]
                      return (
                        <tr key={l.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                          <td className="px-1 py-1">
                            <input
                              value={l.description}
                              onChange={e => updateLine(l.id, 'description', e.target.value)}
                              placeholder="Descripción del servicio"
                              className="w-full border border-gray-200 rounded px-2 py-1 text-xs focus:ring-1 focus:ring-blue-400 focus:outline-none min-w-[160px]"
                            />
                          </td>
                          <td className="px-1 py-1"><LineNumInput id={l.id} field="quantity" value={l.quantity} onChange={updateLine} /></td>
                          <td className="px-1 py-1"><LineNumInput id={l.id} field="unitPrice" value={l.unitPrice} onChange={updateLine} placeholder="0,00" /></td>
                          <td className="px-1 py-1">
                            <select
                              value={l.taxRate}
                              onChange={e => updateLine(l.id, 'taxRate', e.target.value)}
                              className="border border-gray-200 rounded px-1 py-1 text-xs w-full focus:ring-1 focus:ring-blue-400 focus:outline-none"
                            >
                              {['0', '4', '10', '21'].map(r => <option key={r} value={r}>{r}%</option>)}
                            </select>
                          </td>
                          <td className="px-1 py-1"><LineNumInput id={l.id} field="discountRate" value={l.discountRate} onChange={updateLine} /></td>
                          <td className="px-1 py-1"><LineNumInput id={l.id} field="withholdingRate" value={l.withholdingRate} onChange={updateLine} /></td>
                          <td className="px-1 py-1 text-right font-medium whitespace-nowrap">{fmt(c.total)}</td>
                          <td className="px-1 py-1">
                            <button
                              onClick={() => removeLine(l.id)}
                              className="text-red-400 hover:text-red-600 px-1"
                              title="Eliminar línea"
                            >✕</button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <button
                onClick={addLine}
                className="mt-2 text-sm text-blue-600 hover:underline font-medium"
              >
                + Añadir línea
              </button>
            </Section>

            {/* Notas */}
            <Section title="Notas (opcional)">
              <textarea
                value={form.notes}
                onChange={set('notes')}
                rows={2}
                placeholder="Forma de pago, condiciones, etc."
                className="w-full border border-gray-200 rounded-md px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none resize-none"
              />
            </Section>
          </div>

          {/* ── PANEL TOTALES + ACCIÓN ── */}
          <div className="lg:col-span-1">
            <div className="sticky top-20 space-y-4">
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
                <h3 className="font-semibold text-gray-800 mb-4 text-sm">Resumen</h3>

                <div className="space-y-1 text-sm">
                  <TotalRow label="Base imponible" value={fmt(totalTaxable)} />
                  {Object.entries(taxGroups).map(([label, amount]) => (
                    <TotalRow key={label} label={label} value={fmt(amount)} />
                  ))}
                  {totalWithh > 0 && (
                    <TotalRow label="IRPF (retención)" value={`- ${fmt(totalWithh)}`} muted />
                  )}
                </div>

                <div className="border-t border-gray-200 mt-3 pt-3">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-gray-900">TOTAL</span>
                    <span className="font-bold text-lg text-blue-700">{fmt(totalAmount)}</span>
                  </div>
                </div>

                {error && (
                  <div className="mt-3 bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-700">
                    {error}
                  </div>
                )}

                {/* Generate button */}
                {!result && (
                  <button
                    onClick={handleGenerate}
                    disabled={loading}
                    className="mt-4 w-full bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white font-semibold py-2.5 rounded-lg text-sm transition-colors"
                  >
                    {loading ? 'Generando…' : '⬇ Generar factura'}
                  </button>
                )}

                {/* Download buttons */}
                {result && (
                  <div className="mt-4 space-y-2">
                    <button
                      onClick={() => downloadPdf(result.pdfBase64, result.fileName)}
                      className="w-full bg-blue-700 hover:bg-blue-800 text-white font-semibold py-2.5 rounded-lg text-sm transition-colors"
                    >
                      📄 Descargar PDF
                    </button>
                    <button
                      onClick={() => downloadXml(result.xml, result.fileName)}
                      className="w-full bg-white hover:bg-gray-50 border border-blue-300 text-blue-700 font-semibold py-2.5 rounded-lg text-sm transition-colors"
                    >
                      📋 Descargar XML (Facturae)
                    </button>
                    <button
                      onClick={() => setResult(null)}
                      className="w-full text-xs text-gray-400 hover:text-gray-600 mt-1"
                    >
                      Modificar y regenerar
                    </button>
                  </div>
                )}
              </div>

              {/* Compliance upsell */}
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-xs text-blue-800">
                <p className="font-semibold mb-1">¿Necesitas VeriFactu?</p>
                <p className="text-blue-600">
                  Este documento no está registrado en la AEAT. Activa el{' '}
                  <Link to="/register" className="underline font-medium">Plan Compliance</Link>{' '}
                  para hash chain, QR fiscal y trazabilidad oficial.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Sub-components ────────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
      <h2 className="text-sm font-semibold text-gray-700 mb-3 uppercase tracking-wide">{title}</h2>
      {children}
    </div>
  )
}

function Field({
  label, value, onChange, placeholder,
}: {
  label: string
  value: string
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  placeholder?: string
}) {
  return (
    <div>
      <label className="text-xs font-medium text-gray-600 block mb-1">{label}</label>
      <input
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className="w-full border border-gray-200 rounded-md px-2 py-1.5 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
      />
    </div>
  )
}

function LineNumInput({
  id, field, value, onChange, placeholder,
}: {
  id: string
  field: keyof LineInput
  value: string
  onChange: (id: string, field: keyof LineInput, value: string) => void
  placeholder?: string
}) {
  return (
    <input
      type="number"
      value={value}
      onChange={e => onChange(id, field, e.target.value)}
      placeholder={placeholder ?? '0'}
      step="any"
      className="border border-gray-200 rounded px-2 py-1 text-xs w-20 focus:ring-1 focus:ring-blue-400 focus:outline-none"
    />
  )
}

function TotalRow({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className={`flex justify-between ${muted ? 'text-gray-400' : 'text-gray-700'}`}>
      <span>{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  )
}
