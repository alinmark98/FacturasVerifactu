import { useEffect, useRef, useState } from 'react'
import type { DocView } from '../pdf/model'

const PAGE_W = 794 // A4 a 96 dpi

/** Réplica HTML del PDF. Se alimenta del mismo DocView que buildPdf, por lo que textos y cifras coinciden;
 *  el salto de página del PDF real puede diferir ligeramente (aquí se muestra como una hoja continua). */
export function DocPreview({ view }: { view: DocView }) {
  const wrap = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.7)
  const [h, setH] = useState(1123)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / PAGE_W)))
    ro.observe(el)
    setScale(Math.min(1, el.clientWidth / PAGE_W))
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    const el = inner.current
    if (!el) return
    const ro = new ResizeObserver(() => setH(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const a = view.accent
  return (
    <div ref={wrap} className="w-full" data-testid="doc-preview">
      <div className="overflow-hidden rounded-lg border border-line bg-white shadow-card" style={{ height: h * scale }}>
        <div ref={inner} style={{ width: PAGE_W, minHeight: 1123, transform: `scale(${scale})`, transformOrigin: 'top left' }}
          className="flex flex-col bg-white p-[60px] text-[13px] text-slate-900" aria-label={`Vista previa de ${view.title.toLowerCase()}`}>
          <div className="flex items-start justify-between gap-6">
            <div className="min-w-0">
              {view.logo ? <img src={view.logo} alt="Logotipo" className="max-h-[75px] max-w-[200px] object-contain" /> : <div className="text-[22px] font-bold leading-tight">{view.issuer.name || ' '}</div>}
            </div>
            <div className="text-right">
              <div className="text-[32px] font-bold leading-none" style={{ color: a }}>{view.title}</div>
              <div className="mt-2 text-sm">{view.number}</div>
              {view.tag && <div className="mt-1 text-[11px] text-slate-500">{view.tag}</div>}
            </div>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-x-8 gap-y-3 border-y border-slate-200 py-3">
            {view.meta.map(([k, v]) => (
              <div key={k}><div className="text-[10px] uppercase tracking-wide text-slate-500">{k}</div><div className="font-bold">{v || '—'}</div></div>
            ))}
          </div>
          <div className="mt-6 grid grid-cols-2 gap-8">
            <Party label="Emisor" name={view.issuer.name} lines={view.issuer.lines} />
            <Party label={view.recipientLabel} name={view.recipient.name} lines={view.recipient.lines} />
          </div>
          <table className="mt-7 w-full border-collapse text-[12.5px]">
            <thead>
              <tr style={{ background: a, color: '#fff' }}>
                {view.head.map((h, i) => <th key={h} className={`px-2 py-2 text-[11px] font-bold ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {view.rows.length === 0 && <tr><td colSpan={6} className="px-2 py-6 text-center text-slate-400">Aún no hay conceptos</td></tr>}
              {view.rows.map((r, i) => (
                <tr key={i} className={i % 2 ? 'bg-slate-50' : ''}>
                  {r.map((c, j) => <td key={j} className={`px-2 py-2 align-top ${j ? 'whitespace-nowrap text-right' : 'whitespace-pre-wrap break-words'} ${j === 5 ? 'font-bold' : ''}`}>{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {view.exemptionNote && <Block title="Exención / no sujeción" text={view.exemptionNote} />}
          {view.notes && <Block title={view.notesTitle} text={view.notes} />}
          <div className="mt-auto flex items-start justify-between gap-8 pt-8">
            {view.payment ? (
              <div className="min-w-0 flex-1 rounded-lg border-l-4 px-4 py-3" style={{ borderColor: a, background: `${a}12` }} data-testid="doc-payment">
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Forma de pago</div>
                {view.payment.method && <div className="mt-1 text-[14px] font-bold">{view.payment.method}</div>}
                {view.payment.details && <div className="mt-0.5 break-words text-[14px] font-bold tabular-nums" style={{ color: a }}>{view.payment.details}</div>}
                {view.payment.due && <div className="mt-1 text-[12px] text-slate-500">Vencimiento: {view.payment.due}</div>}
              </div>
            ) : <div />}
          <div className="w-[340px] shrink-0 space-y-1.5">
            {view.totals.map((t, i) => t.kind === 'total' ? (
              <div key={i} className="mt-2 flex justify-between rounded-md px-2 py-2 text-[15px] font-bold text-white" style={{ background: a }}><span>{t.label}</span><span>{t.value}</span></div>
            ) : (
              <div key={i} className={`flex justify-between ${t.kind === 'muted' ? 'text-slate-500' : ''}`}><span>{t.label}</span><span>{t.value}</span></div>
            ))}
            </div>
          </div>
          <div className="pt-6 text-[10.5px] text-slate-500">
            <div className="border-t border-slate-200 pt-2">{view.title} {view.number} · {view.footer}</div>
          </div>
        </div>
      </div>
    </div>
  )
}

function Party({ label, name, lines }: { label: string; name: string; lines: string[] }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 break-words text-[14px] font-bold">{name || '—'}</div>
      <div className="mt-0.5 space-y-0.5 text-[12.5px] text-slate-600">{lines.map((l, i) => <div key={i} className="break-words">{l}</div>)}</div>
    </div>
  )
}

function Block({ title, text }: { title: string; text: string }) {
  return (
    <div className="mt-6">
      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{title}</div>
      <div className="mt-1 whitespace-pre-wrap break-words text-[12.5px] text-slate-700">{text}</div>
    </div>
  )
}
