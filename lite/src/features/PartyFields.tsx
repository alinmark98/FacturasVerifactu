import { COUNTRIES } from '../pdf/model'
import type { Party } from '../domain/types'
import { Field, TextField, type FieldMsg } from '../ui/kit'

/** Campos de dirección compartidos por el emisor (ajustes) y el cliente (editor). */
export function PartyFields({ value, onChange, prefix, issue, required = false, disabled, showContact = true, nameSlot }: {
  value: Party
  onChange: (p: Party) => void
  prefix: string
  issue: (field: string) => FieldMsg | undefined
  required?: boolean
  disabled?: boolean
  showContact?: boolean
  /** Sustituye el campo "nombre" (p. ej. por un autocompletado de clientes). */
  nameSlot?: React.ReactNode
}) {
  const set = (k: keyof Party) => (v: string) => onChange({ ...value, [k]: v })
  const opt = !required
  return (
    <fieldset disabled={disabled} className="grid grid-cols-6 gap-3">
      <div className="col-span-6 sm:col-span-4">
        {nameSlot ?? <TextField label="Nombre o razón social" value={value.name} onChange={set('name')} msg={issue(`${prefix}.name`)} autoComplete="organization" />}
      </div>
      <TextField className="col-span-6 sm:col-span-2" label="NIF / ID fiscal" optional={opt} value={value.taxId} onChange={set('taxId')} msg={issue(`${prefix}.taxId`)} />
      <TextField className="col-span-6" label="Dirección" optional={opt} value={value.address} onChange={set('address')} msg={issue(`${prefix}.address`)} autoComplete="street-address" />
      <TextField className="col-span-2" label="C. postal" optional={opt} value={value.postalCode} onChange={set('postalCode')} msg={issue(`${prefix}.postalCode`)} inputMode="numeric" autoComplete="postal-code" />
      <TextField className="col-span-4" label="Localidad" optional={opt} value={value.city} onChange={set('city')} autoComplete="address-level2" />
      <TextField className="col-span-6 sm:col-span-3" label="Provincia" optional value={value.province} onChange={set('province')} autoComplete="address-level1" />
      <Field className="col-span-6 sm:col-span-3" label="País">
        {({ id }) => (
          <select id={id} className="input" value={value.country} onChange={(e) => set('country')(e.target.value)}>
            {Object.entries(COUNTRIES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
            {!(value.country in COUNTRIES) && <option value={value.country}>{value.country}</option>}
          </select>
        )}
      </Field>
      {showContact && <>
        <TextField className="col-span-6 sm:col-span-3" label="Correo electrónico" optional type="email" inputMode="email" value={value.email} onChange={set('email')} msg={issue(`${prefix}.email`)} autoComplete="email" />
        <TextField className="col-span-6 sm:col-span-3" label="Teléfono" optional type="tel" inputMode="tel" value={value.phone} onChange={set('phone')} autoComplete="tel" />
      </>}
    </fieldset>
  )
}
