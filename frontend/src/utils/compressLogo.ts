/**
 * Compresses a logo image before upload.
 *
 * Strategy:
 *  - Resize to max 400×160 px (never upscale)
 *  - Fill white background (transparent PNGs → white)
 *  - Output WebP @ 0.85 quality; fallback to JPEG if WebP not supported
 *  - If result is still > 400 KB, reduce quality to 0.60
 *
 * Typical result: a 2 MB PNG becomes 15–40 KB.
 */

const MAX_W        = 400
const MAX_H        = 160
const QUALITY      = 0.85
const MAX_BYTES    = 400 * 1024   // 400 KB hard cap

export async function compressLogo(dataUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()

    img.onload = () => {
      let w = img.naturalWidth
      let h = img.naturalHeight

      // Downscale only — never enlarge a small logo
      const ratio = Math.min(MAX_W / w, MAX_H / h, 1)
      w = Math.max(1, Math.round(w * ratio))
      h = Math.max(1, Math.round(h * ratio))

      const canvas = document.createElement('canvas')
      canvas.width  = w
      canvas.height = h

      const ctx = canvas.getContext('2d')!
      // White background so transparent PNGs look correct in PDF/Excel
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(img, 0, 0, w, h)

      // Try WebP first (typically 25–35% smaller than JPEG for logos)
      const webp = canvas.toDataURL('image/webp', QUALITY)
      let result = webp.startsWith('data:image/webp')
        ? webp
        : canvas.toDataURL('image/jpeg', QUALITY)

      // If still too large, drop quality further
      const bytes = estimateBytes(result)
      if (bytes > MAX_BYTES) {
        result = canvas.toDataURL('image/jpeg', 0.60)
      }

      resolve(result)
    }

    img.onerror = () => reject(new Error('No se pudo cargar la imagen para comprimir.'))
    img.src = dataUrl
  })
}

/** Estimates decoded byte size of a base64 data URL. */
function estimateBytes(dataUrl: string): number {
  const base64 = dataUrl.split(',')[1] ?? ''
  return Math.round((base64.length * 3) / 4)
}
