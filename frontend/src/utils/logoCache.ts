/**
 * Logo cache backed by localStorage.
 *
 * Keys:
 *   facturas:logo:{issuerId}       → compressed data URL
 *   facturas:logo:ver:{issuerId}   → { storedAt: timestamp }
 *
 * Lifetime: perpetual within the session — only invalidated on upload/delete
 * or after TTL_DAYS days without activity (safety fallback).
 *
 * Size: a compressed logo is ~30–60 KB in localStorage (well within the 5 MB limit).
 */

const TTL_MS = 7 * 24 * 60 * 60 * 1000   // 7 days safety TTL

const key    = (id: string) => `facturas:logo:${id}`
const verKey = (id: string) => `facturas:logo:ver:${id}`

/** Returns the cached data URL, or null if missing / expired. */
export function getLogoFromCache(issuerId: string): string | null {
  try {
    const raw = localStorage.getItem(verKey(issuerId))
    if (!raw) return null

    const { storedAt } = JSON.parse(raw) as { storedAt: number }
    if (Date.now() - storedAt > TTL_MS) {
      clearLogoCache(issuerId)
      return null
    }

    return localStorage.getItem(key(issuerId))
  } catch {
    return null
  }
}

/** Saves a compressed data URL to the cache. */
export function saveLogoToCache(issuerId: string, dataUrl: string): void {
  try {
    localStorage.setItem(key(issuerId), dataUrl)
    localStorage.setItem(verKey(issuerId), JSON.stringify({ storedAt: Date.now() }))
  } catch {
    // localStorage quota exceeded — fail silently, logo will be re-fetched
  }
}

/** Removes the logo from cache (on delete or logout). */
export function clearLogoCache(issuerId: string): void {
  localStorage.removeItem(key(issuerId))
  localStorage.removeItem(verKey(issuerId))
}
