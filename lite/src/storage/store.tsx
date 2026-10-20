import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { bumpCounter } from '../domain/numbering'
import type { AppData, Doc, Settings } from '../domain/types'
import { learnFromDoc } from '../intel/suggestions'
import { openKv, requestPersistence, type KV, type StorageMode } from './db'
import { emptyData } from './defaults'
import { parseBackup } from './backup'

interface Store {
  ready: boolean
  mode: StorageMode
  persistent: boolean
  data: AppData
  saveDoc: (doc: Doc, learn?: boolean) => Doc
  deleteDoc: (id: string) => void
  updateSettings: (patch: Partial<Settings>) => void
  deleteConcept: (key: string) => void
  deleteClient: (id: string) => void
  replaceAll: (data: AppData) => void
  resetAll: () => Promise<void>
  error: string | null
}

const Ctx = createContext<Store | null>(null)
export const useStore = (): Store => {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider ausente')
  return s
}

const KEYS = ['settings', 'docs', 'clients', 'concepts'] as const

async function loadData(kv: KV): Promise<AppData> {
  const base = emptyData()
  const raw = {
    settings: await kv.get('settings'), docs: await kv.get('docs'), clients: await kv.get('clients'), concepts: await kv.get('concepts'),
  }
  if (!raw.settings && !raw.docs) return base
  // Reutiliza el saneado de la importación: protege de datos corruptos o de versiones antiguas.
  return parseBackup(JSON.stringify({ app: 'presupuestos-facturas-lite', schemaVersion: 1, exportedAt: '', data: raw })).data
}

export function StoreProvider({ children, kvOverride }: { children: ReactNode; kvOverride?: KV }) {
  const [data, setData] = useState<AppData>(emptyData)
  const [ready, setReady] = useState(false)
  const [mode, setMode] = useState<StorageMode>('memory')
  const [persistent, setPersistent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const kvRef = useRef<KV | null>(null)
  const dataRef = useRef<AppData>(data)
  const chanRef = useRef<BroadcastChannel | null>(null)
  const writeChain = useRef<Promise<void>>(Promise.resolve())

  useEffect(() => {
    let alive = true
    ;(async () => {
      const kv = kvOverride ?? (await openKv())
      kvRef.current = kv
      const loaded = await loadData(kv)
      if (!alive) return
      dataRef.current = loaded
      setData(loaded)
      setMode(kv.mode)
      setReady(true)
      requestPersistence().then((p) => alive && setPersistent(p))
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('facturas-lite')
        chanRef.current = ch
        // Otra pestaña ha guardado: recargamos para no pisar sus cambios con datos viejos.
        ch.onmessage = async () => { const fresh = await loadData(kv); dataRef.current = fresh; setData(fresh) }
      }
    })().catch((e) => setError(String(e?.message ?? e)))
    return () => { alive = false; chanRef.current?.close() }
  }, [kvOverride])

  const commit = useCallback((next: AppData) => {
    dataRef.current = next
    setData(next)
    const kv = kvRef.current
    if (!kv) return
    const entries = Object.fromEntries(KEYS.map((k) => [k, next[k]]))
    // Se serializan las escrituras para que la última siempre gane.
    writeChain.current = writeChain.current
      .then(() => kv.setMany(entries))
      .then(() => { setError(null); chanRef.current?.postMessage('changed') })
      .catch((e) => setError(`No se pudo guardar en este navegador: ${e?.message ?? e}. Exporta una copia de seguridad.`))
  }, [])

  const saveDoc = useCallback((doc: Doc, learn = true): Doc => {
    const cur = dataRef.current
    const saved: Doc = { ...doc, updatedAt: new Date().toISOString() }
    const exists = cur.docs.some((d) => d.id === saved.id)
    const docs = exists ? cur.docs.map((d) => (d.id === saved.id ? saved : d)) : [...cur.docs, saved]
    const learned = learn ? learnFromDoc({ ...cur, docs }, saved) : { clients: cur.clients, concepts: cur.concepts }
    const settings = saved.status !== 'draft' ? bumpCounter(cur.settings, saved.kind, saved.number, saved.issueDate) : cur.settings
    commit({ settings, docs, ...learned })
    return saved
  }, [commit])

  const store = useMemo<Store>(() => ({
    ready, mode, persistent, data, error, saveDoc,
    deleteDoc: (id) => commit({ ...dataRef.current, docs: dataRef.current.docs.filter((d) => d.id !== id) }),
    updateSettings: (patch) => commit({ ...dataRef.current, settings: { ...dataRef.current.settings, ...patch } }),
    deleteConcept: (key) => commit({ ...dataRef.current, concepts: dataRef.current.concepts.filter((c) => c.key !== key) }),
    deleteClient: (id) => commit({ ...dataRef.current, clients: dataRef.current.clients.filter((c) => c.id !== id) }),
    replaceAll: (d) => commit(d),
    resetAll: async () => { await kvRef.current?.clear(); commit(emptyData()) },
  }), [ready, mode, persistent, data, error, saveDoc, commit])

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}
