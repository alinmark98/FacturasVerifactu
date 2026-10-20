/** Reduce el logotipo en el navegador (máx. 480×192 px) para que ocupe poco en el almacenamiento local y en el PDF. */
export async function compressLogo(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Usa una imagen PNG, JPG o WebP.')
  if (file.size > 8 * 1024 * 1024) throw new Error('La imagen pesa demasiado (máximo 8 MB).')
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image()
      i.onload = () => res(i)
      i.onerror = () => rej(new Error('No se pudo leer la imagen.'))
      i.src = url
    })
    const r = Math.min(1, 480 / img.naturalWidth, 192 / img.naturalHeight)
    const w = Math.max(1, Math.round(img.naturalWidth * r))
    const h = Math.max(1, Math.round(img.naturalHeight * r))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0, w, h)
    let out = canvas.toDataURL('image/png')
    if (out.length > 150_000) { // PNG grande (foto): JPEG sobre fondo blanco
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, w, h)
      out = canvas.toDataURL('image/jpeg', 0.85)
    }
    return out
  } finally { URL.revokeObjectURL(url) }
}
