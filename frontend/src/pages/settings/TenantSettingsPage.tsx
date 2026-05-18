import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle2,
  ShieldCheck,
  ShieldOff,
  ShieldAlert,
  KeyRound,
  AlertTriangle,
  ImageIcon,
  Trash2,
  Building2,
  Paintbrush,
  Lock,
  Users,
  Download,
  DatabaseZap,
  CreditCard,
  Check,
  X,
  Mail,
} from 'lucide-react'
import TeamTab from './TeamTab'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { useAuthStore } from '../../store/authStore'
import { apiClient } from '../../api/client'
import { issuerApi } from '../../api/quotes'
import { compressLogo } from '../../utils/compressLogo'
import { getLogoFromCache } from '../../utils/logoCache'

// ── Schemas ───────────────────────────────────────────────────────────────────

const issuerSchema = z.object({
  name:         z.string().min(1, 'Obligatorio'),
  email:        z.string().email('Email no válido'),
  address:      z.string().optional(),
  city:         z.string().optional(),
  postalCode:   z.string().optional(),
  provinceCode: z.string().optional(),
  tradeName:    z.string().optional(),
  phone:        z.string().optional(),
  iban:         z.string().optional(),
})

const certUploadSchema = z.object({
  mode:        z.literal('upload'),
  pfxPassword: z.string().optional(),
})

const certThumbprintSchema = z.object({
  mode:       z.literal('thumbprint'),
  thumbprint: z.string().min(1, 'Introduce el thumbprint del certificado'),
})

const certSchema = z.discriminatedUnion('mode', [certUploadSchema, certThumbprintSchema])

type IssuerFormValues = z.infer<typeof issuerSchema>
type CertFormValues   = z.infer<typeof certSchema>

// ── API types ─────────────────────────────────────────────────────────────────

type SubscriptionPlan = 'Free' | 'Starter' | 'Growth' | 'Compliance'
type ComplianceMode   = 'None' | 'LocalChain' | 'VeriFactu'

interface IssuerResponse {
  id:             string
  taxId:          string
  name:           string
  tradeName?:     string
  address:        string
  postalCode:     string
  city:           string
  provinceCode:   string
  email:          string
  phone?:         string
  iban?:          string
  hasCertificate: boolean
  plan:           SubscriptionPlan
  complianceMode: ComplianceMode
  planChangedAt?: string
}

interface CertificateStatus {
  isConfigured:  boolean
  thumbprint?:   string
  subject?:      string
  issuer?:       string
  validFrom?:    string
  validTo?:      string
  hasPrivateKey: boolean
  isExpired:     boolean
}

// ── UI helpers ────────────────────────────────────────────────────────────────

function CertStatusBadge({ cert }: { cert: CertificateStatus }) {
  if (!cert.isConfigured) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-gray-500">
        <ShieldOff className="h-4 w-4" /> No configurado
      </span>
    )
  }
  if (cert.isExpired) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-red-600">
        <ShieldAlert className="h-4 w-4" /> Expirado
      </span>
    )
  }
  if (!cert.hasPrivateKey) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-amber-600">
        <ShieldAlert className="h-4 w-4" /> Sin clave privada
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-emerald-700">
      <ShieldCheck className="h-4 w-4" /> Activo
    </span>
  )
}

function formatDate(iso?: string) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('es-ES', {
    day: '2-digit', month: 'short', year: 'numeric',
  })
}

function daysUntil(iso?: string): number | null {
  if (!iso) return null
  const diff = new Date(iso).getTime() - Date.now()
  return Math.floor(diff / (1000 * 60 * 60 * 24))
}

type Tab = 'empresa' | 'apariencia' | 'seguridad' | 'equipo' | 'plan'

const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: 'empresa',    label: 'Empresa',    icon: Building2  },
  { id: 'apariencia', label: 'Apariencia', icon: Paintbrush },
  { id: 'seguridad',  label: 'Seguridad',  icon: Lock       },
  { id: 'equipo',     label: 'Equipo',     icon: Users      },
  { id: 'plan',       label: 'Plan',       icon: CreditCard },
]

// ── Main component ────────────────────────────────────────────────────────────

export default function TenantSettingsPage() {
  const queryClient  = useQueryClient()
  const user         = useAuthStore((s) => s.user)
  const issuerId     = user?.tenantId ?? ''
  const [searchParams] = useSearchParams()

  const initialTab = (): Tab => {
    const t = searchParams.get('tab')
    if (t === 'empresa' || t === 'apariencia' || t === 'seguridad' || t === 'equipo' || t === 'plan') return t
    return 'empresa'
  }

  const [activeTab, setActiveTab] = useState<Tab>(initialTab)
  const [certMode, setCertMode]             = useState<'upload' | 'thumbprint'>('upload')
  const [selectedFile, setSelectedFile]     = useState<File | null>(null)
  const [justSaved, setJustSaved]           = useState(false)
  const fileInputRef                        = useRef<HTMLInputElement>(null)
  const logoInputRef                        = useRef<HTMLInputElement>(null)
  // Initialise from localStorage → logo shows instantly without any network request
  const [logoPreview, setLogoPreview]       = useState<string | null>(
    () => issuerId ? getLogoFromCache(issuerId) : null
  )

  // Load issuer
  const { data: issuer } = useQuery<IssuerResponse>({
    queryKey: ['issuer', issuerId],
    queryFn:  async () => {
      const { data } = await apiClient.get(`/issuers/${issuerId}`)
      return data
    },
    enabled:   !!issuerId,
    staleTime: 60_000,
  })

  // Load certificate status
  const { data: certStatus, isLoading: certLoading } = useQuery<CertificateStatus>({
    queryKey: ['issuer-cert', issuerId],
    queryFn:  async () => {
      const { data } = await apiClient.get(`/issuers/${issuerId}/certificate`)
      return data
    },
    enabled:              !!issuerId,
    staleTime:            30_000,
    refetchOnWindowFocus: false,
  })

  // Save issuer
  const saveMutation = useMutation({
    mutationFn: async (values: IssuerFormValues) => {
      const { data } = await apiClient.put(`/issuers/${issuerId}`, values)
      return data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['issuer', issuerId] })
      issuerApi.invalidateProfileCache(issuerId)
      setJustSaved(true)
      setTimeout(() => setJustSaved(false), 4000)
    },
  })

  // Load logo — getLogo checks localStorage first, so this is a cache miss fallback only.
  // staleTime: Infinity means React Query never re-fetches in the background;
  // cache updates happen explicitly via the mutation below.
  const { data: logoData } = useQuery({
    queryKey:  ['issuer-logo', issuerId],
    queryFn:   () => issuerApi.getLogo(issuerId),
    enabled:   !!issuerId && !logoPreview,  // skip fetch when localStorage already has it
    staleTime: Infinity,
  })

  useEffect(() => {
    if (logoData?.logoBase64 && !logoPreview) {
      setLogoPreview(logoData.logoBase64)
    }
  }, [logoData])

  const logoMutation = useMutation({
    // setLogo already updates localStorage cache internally
    mutationFn: (base64: string | null) => issuerApi.setLogo(issuerId, base64),
    onSuccess:  () => queryClient.invalidateQueries({ queryKey: ['issuer-logo', issuerId] }),
  })

  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = async () => {
      try {
        // Compress before upload: typical 2 MB PNG → 20–40 KB WebP
        const compressed = await compressLogo(reader.result as string)
        setLogoPreview(compressed)
        logoMutation.mutate(compressed)
      } catch {
        // Compression failed — fall back to original (still upload)
        const original = reader.result as string
        setLogoPreview(original)
        logoMutation.mutate(original)
      }
    }
    reader.readAsDataURL(file)
  }

  const handleLogoRemove = () => {
    setLogoPreview(null)
    logoMutation.mutate(null)
    if (logoInputRef.current) logoInputRef.current.value = ''
  }

  // Certificate mutation
  const certMutation = useMutation({
    mutationFn: async (values: CertFormValues) => {
      let payload: Record<string, string>
      if (values.mode === 'upload') {
        if (!selectedFile) throw new Error('Selecciona un archivo PFX primero.')
        const pfxBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload  = () => { resolve((reader.result as string).split(',')[1]) }
          reader.onerror = () => reject(new Error('No se pudo leer el archivo.'))
          reader.readAsDataURL(selectedFile)
        })
        payload = { pfxBase64, pfxPassword: values.pfxPassword ?? '' }
      } else {
        payload = { thumbprint: values.thumbprint }
      }
      const { data } = await apiClient.put(`/issuers/${issuerId}/certificate`, payload)
      return data as CertificateStatus
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['issuer-cert', issuerId] })
      queryClient.invalidateQueries({ queryKey: ['issuer', issuerId] })
      setSelectedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      certReset({ mode: 'upload', pfxPassword: '' })
    },
  })

  // Issuer form
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<IssuerFormValues>({
    resolver:      zodResolver(issuerSchema),
    defaultValues: {
      name:         user?.tenantName ?? '',
      email:        user?.email ?? '',
      address:      '',
      city:         '',
      postalCode:   '',
      provinceCode: '',
      tradeName:    '',
      phone:        '',
      iban:         '',
    },
  })

  useEffect(() => {
    if (issuer) {
      reset({
        name:         issuer.name,
        email:        issuer.email,
        address:      issuer.address      ?? '',
        city:         issuer.city         ?? '',
        postalCode:   issuer.postalCode   ?? '',
        provinceCode: issuer.provinceCode ?? '',
        tradeName:    issuer.tradeName    ?? '',
        phone:        issuer.phone        ?? '',
        iban:         issuer.iban         ?? '',
      })
    }
  }, [issuer, reset])

  // Certificate form
  const {
    register:     certRegister,
    handleSubmit: handleCertSubmit,
    reset:        certReset,
    formState:    { errors: certErrors },
  } = useForm<CertFormValues>({
    resolver:      zodResolver(certSchema),
    defaultValues: { mode: 'upload', pfxPassword: '' },
  })

  useEffect(() => {
    certReset(
      certMode === 'upload'
        ? { mode: 'upload', pfxPassword: '' }
        : { mode: 'thumbprint', thumbprint: '' }
    )
    setSelectedFile(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }, [certMode, certReset])

  const onIssuerSubmit = (values: IssuerFormValues) => saveMutation.mutate(values)
  const onCertSubmit   = (values: CertFormValues)   => certMutation.mutate(values)
  const daysLeft       = daysUntil(certStatus?.validTo)

  return (
    <div className="max-w-2xl">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-[2.75rem] font-semibold tracking-[-0.04em] leading-none text-on-surface">
          Ajustes
        </h1>
        {issuer && (
          <p className="text-[13px] text-on-surface-variant mt-2">
            <span className="font-medium text-on-surface">NIF:</span> {issuer.taxId}
            <span className="mx-2 opacity-30">·</span>
            <span className="font-mono text-[11px]">{issuer.id}</span>
          </p>
        )}
      </div>

      {/* Tab bar */}
      <div className="flex gap-1 p-1 bg-surface-container rounded-2xl mb-6">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-[13px] font-semibold transition-all ${
              activeTab === id
                ? 'bg-surface text-on-surface shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface/50'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* ── Tab: Empresa ─────────────────────────────────────────────────────── */}
      {activeTab === 'empresa' && (
        <form onSubmit={handleSubmit(onIssuerSubmit)} className="space-y-4">
          <div className="bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant/10 space-y-4">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-1 h-6 bg-primary rounded-full" />
              <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">
                Datos de la empresa
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Input
                label="Razón social"
                required
                error={errors.name?.message}
                {...register('name')}
              />
              <Input
                label="Nombre comercial"
                placeholder="Nombre visible"
                {...register('tradeName')}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Input
                label="Email de contacto"
                type="email"
                required
                error={errors.email?.message}
                {...register('email')}
              />
              <Input label="Teléfono" type="tel" placeholder="+34 900 000 000" {...register('phone')} />
            </div>
            <Input label="IBAN" placeholder="ES76 0049 0001 5012 3456 7890" {...register('iban')} />
            <Input label="Dirección fiscal" placeholder="Calle Mayor, 1" {...register('address')} />
            <div className="grid grid-cols-3 gap-4">
              <Input label="CP" placeholder="28001" {...register('postalCode')} />
              <Input label="Ciudad" placeholder="Madrid" {...register('city')} />
              <Input label="Provincia (código)" placeholder="MA" {...register('provinceCode')} />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            {justSaved && (
              <div className="flex items-center gap-1.5 text-[13px] text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                Guardado correctamente
              </div>
            )}
            {saveMutation.isError && (
              <span className="text-[13px] text-red-600">Error al guardar. Inténtalo de nuevo.</span>
            )}
            <Button type="submit" loading={isSubmitting || saveMutation.isPending}>
              Guardar cambios
            </Button>
          </div>
        </form>
      )}

      {/* ── Tab: Apariencia ───────────────────────────────────────────────────── */}
      {activeTab === 'apariencia' && (
        <div className="space-y-4">
          <div className="bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant/10">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-1 h-6 bg-primary rounded-full" />
              <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">
                Logo de empresa
              </p>
            </div>
            <p className="text-[13px] text-on-surface-variant mb-5">
              El logo se incluye automáticamente en los presupuestos e facturas exportados a PDF.
            </p>
            <div className="flex items-center gap-6">
              {logoPreview ? (
                <div className="relative h-24 w-48 rounded-xl border border-outline-variant/20 bg-surface-container flex items-center justify-center overflow-hidden">
                  <img
                    src={logoPreview.startsWith('data:') ? logoPreview : `data:image/png;base64,${logoPreview}`}
                    alt="Logo empresa"
                    className={`max-h-20 max-w-[176px] object-contain transition-opacity ${logoMutation.isPending ? 'opacity-40' : ''}`}
                  />
                  {logoMutation.isPending && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <svg className="h-6 w-6 animate-spin text-on-surface-variant" viewBox="0 0 24 24" fill="none">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                      </svg>
                    </div>
                  )}
                </div>
              ) : (
                <div className="h-24 w-48 rounded-xl border-2 border-dashed border-outline-variant/30 flex flex-col items-center justify-center text-on-surface-variant/50 gap-1.5">
                  <ImageIcon className="h-6 w-6" />
                  <span className="text-[11px]">Sin logo</span>
                </div>
              )}
              <div className="flex flex-col gap-2">
                <label className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-primary text-white text-[13px] font-semibold transition-all ${logoMutation.isPending ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:brightness-110'}`}>
                  {logoMutation.isPending ? (
                    <>
                      <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                      </svg>
                      Subiendo...
                    </>
                  ) : (
                    <>
                      <ImageIcon className="h-4 w-4" />
                      {logoPreview ? 'Cambiar logo' : 'Subir logo'}
                    </>
                  )}
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    disabled={logoMutation.isPending}
                    onChange={handleLogoChange}
                  />
                </label>
                {logoPreview && (
                  <button
                    type="button"
                    onClick={handleLogoRemove}
                    disabled={logoMutation.isPending}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-error/30 text-error text-[13px] font-medium hover:bg-error-container transition-colors disabled:opacity-60"
                  >
                    <Trash2 className="h-4 w-4" />
                    Eliminar logo
                  </button>
                )}
                {logoMutation.isSuccess && (
                  <span className="flex items-center gap-1.5 text-[12px] text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Logo guardado
                  </span>
                )}
              </div>
            </div>
            <p className="text-[11.5px] text-on-surface-variant/60 mt-4">
              Formatos admitidos: PNG, JPEG, WebP · Recomendado: fondo transparente, máx. 2 MB
            </p>
          </div>
        </div>
      )}

      {/* ── Tab: Seguridad ────────────────────────────────────────────────────── */}
      {activeTab === 'seguridad' && (
        <div className="space-y-4">
          {/* VeriFactu info */}
          <div className="flex items-start gap-3.5 p-4 rounded-2xl bg-blue-50 border border-blue-100/80">
            <ShieldCheck className="h-5 w-5 text-blue-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-[13px] font-semibold text-blue-900 mb-0.5">VeriFactu activo</p>
              <p className="text-[12.5px] text-blue-700 leading-relaxed">
                Tus facturas cumplen el Real Decreto 1007/2023. Cada una queda registrada en un libro
                inmutable con hash SHA-256 encadenado.
              </p>
            </div>
          </div>

          {/* Certificate card */}
          <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/10 overflow-hidden">
            <div className="px-6 py-4 border-b border-outline-variant/10 flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-on-surface-variant" />
              <h2 className="text-[13px] font-semibold text-on-surface">Certificado FNMT</h2>
              {!certLoading && certStatus && (
                <span className="ml-auto">
                  <CertStatusBadge cert={certStatus} />
                </span>
              )}
            </div>

            <div className="p-6 space-y-5">
              {/* Status panel */}
              {!certLoading && certStatus?.isConfigured && (
                <div className={`rounded-xl border p-4 space-y-2 ${
                  certStatus.isExpired
                    ? 'bg-red-50 border-red-100'
                    : !certStatus.hasPrivateKey
                      ? 'bg-amber-50 border-amber-100'
                      : 'bg-emerald-50 border-emerald-100'
                }`}>
                  {certStatus.isExpired && (
                    <div className="flex items-center gap-2 text-[12.5px] font-medium text-red-700 mb-1">
                      <AlertTriangle className="h-4 w-4" />
                      Certificado expirado — renuévalo en la FNMT y actualiza aquí
                    </div>
                  )}
                  {!certStatus.isExpired && daysLeft !== null && daysLeft < 30 && (
                    <div className="flex items-center gap-2 text-[12.5px] font-medium text-amber-700 mb-1">
                      <AlertTriangle className="h-4 w-4" />
                      Expira en {daysLeft} día{daysLeft !== 1 ? 's' : ''} — renuévalo pronto
                    </div>
                  )}
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-[12px]">
                    {certStatus.subject && (
                      <>
                        <dt className="text-gray-500">Titular</dt>
                        <dd className="text-gray-800 font-medium break-all">{certStatus.subject}</dd>
                      </>
                    )}
                    {certStatus.issuer && (
                      <>
                        <dt className="text-gray-500">Emitido por</dt>
                        <dd className="text-gray-800 break-all">{certStatus.issuer}</dd>
                      </>
                    )}
                    <dt className="text-gray-500">Válido desde</dt>
                    <dd className="text-gray-800">{formatDate(certStatus.validFrom)}</dd>
                    <dt className="text-gray-500">Válido hasta</dt>
                    <dd className={`font-medium ${certStatus.isExpired ? 'text-red-700' : daysLeft !== null && daysLeft < 30 ? 'text-amber-700' : 'text-gray-800'}`}>
                      {formatDate(certStatus.validTo)}
                    </dd>
                    {certStatus.thumbprint && (
                      <>
                        <dt className="text-gray-500">Thumbprint</dt>
                        <dd className="font-mono text-[11px] text-gray-700 break-all">
                          {certStatus.thumbprint}
                        </dd>
                      </>
                    )}
                    <dt className="text-gray-500">Clave privada</dt>
                    <dd className={certStatus.hasPrivateKey ? 'text-emerald-700' : 'text-red-600'}>
                      {certStatus.hasPrivateKey ? 'Sí' : 'No — el certificado no puede usarse para mTLS'}
                    </dd>
                  </dl>
                </div>
              )}

              {!certLoading && !certStatus?.isConfigured && (
                <div className="rounded-xl border border-outline-variant/10 bg-surface-container p-4">
                  <p className="text-[12.5px] text-on-surface-variant leading-relaxed">
                    Sin certificado FNMT configurado. Las facturas pueden emitirse localmente, pero el envío
                    a la AEAT (producción) requiere autenticación mTLS con tu certificado de empresa.
                  </p>
                </div>
              )}

              {/* Configure form */}
              <form onSubmit={handleCertSubmit(onCertSubmit)} className="space-y-4">
                <p className="text-[12.5px] font-semibold text-on-surface">
                  {certStatus?.isConfigured ? 'Actualizar certificado' : 'Configurar certificado'}
                </p>

                {/* Mode toggle */}
                <div className="flex rounded-xl border border-outline-variant/20 overflow-hidden w-fit text-[12px] font-medium">
                  <button
                    type="button"
                    onClick={() => setCertMode('upload')}
                    className={`px-4 py-2 transition-colors ${
                      certMode === 'upload'
                        ? 'bg-primary text-white'
                        : 'bg-surface text-on-surface-variant hover:bg-surface-container'
                    }`}
                  >
                    Subir archivo PFX
                  </button>
                  <button
                    type="button"
                    onClick={() => setCertMode('thumbprint')}
                    className={`px-4 py-2 border-l border-outline-variant/20 transition-colors ${
                      certMode === 'thumbprint'
                        ? 'bg-primary text-white'
                        : 'bg-surface text-on-surface-variant hover:bg-surface-container'
                    }`}
                  >
                    Thumbprint (almacén del SO)
                  </button>
                </div>

                {certMode === 'upload' ? (
                  <div className="space-y-3">
                    <div>
                      <p className="text-[13px] font-medium text-on-surface mb-1.5">
                        Archivo PFX / P12 <span className="text-error ml-0.5">*</span>
                      </p>
                      <label className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                        selectedFile
                          ? 'border-emerald-300 bg-emerald-50'
                          : 'border-outline-variant/20 bg-surface hover:border-outline-variant/40'
                      }`}>
                        <KeyRound className={`h-4 w-4 flex-shrink-0 ${selectedFile ? 'text-emerald-600' : 'text-on-surface-variant'}`} />
                        <span className={`text-[13px] truncate ${selectedFile ? 'text-emerald-700 font-medium' : 'text-on-surface-variant'}`}>
                          {selectedFile ? selectedFile.name : 'Seleccionar archivo .pfx o .p12…'}
                        </span>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".pfx,.p12"
                          className="sr-only"
                          onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                        />
                      </label>
                    </div>
                    <Input
                      label="Contraseña del PFX"
                      type="password"
                      placeholder="Contraseña del archivo (déjalo vacío si no tiene)"
                      {...certRegister('pfxPassword')}
                    />
                  </div>
                ) : (
                  <Input
                    label="Thumbprint del certificado"
                    placeholder="A1B2C3D4E5F6..."
                    error={(certErrors as { thumbprint?: { message?: string } }).thumbprint?.message}
                    {...certRegister('thumbprint')}
                  />
                )}

                <div className="rounded-xl bg-amber-50 border border-amber-100 p-3">
                  <p className="text-[11.5px] text-amber-800 leading-relaxed">
                    {certMode === 'upload' ? (
                      <>
                        El archivo PFX se cifra con <strong>AES-256-GCM</strong> antes de guardarse.
                        La contraseña y los bytes originales nunca se almacenan en texto plano.
                      </>
                    ) : (
                      <>
                        El certificado debe estar instalado en el almacén personal del servidor
                        (<code className="font-mono">CurrentUser\My</code> o <code className="font-mono">LocalMachine\My</code>)
                        con clave privada.
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  {certMutation.isSuccess && (
                    <span className="flex items-center gap-1.5 text-[13px] text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" />
                      Certificado configurado correctamente
                    </span>
                  )}
                  {certMutation.isError && (
                    <span className="text-[13px] text-red-600">
                      {(certMutation.error as { response?: { data?: { detail?: string } } })?.response?.data?.detail
                        ?? 'Error al configurar el certificado'}
                    </span>
                  )}
                  <Button type="submit" loading={certMutation.isPending} className="ml-auto">
                    {certStatus?.isConfigured ? 'Actualizar' : 'Configurar'}
                  </Button>
                </div>
              </form>
            </div>
          </div>

          {/* GDPR Art. 20 — Data portability */}
          <GdprExportCard />
        </div>
      )}

      {/* ── Tab: Equipo ───────────────────────────────────────────────────────── */}
      {activeTab === 'equipo' && <TeamTab />}

      {/* ── Tab: Plan ─────────────────────────────────────────────────────────── */}
      {activeTab === 'plan' && <PlanTab issuer={issuer ?? null} />}
    </div>
  )
}

// ── Plan Tab ──────────────────────────────────────────────────────────────────

const PLAN_META: Record<SubscriptionPlan, { label: string; color: string; ring: string; description: string }> = {
  Free:       { label: 'Free',       color: 'bg-gray-100 text-gray-600',        ring: 'ring-gray-200',   description: 'Generación de documentos sin cuenta. Borradores temporales.' },
  Starter:    { label: 'Starter',    color: 'bg-blue-100 text-blue-700',         ring: 'ring-blue-200',   description: 'Espacio de trabajo persistente con clientes, productos y series.' },
  Growth:     { label: 'Growth',     color: 'bg-violet-100 text-violet-700',     ring: 'ring-violet-200', description: 'Todo Starter más analytics, equipo y cadena de hash local.' },
  Compliance: { label: 'Compliance', color: 'bg-emerald-100 text-emerald-700',   ring: 'ring-emerald-200',description: 'Cumplimiento VeriFactu completo: AEAT, QR y registros fiscales.' },
}

const COMPLIANCE_META: Record<ComplianceMode, { label: string; color: string; description: string }> = {
  None:       { label: 'Sin cadena de hash',    color: 'bg-gray-100 text-gray-600',      description: 'Emisión simple. Sin registro inmutable ni envío a AEAT.' },
  LocalChain: { label: 'Cadena local',          color: 'bg-violet-100 text-violet-700',  description: 'Registro con hash SHA-256 encadenado. Sin envío a AEAT.' },
  VeriFactu:  { label: 'VeriFactu completo',    color: 'bg-emerald-100 text-emerald-700',description: 'Hash encadenado + envío automático a AEAT (RD 1007/2023).' },
}

interface Feature { label: string; plans: SubscriptionPlan[] }

const FEATURES: Feature[] = [
  { label: 'Guardar borradores',              plans: ['Free', 'Starter', 'Growth', 'Compliance'] },
  { label: 'Emitir facturas oficiales',       plans: ['Starter', 'Growth', 'Compliance'] },
  { label: 'Clientes y productos',            plans: ['Starter', 'Growth', 'Compliance'] },
  { label: 'Equipo (múltiples usuarios)',     plans: ['Growth', 'Compliance'] },
  { label: 'Analytics y reporting',          plans: ['Growth', 'Compliance'] },
  { label: 'Cadena de hash local',            plans: ['Growth', 'Compliance'] },
  { label: 'Envío a AEAT (VeriFactu)',        plans: ['Compliance'] },
  { label: 'Código QR VeriFactu',             plans: ['Compliance'] },
]

const PLAN_ORDER: SubscriptionPlan[] = ['Free', 'Starter', 'Growth', 'Compliance']

function PlanTab({ issuer }: { issuer: IssuerResponse | null }) {
  if (!issuer) {
    return <div className="animate-pulse h-64 bg-surface-container rounded-2xl" />
  }

  const plan       = issuer.plan       ?? 'Free'
  const compliance = issuer.complianceMode ?? 'None'
  const planMeta   = PLAN_META[plan]
  const compMeta   = COMPLIANCE_META[compliance]

  return (
    <div className="space-y-6 max-w-2xl">

      {/* Current plan card */}
      <div className={`rounded-2xl border-2 ${planMeta.ring} bg-surface-container-lowest p-6 ring-2`}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant mb-1.5">Plan actual</p>
            <div className="flex items-center gap-2 mb-2">
              <span className={`inline-flex items-center px-3 py-1 rounded-full text-[13px] font-bold ${planMeta.color}`}>
                {planMeta.label}
              </span>
            </div>
            <p className="text-[13px] text-on-surface-variant">{planMeta.description}</p>
          </div>
          <CreditCard className="h-8 w-8 text-outline-variant shrink-0" />
        </div>

        {/* Compliance mode + plan date */}
        <div className="mt-4 pt-4 border-t border-outline-variant/10 space-y-2">
          <div className="flex items-center gap-3">
            <span className="text-[12px] text-on-surface-variant">Modo de compliance:</span>
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[12px] font-medium ${compMeta.color}`}>
              {compMeta.label}
            </span>
            <span className="text-[11px] text-on-surface-variant hidden sm:inline">{compMeta.description}</span>
          </div>
          {issuer.planChangedAt && (
            <p className="text-[11px] text-on-surface-variant">
              Plan activo desde{' '}
              <span className="font-medium text-on-surface">
                {new Date(issuer.planChangedAt).toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' })}
              </span>
            </p>
          )}
        </div>
      </div>

      {/* Feature matrix */}
      <div className="rounded-2xl border border-outline-variant/10 bg-surface-container-lowest overflow-hidden">
        <div className="px-6 py-4 border-b border-outline-variant/10">
          <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">Comparativa de planes</p>
        </div>
        <table className="w-full">
          <thead>
            <tr className="border-b border-outline-variant/10">
              <th className="text-left px-6 py-3 text-[11px] font-semibold text-on-surface-variant uppercase tracking-wide w-1/2">Función</th>
              {PLAN_ORDER.map((p) => (
                <th key={p} className={`text-center px-3 py-3 text-[11px] font-semibold uppercase tracking-wide ${p === plan ? 'text-primary' : 'text-on-surface-variant'}`}>
                  {p}
                  {p === plan && <span className="block text-[9px] normal-case tracking-normal font-normal opacity-70">actual</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/5">
            {FEATURES.map((feat) => (
              <tr key={feat.label} className="hover:bg-surface-container/40 transition-colors">
                <td className="px-6 py-3 text-[13px] text-on-surface">{feat.label}</td>
                {PLAN_ORDER.map((p) => {
                  const included = feat.plans.includes(p)
                  const isCurrent = p === plan
                  return (
                    <td key={p} className={`text-center px-3 py-3 ${isCurrent ? 'bg-primary/[0.04]' : ''}`}>
                      {included
                        ? <Check className={`h-4 w-4 mx-auto ${isCurrent ? 'text-primary' : 'text-emerald-500'}`} />
                        : <X className="h-4 w-4 mx-auto text-outline-variant/40" />
                      }
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Upgrade CTA */}
      {plan !== 'Compliance' && (
        <div className="rounded-2xl border border-outline-variant/10 bg-surface-container-lowest p-6 flex items-start gap-4">
          <Mail className="h-5 w-5 text-primary shrink-0 mt-0.5" />
          <div>
            <p className="text-[13px] font-semibold text-on-surface mb-1">¿Quieres cambiar de plan?</p>
            <p className="text-[13px] text-on-surface-variant">
              Los cambios de plan son gestionados por el equipo de Facturas.
              Escríbenos a{' '}
              <a href="mailto:soporte@facturas.app" className="text-primary underline underline-offset-2">
                soporte@facturas.app
              </a>
              {' '}y te ayudamos en menos de 24 horas.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

// ── GDPR Art. 20 — Data portability card ─────────────────────────────────────

function GdprExportCard() {
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState<string | null>(null)
  const [done,    setDone]    = useState(false)

  const handleExport = async () => {
    setLoading(true)
    setError(null)
    setDone(false)
    try {
      const { data, headers } = await apiClient.get('/account/data-export', {
        responseType: 'blob',
      })
      // Derive filename from Content-Disposition header or fall back to a sensible default
      const cd       = headers['content-disposition'] as string | undefined
      const match    = cd?.match(/filename="?([^"]+)"?/)
      const filename = match?.[1] ?? `datos-facturas-${new Date().toISOString().slice(0, 10)}.json`

      const url  = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href     = url
      link.download = filename
      link.click()
      URL.revokeObjectURL(url)
      setDone(true)
    } catch (err: any) {
      const status = err?.response?.status
      if (status === 429) {
        setError('Límite alcanzado. Puedes exportar tus datos un máximo de 3 veces por hora.')
      } else {
        setError('No se pudo generar la exportación. Inténtalo de nuevo.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/10 overflow-hidden">
      <div className="px-6 py-4 border-b border-outline-variant/10 flex items-center gap-2">
        <DatabaseZap className="h-4 w-4 text-on-surface-variant" />
        <h2 className="text-[13px] font-semibold text-on-surface">Portabilidad de datos</h2>
        <span className="ml-auto text-[11px] font-medium text-on-surface-variant/60 bg-surface-container px-2 py-0.5 rounded-full">
          RGPD Art. 20
        </span>
      </div>

      <div className="p-6 space-y-4">
        <p className="text-[13px] text-on-surface-variant leading-relaxed">
          Descarga una copia completa de todos tus datos: empresa, usuarios, clientes, productos,
          facturas, presupuestos y el libro mayor VeriFactu. El archivo se descarga en formato{' '}
          <span className="font-medium text-on-surface">JSON legible por máquina</span>, compatible
          con cualquier sistema de contabilidad o migración.
        </p>

        <ul className="grid grid-cols-2 gap-x-6 gap-y-1 text-[12px] text-on-surface-variant">
          {[
            'Datos de la empresa', 'Clientes y contactos',
            'Facturas y líneas',   'Presupuestos',
            'Catálogo de productos', 'Libro mayor VeriFactu',
            'Usuarios del equipo',   'Metadatos de exportación',
          ].map((item) => (
            <li key={item} className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
              {item}
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleExport}
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary text-white text-[13px] font-semibold hover:brightness-110 transition-all disabled:opacity-60"
          >
            {loading ? (
              <>
                <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                </svg>
                Generando...
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                Exportar mis datos
              </>
            )}
          </button>

          {done && !error && (
            <span className="flex items-center gap-1.5 text-[12px] text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Archivo descargado
            </span>
          )}
          {error && (
            <span className="text-[12px] text-red-600">{error}</span>
          )}
        </div>

        <p className="text-[11px] text-on-surface-variant/50">
          Máximo 3 exportaciones por hora · No incluye contraseñas ni tokens de seguridad
        </p>
      </div>
    </div>
  )
}
