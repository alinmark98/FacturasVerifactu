/** Registra el service worker (solo en producción). Si hay una versión nueva esperando, avisa a la app para ofrecer actualizar. */
export function registerSW(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const hadController = !!navigator.serviceWorker.controller
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      const announce = () => { if (reg.waiting && navigator.serviceWorker.controller) window.dispatchEvent(new CustomEvent('sw-update', { detail: reg })) }
      announce()
      reg.addEventListener('updatefound', () => {
        reg.installing?.addEventListener('statechange', () => { if (reg.installing?.state === 'installed' || reg.waiting) announce() })
      })
      // Busca versión nueva al volver a la pestaña tras un rato.
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}) })
    }).catch(() => { /* sin SW la app funciona igual, solo que no offline */ })
    // Recarga solo cuando una versión NUEVA toma el control (no en la primera instalación).
    let reloaded = false
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload() } })
  })
}
