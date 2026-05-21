import { z } from 'zod'

// Spanish NIF (8 digits + 1 letter), CIF (letter + 7 digits + letter/digit), NIE (X/Y/Z + 7 digits + letter)
const TAX_ID_REGEX = /^(?:[0-9]{8}[A-Z]|[A-Z][0-9]{7}[0-9A-Z])$/i

// Spanish CP: 01000–52999
const POSTAL_CODE_REGEX = /^(?:0[1-9]|[1-4]\d|5[0-2])\d{3}$/

// IBAN: 2 letter country code + 2 check digits + up to 30 alphanumeric chars (ES = 24 total)
const IBAN_REGEX = /^[A-Z]{2}\d{2}[A-Z0-9]{4,30}$/i

// Phone: permissive — allows +34, spaces, dashes, parentheses, 7-15 digits
const PHONE_REGEX = /^[+]?[\d\s\-().]{7,20}$/

export const taxIdSchema = z
  .string()
  .length(9, 'El NIF/CIF debe tener 9 caracteres')
  .regex(TAX_ID_REGEX, 'Formato de NIF/CIF/NIE no válido')

export const postalCodeSchema = z
  .string()
  .regex(POSTAL_CODE_REGEX, 'CP no válido (01000–52999)')

export const optionalPostalCodeSchema = z
  .string()
  .refine((v) => !v || POSTAL_CODE_REGEX.test(v), 'CP no válido (01000–52999)')
  .optional()

export const ibanSchema = z
  .string()
  .refine((v) => !v || IBAN_REGEX.test(v.replace(/\s/g, '')), 'IBAN no válido')
  .optional()

export const optionalPhoneSchema = z
  .string()
  .refine((v) => !v || PHONE_REGEX.test(v), 'Teléfono no válido')
  .optional()

export const passwordSchema = z
  .string()
  .min(12, 'Mínimo 12 caracteres')
  .regex(/[A-Z]/, 'Debe incluir al menos una mayúscula')
  .regex(/[a-z]/, 'Debe incluir al menos una minúscula')
  .regex(/[0-9]/, 'Debe incluir al menos un número')

export function validateTaxId(value: string): boolean {
  return TAX_ID_REGEX.test(value)
}

export function validatePostalCode(value: string): boolean {
  return POSTAL_CODE_REGEX.test(value)
}

export function validateEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

export function validateIban(value: string): boolean {
  return IBAN_REGEX.test(value.replace(/\s/g, ''))
}
