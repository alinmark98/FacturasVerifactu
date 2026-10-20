import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { isValidSpanishTaxId } from '../domain/nif'
import { EMPTY_PARTY, type Party } from '../domain/types'
import { useStore } from '../storage/store'
import { PartyFields } from './PartyFields'
import type { FieldMsg } from '../ui/kit'

/** Configuración inicial mínima del emisor. Se puede saltar y completar luego en Ajustes. */
export function Onboarding() {
  const { data, updateSettings } = useStore()
  const [issuer, setIssuer] = useState<Party>({ ...EMPTY_PARTY, ...data.settings.issuer })
  const [tried, setTried] = useState(false)

  const issue = (field: string): FieldMsg | undefined => {
    const key = field.replace('issuer.', '') as keyof Party
    if (tried && key === 'name' && !issuer.name.trim()) return { kind: 'error', message: 'Indica tu nombre o razón social.' }
    if (key === 'taxId' && issuer.taxId.trim() && issuer.country === 'ES' && !isValidSpanishTaxId(issuer.taxId))
      return { kind: 'warning', message: 'El NIF/CIF no supera la comprobación del dígito de control. Revísalo.' }
    return undefined
  }

  const save = () => {
    setTried(true)
    if (!issuer.name.trim()) return
    updateSettings({ issuer, onboardingDone: true })
  }

  return (
    <section className="card mb-10 p-6" aria-labelledby="ob-title" data-testid="onboarding">
      <div className="mb-1 flex items-center gap-2 text-brand"><Sparkles size={18} /><span className="text-sm font-semibold">Primer paso · 1 minuto</span></div>
      <h2 id="ob-title" className="text-xl font-semibold">¿Quién emite los documentos?</h2>
      <p className="mb-4 mt-1 text-sm text-ink-soft">Estos datos saldrán en todos tus presupuestos y facturas y se guardan solo en este navegador. Podrás cambiarlos en Ajustes.</p>
      <PartyFields prefix="issuer" value={issuer} onChange={setIssuer} issue={issue} required />
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button className="btn-ghost" onClick={() => updateSettings({ onboardingDone: true })}>Lo haré más tarde</button>
        <button className="btn-primary" onClick={save}>Guardar mis datos</button>
      </div>
    </section>
  )
}
