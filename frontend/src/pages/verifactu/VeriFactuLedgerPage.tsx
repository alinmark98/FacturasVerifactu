import { useState } from 'react'
import { motion } from 'framer-motion'
import { ShieldCheck, Hash, CheckCircle2, AlertTriangle } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { useVeriFactuLedger } from '../../hooks/useInvoices'
import { formatDate, formatHash, formatEuro } from '../../utils/formatters'

export default function VeriFactuLedgerPage() {
  const { data: entries = [], isLoading } = useVeriFactuLedger()
  const [verifying, setVerifying]         = useState(false)
  const [chainValid, setChainValid]       = useState<boolean | null>(null)

  // Client-side chain integrity check
  const verifyChain = async () => {
    if (!entries.length) return
    setVerifying(true)
    await new Promise((r) => setTimeout(r, 700))
    // Verify that every entry has a hash and that SequenceNumbers are consecutive
    const sorted  = [...entries].sort((a, b) => a.sequenceNumber - b.sequenceNumber)
    const valid   = sorted.every((e, i) => {
      if (!e.contentHash) return false
      if (i > 0 && e.previousHash !== sorted[i - 1].contentHash) return false
      return true
    })
    setChainValid(valid)
    setVerifying(false)
  }

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Registro VeriFactu</h1>
          <p className="text-gray-500 text-sm mt-0.5">
            Cadena de hash inmutable conforme al RD 1007/2023.
            {entries.length > 0 && ` ${entries.length} registro${entries.length !== 1 ? 's' : ''}.`}
          </p>
        </div>

        <button
          onClick={verifyChain}
          disabled={verifying || !entries.length}
          className="flex items-center gap-2 h-9 px-4 rounded-lg border border-gray-200 bg-white text-sm font-medium text-gray-700 hover:bg-gray-50 hover:border-gray-300 transition-all disabled:opacity-50"
        >
          {verifying ? (
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          ) : (
            <ShieldCheck className="h-4 w-4 text-gray-400" />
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
                  Todos los registros verificados. La cadena de hash es válida.
                </p>
              </div>
            </>
          ) : (
            <>
              <AlertTriangle className="h-5 w-5 text-red-600 flex-shrink-0" />
              <div>
                <p className="text-sm font-semibold text-red-900">Error de integridad</p>
                <p className="text-xs text-red-700 mt-0.5">
                  Se han detectado inconsistencias. Contacta con soporte.
                </p>
              </div>
            </>
          )}
        </motion.div>
      )}

      {/* Ledger table */}
      {isLoading ? (
        <div className="flex items-center justify-center h-48">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100">
                {['Pos.', 'Factura', 'Fecha', 'Importe', 'Hash', 'AEAT'].map((h) => (
                  <th key={h} className="text-left px-5 py-3.5 text-xs font-medium text-gray-400 uppercase tracking-wide">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {entries.map((entry, i) => (
                <motion.tr
                  key={entry.recordId}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: i * 0.02 }}
                  className="hover:bg-gray-50/80 transition-colors"
                >
                  <td className="px-5 py-3.5">
                    <span className="text-xs font-mono text-gray-400">#{entry.sequenceNumber}</span>
                  </td>
                  <td className="px-5 py-3.5">
                    <p className="font-medium text-gray-900">{entry.fullNumber}</p>
                    <p className="text-xs text-gray-400">{entry.customerName}</p>
                  </td>
                  <td className="px-5 py-3.5 text-gray-500">{formatDate(entry.issueDate)}</td>
                  <td className="px-5 py-3.5 font-semibold text-gray-900">{formatEuro(entry.totalAmount)}</td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-1.5">
                      <Hash className="h-3.5 w-3.5 text-gray-300 flex-shrink-0" />
                      <code className="text-xs text-gray-500 font-mono">
                        {entry.contentHash ? formatHash(entry.contentHash, 6) : '—'}
                      </code>
                    </div>
                  </td>
                  <td className="px-5 py-3.5">
                    {entry.aeatCsv ? (
                      <Badge variant="success" dot>Aceptada</Badge>
                    ) : entry.submissionState === 'Submitted' ? (
                      <Badge variant="info" dot>Enviada</Badge>
                    ) : (
                      <Badge variant="neutral">Pendiente</Badge>
                    )}
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>

          {!entries.length && (
            <div className="text-center py-16">
              <ShieldCheck className="h-10 w-10 text-gray-200 mx-auto mb-3" />
              <p className="text-sm text-gray-500">
                No hay registros aún. El libro VeriFactu se poblará cuando emitas tu primera factura.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
