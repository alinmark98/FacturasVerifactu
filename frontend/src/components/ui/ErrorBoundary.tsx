import { Component, type ReactNode, type ErrorInfo } from 'react'

interface Props {
  children: ReactNode
  fallback?: ReactNode
}

interface State {
  hasError: boolean
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // In production, send to monitoring service instead
    console.error('[ErrorBoundary]', error, info.componentStack)
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? (
        <div className="flex flex-col items-center justify-center min-h-screen gap-5 text-center px-4">
          <div className="h-16 w-16 rounded-full bg-error-container flex items-center justify-center">
            <span className="text-2xl">⚠️</span>
          </div>
          <div>
            <h2 className="text-[18px] font-semibold text-on-surface mb-1">Algo ha salido mal</h2>
            <p className="text-[13px] text-on-surface-variant max-w-xs">
              Ha ocurrido un error inesperado. Por favor recarga la página.
            </p>
          </div>
          <button
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-xl bg-primary text-white text-[13px] font-semibold hover:brightness-110 transition-all"
          >
            Recargar página
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
