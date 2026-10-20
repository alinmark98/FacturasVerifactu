import { Component, useEffect, type ReactNode } from 'react'
import { FileText, Settings as Cog } from 'lucide-react'
import { EditorPage } from './features/EditorPage'
import { HomePage } from './features/HomePage'
import { InfoPage } from './features/InfoPage'
import { SettingsPage } from './features/SettingsPage'
import { useStore } from './storage/store'
import { ConfirmProvider, ToastProvider, useToast } from './ui/kit'
import { href, useRoute } from './ui/router'

class Boundary extends Component<{ children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null }
  static getDerivedStateFromError(err: Error) { return { err } }
  render() {
    if (!this.state.err) return this.props.children
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <h1 className="text-xl font-semibold">Algo ha fallado</h1>
        <p className="mt-2 text-ink-soft">Tus datos guardados no se han perdido. Recarga la página; si el problema persiste, descarga una copia desde Ajustes.</p>
        <p className="mt-3 text-xs text-ink-mute">{this.state.err.message}</p>
        <button className="btn-primary mt-6" onClick={() => location.reload()}>Recargar</button>
      </div>
    )
  }
}

function Shell() {
  const route = useRoute()
  const { ready, error, mode } = useStore()
  const toast = useToast()
  useEffect(() => {
    const on = (e: Event) => {
      const reg = (e as CustomEvent<ServiceWorkerRegistration>).detail
      toast({ kind: 'info', text: 'Hay una versión nueva de la app.', action: { label: 'Actualizar', run: () => reg.waiting?.postMessage('SKIP_WAITING') } })
    }
    window.addEventListener('sw-update', on)
    return () => window.removeEventListener('sw-update', on)
  }, [toast])
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between px-4 sm:px-6">
          <a href={href.home} className="flex items-center gap-2 font-semibold"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white"><FileText size={17} /></span>Presupuestos y facturas</a>
          <nav aria-label="Principal" className="flex items-center gap-1 text-sm">
            <a className="btn-ghost btn-sm" href={href.info}>Ayuda y límites</a>
            <a className="btn-ghost btn-sm" href={href.settings}><Cog size={15} />Ajustes</a>
          </nav>
        </div>
      </header>
      {(error || (ready && mode === 'memory')) && (
        <div role="alert" className="bg-red-50 px-4 py-2 text-center text-sm text-red-800">
          {error ?? 'Tu navegador no permite guardar datos locales: lo que hagas se perderá al cerrar. Descarga el PDF y una copia antes de salir.'}
        </div>
      )}
      <main>
        {!ready ? (
          <div className="flex justify-center py-24" aria-busy="true"><div className="h-6 w-6 animate-spin rounded-full border-2 border-brand border-t-transparent" /></div>
        ) : route.name === 'home' ? <HomePage />
          : route.name === 'new' ? <EditorPage key={`new-${route.kind}-${route.nav}`} kind={route.kind} />
          : route.name === 'doc' ? <EditorPage key={route.id} id={route.id} />
          : route.name === 'settings' ? <SettingsPage />
          : <InfoPage />}
      </main>
    </div>
  )
}

export default function App() {
  return (
    <Boundary>
      <ToastProvider>
        <ConfirmProvider>
          <Shell />
        </ConfirmProvider>
      </ToastProvider>
    </Boundary>
  )
}
