const euroFormatter = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const dateFormatter = new Intl.DateTimeFormat('es-ES', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

export const formatEuro = (amount: number): string =>
  euroFormatter.format(amount)

export const formatDate = (date: string | Date): string => {
  const d = typeof date === 'string' ? new Date(date) : date
  return dateFormatter.format(d)
}

export const formatNif = (nif: string): string => {
  // Format NIF for display: 12345678A → 12.345.678-A
  if (/^\d{8}[A-Z]$/.test(nif))
    return `${nif.slice(0, 2)}.${nif.slice(2, 5)}.${nif.slice(5, 8)}-${nif[8]}`
  return nif
}

export const formatHash = (hash: string, chars = 8): string =>
  `${hash.slice(0, chars)}...${hash.slice(-chars)}`
