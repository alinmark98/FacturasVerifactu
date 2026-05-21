import { useState, useRef, useCallback, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Trash2, Download, FilePlus, ArrowRight } from 'lucide-react'
import { Icon } from '../../components/ui/Icon'
import { Input } from '../../components/ui/Input'
import { validateEmail, validateTaxId, validatePostalCode } from '../../utils/validators'
import { buildGuestQuotePdfBlob } from '../../utils/pdfExport'

// ── Types ─────────────────────────────────────────────────────────────────────

interface LineInput {
  id: string
  description: string
  quantity: string
  unitPrice: string
  taxRate: string
  discountRate: string
}

interface FormData {
  issuerName: string
  issuerTaxId: string
  issuerTradeName: string
  issuerAddress: string
  issuerPostalCode: string
  issuerCity: string
  issuerIban: string
  issuerEmail: string
  quoteReference: string
  issueDate: string
  validUntil: string
  customerName: string
  customerTaxId: string
  customerAddress: string
  notes: string
}

type FieldErrors = Partial<Record<keyof FormData, string>>

interface Result {
  pdfBlob: Blob
  pdfUrl: string
  fileName: string
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const newLine = (): LineInput => ({
  id: crypto.randomUUID(),
  description: '',
  quantity: '1',
  unitPrice: '',
  taxRate: '21',
  discountRate: '0',
})

const today = () => new Date().toISOString().slice(0, 10)

const addDays = (days: number) => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

function computeLine(l: LineInput) {
  const qty      = parseFloat(l.quantity)     || 0
  const unitPrice= parseFloat(l.unitPrice)    || 0
  const taxRate  = parseFloat(l.taxRate)       || 0
  const discRate = parseFloat(l.discountRate) || 0
  const gross    = qty * unitPrice
  const discount = Math.round(gross * discRate / 100 * 100) / 100
  const taxable  = gross - discount
  const tax      = Math.round(taxable * taxRate / 100 * 100) / 100
  const total    = taxable + tax
  return { gross, discount, taxable, tax, total }
}

const fmt = (n: number) =>
  n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'

const initial: FormData = {
  issuerName: '', issuerTaxId: '', issuerTradeName: '',
  issuerAddress: '', issuerPostalCode: '', issuerCity: '',
  issuerIban: '', issuerEmail: '',
  quoteReference: 'PRES-001',
  issueDate: today(), validUntil: addDays(30),
  customerName: '', customerTaxId: '', customerAddress: '',
  notes: '',
}

// ── Draft persistence (localStorage, 7-day TTL) ──────────────────────────────

const STORAGE_KEY = 'guest_quote_draft'
const STORAGE_TTL = 7 * 24 * 60 * 60 * 1000

function loadDraft(): { form: FormData; lines: LineInput[] } | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const { form, lines, savedAt } = JSON.parse(raw)
    if (Date.now() - savedAt > STORAGE_TTL) {
      localStorage.removeItem(STORAGE_KEY)
      return null
    }
    if (!form || !Array.isArray(lines) || lines.length === 0) return null
    return { form, lines }
  } catch {
    return null
  }
}

function saveDraft(form: FormData, lines: LineInput[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ form, lines, savedAt: Date.now() }))
}

function clearDraftStorage() {
  localStorage.removeItem(STORAGE_KEY)
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function QuickQuotePage() {
  const [view, setView]               = useState<'step1' | 'step2' | 'preview'>('step1')
  const [form, setForm]               = useState<FormData>(() => loadDraft()?.form ?? initial)
  const [lines, setLines]             = useState<LineInput[]>(() => loadDraft()?.lines ?? [newLine()])
  const [logoBase64, setLogo]         = useState<string | null>(null)
  const [logoPreview, setLogoPreview] = useState<string | null>(null)
  const [logoCompressing, setLogoCompressing] = useState(false)
  const [loading, setLoading]         = useState(false)
  const [error, setError]             = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [result, setResult]           = useState<Result | null>(null)
  const logoRef                       = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const url = result?.pdfUrl
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [result?.pdfUrl])

  useEffect(() => {
    const id = setTimeout(() => saveDraft(form, lines), 600)
    return () => clearTimeout(id)
  }, [form, lines])

  const set = useCallback(
    (field: keyof FormData) =>
      (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        setForm(f => ({ ...f, [field]: e.target.value }))
        setFieldErrors(f => { const n = { ...f }; delete n[field]; return n })
      },
    []
  )

  const updateLine = (id: string, field: keyof LineInput, value: string) => {
    setLines(ls => ls.map(l => (l.id === id ? { ...l, [field]: value } : l)))
  }

  const addLine    = () => setLines(ls => [...ls, newLine()])
  const removeLine = (id: string) => setLines(ls => ls.length > 1 ? ls.filter(l => l.id !== id) : ls)

  const onLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 50 * 1024 * 1024) { setError('El logo no puede superar 50 MB.'); return }
    setLogoCompressing(true)
    setError(null)
    try {
      const compressed = await compressImage(file)
      setLogo(compressed)
      setLogoPreview(compressed)
    } catch {
      setError('No se pudo procesar la imagen.')
    } finally {
      setLogoCompressing(false)
    }
  }

  const computed     = lines.map(computeLine)
  const totalTaxable = computed.reduce((s, c) => s + c.taxable, 0)
  const totalTax     = computed.reduce((s, c) => s + c.tax, 0)
  const totalAmount  = computed.reduce((s, c) => s + c.total, 0)
  const taxGroups    = lines.reduce((g, l, i) => {
    const rate = `IVA ${l.taxRate}%`
    g[rate] = (g[rate] ?? 0) + computed[i].tax
    return g
  }, {} as Record<string, number>)

  const validate = (): boolean => {
    const errs: FieldErrors = {}
    if (!form.issuerTaxId.trim())
      errs.issuerTaxId = 'Obligatorio'
    else if (!validateTaxId(form.issuerTaxId.trim()))
      errs.issuerTaxId = 'Formato de NIF/CIF/NIE no válido'
    if (!form.issuerName.trim())       errs.issuerName       = 'Obligatorio'
    if (!form.issuerAddress.trim())    errs.issuerAddress    = 'Obligatorio'
    if (!form.issuerPostalCode.trim())
      errs.issuerPostalCode = 'Obligatorio'
    else if (!validatePostalCode(form.issuerPostalCode.trim()))
      errs.issuerPostalCode = 'CP no válido (01000–52999)'
    if (!form.issuerCity.trim())       errs.issuerCity       = 'Obligatorio'
    if (!form.quoteReference.trim())   errs.quoteReference   = 'Obligatorio'
    if (!form.customerName.trim())     errs.customerName     = 'Obligatorio'
    if (form.issuerEmail.trim() && !validateEmail(form.issuerEmail.trim()))
      errs.issuerEmail = 'Email no válido'
    setFieldErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleGenerate = async () => {
    if (!validate()) return
    setError(null)
    setLoading(true)
    try {
      const pdfBlob = await buildGuestQuotePdfBlob({
        issuerName:       form.issuerName,
        issuerTaxId:      form.issuerTaxId,
        issuerTradeName:  form.issuerTradeName || undefined,
        issuerAddress:    form.issuerAddress,
        issuerPostalCode: form.issuerPostalCode,
        issuerCity:       form.issuerCity,
        issuerEmail:      form.issuerEmail || undefined,
        issuerIban:       form.issuerIban || undefined,
        quoteReference:   form.quoteReference,
        issueDate:        form.issueDate,
        validUntil:       form.validUntil || undefined,
        customerName:     form.customerName,
        customerTaxId:    form.customerTaxId || undefined,
        customerAddress:  form.customerAddress || undefined,
        notes:            form.notes || undefined,
        lines: lines.map((l, i) => ({
          description:  l.description,
          quantity:     parseFloat(l.quantity) || 0,
          unitPrice:    parseFloat(l.unitPrice) || 0,
          taxRate:      parseFloat(l.taxRate) || 0,
          discountRate: parseFloat(l.discountRate) || 0,
          taxable:      computed[i].taxable,
          tax:          computed[i].tax,
          total:        computed[i].total,
        })),
        logoBase64: logoBase64 || undefined,
      })
      const pdfUrl  = URL.createObjectURL(pdfBlob)
      const fileName = `presupuesto-${form.quoteReference.replace(/[^a-zA-Z0-9-]/g, '-')}`
      setResult({ pdfBlob, pdfUrl, fileName })
      setView('preview')
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error al generar el presupuesto.')
    } finally {
      setLoading(false)
    }
  }

  const handleNew = () => {
    clearDraftStorage()
    setResult(null)
    setForm(initial)
    setLines([newLine()])
    setLogo(null)
    setLogoPreview(null)
    setFieldErrors({})
    setError(null)
    setView('step1')
  }

  const validateStep1 = useCallback((): boolean => {
    const errs: FieldErrors = {}
    if (!form.issuerTaxId.trim())
      errs.issuerTaxId = 'Obligatorio'
    else if (!validateTaxId(form.issuerTaxId.trim()))
      errs.issuerTaxId = 'Formato de NIF/CIF/NIE no válido'
    if (!form.issuerName.trim())       errs.issuerName       = 'Obligatorio'
    if (!form.issuerAddress.trim())    errs.issuerAddress    = 'Obligatorio'
    if (!form.issuerPostalCode.trim())
      errs.issuerPostalCode = 'Obligatorio'
    else if (!validatePostalCode(form.issuerPostalCode.trim()))
      errs.issuerPostalCode = 'CP no válido (01000–52999)'
    if (!form.issuerCity.trim())       errs.issuerCity       = 'Obligatorio'
    if (!form.quoteReference.trim())   errs.quoteReference   = 'Obligatorio'
    if (!form.issueDate)               errs.issueDate        = 'Obligatorio'
    if (form.issuerEmail.trim() && !validateEmail(form.issuerEmail.trim()))
      errs.issuerEmail = 'Email no válido'
    setFieldErrors(errs)
    return Object.keys(errs).length === 0
  }, [form])

  const handleContinue = useCallback(() => {
    if (validateStep1()) {
      setFieldErrors({})
      setView('step2')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, [validateStep1])

  const handleDownloadPdf = () => {
    if (!result) return
    const a = document.createElement('a')
    a.href     = result.pdfUrl
    a.download = `${result.fileName}.pdf`
    a.click()
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-background">
      {/* Nav */}
      <nav className="bg-surface-container-lowest border-b border-outline-variant/10 px-6 py-3 flex items-center justify-between sticky top-0 z-10 backdrop-blur-md">
        <span className="text-[15px] font-bold text-on-surface tracking-tight">
          facturas<span className="text-on-surface-variant font-normal">.app</span>
        </span>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-on-surface-variant hidden sm:block text-[13px]">
            Sin registro · PDF gratuito
          </span>
          {view !== 'preview' && (form.issuerName || lines.some(l => l.description)) && (
            <button
              onClick={handleNew}
              className="text-[12px] text-on-surface-variant/60 hover:text-error transition-colors"
              title="Borrar borrador guardado"
            >
              Limpiar
            </button>
          )}
          <Link
            to="/login"
            className="text-[13px] font-semibold text-primary hover:text-primary/80 transition-colors"
          >
            Iniciar sesión
          </Link>
        </div>
      </nav>

      <div className="max-w-5xl mx-auto px-4 py-10">
        {/* Page title */}
        <div className="mb-8">
          <h1 className="text-2xl sm:text-[2.75rem] font-semibold tracking-[-0.04em] leading-none text-on-surface">
            {view === 'preview' ? form.quoteReference : 'Crea tu presupuesto'}
          </h1>
          <p className="text-[13px] text-on-surface-variant mt-2">
            {view === 'preview'
              ? `${form.issuerName} · ${new Date(form.issueDate).toLocaleDateString('es-ES')}`
              : view === 'step2' && form.issuerName
              ? `${form.issuerName} · ${form.quoteReference}`
              : 'Sin registro · Descarga tu presupuesto en PDF al instante'}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* ── LEFT: steps or preview ── */}
          <div className="lg:col-span-2">

            {/* Step indicator */}
            {view !== 'preview' && (
              <div className="flex items-center justify-center gap-3 mb-8">
                <button
                  onClick={() => view === 'step2' && setView('step1')}
                  disabled={view === 'step1'}
                  className={`flex items-center gap-2 text-[13px] font-semibold transition-colors ${
                    view === 'step1' ? 'text-on-surface cursor-default' : 'text-on-surface-variant/60 hover:text-on-surface-variant'
                  }`}
                >
                  <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                    view === 'step1' ? 'bg-primary text-white' : 'bg-surface-container-high text-on-surface-variant'
                  }`}>1</span>
                  Tus datos
                </button>
                <div className="w-10 h-px bg-outline-variant/20 flex-shrink-0" />
                <span className={`flex items-center gap-2 text-[13px] font-semibold ${
                  view === 'step2' ? 'text-on-surface' : 'text-on-surface-variant/30'
                }`}>
                  <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                    view === 'step2' ? 'bg-primary text-white' : 'bg-surface-container-high text-on-surface-variant/30'
                  }`}>2</span>
                  El presupuesto
                </span>
              </div>
            )}

            <AnimatePresence mode="wait">
              {view === 'step1' ? (
                <motion.div
                  key="step1"
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  transition={{ duration: 0.15 }}
                  className="space-y-4"
                >
                  {/* Logo */}
                  <Card>
                    <SectionHeader title="Logo (opcional)" />
                    <div
                      className="border-2 border-dashed border-outline-variant/40 rounded-xl p-6 text-center cursor-pointer hover:border-primary/40 hover:bg-primary-fixed/10 transition-all"
                      onClick={() => !logoCompressing && logoRef.current?.click()}
                    >
                      {logoCompressing ? (
                        <div className="flex flex-col items-center gap-2">
                          <div className="h-5 w-5 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
                          <p className="text-[12px] text-on-surface-variant">Comprimiendo imagen…</p>
                        </div>
                      ) : logoPreview ? (
                        <img src={logoPreview} alt="Logo" className="h-16 mx-auto object-contain" />
                      ) : (
                        <p className="text-[13px] text-on-surface-variant">
                          Haz clic para subir tu logo{' '}
                          <span className="text-on-surface-variant/60">(PNG/JPG, máx. 50 MB — se comprime automáticamente)</span>
                        </p>
                      )}
                    </div>
                    <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={onLogoChange} />
                    {logoPreview && !logoCompressing && (
                      <button
                        className="text-[12px] text-error hover:text-error/80 mt-2 transition-colors"
                        onClick={() => { setLogo(null); setLogoPreview(null) }}
                      >
                        Eliminar logo
                      </button>
                    )}
                  </Card>

                  {/* Emisor */}
                  <Card>
                    <SectionHeader title="Tus datos (Emisor)" />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input label="NIF / CIF" required placeholder="B12345678"
                        value={form.issuerTaxId}      onChange={set('issuerTaxId')}
                        error={fieldErrors.issuerTaxId} />
                      <Input label="Nombre / Razón social" required placeholder="Mi Empresa SL"
                        value={form.issuerName}        onChange={set('issuerName')}
                        error={fieldErrors.issuerName} />
                      <Input label="Nombre comercial" placeholder="Opcional"
                        value={form.issuerTradeName}   onChange={set('issuerTradeName')} />
                      <Input label="Dirección" required placeholder="Calle Mayor 1"
                        value={form.issuerAddress}     onChange={set('issuerAddress')}
                        error={fieldErrors.issuerAddress} />
                      <Input label="Código postal" required placeholder="28001"
                        value={form.issuerPostalCode}  onChange={set('issuerPostalCode')}
                        error={fieldErrors.issuerPostalCode} />
                      <Input label="Ciudad" required placeholder="Madrid"
                        value={form.issuerCity}        onChange={set('issuerCity')}
                        error={fieldErrors.issuerCity} />
                      <Input label="IBAN (pago)" placeholder="ES91 2100..."
                        value={form.issuerIban}        onChange={set('issuerIban')} />
                      <Input label="Email" type="email" placeholder="info@empresa.com"
                        value={form.issuerEmail}       onChange={set('issuerEmail')} />
                    </div>
                  </Card>

                  {/* Datos del presupuesto */}
                  <Card>
                    <SectionHeader title="Datos del presupuesto" />
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <Input label="Referencia" required placeholder="PRES-001"
                        value={form.quoteReference} onChange={set('quoteReference')}
                        error={fieldErrors.quoteReference} />
                      <Input label="Fecha" required type="date"
                        value={form.issueDate}      onChange={set('issueDate')}
                        error={fieldErrors.issueDate} />
                      <Input label="Válido hasta" type="date"
                        value={form.validUntil}     onChange={set('validUntil')} />
                    </div>
                  </Card>

                  {/* Continuar — mobile CTA */}
                  <div className="flex justify-end lg:hidden">
                    <button
                      onClick={handleContinue}
                      className="flex items-center gap-2 bg-primary text-white font-semibold px-6 py-3 rounded-full text-[13.5px] hover:brightness-110 transition-all"
                    >
                      Continuar
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </motion.div>
              ) : view === 'step2' ? (
                <motion.div
                  key="step2"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  transition={{ duration: 0.15 }}
                  className="space-y-4"
                >
                  {/* Cliente */}
                  <Card>
                    <SectionHeader title="Cliente" />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input label="Nombre / Razón social" required placeholder="Cliente SA"
                        value={form.customerName}    onChange={set('customerName')}
                        error={fieldErrors.customerName} />
                      <Input label="NIF / CIF" placeholder="A98765432"
                        value={form.customerTaxId}   onChange={set('customerTaxId')} />
                      <Input label="Dirección" placeholder="Av. Principal 5"
                        value={form.customerAddress} onChange={set('customerAddress')} />
                    </div>
                  </Card>

                  {/* Líneas */}
                  <Card>
                    <div className="flex items-center justify-between mb-6">
                      <SectionHeader title="Líneas" noMargin />
                      <button
                        onClick={addLine}
                        className="flex items-center gap-1.5 text-[13px] text-primary font-semibold hover:text-primary/80 transition-colors"
                      >
                        <Icon name="add" size={16} className="text-primary" />
                        Añadir línea
                      </button>
                    </div>

                    <div className="grid grid-cols-[1fr_72px_96px_80px_32px] gap-2 mb-2 px-0.5">
                      {['Descripción', 'Cant.', 'Precio', 'IVA', ''].map(h => (
                        <span key={h} className="text-[11px] text-on-surface-variant font-medium">{h}</span>
                      ))}
                    </div>

                    <AnimatePresence>
                      {lines.map((l, i) => {
                        const c = computed[i]
                        return (
                          <motion.div
                            key={l.id}
                            initial={{ opacity: 0, y: -6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.15 }}
                            className="mb-3"
                          >
                            {/* Main row */}
                            <div className="grid grid-cols-[1fr_72px_96px_80px_32px] gap-2 items-start">
                              <input
                                value={l.description}
                                onChange={e => updateLine(l.id, 'description', e.target.value)}
                                placeholder="Descripción del servicio"
                                className="h-12 w-full rounded-xl border border-outline-variant/20 bg-surface-container-lowest px-3 text-[13px] text-on-surface placeholder:text-on-surface-variant/40 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                              />
                              <input
                                type="number"
                                value={l.quantity}
                                onChange={e => updateLine(l.id, 'quantity', e.target.value)}
                                placeholder="1"
                                step="any"
                                className="h-12 w-full rounded-xl border border-outline-variant/20 bg-surface-container-lowest px-2 text-[13px] text-on-surface placeholder:text-on-surface-variant/40 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                              />
                              <div className="relative">
                                <input
                                  type="number"
                                  value={l.unitPrice}
                                  onChange={e => updateLine(l.id, 'unitPrice', e.target.value)}
                                  placeholder="0,00"
                                  step="any"
                                  className="h-12 w-full rounded-xl border border-outline-variant/20 bg-surface-container-lowest pl-3 pr-7 text-[13px] text-on-surface placeholder:text-on-surface-variant/40 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                                />
                                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant/40 text-[12px] pointer-events-none">€</span>
                              </div>
                              <select
                                value={l.taxRate}
                                onChange={e => updateLine(l.id, 'taxRate', e.target.value)}
                                className="h-12 w-full rounded-xl border border-outline-variant/20 bg-surface-container-lowest px-2 text-[13px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                              >
                                {['0', '4', '10', '21'].map(r => <option key={r} value={r}>{r}%</option>)}
                              </select>
                              <button
                                onClick={() => removeLine(l.id)}
                                disabled={lines.length === 1}
                                className="h-12 w-8 flex items-center justify-center rounded-xl text-on-surface-variant/30 hover:text-error hover:bg-error-container transition-colors disabled:opacity-20 disabled:cursor-not-allowed"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            {/* Descuento row */}
                            <div className="grid grid-cols-[1fr_72px_96px_80px_32px] gap-2 mt-1.5">
                              <div />
                              <div />
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] text-on-surface-variant/50 whitespace-nowrap">Dto. %</span>
                                <input
                                  type="number"
                                  value={l.discountRate}
                                  onChange={e => updateLine(l.id, 'discountRate', e.target.value)}
                                  step="any"
                                  className="h-7 w-full rounded-lg border border-outline-variant/15 bg-surface-container-lowest px-2 text-[12px] text-on-surface focus:outline-none focus:ring-1 focus:ring-primary/20 focus:border-primary transition-all"
                                />
                              </div>
                              <div className="col-span-2" />
                            </div>

                            {/* Line subtotal */}
                            <div className="flex justify-end mt-1">
                              <span className="text-[11px] text-on-surface-variant/50 tabular-nums">
                                {fmt(c.total)}
                              </span>
                            </div>
                          </motion.div>
                        )
                      })}
                    </AnimatePresence>

                    {/* Totals */}
                    <div className="mt-4 pt-5 border-t border-outline-variant/10 space-y-2 text-[13.5px]">
                      <div className="flex justify-between text-on-surface-variant">
                        <span>Base imponible</span>
                        <span className="font-medium text-on-surface tabular-nums">{fmt(totalTaxable)}</span>
                      </div>
                      {Object.entries(taxGroups).map(([label, amount]) => (
                        <div key={label} className="flex justify-between text-on-surface-variant">
                          <span>{label}</span>
                          <span className="font-medium text-on-surface tabular-nums">{fmt(amount)}</span>
                        </div>
                      ))}
                      <div className="flex justify-between text-[15px] font-semibold text-on-surface pt-3 border-t border-outline-variant/10">
                        <span>Total</span>
                        <span className="tabular-nums">{fmt(totalAmount)}</span>
                      </div>
                    </div>
                  </Card>

                  {/* Notas */}
                  <Card>
                    <SectionHeader title="Notas (opcional)" />
                    <textarea
                      value={form.notes}
                      onChange={set('notes')}
                      rows={2}
                      placeholder="Condiciones, forma de pago, observaciones…"
                      className="w-full rounded-lg border border-outline-variant/20 bg-surface-container-lowest px-3 py-2.5 text-[13px] text-on-surface placeholder:text-on-surface-variant/40 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all resize-none"
                    />
                  </Card>
                </motion.div>
              ) : (
                /* ── PDF preview ── */
                <motion.div
                  key="preview"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="rounded-xl overflow-hidden border border-outline-variant/10 bg-[#f1f3f4]"
                  style={{ height: 'calc(100vh - 11rem)' }}
                >
                  <iframe
                    src={result?.pdfUrl}
                    className="w-full h-full border-0"
                    title={`Presupuesto ${form.quoteReference}`}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* ── RIGHT: totals + actions ── */}
          <div className="lg:col-span-1 lg:pt-14">
            <div className="sticky top-20 space-y-4">
              <Card>
                <SectionHeader title="Resumen" />

                <div className="space-y-1.5 text-[13.5px]">
                  <div className="flex justify-between text-on-surface-variant">
                    <span>Base imponible</span>
                    <span className="font-medium text-on-surface tabular-nums">{fmt(totalTaxable)}</span>
                  </div>
                  {Object.entries(taxGroups).map(([label, amount]) => (
                    <div key={label} className="flex justify-between text-on-surface-variant">
                      <span>{label}</span>
                      <span className="font-medium text-on-surface tabular-nums">{fmt(amount)}</span>
                    </div>
                  ))}
                </div>

                <div className="border-t border-outline-variant/10 mt-3 pt-3">
                  <div className="flex justify-between items-center text-[15px] font-semibold text-on-surface">
                    <span>Total</span>
                    <span className="tabular-nums">{fmt(totalAmount)}</span>
                  </div>
                </div>

                <AnimatePresence mode="wait">
                  {view === 'step1' ? (
                    <motion.div
                      key="step1-actions"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.15 }}
                    >
                      {Object.keys(fieldErrors).length > 0 && (
                        <p className="mt-3 text-[12px] text-red-500">
                          Completa los campos marcados para continuar.
                        </p>
                      )}
                      <button
                        onClick={handleContinue}
                        className="mt-4 w-full flex items-center justify-center gap-2 bg-primary text-white font-semibold py-3 rounded-full text-[13.5px] hover:brightness-110 transition-all"
                      >
                        Continuar
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </motion.div>
                  ) : view === 'step2' ? (
                    <motion.div
                      key="step2-actions"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.15 }}
                    >
                      {Object.keys(fieldErrors).length > 0 && (
                        <p className="mt-3 text-[12px] text-red-500">
                          Completa los campos marcados para continuar.
                        </p>
                      )}

                      {error && (
                        <div className="mt-3 bg-error-container rounded-xl px-3.5 py-2.5 text-[12px] text-error">
                          {error}
                        </div>
                      )}

                      <button
                        onClick={handleGenerate}
                        disabled={loading}
                        className="mt-4 w-full flex items-center justify-center gap-2 bg-primary text-white font-semibold py-3 rounded-full text-[13.5px] hover:brightness-110 transition-all disabled:opacity-60"
                      >
                        {loading ? (
                          <>
                            <div className="h-4 w-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                            Generando…
                          </>
                        ) : (
                          'Generar presupuesto'
                        )}
                      </button>
                      <button
                        onClick={() => setView('step1')}
                        className="mt-2 w-full text-[12px] text-on-surface-variant hover:text-on-surface transition-colors py-1.5"
                      >
                        ← Volver a tus datos
                      </button>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="preview-actions"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.15 }}
                      className="mt-4 space-y-2"
                    >
                      <button
                        onClick={handleDownloadPdf}
                        className="w-full flex items-center justify-center gap-2 bg-primary text-white font-semibold py-3 rounded-full text-[13.5px] hover:brightness-110 transition-all"
                      >
                        <Download className="h-4 w-4" />
                        Descargar PDF
                      </button>
                      <div className="flex gap-2 pt-1">
                        <button
                          onClick={() => setView('step2')}
                          className="flex-1 text-[12px] text-on-surface-variant hover:text-on-surface transition-colors py-1.5"
                        >
                          Editar presupuesto
                        </button>
                        <span className="text-outline-variant/30 text-[12px] py-1.5">·</span>
                        <button
                          onClick={handleNew}
                          className="flex-1 flex items-center justify-center gap-1 text-[12px] text-primary font-semibold hover:text-primary/80 transition-colors py-1.5"
                        >
                          <FilePlus className="h-3.5 w-3.5" />
                          Nuevo presupuesto
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </Card>

              {/* Guest → cuenta funnel */}
              {view === 'preview' && (
                <div className="rounded-xl border border-primary/25 bg-gradient-to-br from-primary/5 to-primary/10 p-4 space-y-3">
                  <div>
                    <p className="text-[13px] font-bold text-on-surface mb-0.5">
                      Gestiona tus presupuestos
                    </p>
                    <p className="text-[12px] text-on-surface-variant leading-relaxed">
                      Con una cuenta puedes convertir presupuestos en facturas, gestionar clientes y activar VeriFactu.
                    </p>
                  </div>
                  <Link
                    to={`/register?name=${encodeURIComponent(form.issuerName)}&taxId=${encodeURIComponent(form.issuerTaxId)}&email=${encodeURIComponent(form.issuerEmail)}`}
                    className="flex items-center justify-center gap-2 w-full bg-primary text-white font-semibold py-2.5 rounded-lg text-[13px] hover:brightness-110 transition-all"
                  >
                    Crear cuenta gratuita
                  </Link>
                  <p className="text-[11px] text-on-surface-variant text-center">
                    Sin tarjeta · Plan Starter gratis
                  </p>
                </div>
              )}

              {/* Also create invoice CTA */}
              {view !== 'preview' && (
                <div className="bg-surface-container-low border border-outline-variant/20 rounded-xl p-4">
                  <p className="text-[12px] font-semibold text-on-surface mb-1">¿Necesitas una factura?</p>
                  <p className="text-[12px] text-on-surface-variant leading-relaxed mb-3">
                    También puedes crear facturas con PDF y XML Facturae sin registro.
                  </p>
                  <Link
                    to="/factura"
                    className="block text-center text-[12px] font-semibold text-primary hover:underline"
                  >
                    Crear factura gratis →
                  </Link>
                </div>
              )}
            </div>
          </div>

        </div>
      </div>
    </div>
  )
}

// ── Sub-components ────────────────────────────────────────────────────────────

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-surface-container-lowest rounded-xl p-8 border border-outline-variant/10">
      {children}
    </div>
  )
}

function SectionHeader({ title, noMargin }: { title: string; noMargin?: boolean }) {
  return (
    <div className={`flex items-center gap-3 ${noMargin ? '' : 'mb-5'}`}>
      <div className="w-1 h-6 bg-primary rounded-full flex-shrink-0" />
      <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">{title}</p>
    </div>
  )
}

function compressImage(file: File, maxDimension = 800, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(url)
      let { width, height } = img
      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.round(height * maxDimension / width)
          width  = maxDimension
        } else {
          width  = Math.round(width * maxDimension / height)
          height = maxDimension
        }
      }
      const canvas = document.createElement('canvas')
      canvas.width  = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) { reject(new Error('canvas not supported')); return }
      ctx.drawImage(img, 0, 0, width, height)
      resolve(canvas.toDataURL('image/jpeg', quality))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('load failed')) }
    img.src = url
  })
}
