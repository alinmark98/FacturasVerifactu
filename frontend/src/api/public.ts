const API = import.meta.env.VITE_API_URL ?? 'http://localhost:5000'

export interface GuestIssuerInfo {
  taxId: string
  name: string
  address: string
  postalCode: string
  city: string
  provinceCode: string
  tradeName?: string
  iban?: string
  email?: string
  phone?: string
}

export interface GuestCustomerInfo {
  name: string
  taxId?: string
  address?: string
  postalCode?: string
  city?: string
}

export interface GuestInvoiceLineInfo {
  description: string
  quantity: number
  unitPriceWithoutTax: number
  taxType?: 'IVA' | 'IGIC' | 'IPSI'
  taxRate: number
  discountRate?: number
  withholdingRate?: number
}

export interface GuestInvoiceRequest {
  invoiceNumber: string
  seriesCode: string
  issueDate: string          // ISO string
  invoiceType: 'F1' | 'F2'
  issuer: GuestIssuerInfo
  customer: GuestCustomerInfo
  lines: GuestInvoiceLineInfo[]
  currencyCode?: string
  notes?: string
  logoBase64?: string
}

export interface GuestDocumentResult {
  pdfBase64: string
  xml: string
  fileName: string
}

export async function generateGuestInvoice(
  request: GuestInvoiceRequest
): Promise<GuestDocumentResult> {
  const res = await fetch(`${API}/api/v1/public/invoice/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })

  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    const msg = body?.errors?.join(', ') ?? body?.title ?? `Error ${res.status}`
    throw new Error(msg)
  }

  return res.json()
}

export function downloadPdf(base64: string, fileName: string) {
  const bytes = atob(base64)
  const arr   = new Uint8Array(bytes.length)
  for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i)
  triggerDownload(new Blob([arr], { type: 'application/pdf' }), `${fileName}.pdf`)
}

export function downloadXml(xml: string, fileName: string) {
  triggerDownload(
    new Blob([xml], { type: 'application/xml;charset=utf-8' }),
    `${fileName}.xml`
  )
}

function triggerDownload(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a   = document.createElement('a')
  a.href     = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}
