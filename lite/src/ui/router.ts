import { useEffect, useState } from 'react'

/** Router mínimo por hash (#/ruta): funciona en cualquier hosting estático sin reglas de reescritura. */
export type Route =
  | { name: 'home' }
  | { name: 'new'; kind: 'quote' | 'invoice' }
  | { name: 'doc'; id: string }
  | { name: 'settings' }
  | { name: 'info' }

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean).map(decodeURIComponent)
  if (parts[0] === 'nuevo' && (parts[1] === 'presupuesto' || parts[1] === 'factura')) return { name: 'new', kind: parts[1] === 'factura' ? 'invoice' : 'quote' }
  if (parts[0] === 'doc' && parts[1]) return { name: 'doc', id: parts[1] }
  if (parts[0] === 'ajustes') return { name: 'settings' }
  if (parts[0] === 'info') return { name: 'info' }
  return { name: 'home' }
}

export const href = {
  home: '#/',
  settings: '#/ajustes',
  info: '#/info',
  newDoc: (k: 'quote' | 'invoice') => `#/nuevo/${k === 'invoice' ? 'factura' : 'presupuesto'}`,
  doc: (id: string) => `#/doc/${encodeURIComponent(id)}`,
}

export function go(to: string, replace = false): void {
  if (replace) location.replace(to)
  else location.hash = to.replace(/^#/, '')
}

/** `nav` crece con cada navegación real (hashchange); history.replaceState no lo toca, así que sirve de `key` estable. */
export function useRoute(): Route & { nav: number } {
  const [state, setState] = useState(() => ({ route: parseHash(location.hash), nav: 0 }))
  useEffect(() => {
    const on = () => { setState((s) => ({ route: parseHash(location.hash), nav: s.nav + 1 })); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return { ...state.route, nav: state.nav }
}
