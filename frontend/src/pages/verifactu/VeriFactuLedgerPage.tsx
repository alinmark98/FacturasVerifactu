import { useState } from 'react'
import { motion } from 'framer-motion'
import { ShieldCheck, Hash, CheckCircle2, AlertTriangle, ChevronLeft, ChevronRight, Info } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { useVeriFactuLedger } from '../../hooks/useInvoices'
import { formatDate, formatHash, formatEuro } from '../../utils/formatters'
import { isPlanForbiddenError } from '../../utils/planGate'
import PlanUpgradeBanner from '../../components/ui/PlanUpgradeBanner'
import type { LedgerEntry } from '../../types/invoice.types'

function AeatStateBadge({ entry }: { entry: LedgerEntry }) {
  const s = entry.submissionState

  if (s === 'Accepted' || entry.aeatCsv)
    return <Badge variant="success" dot>Aceptada</Badge>
  if (s === 'AcceptedWithWarnings')
    return <Badge variant="warning" dot>Aceptada con avisos</Badge>
  if (s === 'Submitted')
    return <Badge variant="info" dot>Enviada</Badge>
  if (s === 'Rejected')
    return (
      <div className="flex flex-col gap-1">
        <Badge variant="danger" dot>Rechazada</Badge>
        {entry.aeatResponseJson && (
          <AeatErrorHint raw={entry.aeatResponseJson} />
        )}
      </div>
    )
  if (s === 'Error')
    return (
      <div className="flex flex-col gap-1">
        <Badge variant="danger" dot>Error</Badge>
        {entry.aeatResponseJson && (
          <AeatErrorHint raw={entry.aeatResponseJson} />
        )}
      </div>
    )
  return <Badge variant="neutral">Pendiente</Badge>
}

function AeatErrorHint({ raw }: { raw: string }) {
  const [open, setOpen] = useState(false)
  let msg = ''
  try {
    const parsed = JSON.parse(raw)
    msg = parsed?.Description ?? parsed?.Estado ?? parsed?.Error ?? parsed?.Raw ?? ''
    if (typeof msg !== 'string') msg = ''
    if (msg.startsWith('<')) msg = '' // HTML blob — not user-friendly
  } catch { /* ignore */ }

  if (!msg) return null
  return (
    <div className="text-xs text-red-600 max-w-[180px]">
      {open ? (
        <button onClick={() => setOpen(false)} className="flex items-start gap-1 text-left hover:text-red-800">
          <Info className="h-3 w-3 mt-0.5 flex-shrink-0" />
          <span>{msg}</span>
        </button>
      ) : (
        <button onClick={() => setOpen(true)} className="flex items-center gap-1 hover:text-red-800 underline decoration-dotted">
          <Info className="h-3 w-3 flex-shrink-0" />
          Ver motivo
        </button>
      )}
    </div>
  )
}

export default function VeriFactuLedgerPage() {
  // CA-003: cursor stack — each entry is an afterSequence value.
  // [0] = first page cursor (sequence > 0). Pushing nextCursor advances forward.
  const [cursorStack, setCursorStack] = useState<number[]>([0])
  const [verifying, setVerifying]     = useState(false)
  const [chainValid, setChainValid]   = useState<boolean | null>(null)

  const currentCursor = cursorStack[cursorStack.length - 1]
  const { data, isLoading, isFetching, error } = useVeriFactuLedger(currentCursor)

  if (isPlanForbiddenError(error)) return (
    <PlanUpgradeBanner message="Esta función requiere el plan Compliance." className="mt-4" />
  )

  const entries    = data?.items ?? []
  const hasMore    = data?.hasMore ?? false
  const nextCursor = data?.nextCursor ?? null
  const pageNumber = cursorStack.length
  const hasPrevPage = cursorStack.length > 1
  const hasNextPage = hasMore && nextCursor !== null

  // Client-side chain integrity check for the current page
  const verifyChain = async () => {
    if (!entries.length) return
    setVerifying(true)
    await new Promise((r) => setTimeout(r, 500))
    const sorted = [...entries].sort((a, b) => a.sequenceNumber - b.sequenceNumber)
    const valid  = sorted.every((e, i) => {
      if (!e.contentHash) return false
      if (i > 0 && e.previousHash !== sorted[i - 1].contentHash) return false
      return true
    })
    setChainValid(valid)
    setVerifying(false)
  }

  const goNext = () => {
    if (nextCursor === null) return
    setCursorStack((s) => [...s, nextCursor])
    setChainValid(null)
  }

  const goPrev = () => {
    setCursorStack((s) => s.slice(0, -1))
    setChainValid(null)
  }

  return (
    <div>
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-[2.75rem] font-semibold tracking-[-0.04em] leading-none text-on-surface">Registro de facturas</h1>
            <p className="text-[13px] sm:text-[15px] text-on-surface-variant mt-1.5 sm:mt-2">
              Historial inmutable de todas las facturas emitidas.
              {entries.length > 0 && ` ${entries.length} registro${entries.length !== 1 ? 's' : ''} en esta página.`}
            </p>
          </div>

          {/* Desktop button — inline */}
          <button
            onClick={verifyChain}
            disabled={verifying || !entries.length || isFetching}
            className="hidden sm:flex flex-shrink-0 items-center gap-2 h-9 px-4 rounded-xl border border-outline-variant/20 bg-surface text-[13px] font-medium text-on-surface hover:bg-surface-container hover:border-outline-variant/40 transition-all disabled:opacity-50"
          >
            {verifying ? (
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-on-surface-variant flex-shrink-0" />
            )}
            Verificar cadena
          </button>
        </div>

        {/* Mobile button — full width below text */}
        <button
          onClick={verifyChain}
          disabled={verifying || !entries.length || isFetching}
          className="sm:hidden mt-3 w-full flex items-center justify-center gap-2 h-10 rounded-xl border border-outline-variant/20 bg-surface text-[13px] font-medium text-on-surface hover:bg-surface-container transition-all disabled:opacity-50"
        >
          {verifying ? (
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          ) : (
            <ShieldCheck className="h-4 w-4 text-on-surface-variant flex-shrink-0" />
          )}
          Verificar cadena
        </button>
      </div>

      {/* Chain verification result */}
      {chainValid !== null && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className={`flex items-center gap-3 p-4 rounded-xl mb-6 ${
            chainValid
              ? 'bg-emerald-50 border border-emerald-100'
              : 'bg-red-50 border border-red-100'
          }`}
        >
          {chainValid ? (
            <>
              <CheckCircle2 className="h-5 w-5 text-emerald-600 flex-shrink-0" />
              <div>
                <p className="text-sm font-semibold text-emerald-900">Cadena íntegra</p>
                <p className="text-xs text-emerald-700 mt-0.5">
                  Todos los registros de esta página verificados. La cadena de hash es válida.
                </p>
              </div>
            </>
          ) : (
            <>
              <AlertTriangle className="h-5 w-5 text-red-600 flex-shrink-0" />
              <div>
                <p className="text-sm font-semibold text-red-900">Error de integridad</p>
                <p className="text-xs text-red-700 mt-0.5">
                  Se han detectado inconsistencias en esta página. Contacta con soporte.
                </p>
              </div>
            </>
          )}
        </motion.div>
      )}

      {/* Ledger */}
      {isLoading ? (
        <div className="flex items-center justify-center h-48">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      ) : (
        <>
          {/* ── Desktop table (sm+) ── */}
          <div className="hidden sm:block bg-surface-container-lowest rounded-2xl border border-outline-variant/10 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-outline-variant/10">
                  {['Pos.', 'Factura', 'Fecha', 'Importe', 'Hash', 'AEAT'].map((h) => (
                    <th key={h} className="text-left px-5 py-3.5 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className={`divide-y divide-outline-variant/5 transition-opacity ${isFetching ? 'opacity-60' : ''}`}>
                {entries.map((entry, i) => (
                  <motion.tr
                    key={entry.recordId}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: i * 0.015 }}
                    className="hover:bg-surface-container/50 transition-colors"
                  >
                    <td className="px-5 py-3.5">
                      <span className="text-[12px] font-mono text-on-surface-variant">#{entry.sequenceNumber}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[13.5px] text-on-surface">{entry.fullNumber}</p>
                      <p className="text-[12px] text-on-surface-variant/60">{entry.customerName}</p>
                    </td>
                    <td className="px-5 py-3.5 text-[13px] text-on-surface-variant">{formatDate(entry.issueDate)}</td>
                    <td className="px-5 py-3.5 font-semibold text-[13.5px] text-on-surface tabular-nums">{formatEuro(entry.totalAmount)}</td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-1.5">
                        <Hash className="h-3.5 w-3.5 text-outline-variant flex-shrink-0" />
                        <code className="text-[12px] text-on-surface-variant font-mono">
                          {entry.contentHash ? formatHash(entry.contentHash, 6) : '—'}
                        </code>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <AeatStateBadge entry={entry} />
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>

            {!entries.length && !isFetching && (
              <div className="text-center py-16 sm:py-24">
                <ShieldCheck className="h-10 w-10 text-outline-variant mx-auto mb-3" />
                <p className="text-[13px] text-on-surface-variant">Emite tu primera factura para ver el registro aquí.</p>
              </div>
            )}

            {(hasPrevPage || hasNextPage) && (
              <div className="flex items-center justify-between px-5 py-3 border-t border-outline-variant/10">
                <button
                  onClick={goPrev}
                  disabled={!hasPrevPage || isFetching}
                  className="flex items-center gap-1 h-8 px-3 rounded-lg text-[13px] text-on-surface-variant hover:bg-surface-container disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Anterior
                </button>
                <span className="text-[12px] text-on-surface-variant/60">Página {pageNumber}</span>
                <button
                  onClick={goNext}
                  disabled={!hasNextPage || isFetching}
                  className="flex items-center gap-1 h-8 px-3 rounded-lg text-[13px] text-on-surface-variant hover:bg-surface-container disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Siguiente
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* ── Mobile card list (< sm) ── */}
          <div className={`sm:hidden space-y-3 transition-opacity ${isFetching ? 'opacity-60' : ''}`}>
            {entries.length === 0 && !isFetching && (
              <div className="text-center py-16">
                <ShieldCheck className="h-10 w-10 text-outline-variant mx-auto mb-3" />
                <p className="text-[13px] text-on-surface-variant">Emite tu primera factura para ver el registro aquí.</p>
              </div>
            )}

            {entries.map((entry, i) => (
              <motion.div
                key={entry.recordId}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className="bg-surface-container-lowest rounded-2xl border border-outline-variant/10 p-4 space-y-3"
              >
                {/* Row 1: position + AEAT badge */}
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-mono text-on-surface-variant bg-surface-container px-2 py-0.5 rounded-lg">
                    #{entry.sequenceNumber}
                  </span>
                  <AeatStateBadge entry={entry} />
                </div>

                {/* Row 2: invoice number + customer */}
                <div>
                  <p className="font-semibold text-[15px] text-on-surface leading-tight">{entry.fullNumber}</p>
                  {entry.customerName && (
                    <p className="text-[12.5px] text-on-surface-variant mt-0.5">{entry.customerName}</p>
                  )}
                </div>

                {/* Row 3: date + amount */}
                <div className="flex items-center justify-between pt-1 border-t border-outline-variant/5">
                  <span className="text-[13px] text-on-surface-variant">{formatDate(entry.issueDate)}</span>
                  <span className="text-[14px] font-bold text-on-surface tabular-nums">{formatEuro(entry.totalAmount)}</span>
                </div>

                {/* Row 4: hash */}
                {entry.contentHash && (
                  <div className="flex items-center gap-1.5">
                    <Hash className="h-3 w-3 text-outline-variant flex-shrink-0" />
                    <code className="text-[11.5px] text-on-surface-variant font-mono">{formatHash(entry.contentHash, 8)}</code>
                  </div>
                )}
              </motion.div>
            ))}

            {/* Mobile pagination */}
            {(hasPrevPage || hasNextPage) && (
              <div className="flex items-center justify-between pt-2">
                <button
                  onClick={goPrev}
                  disabled={!hasPrevPage || isFetching}
                  className="flex items-center gap-1 h-9 px-4 rounded-xl text-[13px] font-medium text-on-surface bg-surface-container-lowest border border-outline-variant/15 hover:bg-surface-container disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Anterior
                </button>
                <span className="text-[12px] text-on-surface-variant/60">Página {pageNumber}</span>
                <button
                  onClick={goNext}
                  disabled={!hasNextPage || isFetching}
                  className="flex items-center gap-1 h-9 px-4 rounded-xl text-[13px] font-medium text-on-surface bg-surface-container-lowest border border-outline-variant/15 hover:bg-surface-container disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Siguiente
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
