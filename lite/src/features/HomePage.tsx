import { useMemo, useState } from 'react'
import { ArrowRight, Copy, Download, FilePlus2, FileText, MoreVertical, Receipt, Search, ShieldCheck, Trash2 } from 'lucide-react'
import { computeTotals } from '../domain/calc'
import { duplicateDocument } from '../domain/docs'
import { formatMoney } from '../domain/money'
import type { Doc } from '../domain/types'
import { fmtDate } from '../pdf/model'
import { useStore } from '../storage/store'
import { StatusChip, useConfirm, useToast } from '../ui/kit'
import { go, href } from '../ui/router'
import { Onboarding } from './Onboarding'

export function HomePage() {
  const { data, saveDoc, deleteDoc } = useStore()
  const { settings, docs } = data
  const toast = useToast()
  const confirm = useConfirm()
  const [filter, setFilter] = useState<'all' | 'quote' | 'invoice'>('all')
  const [q, setQ] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [menu, setMenu] = useState<string | null>(null)

  const sorted = useMemo(() => [...docs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [docs])
  const filtered = sorted.filter((d) => (filter === 'all' || d.kind === filter) &&
    (!q.trim() || `${d.number} ${d.recipient.name}`.toLowerCase().includes(q.trim().toLowerCase())))
  const visible = showAll || q ? filtered : filtered.slice(0, 8)
  const staleBackup = docs.length > 0 && (!settings.lastBackupAt || Date.now() - Date.parse(settings.lastBackupAt) > 30 * 86400000)

  const dup = (d: Doc) => {
    setMenu(null)
    const copy = duplicateDocument(d, settings, docs)
    saveDoc(copy, false)
    toast({ kind: 'ok', text: `Copia creada como borrador (${copy.number}).` })
    go(href.doc(copy.id))
  }
  const del = async (d: Doc) => {
    setMenu(null)
    const ok = await confirm({
      title: `Eliminar ${d.kind === 'invoice' ? 'factura' : 'presupuesto'} ${d.number}`,
      body: <p>{d.kind === 'invoice' && d.status === 'issued' ? 'Es una factura emitida: se elimina solo la copia de este dispositivo y su número no se reutilizará. ' : ''}No se puede deshacer.</p>,
      confirmLabel: 'Eliminar', danger: true,
    })
    if (ok) { deleteDoc(d.id); toast({ kind: 'info', text: 'Documento eliminado.' }) }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6">
      <section className="text-center">
        <h1 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">Presupuestos y facturas, <span className="text-brand">en minutos</span></h1>
        <p className="mx-auto mt-3 max-w-xl text-ink-soft">Rellena unos pocos datos, descarga un PDF profesional y listo. Sin registro. Tus datos se quedan en este navegador.</p>
        <div className="mx-auto mt-7 grid max-w-2xl gap-3 sm:grid-cols-2">
          <a href={href.newDoc('quote')} className="card group flex items-center gap-4 p-5 text-left transition hover:border-brand hover:shadow-lg" data-testid="new-quote">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand"><FilePlus2 size={24} /></span>
            <span className="flex-1"><span className="block text-lg font-semibold">Nuevo presupuesto</span><span className="block text-sm text-ink-soft">Para proponer un precio</span></span>
            <ArrowRight size={18} className="text-stone-400 transition group-hover:translate-x-1 group-hover:text-brand" />
          </a>
          <a href={href.newDoc('invoice')} className="card group flex items-center gap-4 p-5 text-left transition hover:border-brand hover:shadow-lg" data-testid="new-invoice">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><Receipt size={24} /></span>
            <span className="flex-1"><span className="block text-lg font-semibold">Nueva factura</span><span className="block text-sm text-ink-soft">Para cobrar un trabajo</span></span>
            <ArrowRight size={18} className="text-stone-400 transition group-hover:translate-x-1 group-hover:text-brand" />
          </a>
        </div>
      </section>

      {!settings.onboardingDone && <div className="mt-10"><Onboarding /></div>}

      {staleBackup && (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <span className="flex items-center gap-2"><ShieldCheck size={18} />Tus documentos solo existen en este navegador. {settings.lastBackupAt ? 'Hace tiempo que no haces una copia.' : 'Todavía no has hecho ninguna copia de seguridad.'}</span>
          <a className="btn-secondary btn-sm" href={`${href.settings}?backup`}><Download size={14} />Hacer copia</a>
        </div>
      )}

      <section className="mt-10" aria-labelledby="recientes">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="recientes" className="text-lg font-semibold">Documentos recientes</h2>
          {docs.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label="Filtrar por tipo" className="inline-flex rounded-lg border border-line bg-white p-0.5 text-sm">
                {([['all', 'Todos'], ['quote', 'Presupuestos'], ['invoice', 'Facturas']] as const).map(([k, l]) => (
                  <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)} className={`rounded-md px-3 py-1.5 ${filter === k ? 'bg-ink text-white' : 'text-ink-soft'}`}>{l}</button>
                ))}
              </div>
              <div className="relative">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                <input aria-label="Buscar por número o cliente" placeholder="Buscar…" className="input w-44 pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
            </div>
          )}
        </div>

        {docs.length === 0 ? (
          <div className="card mt-4 flex flex-col items-center gap-2 px-6 py-12 text-center">
            <FileText size={32} className="text-stone-300" />
            <p className="font-medium">Todavía no hay documentos</p>
            <p className="max-w-sm text-sm text-ink-soft">Cuando crees uno aparecerá aquí, y la app aprenderá de tus clientes y conceptos para que el siguiente sea más rápido.</p>
          </div>
        ) : filtered.length === 0 ? (
          <p className="mt-6 text-center text-sm text-ink-soft">Ningún documento coincide con tu búsqueda.</p>
        ) : (
          <ul className="card mt-4 divide-y divide-line overflow-visible">
            {visible.map((d) => (
              <li key={d.id} className="relative flex items-center gap-3 px-4 py-3 hover:bg-stone-50/70">
                <a href={href.doc(d.id)} className="flex min-w-0 flex-1 items-center gap-3" data-testid="doc-row">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${d.kind === 'invoice' ? 'bg-emerald-50 text-emerald-700' : 'bg-brand-soft text-brand'}`}>
                    {d.kind === 'invoice' ? <Receipt size={19} /> : <FileText size={19} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2"><span className="font-semibold">{d.number}</span><StatusChip kind={d.kind} status={d.status} /></span>
                    <span className="block truncate text-sm text-ink-soft">{d.recipient.name || 'Sin cliente'} · {fmtDate(d.issueDate)}</span>
                  </span>
                  <span className="shrink-0 text-right font-semibold tabular-nums">{formatMoney(computeTotals(d).total)}</span>
                </a>
                <button className="icon-btn" aria-label={`Acciones de ${d.number}`} aria-haspopup="menu" aria-expanded={menu === d.id} onClick={() => setMenu(menu === d.id ? null : d.id)}><MoreVertical size={17} /></button>
                {menu === d.id && (
                  <div role="menu" className="pop absolute right-3 top-12 z-20 w-48 rounded-xl border border-line bg-white p-1 shadow-lg" onMouseLeave={() => setMenu(null)}>
                    <button role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-stone-100" onClick={() => dup(d)}><Copy size={15} />Duplicar</button>
                    <button role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-stone-100" onClick={() => del(d)}><Trash2 size={15} />Eliminar…</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {!showAll && !q && filtered.length > visible.length && <button className="btn-ghost mx-auto mt-3 flex" onClick={() => setShowAll(true)}>Ver los {filtered.length} documentos</button>}
      </section>

      <p className="mt-12 text-center text-xs text-ink-mute">
        Sin servidor ni cuenta: todo se calcula y se guarda en tu navegador. <a className="underline" href={href.info}>Cómo funciona y límites</a>
      </p>
    </div>
  )
}

