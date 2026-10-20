import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, Copy, Download, Eye, FileText, Lock, MoreHorizontal, Pencil, Printer, Receipt, Trash2, TriangleAlert, UserCheck, Users } from 'lucide-react'
import { computeTotals } from '../domain/calc'
import { duplicateDocument, isPartyEmpty, partyFromClient, quoteToInvoice } from '../domain/docs'
import { formatMoney } from '../domain/money'
import { findNumberClash } from '../domain/numbering'
import { newDocument } from '../domain/docs'
import { PAYMENT_LABELS, type Client, type Doc, type DocKind, type PaymentMethod } from '../domain/types'
import { validateDocument } from '../domain/validation'
import { commonNotes, findExistingClient, lastDocForRecipient, suggestClients } from '../intel/suggestions'
import { buildView, fmtDate } from '../pdf/model'
import { unsupportedChars } from '../pdf/buildPdf'
import { useStore } from '../storage/store'
import { AutoInput, Field, StatusChip, TextField, useConfirm, useToast, type FieldMsg } from '../ui/kit'
import { go, href } from '../ui/router'
import { DocPreview } from './DocPreview'
import { LinesEditor } from './LinesEditor'
import { PartyFields } from './PartyFields'
import { downloadPdf, printPdf } from './pdfActions'

const hasContent = (d: Doc): boolean => !!(d.recipient.name.trim() || d.lines.some((l) => l.description.trim() || l.unitPrice.trim()))

export function EditorPage({ kind, id }: { kind?: DocKind; id?: string }) {
  const { data, saveDoc, deleteDoc } = useStore()
  const { settings } = data
  const toast = useToast()
  const confirm = useConfirm()

  const [doc, setDoc] = useState<Doc | null>(() => {
    if (id) {
      const found = data.docs.find((d) => d.id === id)
      return found ? (found.status === 'issued' ? found : { ...found, issuer: { ...settings.issuer } }) : null
    }
    return newDocument(kind!, settings, data.docs)
  })
  const [attempted, setAttempted] = useState(false)
  const [tab, setTab] = useState<'edit' | 'preview'>('edit')
  const [busy, setBusy] = useState<null | 'pdf' | 'print'>(null)
  const [menu, setMenu] = useState(false)
  const [clientQuery, setClientQuery] = useState('')
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const urlSynced = useRef(!!id)
  const lastSaved = useRef<string>(doc ? JSON.stringify(doc) : '')

  const locked = doc?.status === 'issued' && doc.kind === 'invoice'
  const all = data.docs
  const validation = useMemo(() => (doc ? validateDocument(doc, all) : { errors: [], warnings: [] }), [doc, all])
  const totals = useMemo(() => (doc ? computeTotals(doc) : null), [doc])
  const view = useMemo(() => (doc ? buildView(doc, settings.accent, settings.logo) : null), [doc, settings.accent, settings.logo])

  const issue = useCallback((field: string): FieldMsg | undefined => {
    const e = validation.errors.find((i) => i.field === field)
    if (e && attempted) return { kind: 'error', message: e.message }
    const w = validation.warnings.find((i) => i.field === field)
    return w ? { kind: 'warning', message: w.message } : undefined
  }, [validation, attempted])

  // ── Autoguardado de borradores (sin "aprender": eso ocurre al guardar/descargar) ──
  useEffect(() => {
    if (!doc || locked || !hasContent(doc)) return
    const snap = JSON.stringify(doc)
    if (snap === lastSaved.current) return
    const t = setTimeout(() => {
      const saved = saveDoc(doc, false)
      lastSaved.current = snap
      setSavedAt(new Date(saved.updatedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }))
      if (!urlSynced.current) { history.replaceState(null, '', href.doc(doc.id)); urlSynced.current = true }
    }, 700)
    return () => clearTimeout(t)
  }, [doc, locked, saveDoc])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (doc && !locked && hasContent(doc) && JSON.stringify(doc) !== lastSaved.current) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [doc, locked])

  if (!doc || !totals || !view) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <h1 className="text-xl font-semibold">No encontramos este documento</h1>
        <p className="mt-2 text-ink-soft">Puede que se haya eliminado o que pertenezca a otro navegador. Los datos solo existen en el dispositivo donde se crearon.</p>
        <a className="btn-primary mt-6" href={href.home}>Volver al inicio</a>
      </div>
    )
  }

  const isInvoice = doc.kind === 'invoice'
  const set = (p: Partial<Doc>) => setDoc((d) => (d ? { ...d, ...p } : d))
  const label = isInvoice ? 'factura' : 'presupuesto'
  const issuerIncomplete = !doc.issuer.name.trim() || (isInvoice && (!doc.issuer.taxId.trim() || !doc.issuer.address.trim()))

  // ── Cliente ────────────────────────────────────────────────────────────────
  const clientMatches = suggestClients(data.clients, doc.recipient.name)
    .filter((c) => !(c.name === doc.recipient.name && c.taxId === doc.recipient.taxId))
  const existing = findExistingClient(data.clients, doc.recipient)
  const existingDiffers = existing && (existing.name !== doc.recipient.name || (!doc.recipient.address && existing.address))
  const lastForClient = lastDocForRecipient(all.filter((d) => d.id !== doc.id), doc.recipient)
  const savedClients = (() => {
    const fold = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    const q = fold(clientQuery.trim())
    return [...data.clients]
      .filter((c) => !q || fold(`${c.name} ${c.taxId} ${c.city}`).includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
      .slice(0, 50)
  })()
  const pickClient = (c: Client) => set({ recipient: partyFromClient(c) })
  const copyFromLast = () => {
    if (!lastForClient) return
    const onlyEmpty = doc.lines.every((l) => !l.description.trim() && !l.unitPrice.trim())
    const fresh = lastForClient.lines.map((l) => ({ ...l, id: crypto.randomUUID() }))
    set({
      lines: onlyEmpty ? fresh : [...doc.lines, ...fresh], irpf: lastForClient.irpf, exemptionNote: lastForClient.exemptionNote || doc.exemptionNote,
      paymentMethod: lastForClient.paymentMethod || doc.paymentMethod, paymentDetails: lastForClient.paymentDetails || doc.paymentDetails,
    })
    toast({ kind: 'ok', text: `Conceptos copiados de ${lastForClient.number}. Revisa precios y cantidades.` })
  }

  // ── Acciones ───────────────────────────────────────────────────────────────
  const firstErrorScroll = () => {
    const el = document.querySelector<HTMLElement>('[aria-invalid="true"]') ?? document.querySelector<HTMLElement>('[role="alert"]')
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el?.focus?.()
  }

  const save = () => {
    const saved = saveDoc(doc, true)
    lastSaved.current = JSON.stringify(doc)
    setSavedAt(new Date(saved.updatedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }))
    if (!urlSynced.current) { history.replaceState(null, '', href.doc(doc.id)); urlSynced.current = true }
    toast({ kind: 'ok', text: `${isInvoice ? 'Factura' : 'Presupuesto'} guardado en este dispositivo.` })
  }

  const finalize = async (): Promise<Doc | null> => {
    setAttempted(true)
    if (validation.errors.length) {
      setTab('edit')
      toast({ kind: 'error', text: `Faltan ${validation.errors.length} datos para generar el documento. Revisa los campos marcados.` })
      setTimeout(firstErrorScroll, 50)
      return null
    }
    if (isInvoice && doc.status !== 'issued') {
      const ok = await confirm({
        title: `Emitir la factura ${doc.number}`,
        body: (
          <div className="space-y-2">
            <p>Al emitirla, la factura queda <b>bloqueada</b> en este dispositivo y su número ({doc.number}) no se podrá reutilizar. Para corregirla tendrás que emitir otra factura (por ejemplo, rectificativa).</p>
            <p className="text-xs text-ink-mute">«Emitir» aquí solo significa que das la factura por definitiva en esta app. No se envía ni se registra en ningún sitio.</p>
          </div>
        ),
        confirmLabel: 'Emitir y descargar',
      })
      if (!ok) return null
    }
    const now = new Date().toISOString()
    const next: Doc = isInvoice
      ? { ...doc, status: 'issued', issuedAt: doc.issuedAt ?? now, downloadedAt: now }
      : { ...doc, status: 'generated', downloadedAt: now }
    const saved = saveDoc(next, true)
    setDoc(saved)
    lastSaved.current = JSON.stringify(saved)
    if (!urlSynced.current) { history.replaceState(null, '', href.doc(saved.id)); urlSynced.current = true }
    return saved
  }

  const onDownload = async () => {
    setBusy('pdf')
    try {
      const target = locked ? doc : await finalize()
      if (!target) return
      await downloadPdf(target, settings)
      if (locked && !doc.downloadedAt) { const s = saveDoc({ ...doc, downloadedAt: new Date().toISOString() }, false); setDoc(s) }
      toast({ kind: 'ok', text: 'PDF descargado. Revisa tu carpeta de descargas.' })
    } catch (e) {
      toast({ kind: 'error', text: `No se pudo generar el PDF: ${(e as Error).message}` })
    } finally { setBusy(null) }
  }

  /** Descarga el PDF de una factura sin emitirla (no la bloquea ni consume el número). */
  const onDownloadDraft = async () => {
    setBusy('pdf')
    try {
      await downloadPdf(doc, settings)
      toast({ kind: 'ok', text: 'PDF descargado. La factura sigue como borrador, sin emitir.' })
    } catch (e) {
      toast({ kind: 'error', text: `No se pudo generar el PDF: ${(e as Error).message}` })
    } finally { setBusy(null) }
  }

  const onPrint = async () => {
    setMenu(false)
    setBusy('print')
    try {
      const target = locked ? doc : await finalize()
      if (target) await printPdf(target, settings)
    } catch (e) { toast({ kind: 'error', text: `No se pudo preparar la impresión: ${(e as Error).message}` }) } finally { setBusy(null) }
  }

  const onDuplicate = () => {
    setMenu(false)
    const copy = duplicateDocument(doc, settings, all)
    saveDoc(copy, false)
    toast({ kind: 'ok', text: `Copia creada como borrador (${copy.number}).` })
    go(href.doc(copy.id))
  }

  const onConvert = async () => {
    setMenu(false)
    const prior = all.find((d) => d.sourceQuoteId === doc.id)
    const ok = await confirm({
      title: 'Convertir el presupuesto en factura',
      body: (
        <div className="space-y-2">
          <p>Se creará un <b>borrador de factura</b> con el cliente, los conceptos y los importes de este presupuesto. El presupuesto no se modifica.</p>
          <p>Antes de emitirla revisarás el número y las fechas.</p>
          {doc.quoteOutcome !== 'accepted' && <p className="rounded-lg bg-amber-50 p-2 text-amber-900">Este presupuesto no está marcado como «aceptado por el cliente». Puedes continuar igualmente si así lo has decidido.</p>}
          {prior && <p className="rounded-lg bg-amber-50 p-2 text-amber-900">Ya existe la factura {prior.number} creada desde este presupuesto.</p>}
        </div>
      ),
      confirmLabel: 'Crear borrador de factura',
    })
    if (!ok) return
    const inv = quoteToInvoice(doc, settings, all)
    saveDoc(inv, false)
    toast({ kind: 'ok', text: `Borrador de factura ${inv.number} creado.` })
    go(href.doc(inv.id))
  }

  const onDelete = async () => {
    setMenu(false)
    const ok = await confirm({
      title: `Eliminar ${label} ${doc.number}`,
      body: <p>{doc.status === 'issued' && isInvoice ? `Esta factura ya está emitida. Se eliminará SOLO la copia guardada en este dispositivo; el número ${doc.number} no se reutilizará, pero quedará un hueco en tu numeración. ` : ''}Esta acción no se puede deshacer (si tienes una copia de seguridad, podrás recuperarla desde ahí).</p>,
      confirmLabel: 'Eliminar', danger: true,
    })
    if (!ok) return
    lastSaved.current = JSON.stringify(doc)
    deleteDoc(doc.id)
    toast({ kind: 'info', text: 'Documento eliminado.' })
    go(href.home)
  }

  const clash = findNumberClash(all, doc)
  const source = doc.sourceQuoteId ? all.find((d) => d.id === doc.sourceQuoteId) : undefined
  const unsup = unsupportedChars([doc.issuer.name, doc.recipient.name, doc.notes, ...doc.lines.map((l) => l.description)].join(' '))

  return (
    <div className="mx-auto max-w-[1280px] px-4 pb-28 pt-4 sm:px-6 lg:pb-10">
      {/* Cabecera */}
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <a href={href.home} className="icon-btn -ml-2 shrink-0" aria-label="Volver al inicio"><ArrowLeft size={18} /></a>
        <div className="min-w-0 basis-[calc(100%-3rem)] sm:basis-0 sm:flex-1">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold">
            {isInvoice ? 'Factura' : 'Presupuesto'} <span className="whitespace-nowrap text-ink-soft">{doc.number}</span>
            <StatusChip kind={doc.kind} status={doc.status} />
            {doc.downloadedAt && <span className="chip bg-stone-100 text-stone-600">PDF descargado</span>}
          </h1>
          <p className="text-xs text-ink-mute" aria-live="polite">
            {locked ? 'Emitida por ti: bloqueada para evitar cambios.' : savedAt ? `Borrador guardado automáticamente a las ${savedAt}` : 'Los cambios se guardan solos en este dispositivo.'}
            {source && <> · Creada desde <a className="underline" href={href.doc(source.id)}>{source.number}</a></>}
          </p>
        </div>
        <div className="relative ml-auto flex w-full items-center justify-between gap-2 sm:ml-0 sm:w-auto sm:justify-end">
          <div className="lg:hidden">
            <div role="tablist" className="inline-flex rounded-lg border border-line bg-white p-0.5 text-sm">
              <button role="tab" aria-selected={tab === 'edit'} className={`rounded-md px-3 py-1.5 ${tab === 'edit' ? 'bg-ink text-white' : 'text-ink-soft'}`} onClick={() => setTab('edit')}><Pencil size={14} className="mr-1 inline" />Editar</button>
              <button role="tab" aria-selected={tab === 'preview'} className={`rounded-md px-3 py-1.5 ${tab === 'preview' ? 'bg-ink text-white' : 'text-ink-soft'}`} onClick={() => setTab('preview')}><Eye size={14} className="mr-1 inline" />Vista previa</button>
            </div>
          </div>
          <button className="btn-secondary btn-sm" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}><MoreHorizontal size={16} /> Más</button>
          {menu && (
            <div role="menu" className="pop absolute right-0 top-11 z-30 w-64 rounded-xl border border-line bg-white p-1 shadow-lg" onMouseLeave={() => setMenu(false)}>
              <MenuItem icon={<Copy size={15} />} onClick={onDuplicate}>Duplicar como borrador</MenuItem>
              {!isInvoice && <MenuItem icon={<Receipt size={15} />} onClick={onConvert}>Convertir en factura…</MenuItem>}
              <MenuItem icon={<Printer size={15} />} onClick={onPrint}>Imprimir</MenuItem>
              <MenuItem icon={<Trash2 size={15} />} danger onClick={onDelete}>Eliminar…</MenuItem>
            </div>
          )}
        </div>
      </div>

      {locked && (
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <Lock size={18} className="mt-0.5 shrink-0" />
          <div>Factura emitida el {fmtDate((doc.issuedAt ?? doc.updatedAt).slice(0, 10))}. No se puede modificar. Puedes descargarla, imprimirla o <button className="font-semibold underline" onClick={onDuplicate}>duplicarla como borrador</button> para crear otra.</div>
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,640px)_minmax(0,1fr)]">
        {/* Columna de edición */}
        <div className={`${tab === 'preview' ? 'hidden lg:block' : ''} space-y-5`}>
          {issuerIncomplete && !locked && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <TriangleAlert size={18} className="mt-0.5 shrink-0" />
              <div>Faltan tus datos de emisor{isInvoice ? ' (nombre, NIF y dirección son obligatorios en una factura)' : ''}. <a className="font-semibold underline" href={href.settings}>Completarlos en Ajustes</a></div>
            </div>
          )}
          {unsup.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              El PDF no puede mostrar estos caracteres con exactitud: <b>{unsup.slice(0, 8).join(' ')}</b>. Se sustituirán por la letra más parecida.
            </div>
          )}

          <Card title="Cliente" subtitle={isInvoice && !doc.simplified ? 'Para una factura completa necesitas su NIF y dirección.' : undefined}>
            {!locked && data.clients.length > 0 && (
              <div className="mb-4">
                <Field label="Elegir cliente guardado">
                  {({ id }) => (
                    <AutoInput id={id} value={clientQuery} onChange={setClientQuery} suggestions={savedClients} placeholder={`Buscar entre tus ${data.clients.length} clientes (nombre, NIF o ciudad)`}
                      onPick={(c: Client) => { pickClient(c); setClientQuery('') }}
                      renderItem={(c: Client) => (<div className="flex justify-between gap-3"><span className="flex min-w-0 items-center gap-2"><Users size={14} className="shrink-0 text-ink-mute" /><span className="truncate font-medium">{c.name}</span></span><span className="shrink-0 text-xs text-ink-mute">{c.taxId || c.city}</span></div>)} />
                  )}
                </Field>
              </div>
            )}
            {isInvoice && (
              <label className="mb-3 flex items-center gap-2 text-sm">
                <input type="checkbox" checked={doc.simplified} disabled={locked} onChange={(e) => set({ simplified: e.target.checked })} className="h-4 w-4 rounded border-stone-300" />
                Factura simplificada (sin datos del cliente)
              </label>
            )}
            {issue('simplified') && <p className="mb-2 text-xs text-amber-700">{issue('simplified')!.message}</p>}
            <PartyFields prefix="recipient" value={doc.recipient} onChange={(p) => set({ recipient: p })} issue={issue} disabled={locked} required={isInvoice && !doc.simplified}
              nameSlot={
                <Field label={doc.simplified ? 'Nombre del cliente' : 'Nombre o razón social'} optional={doc.simplified} msg={issue('recipient.name')}>
                  {({ id, describedBy, invalid }) => (
                    <AutoInput id={id} value={doc.recipient.name} onChange={(v) => set({ recipient: { ...doc.recipient, name: v } })} suggestions={locked ? [] : clientMatches}
                      onPick={pickClient} invalid={invalid} describedBy={describedBy} placeholder="Empieza a escribir para buscar entre tus clientes" disabled={locked}
                      renderItem={(c: Client) => (<div className="flex justify-between gap-3"><span className="truncate font-medium">{c.name}</span><span className="shrink-0 text-xs text-ink-mute">{c.taxId || c.city}</span></div>)} />
                  )}
                </Field>
              } />
            {!locked && existingDiffers && existing && (
              <p className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-brand-soft p-2 text-sm text-brand-dark">
                <UserCheck size={16} /> Ya tienes guardado a <b>{existing.name}</b> con ese NIF.
                <button type="button" className="font-semibold underline" onClick={() => pickClient(existing)}>Usar sus datos</button>
              </p>
            )}
            {!locked && lastForClient && doc.lines.every((l) => !l.description.trim()) && (
              <p className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-brand-soft p-2 text-sm text-brand-dark">
                Último documento para este cliente: <b>{lastForClient.number}</b> ({lastForClient.lines.filter((l) => l.description).length} conceptos).
                <button type="button" className="font-semibold underline" onClick={copyFromLast}>Copiar sus conceptos</button>
              </p>
            )}
            {!locked && isPartyEmpty(doc.recipient) && data.clients.length > 0 && <p className="mt-2 text-xs text-ink-mute">Tienes {data.clients.length} {data.clients.length === 1 ? 'cliente guardado' : 'clientes guardados'}: escribe su nombre o NIF para reutilizarlo.</p>}
          </Card>

          <Card title="Datos del documento">
            <fieldset disabled={locked} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <TextField label="Número" value={doc.number} onChange={(v) => set({ number: v })} msg={issue('number')} />
              <Field label="Fecha de emisión" msg={issue('issueDate')}>
                {({ id, invalid }) => <input id={id} type="date" className={`input ${invalid ? 'input-error' : ''}`} value={doc.issueDate} onChange={(e) => set({ issueDate: e.target.value })} />}
              </Field>
              {isInvoice ? (
                <Field label="Vencimiento" optional msg={issue('dueDate')}>{({ id }) => <input id={id} type="date" className="input" value={doc.dueDate} onChange={(e) => set({ dueDate: e.target.value })} />}</Field>
              ) : (
                <Field label="Válido hasta" optional msg={issue('validUntil')}>{({ id }) => <input id={id} type="date" className="input" value={doc.validUntil} onChange={(e) => set({ validUntil: e.target.value })} />}</Field>
              )}
              {isInvoice && (
                <Field className="col-span-2 sm:col-span-1" label="Fecha de operación" optional hint="Solo si es distinta de la de emisión.">
                  {({ id }) => <input id={id} type="date" className="input" value={doc.operationDate} onChange={(e) => set({ operationDate: e.target.value })} />}
                </Field>
              )}
              {!isInvoice && (
                <Field className="col-span-2 sm:col-span-2" label="Estado del presupuesto" hint="Lo decides tú; la app no puede saber si el cliente lo ha aceptado.">
                  {({ id }) => (
                    <select id={id} className="input" value={doc.quoteOutcome} onChange={(e) => set({ quoteOutcome: e.target.value as Doc['quoteOutcome'] })}>
                      <option value="pending">Pendiente de respuesta</option><option value="accepted">Aceptado por el cliente</option><option value="rejected">Rechazado</option>
                    </select>
                  )}
                </Field>
              )}
            </fieldset>
            {clash && <p className="mt-2 text-xs text-amber-700">Ya existe otro documento con este número ({clash.status === 'draft' ? 'borrador' : 'generado'}).</p>}
            {issue('duplicate') && <p className="mt-2 text-xs text-amber-700">{issue('duplicate')!.message}</p>}
          </Card>

          <Card title="Conceptos">
            <LinesEditor lines={doc.lines} onChange={(lines) => set({ lines })} concepts={data.concepts} settings={settings} issue={issue} disabled={locked} />
          </Card>

          <Card title="Impuestos y pago">
            <fieldset disabled={locked} className="space-y-4">
              <div>
                <span className="label">Retención de IRPF</span>
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Retención de IRPF">
                  {[['', 'Ninguna'], ['7', '7 %'], ['15', '15 %']].map(([v, l]) => {
                    const on = (doc.irpf.trim() === '' || doc.irpf === '0' ? '' : doc.irpf) === v
                    return <button key={v} type="button" aria-pressed={on} onClick={() => set({ irpf: v })} className={`rounded-full border px-3.5 py-1.5 text-sm ${on ? 'border-brand bg-brand-soft font-semibold text-brand-dark' : 'border-stone-300 bg-white text-ink-soft hover:bg-stone-50'}`}>{l}</button>
                  })}
                  <div className="flex items-center gap-1"><input aria-label="Otro porcentaje de retención" inputMode="decimal" placeholder="Otro %" className={`input w-24 ${issue('irpf') ? 'input-error' : ''}`} value={['', '0', '7', '15'].includes(doc.irpf) ? '' : doc.irpf} onChange={(e) => set({ irpf: e.target.value })} /></div>
                </div>
                {issue('irpf') && <p className="mt-1 text-xs text-red-600">{issue('irpf')!.message}</p>}
                <p className="mt-1 text-xs text-ink-mute">Solo si tu cliente debe retenerte IRPF (p. ej. profesionales a empresas). Pregunta a tu asesor cuál te corresponde.</p>
              </div>
              {totals.hasExempt && (
                <Field label="Causa de la exención o no sujeción" msg={issue('exemptionNote')}>
                  {({ id, describedBy, invalid }) => <textarea id={id} rows={2} aria-describedby={describedBy} className={`input ${invalid ? 'input-error' : ''}`} placeholder="Ej.: Exenta de IVA, art. 20.1.__ de la Ley 37/1992" value={doc.exemptionNote} onChange={(e) => set({ exemptionNote: e.target.value })} />}
                </Field>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Forma de pago" optional>
                  {({ id }) => (
                    <select id={id} className="input" value={doc.paymentMethod} onChange={(e) => set({ paymentMethod: e.target.value as PaymentMethod })}>
                      {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((m) => <option key={m} value={m}>{PAYMENT_LABELS[m]}</option>)}
                    </select>
                  )}
                </Field>
                <Field label="Datos de pago (IBAN, etc.)" optional>
                  {({ id }) => <input id={id} className="input" value={doc.paymentDetails} onChange={(e) => set({ paymentDetails: e.target.value })} placeholder="ES00 0000 0000 0000 0000 0000" />}
                </Field>
              </div>
            </fieldset>
          </Card>

          <Card title={isInvoice ? 'Notas' : 'Condiciones y notas'}>
            <Field label={isInvoice ? 'Notas' : 'Condiciones comerciales'} optional>
              {({ id }) => <textarea id={id} rows={3} disabled={locked} className="input" value={doc.notes} onChange={(e) => set({ notes: e.target.value })} placeholder={isInvoice ? 'Observaciones para el cliente' : 'Plazo de entrega, forma de pago, garantías…'} />}
            </Field>
            {!locked && !doc.notes.trim() && (() => {
              const common = commonNotes(all.filter((d) => d.id !== doc.id), doc.kind)
              return common.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-mute">
                  Usadas antes:
                  {common.map((n) => <button key={n} type="button" className="max-w-xs truncate rounded-full border border-stone-300 bg-white px-3 py-1 text-ink-soft hover:bg-stone-50" title={n} onClick={() => set({ notes: n })}>{n}</button>)}
                </div>
              )
            })()}
          </Card>

          {attempted && validation.errors.length > 0 && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <b>Para generar el documento falta:</b>
              <ul className="mt-1 list-disc pl-5">{validation.errors.map((e, i) => <li key={i}>{e.message}</li>)}</ul>
            </div>
          )}
        </div>

        {/* Columna de vista previa */}
        <div className={`${tab === 'edit' ? 'hidden lg:block' : ''}`}>
          <div className="lg:sticky lg:top-4">
            <div className="mb-2 flex items-center justify-between text-xs text-ink-mute"><span className="inline-flex items-center gap-1"><FileText size={13} /> Vista previa</span><span>El PDF puede paginar distinto</span></div>
            <DocPreview view={view} />
          </div>
        </div>
      </div>

      {/* Barra de acciones fija */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 backdrop-blur lg:static lg:mt-6 lg:border-0 lg:bg-transparent lg:backdrop-blur-none">
        <div className="mx-auto flex max-w-[1280px] items-center gap-3 px-4 py-3 sm:px-6 lg:px-0 lg:py-0">
          <div className="min-w-0 flex-1 lg:max-w-[640px]">
            <div className="truncate text-[11px] uppercase tracking-wide text-ink-mute">{isInvoice ? 'Total factura' : 'Total presupuestado'}</div>
            <div className="whitespace-nowrap text-xl font-bold tabular-nums" data-testid="grand-total">{formatMoney(totals.total)}</div>
          </div>
          {!locked && <button className="btn-secondary" onClick={save} aria-label="Guardar"><Check size={16} /><span className="hidden sm:inline"> Guardar</span></button>}
          {isInvoice && !locked && <button className="btn-secondary" onClick={onDownloadDraft} disabled={busy !== null} aria-label="Descargar PDF sin emitir" title="Descargar PDF sin emitir la factura"><Download size={16} /><span className="hidden sm:inline"> PDF sin emitir</span></button>}
          <button className="btn-primary" onClick={onDownload} disabled={busy !== null} data-testid="primary-action">
            {busy === 'pdf' ? 'Generando…' : (<><Download size={16} /> {locked ? 'Descargar PDF' : isInvoice ? <>Emitir<span className="hidden sm:inline">&nbsp;y descargar PDF</span><span className="sm:hidden">&nbsp;PDF</span></> : 'Descargar PDF'}</>)}
          </button>
        </div>
      </div>
    </div>
  )
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="card p-5">
      <h2 className="section-title">{title}</h2>
      {subtitle && <p className="mb-3 text-xs text-ink-mute">{subtitle}</p>}
      <div className={subtitle ? '' : 'mt-3'}>{children}</div>
    </section>
  )
}

function MenuItem({ icon, children, onClick, danger }: { icon: React.ReactNode; children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return <button role="menuitem" onClick={onClick} className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-stone-100 ${danger ? 'text-red-600' : ''}`}>{icon}{children}</button>
}

