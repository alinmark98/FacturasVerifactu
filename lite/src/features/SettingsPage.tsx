import { useEffect, useRef, useState } from 'react'
import { Download, HardDrive, ImagePlus, Trash2, Upload } from 'lucide-react'
import { formatNumber } from '../domain/numbering'
import { isValidIban, isValidSpanishTaxId } from '../domain/nif'
import { PAYMENT_LABELS, VAT_OPTIONS, type NumberingConfig, type PaymentMethod, type Settings, type VatCode } from '../domain/types'
import { backupFileName, buildBackup, ImportError, mergeData, parseBackup, type ParsedBackup } from '../storage/backup'
import { useStore } from '../storage/store'
import { Field, Modal, TextField, useConfirm, useToast, type FieldMsg } from '../ui/kit'
import { href } from '../ui/router'
import { compressLogo } from './logo'
import { PartyFields } from './PartyFields'

const ACCENTS = ['#1d4ed8', '#0f766e', '#7c3aed', '#be123c', '#c2410c', '#0f172a']

export function SettingsPage() {
  const store = useStore()
  const { data } = store
  const s = data.settings
  const toast = useToast()
  const confirm = useConfirm()
  const fileRef = useRef<HTMLInputElement>(null)
  const logoRef = useRef<HTMLInputElement>(null)
  const [incoming, setIncoming] = useState<ParsedBackup | null>(null)
  const up = (p: Partial<Settings>) => store.updateSettings(p)

  useEffect(() => { if (location.hash.includes('backup')) document.getElementById('backup')?.scrollIntoView() }, [])

  const issuerIssue = (field: string): FieldMsg | undefined => {
    const k = field.replace('issuer.', '')
    if (k === 'taxId' && s.issuer.taxId.trim() && s.issuer.country === 'ES' && !isValidSpanishTaxId(s.issuer.taxId)) return { kind: 'warning', message: 'El NIF/CIF no supera la comprobación del dígito de control. Revísalo.' }
    return undefined
  }

  const exportData = () => {
    const blob = new Blob([JSON.stringify(buildBackup(data), null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = backupFileName(); document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
    up({ lastBackupAt: new Date().toISOString() })
    toast({ kind: 'ok', text: 'Copia descargada. Guárdala en un lugar seguro (nube, USB…).' })
  }

  const onFile = async (f: File | undefined) => {
    if (!f) return
    try {
      if (f.size > 50 * 1024 * 1024) throw new ImportError('El archivo es demasiado grande para ser una copia de esta aplicación.')
      setIncoming(parseBackup(await f.text()))
    } catch (e) {
      toast({ kind: 'error', text: e instanceof ImportError ? e.message : 'No se pudo leer el archivo.' })
    } finally { if (fileRef.current) fileRef.current.value = '' }
  }

  const doMerge = () => {
    if (!incoming) return
    const r = mergeData(data, incoming.data)
    store.replaceAll(r.data)
    setIncoming(null)
    toast({ kind: 'ok', text: `Importado: ${r.addedDocs} documentos nuevos, ${r.updatedDocs} actualizados${r.skippedDocs ? `, ${r.skippedDocs} omitidos` : ''}.` })
    if (r.conflicts.length) toast({ kind: 'info', text: `${r.conflicts.length} documento(s) con número ya existente no se importaron.` })
  }
  const doReplace = async () => {
    if (!incoming) return
    const ok = await confirm({
      title: 'Reemplazar todos los datos',
      body: <p>Se borrarán los {data.docs.length} documentos, {data.clients.length} clientes y los ajustes actuales y se sustituirán por los de la copia. <b>Esta acción no se puede deshacer.</b> Si no has exportado una copia reciente, cancela y hazlo antes.</p>,
      confirmLabel: 'Sí, reemplazar todo', danger: true,
    })
    if (!ok) return
    store.replaceAll(incoming.data)
    setIncoming(null)
    toast({ kind: 'ok', text: 'Datos reemplazados por la copia.' })
  }

  const wipe = async () => {
    const ok = await confirm({
      title: 'Borrar todos los datos de este navegador',
      body: <p>Se eliminarán documentos, clientes, conceptos y ajustes. Esta acción es <b>irreversible</b>; solo podrás recuperar los datos si tienes una copia de seguridad.</p>,
      confirmLabel: 'Borrar todo', danger: true,
    })
    if (ok) { await store.resetAll(); toast({ kind: 'info', text: 'Datos borrados.' }) }
  }

  const onLogo = async (f: File | undefined) => {
    if (!f) return
    try { up({ logo: await compressLogo(f) }) } catch (e) { toast({ kind: 'error', text: (e as Error).message }) } finally { if (logoRef.current) logoRef.current.value = '' }
  }

  const ibanWarn = s.defaultPaymentDetails.trim() && /^[A-Za-z]{2}\d{2}/.test(s.defaultPaymentDetails.replace(/\s/g, '')) && !isValidIban(s.defaultPaymentDetails)
    ? { kind: 'warning' as const, message: 'El IBAN no supera la comprobación de control.' } : undefined

  const year = new Date().getFullYear()
  const numberingCard = (title: string, key: 'quoteNumbering' | 'invoiceNumbering', sample: string) => {
    const cfg = s[key]
    const set = (p: Partial<NumberingConfig>) => up({ [key]: { ...cfg, ...p } } as Partial<Settings>)
    return (
      <div className="rounded-xl border border-line p-4">
        <h3 className="mb-3 text-sm font-semibold">{title}</h3>
        <div className="grid grid-cols-3 gap-3">
          <TextField label="Prefijo / serie" value={cfg.prefix} onChange={(v) => set({ prefix: v.slice(0, 12) })} />
          <Field label="Dígitos">{({ id }) => <select id={id} className="input" value={cfg.padding} onChange={(e) => set({ padding: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}</select>}</Field>
          <label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" checked={cfg.includeYear} onChange={(e) => set({ includeYear: e.target.checked })} className="h-4 w-4" />Incluir año</label>
        </div>
        <p className="mt-2 text-xs text-ink-mute">Ejemplo: <b>{formatNumber(cfg, year, 7)}</b> · {sample}</p>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 pb-16 pt-6 sm:px-6">
      <div><h1 className="text-2xl font-semibold">Ajustes</h1><p className="text-sm text-ink-soft">Todo se guarda automáticamente en este navegador.</p></div>

      <section className="card p-5">
        <h2 className="section-title mb-3">Tus datos (emisor)</h2>
        <PartyFields prefix="issuer" value={s.issuer} onChange={(p) => up({ issuer: p, onboardingDone: true })} issue={issuerIssue} required />
        <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-line pt-4">
          <div className="flex h-16 w-40 items-center justify-center rounded-lg border border-dashed border-stone-300 bg-stone-50">
            {s.logo ? <img src={s.logo} alt="Tu logotipo" className="max-h-14 max-w-36 object-contain" /> : <span className="text-xs text-stone-400">Sin logotipo</span>}
          </div>
          <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" id="logo-file" onChange={(e) => onLogo(e.target.files?.[0])} />
          <label htmlFor="logo-file" className="btn-secondary cursor-pointer"><ImagePlus size={16} />{s.logo ? 'Cambiar logotipo' : 'Subir logotipo'}</label>
          {s.logo && <button className="btn-ghost" onClick={() => up({ logo: undefined })}>Quitar</button>}
          <div className="ml-auto">
            <span className="label">Color del PDF</span>
            <div className="flex gap-1.5" role="group" aria-label="Color del PDF">
              {ACCENTS.map((c) => <button key={c} aria-label={`Color ${c}`} aria-pressed={s.accent === c} onClick={() => up({ accent: c })} className={`h-7 w-7 rounded-full border-2 ${s.accent === c ? 'border-ink' : 'border-white ring-1 ring-stone-300'}`} style={{ background: c }} />)}
            </div>
          </div>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="section-title mb-1">Numeración</h2>
        <p className="mb-3 text-xs text-ink-mute">Presupuestos y facturas llevan series separadas. La numeración es correlativa solo en este navegador: la app no puede comprobar lo emitido desde otros dispositivos. Los números emitidos no se reutilizan aunque borres el documento.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {numberingCard('Presupuestos', 'quoteNumbering', 'serie de referencia')}
          {numberingCard('Facturas', 'invoiceNumbering', 'la serie debe cumplir tus requisitos fiscales')}
        </div>
      </section>

      <section className="card p-5">
        <h2 className="section-title mb-3">Valores habituales</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Validez de los presupuestos (días)" optional hint="Si lo rellenas, se propone la fecha «Válido hasta».">
            {({ id }) => <input id={id} inputMode="numeric" className="input" value={s.quoteValidityDays ?? ''} onChange={(e) => up({ quoteValidityDays: e.target.value ? Math.min(999, Math.max(1, Math.floor(Number(e.target.value)) || 1)) : null })} />}
          </Field>
          <Field label="Plazo de pago de facturas (días)" optional hint="Si lo rellenas, se propone el vencimiento.">
            {({ id }) => <input id={id} inputMode="numeric" className="input" value={s.paymentDueDays ?? ''} onChange={(e) => up({ paymentDueDays: e.target.value ? Math.min(999, Math.max(1, Math.floor(Number(e.target.value)) || 1)) : null })} />}
          </Field>
          <Field label="IVA que aplicas normalmente">
            {({ id }) => <select id={id} className="input" value={s.defaultVat} onChange={(e) => up({ defaultVat: e.target.value as VatCode })}>{VAT_OPTIONS.map((o) => <option key={o.code} value={o.code}>{o.label}</option>)}</select>}
          </Field>
          <Field label="Retención de IRPF habitual" optional hint="Porcentaje, vacío si no sueles aplicar.">
            {({ id }) => <input id={id} inputMode="decimal" className="input" value={s.defaultIrpf} onChange={(e) => up({ defaultIrpf: e.target.value })} placeholder="Ninguna" />}
          </Field>
          <Field label="Forma de pago habitual" optional>
            {({ id }) => <select id={id} className="input" value={s.defaultPaymentMethod} onChange={(e) => up({ defaultPaymentMethod: e.target.value as PaymentMethod })}>{(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((m) => <option key={m} value={m}>{PAYMENT_LABELS[m]}</option>)}</select>}
          </Field>
          <TextField label="Datos de pago (IBAN…)" optional value={s.defaultPaymentDetails} onChange={(v) => up({ defaultPaymentDetails: v })} msg={ibanWarn} />
        </div>
      </section>

      <section id="backup" className="card p-5">
        <h2 className="section-title mb-1 flex items-center gap-2"><HardDrive size={17} />Copia de seguridad</h2>
        <p className="mb-3 text-sm text-ink-soft">Tus documentos, clientes y ajustes están guardados <b>solo en este navegador</b>. Si borras los datos del navegador o cambias de ordenador, se pierden. La copia de seguridad es tu responsabilidad: descárgala con regularidad.</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" onClick={exportData}><Download size={16} />Descargar copia (.json)</button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" id="import-file" onChange={(e) => onFile(e.target.files?.[0])} />
          <label htmlFor="import-file" className="btn-secondary cursor-pointer"><Upload size={16} />Importar copia…</label>
        </div>
        <p className="mt-3 text-xs text-ink-mute">
          {s.lastBackupAt ? `Última copia: ${new Date(s.lastBackupAt).toLocaleString('es-ES')}.` : 'Aún no has descargado ninguna copia.'} Almacenamiento: {store.mode === 'indexeddb' ? 'IndexedDB del navegador' : store.mode === 'localstorage' ? 'localStorage (modo reducido)' : 'solo memoria: NO se está guardando, exporta antes de cerrar'}{store.persistent ? ' (marcado como persistente)' : ''}.
        </p>
      </section>

      <section className="card p-5">
        <h2 className="section-title mb-3">Datos que la app recuerda</h2>
        <details className="mb-2"><summary className="cursor-pointer text-sm font-medium">Clientes guardados ({data.clients.length})</summary>
          <ul className="mt-2 divide-y divide-line text-sm">
            {data.clients.length === 0 && <li className="py-2 text-ink-mute">Aún no hay clientes: se guardan al crear documentos.</li>}
            {data.clients.map((c) => <li key={c.id} className="flex items-center justify-between py-2"><span>{c.name} <span className="text-ink-mute">{c.taxId}</span></span><button className="icon-btn" aria-label={`Olvidar cliente ${c.name}`} onClick={() => store.deleteClient(c.id)}><Trash2 size={15} /></button></li>)}
          </ul>
        </details>
        <details><summary className="cursor-pointer text-sm font-medium">Conceptos recordados ({data.concepts.length})</summary>
          <ul className="mt-2 divide-y divide-line text-sm">
            {data.concepts.length === 0 && <li className="py-2 text-ink-mute">Aún no hay conceptos: se aprenden al guardar documentos.</li>}
            {data.concepts.map((c) => <li key={c.key} className="flex items-center justify-between py-2"><span className="truncate">{c.description} <span className="text-ink-mute">· {c.unitPrice} €</span></span><button className="icon-btn" aria-label={`Olvidar concepto ${c.description}`} onClick={() => store.deleteConcept(c.key)}><Trash2 size={15} /></button></li>)}
          </ul>
        </details>
        <p className="mt-3 text-xs text-ink-mute">Olvidar un cliente o concepto no afecta a los documentos ya creados.</p>
      </section>

      <section className="card border-red-200 p-5">
        <h2 className="section-title mb-1 text-red-700">Zona de peligro</h2>
        <p className="mb-3 text-sm text-ink-soft">Elimina todo lo guardado en este navegador. <a className="underline" href={href.info}>Más sobre los límites de esta herramienta</a>.</p>
        <button className="btn-secondary border-red-300 text-red-700 hover:bg-red-50" onClick={wipe}><Trash2 size={16} />Borrar todos mis datos</button>
      </section>

      {incoming && (
        <Modal title="Importar copia de seguridad" onClose={() => setIncoming(null)} wide
          footer={<><button className="btn-secondary" onClick={() => setIncoming(null)}>Cancelar</button><button className="btn-secondary border-red-300 text-red-700" onClick={doReplace}>Reemplazar todo…</button><button className="btn-primary" onClick={doMerge} autoFocus>Fusionar (recomendado)</button></>}>
          <div className="space-y-3 text-sm text-ink-soft">
            <p>La copia contiene <b>{incoming.data.docs.length}</b> documentos, <b>{incoming.data.clients.length}</b> clientes y <b>{incoming.data.concepts.length}</b> conceptos
              {incoming.exportedAt && <> (exportada el {new Date(incoming.exportedAt).toLocaleDateString('es-ES')})</>}.</p>
            {incoming.discarded > 0 && <p className="rounded-lg bg-amber-50 p-2 text-amber-900">{incoming.discarded} registro(s) dañados se han descartado.</p>}
            <p><b>Fusionar</b> añade lo que falta sin tocar lo que ya tienes (no pisa facturas emitidas ni repite números). <b>Reemplazar</b> sustituye todo lo actual por la copia.</p>
          </div>
        </Modal>
      )}
    </div>
  )
}
