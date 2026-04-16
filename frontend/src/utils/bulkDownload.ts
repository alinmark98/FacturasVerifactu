import { invoicesApi } from '../api/invoices'
import { quotesApi } from '../api/quotes'
import { buildInvoicePdfBlob, buildQuotePdfBlob } from './pdfExport'

// ── Download helpers ──────────────────────────────────────────────────────────

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a   = document.createElement('a')
  a.href     = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

async function zipBlobs(entries: { blob: Blob; filename: string }[], zipName: string) {
  const JSZip = (await import('jszip')).default
  const zip = new JSZip()
  for (const { blob, filename } of entries) {
    zip.file(filename, blob)
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' })
  triggerBlobDownload(zipBlob, zipName)
}

// ── Public bulk functions ─────────────────────────────────────────────────────

export interface InvoiceRef {
  id:            string
  invoiceNumber: string | null  // null for Drafts — only issued invoices should be bulk-downloaded
  seriesCode:    string
  status:        string
}

export interface QuoteRef {
  id:          string
  quoteNumber: string
  seriesCode:  string
}

export async function bulkDownloadInvoicesPdf(
  refs: InvoiceRef[],
  issuerId: string,
): Promise<void> {
  const invoices = await Promise.all(refs.map((r) => invoicesApi.getById(r.id)))
  const entries  = await Promise.all(
    invoices.map(async (inv) => ({
      blob:     await buildInvoicePdfBlob(inv, issuerId),
      filename: inv.invoiceNumber
        ? `factura-${inv.seriesCode}-${inv.invoiceNumber}.pdf`
        : `factura-borrador-${inv.id.slice(0, 8)}.pdf`,
    })),
  )
  if (entries.length === 1) {
    triggerBlobDownload(entries[0].blob, entries[0].filename)
  } else {
    await zipBlobs(entries, `facturas-${new Date().toISOString().slice(0, 10)}.zip`)
  }
}

export async function bulkDownloadInvoicesXml(refs: InvoiceRef[]): Promise<void> {
  // Filter to only invoices that can have XML (Issued/Submitted/Accepted)
  const xmlRefs = refs.filter((r) =>
    ['Issued', 'Submitted', 'Accepted'].includes(r.status),
  )
  if (!xmlRefs.length) return

  const xmlStrings = await Promise.all(xmlRefs.map((r) => invoicesApi.getXml(r.id)))

  const entries = xmlStrings.map((xml, i) => ({
    blob:     new Blob([xml], { type: 'application/xml' }),
    filename: xmlRefs[i].invoiceNumber
      ? `factura-${xmlRefs[i].seriesCode}-${xmlRefs[i].invoiceNumber}.xml`
      : `factura-${xmlRefs[i].id.slice(0, 8)}.xml`,
  }))

  if (entries.length === 1) {
    triggerBlobDownload(entries[0].blob, entries[0].filename)
  } else {
    await zipBlobs(entries, `facturas-xml-${new Date().toISOString().slice(0, 10)}.zip`)
  }
}

export async function bulkDownloadQuotesPdf(
  refs: QuoteRef[],
  issuerId: string,
): Promise<void> {
  const quotes  = await Promise.all(refs.map((r) => quotesApi.getById(r.id)))
  const entries = await Promise.all(
    quotes.map(async (q) => ({
      blob:     await buildQuotePdfBlob(q, issuerId),
      filename: `presupuesto-${q.seriesCode}-${q.quoteNumber}.pdf`,
    })),
  )
  if (entries.length === 1) {
    triggerBlobDownload(entries[0].blob, entries[0].filename)
  } else {
    await zipBlobs(entries, `presupuestos-${new Date().toISOString().slice(0, 10)}.zip`)
  }
}
