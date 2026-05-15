import type { AxiosError } from 'axios'

interface ProblemDetails {
  errorCode?: string
  status?: number
  detail?: string
}

function body(error: unknown): ProblemDetails {
  return (error as AxiosError<ProblemDetails>)?.response?.data ?? {}
}

function status(error: unknown): number {
  return (error as AxiosError)?.response?.status ?? 0
}

export function isPlanUpgradeError(error: unknown): boolean {
  return body(error).errorCode === 'PLAN_UPGRADE_REQUIRED'
}

export function isPlanForbiddenError(error: unknown): boolean {
  return status(error) === 403
}

export function planErrorMessage(error: unknown): string {
  return body(error).detail ?? 'Necesitas un plan superior para usar esta función.'
}
