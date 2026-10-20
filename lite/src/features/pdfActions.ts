import type { Doc, Settings } from '../domain/types'
import { pdfFileName, renderDocPdf } from '../pdf/buildPdf'

export async function downloadPdf(doc: Doc, settings: Settings): Promise<void> {
  const blob = await renderDocPdf(doc, settings.accent, settings.logo)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = pdfFileName(doc)
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

/** Imprime el PDF real (no la página): se carga en un iframe oculto y se lanza el diálogo de impresión. */
export async function printPdf(doc: Doc, settings: Settings): Promise<void> {
  const blob = await renderDocPdf(doc, settings.accent, settings.logo)
  const url = URL.createObjectURL(blob)
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  frame.src = url
  const cleanup = () => { frame.remove(); URL.revokeObjectURL(url) }
  frame.onload = () => {
    try {
      frame.contentWindow?.focus()
      frame.contentWindow?.print()
      setTimeout(cleanup, 60000)
    } catch {
      window.open(url, '_blank') // visores de PDF que no permiten print() desde iframe
      setTimeout(cleanup, 60000)
    }
  }
  document.body.appendChild(frame)
}
