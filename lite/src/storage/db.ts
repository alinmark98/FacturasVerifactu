/**
 * Persistencia local. IndexedDB (un almacén clave→valor) porque soporta mucho más volumen que localStorage
 * (~5 MB) y no bloquea el hilo principal. Si IndexedDB no está disponible (navegación privada en algunos
 * navegadores, políticas corporativas) se cae a localStorage y, en último caso, a memoria — en ese último
 * caso `mode` lo refleja para avisar al usuario de que NO se está guardando de forma persistente.
 */

export type StorageMode = 'indexeddb' | 'localstorage' | 'memory'

const DB_NAME = 'facturas-lite'
const STORE = 'kv'
const LS_PREFIX = 'facturas-lite:'

export interface KV {
  mode: StorageMode
  get<T>(key: string): Promise<T | undefined>
  set(key: string, value: unknown): Promise<void>
  /** Escribe varias claves en una sola transacción (todo o nada). */
  setMany(entries: Record<string, unknown>): Promise<void>
  clear(): Promise<void>
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE) }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('IndexedDB bloqueada'))
  })
}

function idbKv(db: IDBDatabase): KV {
  const tx = <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> =>
    new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode)
      const r = fn(t.objectStore(STORE))
      t.oncomplete = () => resolve(r ? (r.result as T) : undefined)
      t.onerror = () => reject(t.error)
      t.onabort = () => reject(t.error ?? new Error('Transacción abortada'))
    })
  return {
    mode: 'indexeddb',
    get: <T,>(key: string) => tx<T>('readonly', (s) => s.get(key)),
    set: async (key, value) => { await tx('readwrite', (s) => s.put(value, key)) },
    setMany: async (entries) => { await tx('readwrite', (s) => { for (const [k, v] of Object.entries(entries)) s.put(v, k) }) },
    clear: async () => { await tx('readwrite', (s) => s.clear()) },
  }
}

function lsKv(): KV {
  return {
    mode: 'localstorage',
    async get<T>(key: string) {
      const raw = localStorage.getItem(LS_PREFIX + key)
      return raw === null ? undefined : (JSON.parse(raw) as T)
    },
    async set(key, value) { localStorage.setItem(LS_PREFIX + key, JSON.stringify(value)) },
    async setMany(entries) { for (const [k, v] of Object.entries(entries)) localStorage.setItem(LS_PREFIX + k, JSON.stringify(v)) },
    async clear() {
      Object.keys(localStorage).filter((k) => k.startsWith(LS_PREFIX)).forEach((k) => localStorage.removeItem(k))
    },
  }
}

export function memoryKv(): KV {
  const m = new Map<string, unknown>()
  return {
    mode: 'memory',
    async get<T>(key: string) { return m.get(key) as T | undefined },
    async set(key, value) { m.set(key, structuredClone(value)) },
    async setMany(entries) { for (const [k, v] of Object.entries(entries)) m.set(k, structuredClone(v)) },
    async clear() { m.clear() },
  }
}

export async function openKv(): Promise<KV> {
  try {
    if (typeof indexedDB !== 'undefined') return idbKv(await openIdb())
  } catch { /* cae a localStorage */ }
  try {
    const probe = LS_PREFIX + '__probe'
    localStorage.setItem(probe, '1')
    localStorage.removeItem(probe)
    return lsKv()
  } catch { /* cae a memoria */ }
  return memoryKv()
}

/** Pide al navegador que no borre los datos por falta de espacio. Devuelve si quedó marcado como persistente. */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) return (await navigator.storage.persisted?.()) || (await navigator.storage.persist())
  } catch { /* ignorar */ }
  return false
}
