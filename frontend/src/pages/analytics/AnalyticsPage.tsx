import { useState } from 'react'
import { motion } from 'framer-motion'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, AreaChart, Area,
} from 'recharts'
import {
  TrendingUp, TrendingDown, Minus, Receipt, Users, FileText,
  AlertCircle, CheckCircle, Clock, ChevronDown, ChevronLeft, ChevronRight,
} from 'lucide-react'
import { clsx } from 'clsx'
import { formatEuro } from '../../utils/formatters'
import {
  useRevenueAnalytics,
  useTaxEstimation,
  useInvoiceStatusAnalytics,
  useCustomerAnalytics,
} from '../../hooks/useAnalytics'
import { isPlanForbiddenError } from '../../utils/planGate'
import PlanUpgradeBanner from '../../components/ui/PlanUpgradeBanner'
import type { VatBreakdownDto } from '../../api/analytics'

// ── Constants ─────────────────────────────────────────────────────────────────

const CURRENT_YEAR = new Date().getFullYear()
const CURRENT_Q    = Math.ceil((new Date().getMonth() + 1) / 3)

const TABS = [
  { id: 'revenue',   label: 'Ingresos',  icon: TrendingUp },
  { id: 'tax',       label: 'Fiscal',    icon: Receipt },
  { id: 'invoices',  label: 'Facturas',  icon: FileText },
  { id: 'customers', label: 'Clientes',  icon: Users },
] as const
type TabId = (typeof TABS)[number]['id']

const STATUS_COLORS: Record<string, string> = {
  Accepted:  '#22c55e',
  Issued:    '#3b82f6',
  Submitted: '#a855f7',
  Rejected:  '#ef4444',
  Cancelled: '#9ca3af',
  Voided:    '#dc2626',
  Rectified: '#94a3b8',
  Draft:     '#d1d5db',
  Proforma:  '#f59e0b',
}

const STATUS_LABELS: Record<string, string> = {
  Accepted:  'Confirmadas',
  Issued:    'Emitidas',
  Submitted: 'Enviadas',
  Rejected:  'Rechazadas',
  Cancelled: 'Anuladas',
  Voided:    'Descartadas',
  Rectified: 'Rectificadas',
  Draft:     'Borradores',
  Proforma:  'Proformas',
}

const VAT_COLORS: Record<number, string> = {
  21: '#004ac6',
  10: '#7c3aed',
  4:  '#059669',
}

const CHART_PRIMARY = '#004ac6'
const CHART_MUTED   = '#e2e8f0'

const container = { hidden: {}, show: { transition: { staggerChildren: 0.07 } } }
const item       = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.28 } } }

// ── Shared helpers ────────────────────────────────────────────────────────────

function periodLabel(p: string): string {
  if (p.includes('-Q')) {
    const [y, q] = p.split('-Q')
    return `T${q} ${y}`
  }
  if (p.match(/^\d{4}-\d{2}$/)) {
    const [, m] = p.split('-')
    return ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'][parseInt(m) - 1]
  }
  return p
}

function EuroTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-white/95 backdrop-blur-sm rounded-2xl border border-outline-variant/15 shadow-xl px-4 py-3 text-sm">
      <p className="font-semibold text-on-surface mb-1">{label}</p>
      {payload.map((entry: any) => (
        <p key={entry.name} style={{ color: entry.color }} className="font-medium">
          {formatEuro(entry.value)}
        </p>
      ))}
    </div>
  )
}

// ── Skeleton loader ───────────────────────────────────────────────────────────

function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('animate-pulse bg-surface-container rounded-xl', className)} />
}

// ── Shared UI primitives ──────────────────────────────────────────────────────

function KpiCard({
  label, value, sub, accent = false,
}: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className={clsx(
      'rounded-2xl p-5 border flex flex-col gap-1',
      accent
        ? 'bg-primary text-white border-transparent'
        : 'bg-surface-container-lowest border-outline-variant/10',
    )}>
      <p className={clsx('text-[10px] font-bold uppercase tracking-widest', accent ? 'text-white/70' : 'text-on-surface-variant')}>
        {label}
      </p>
      <p className={clsx('text-2xl font-semibold tracking-tight', accent ? 'text-white' : 'text-on-surface')}>
        {value}
      </p>
      {sub && <p className={clsx('text-[11px]', accent ? 'text-white/60' : 'text-on-surface-variant')}>{sub}</p>}
    </div>
  )
}

function SectionCard({ title, children, className }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={clsx('bg-surface-container-lowest rounded-[28px] border border-outline-variant/10 p-6', className)}>
      {title && (
        <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant mb-5">{title}</p>
      )}
      {children}
    </div>
  )
}

// ── Revenue Tab ───────────────────────────────────────────────────────────────

function RevenueTab({ year, granularity }: { year: number; granularity: 'monthly' | 'quarterly' }) {
  const { data, isLoading, error } = useRevenueAnalytics(year, granularity)

  if (isPlanForbiddenError(error)) return (
    <PlanUpgradeBanner message="El análisis de ingresos requiere el plan Growth o superior." />
  )

  const chartData = (data?.periods ?? []).map(p => ({
    name:    periodLabel(p.period),
    revenue: p.revenue,
    iva:     p.vatCollected,
  }))

  const { current, previous, growthRate } = data?.comparison ?? {
    current:    { revenue: 0, vatCollected: 0, irpfWithheld: 0, invoiceCount: 0 },
    previous:   null,
    growthRate: 0,
  }

  const GrowthIcon = growthRate > 0 ? TrendingUp : growthRate < 0 ? TrendingDown : Minus
  const growthColor = growthRate > 0 ? 'text-emerald-600' : growthRate < 0 ? 'text-red-500' : 'text-on-surface-variant'

  if (isLoading) return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-4"><Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
      <Skeleton className="h-64" />
    </div>
  )

  return (
    <div className="space-y-5">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Ingresos netos" value={formatEuro(current.revenue)} accent />
        <KpiCard label="IVA devengado" value={formatEuro(current.vatCollected)} sub="A declarar en Modelo 303" />
        <KpiCard label="IRPF retenido" value={formatEuro(current.irpfWithheld)} sub="Clientes te retienen" />
        <KpiCard label="Facturas emitidas" value={String(current.invoiceCount)} />
      </div>

      {/* Chart */}
      <SectionCard title={`Ingresos ${year} — ${granularity === 'monthly' ? 'por mes' : 'por trimestre'}`}>
        {chartData.filter(d => d.revenue > 0).length < 2 ? (
          <div className="h-52 flex flex-col items-center justify-center gap-3 text-center">
            <AlertCircle className="h-8 w-8 text-outline-variant" />
            <p className="text-sm font-medium text-on-surface-variant">
              {chartData.length === 0
                ? 'Sin datos para este periodo.'
                : 'Necesitas al menos 2 meses con facturas para ver tendencias.'}
            </p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={chartData} barGap={4}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={40} />
              <Tooltip content={<EuroTooltip />} cursor={{ fill: '#f8fafc' }} />
              <Bar dataKey="revenue" name="Ingresos" fill={CHART_PRIMARY} radius={[6, 6, 0, 0]} />
              <Bar dataKey="iva"     name="IVA"      fill="#bfdbfe"        radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
        <div className="flex items-center gap-4 mt-2">
          <span className="flex items-center gap-1.5 text-xs text-on-surface-variant"><span className="w-3 h-3 rounded-sm bg-primary inline-block" /> Ingresos netos</span>
          <span className="flex items-center gap-1.5 text-xs text-on-surface-variant"><span className="w-3 h-3 rounded-sm bg-blue-200 inline-block" /> IVA devengado</span>
        </div>
      </SectionCard>

      {/* Year comparison */}
      {previous && (
        <SectionCard title={`${year} vs ${year - 1}`}>
          <div className="flex items-center gap-6">
            <div>
              <p className="text-[11px] text-on-surface-variant mb-0.5">Crecimiento anual</p>
              <div className={clsx('flex items-center gap-1.5 text-2xl font-bold', growthColor)}>
                <GrowthIcon className="h-5 w-5" />
                {growthRate > 0 ? '+' : ''}{growthRate}%
              </div>
            </div>
            <div className="h-10 w-px bg-outline-variant/20" />
            <div className="grid grid-cols-2 gap-6 flex-1">
              <div>
                <p className="text-[11px] text-on-surface-variant mb-0.5">{year}</p>
                <p className="text-lg font-semibold text-on-surface">{formatEuro(current.revenue)}</p>
                <p className="text-[11px] text-on-surface-variant">{current.invoiceCount} facturas</p>
              </div>
              <div>
                <p className="text-[11px] text-on-surface-variant mb-0.5">{year - 1}</p>
                <p className="text-lg font-semibold text-on-surface">{formatEuro(previous.revenue)}</p>
                <p className="text-[11px] text-on-surface-variant">{previous.invoiceCount} facturas</p>
              </div>
            </div>
          </div>
        </SectionCard>
      )}
    </div>
  )
}

// ── Tax Tab ───────────────────────────────────────────────────────────────────

function TaxTab({ year, quarter }: { year: number; quarter: number }) {
  const { data, isLoading, error } = useTaxEstimation(year, quarter)

  if (isPlanForbiddenError(error)) return (
    <PlanUpgradeBanner message="El análisis fiscal requiere el plan Growth o superior." />
  )

  if (isLoading) return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <Skeleton className="h-72" /><Skeleton className="h-72" />
    </div>
  )

  const m303 = data?.modelo303
  const m130 = data?.modelo130

  const vatChartData = (m303?.vatDevengado ?? []).map((v: VatBreakdownDto) => ({
    name:   `IVA ${v.rate}%`,
    base:   v.base,
    amount: v.amount,
    rate:   v.rate,
  }))

  return (
    <div className="space-y-5">
      {/* Disclaimer */}
      <div className="flex items-start gap-3 bg-amber-50 border border-amber-200/60 rounded-2xl px-4 py-3">
        <AlertCircle className="h-4 w-4 text-amber-500 flex-shrink-0 mt-0.5" />
        <p className="text-[12px] text-amber-700 leading-relaxed">
          Estas estimaciones se basan exclusivamente en las facturas emitidas en el sistema.
          No incluyen gastos deducibles ni ajustes manuales. Consulta con tu gestor antes de presentar.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Modelo 303 */}
        <SectionCard className="space-y-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Modelo 303</p>
              <p className="text-base font-semibold text-on-surface mt-0.5">Declaración trimestral IVA</p>
            </div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-primary bg-primary/8 px-2.5 py-1 rounded-full">
              T{m303?.quarter ?? quarter} · {m303?.year ?? year}
            </span>
          </div>

          {/* IVA por tipo */}
          <div className="space-y-2">
            {vatChartData.length === 0 ? (
              <p className="text-sm text-on-surface-variant text-center py-4">Sin facturas con IVA en este trimestre.</p>
            ) : vatChartData.map((v) => (
              <div key={v.rate} className="flex items-center gap-3">
                <div
                  className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                  style={{ background: VAT_COLORS[v.rate] ?? '#94a3b8' }}
                />
                <div className="flex-1">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-[12px] font-medium text-on-surface">{v.name}</span>
                    <span className="text-[12px] font-semibold text-on-surface">{formatEuro(v.amount)}</span>
                  </div>
                  <div className="h-1.5 bg-surface-container rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        background: VAT_COLORS[v.rate] ?? '#94a3b8',
                        width: `${m303?.totalVatDevengado ? (v.amount / m303.totalVatDevengado) * 100 : 0}%`,
                      }}
                    />
                  </div>
                  <p className="text-[10px] text-on-surface-variant mt-0.5">Base: {formatEuro(v.base)}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-outline-variant/10 pt-4 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-on-surface-variant">IVA devengado (ventas)</span>
              <span className="font-semibold">{formatEuro(m303?.totalVatDevengado ?? 0)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-on-surface-variant">IVA deducible (gastos)</span>
              <span className="font-medium text-on-surface-variant">0,00 €
                <span className="ml-1 text-[10px] bg-surface-container px-1.5 py-0.5 rounded-md">próximamente</span>
              </span>
            </div>
            <div className="flex justify-between items-center bg-primary/5 rounded-xl px-3 py-2.5 mt-1">
              <span className="text-sm font-bold text-primary">Resultado estimado</span>
              <span className="text-lg font-bold text-primary">{formatEuro(m303?.resultado ?? 0)}</span>
            </div>
            <p className="text-[11px] text-on-surface-variant text-right">
              {(m303?.resultado ?? 0) >= 0 ? '▲ A ingresar en AEAT' : '▼ A devolver/compensar'}
            </p>
          </div>
        </SectionCard>

        {/* Modelo 130 */}
        <SectionCard className="space-y-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Modelo 130</p>
              <p className="text-base font-semibold text-on-surface mt-0.5">Pago fraccionado IRPF</p>
            </div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-violet-700 bg-violet-50 px-2.5 py-1 rounded-full">
              Estimación directa
            </span>
          </div>

          <div className="space-y-3">
            <Row label="Ingresos del trimestre"  value={formatEuro(m130?.ingresosTrimestre ?? 0)} />
            <Row label="Ingresos acumulados (YTD)" value={formatEuro(m130?.ingresosYtd ?? 0)} />
            <Row
              label="Gastos deducibles (YTD)"
              value={<span className="font-medium text-on-surface-variant">0,00 € <span className="text-[10px] bg-surface-container px-1.5 py-0.5 rounded-md">próximamente</span></span>}
            />
            <div className="border-t border-outline-variant/10 pt-2" />
            <Row label="Rendimiento neto YTD"    value={formatEuro(m130?.rendimientoNetoYtd ?? 0)} bold />
            <Row label="20% s/rendimiento neto"  value={formatEuro((m130?.rendimientoNetoYtd ?? 0) * 0.20)} />
            <Row label="Retenciones soportadas (YTD)" value={`− ${formatEuro(m130?.retencionesYtd ?? 0)}`} sub="IRPF que clientes te retienen" />
          </div>

          <div className="bg-gradient-to-r from-violet-600 to-violet-500 rounded-2xl px-4 py-4 text-white">
            <p className="text-[10px] font-bold uppercase tracking-widest text-white/70 mb-1">Cuota estimada a ingresar</p>
            <p className="text-3xl font-bold">{formatEuro(m130?.cuotaEstimada ?? 0)}</p>
            <p className="text-[11px] text-white/70 mt-1.5 flex items-center gap-1">
              <Clock className="h-3 w-3" /> Fecha límite: {m130?.dueDate ?? '—'}
            </p>
          </div>

          {(data?.irpfWithheldThisQuarter ?? 0) > 0 && (
            <div className="flex items-start gap-2 bg-emerald-50 border border-emerald-200/60 rounded-xl px-3.5 py-2.5">
              <CheckCircle className="h-4 w-4 text-emerald-600 flex-shrink-0 mt-0.5" />
              <p className="text-[12px] text-emerald-700">
                Tus clientes ya han retenido <strong>{formatEuro(data!.irpfWithheldThisQuarter)}</strong> de IRPF
                este trimestre, reduciendo tu pago final.
              </p>
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  )
}

function Row({
  label, value, sub, bold,
}: { label: string; value: React.ReactNode; sub?: string; bold?: boolean }) {
  return (
    <div className="flex justify-between items-start gap-2">
      <div>
        <span className={clsx('text-[12.5px]', bold ? 'font-semibold text-on-surface' : 'text-on-surface-variant')}>{label}</span>
        {sub && <p className="text-[10px] text-on-surface-variant">{sub}</p>}
      </div>
      <span className={clsx('text-[12.5px] text-right', bold ? 'font-bold text-on-surface' : 'font-medium text-on-surface')}>
        {value}
      </span>
    </div>
  )
}

// ── Invoices Tab ──────────────────────────────────────────────────────────────

function InvoicesTab({ year }: { year: number }) {
  const dateFrom = `${year}-01-01T00:00:00Z`
  const dateTo   = `${year}-12-31T23:59:59Z`
  const { data, isLoading, error } = useInvoiceStatusAnalytics(dateFrom, dateTo)

  if (isPlanForbiddenError(error)) return (
    <PlanUpgradeBanner message="El análisis de facturas requiere el plan Growth o superior." />
  )

  const donutData = data
    ? [
        { name: 'Confirmadas', value: data.accepted.count,  key: 'Accepted'  },
        { name: 'Emitidas',   value: data.issued.count,    key: 'Issued'    },
        { name: 'Enviadas',   value: data.submitted.count, key: 'Submitted' },
        { name: 'Rechazadas', value: data.rejected.count,  key: 'Rejected'  },
        { name: 'Anuladas',   value: data.cancelled.count, key: 'Cancelled' },
        { name: 'Borradores', value: data.draft.count,     key: 'Draft'     },
      ].filter(d => d.value > 0)
    : []

  if (isLoading) return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <Skeleton className="h-72 lg:col-span-1" /><Skeleton className="h-72 lg:col-span-2" />
    </div>
  )

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-4">
        <KpiCard label="Total facturas" value={String(data?.totalCount ?? 0)} />
        <KpiCard
          label="Tasa de retraso"
          value={`${((data?.lateRatio ?? 0) * 100).toFixed(1)}%`}
          sub=">30 días sin cerrar"
          accent={(data?.lateRatio ?? 0) > 0.15}
        />
        <KpiCard
          label="Días hasta aceptación"
          value={data?.avgDaysToAcceptance ? `${data.avgDaysToAcceptance}d` : '—'}
          sub="Promedio AEAT"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Donut */}
        <SectionCard title="Distribución de estados" className="lg:col-span-2">
          {donutData.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-sm text-on-surface-variant">Sin facturas</div>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={180}>
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    innerRadius={55}
                    outerRadius={80}
                    paddingAngle={3}
                    strokeWidth={0}
                  >
                    {donutData.map((entry) => (
                      <Cell key={entry.key} fill={STATUS_COLORS[entry.key] ?? '#94a3b8'} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => [`${v} facturas`, '']} />
                </PieChart>
              </ResponsiveContainer>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 mt-1">
                {donutData.map((d) => (
                  <div key={d.key} className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: STATUS_COLORS[d.key] }} />
                    <span className="text-[11px] text-on-surface-variant truncate">{d.name} ({d.value})</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </SectionCard>

        {/* Status table */}
        <SectionCard title="Desglose por estado" className="lg:col-span-3">
          <div className="space-y-0">
            {([
              ['Accepted', data?.accepted],
              ['Issued',   data?.issued],
              ['Submitted',data?.submitted],
              ['Rejected', data?.rejected],
              ['Cancelled',data?.cancelled],
              ['Draft',    data?.draft],
            ] as const).map(([key, stat]) => stat && (
              <div key={key} className="flex items-center gap-3 py-2.5 border-b border-outline-variant/8 last:border-0">
                <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: STATUS_COLORS[key] }} />
                <span className="text-[13px] text-on-surface flex-1">{STATUS_LABELS[key]}</span>
                <span className="text-[12px] text-on-surface-variant w-12 text-right tabular-nums">{stat.count}</span>
                <span className="text-[13px] font-semibold text-on-surface w-28 text-right tabular-nums">
                  {formatEuro(stat.amount)}
                </span>
              </div>
            ))}
          </div>
          <div className="flex justify-between items-center pt-3 mt-1 border-t border-outline-variant/10">
            <span className="text-[12px] font-bold text-on-surface-variant uppercase tracking-wider">Total</span>
            <span className="text-[14px] font-bold text-on-surface tabular-nums">{formatEuro(data?.totalAmount ?? 0)}</span>
          </div>
        </SectionCard>
      </div>
    </div>
  )
}

// ── Customers Tab ─────────────────────────────────────────────────────────────

function CustomersTab({ year }: { year: number }) {
  const dateFrom = `${year}-01-01T00:00:00Z`
  const dateTo   = `${year}-12-31T23:59:59Z`
  const { data, isLoading, error } = useCustomerAnalytics(dateFrom, dateTo, 10)

  if (isPlanForbiddenError(error)) return (
    <PlanUpgradeBanner message="El análisis de clientes requiere el plan Growth o superior." />
  )

  const chartData = (data?.topCustomers ?? []).map(c => ({
    name:    c.customerName.length > 18 ? c.customerName.slice(0, 16) + '…' : c.customerName,
    revenue: c.revenue,
    pct:     c.percentage,
  })).reverse()

  if (isLoading) return <Skeleton className="h-80" />

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-4">
        <KpiCard label="Clientes activos"  value={String(data?.totalCustomers ?? 0)} />
        <KpiCard label="Nuevos clientes"   value={String(data?.newCustomers ?? 0)} sub="Primera factura en el año" />
        <KpiCard label="Clientes recurrentes" value={String(data?.returningCustomers ?? 0)} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Horizontal bar chart */}
        <SectionCard title="Top 10 por ingresos" className="lg:col-span-3">
          {chartData.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-sm text-on-surface-variant">Sin datos</div>
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(chartData.length * 36, 150)}>
              <BarChart data={chartData} layout="vertical" barSize={16}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                <XAxis type="number" tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} width={100} />
                <Tooltip content={<EuroTooltip />} cursor={{ fill: '#f8fafc' }} />
                <Bar dataKey="revenue" name="Ingresos" fill={CHART_PRIMARY} radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </SectionCard>

        {/* Concentration table */}
        <SectionCard title="Concentración de ingresos" className="lg:col-span-2">
          <div className="space-y-0">
            {(data?.topCustomers ?? []).slice(0, 8).map((c, i) => (
              <div key={c.customerId} className="flex items-center gap-3 py-2.5 border-b border-outline-variant/8 last:border-0">
                <span className="text-[11px] font-bold text-on-surface-variant w-4 text-right flex-shrink-0">{i + 1}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-[12.5px] font-medium text-on-surface truncate">{c.customerName}</p>
                  <p className="text-[10px] text-on-surface-variant">{c.invoiceCount} facturas</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-[12.5px] font-semibold text-on-surface tabular-nums">{formatEuro(c.revenue)}</p>
                  <p className="text-[10px] text-on-surface-variant tabular-nums">{c.percentage}%</p>
                </div>
                {c.isNew && (
                  <span className="text-[9px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full flex-shrink-0">NUEVO</span>
                )}
              </div>
            ))}
          </div>
        </SectionCard>
      </div>

      {/* Revenue concentration area chart */}
      {(data?.topCustomers?.length ?? 0) > 1 && (
        <SectionCard title="Distribución acumulada de ingresos">
          {(() => {
            let acc = 0
            const areaData = (data?.topCustomers ?? []).map((c, i) => {
              acc += c.percentage
              return { name: `Top ${i + 1}`, pct: Math.round(acc * 10) / 10 }
            })
            return (
              <ResponsiveContainer width="100%" height={120}>
                <AreaChart data={areaData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v) => `${v}%`} tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={35} domain={[0, 100]} />
                  <Tooltip formatter={(v: number) => [`${v}%`, 'Ingresos acumulados']} />
                  <Area type="monotone" dataKey="pct" fill="#dbeafe" stroke={CHART_PRIMARY} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )
          })()}
          <p className="text-[11px] text-on-surface-variant mt-2">
            Porcentaje del total de ingresos acumulado por los N primeros clientes.
          </p>
        </SectionCard>
      )}
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function AnalyticsPage() {
  const [activeTab,      setActiveTab]      = useState<TabId>('revenue')
  const [mobileSection, setMobileSection] = useState<TabId | null>(null)
  const [year,           setYear]          = useState(CURRENT_YEAR)
  const [granularity,    setGranularity]   = useState<'monthly' | 'quarterly'>('monthly')
  const [quarter,        setQuarter]       = useState(CURRENT_Q)

  const years = Array.from({ length: 5 }, (_, i) => CURRENT_YEAR - i)

  return (
    <motion.div variants={container} initial="hidden" animate="show" className="space-y-6">
      {/* Header */}
      <motion.div variants={item} className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[2.25rem] font-semibold tracking-[-0.04em] leading-none text-on-surface">
            Analíticas
          </h1>
          <p className="text-[13px] sm:text-[14px] text-on-surface-variant mt-1.5">
            Ingresos, estimación fiscal y métricas de negocio
          </p>
        </div>

        {/* Controls — desktop only; shown inside each mobile section */}
        <div className="hidden md:flex items-center gap-2 flex-wrap">
          {/* Year selector */}
          <div className="relative">
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="appearance-none pl-3 pr-8 py-2 text-sm font-medium bg-surface-container-lowest border border-outline-variant/30 rounded-xl text-on-surface focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none cursor-pointer"
            >
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-on-surface-variant pointer-events-none" />
          </div>

          {/* Granularity toggle (Revenue tab only) */}
          {activeTab === 'revenue' && (
            <div className="flex bg-surface-container rounded-xl p-0.5 border border-outline-variant/20">
              {(['monthly', 'quarterly'] as const).map((g) => (
                <button
                  key={g}
                  onClick={() => setGranularity(g)}
                  className={clsx(
                    'px-3 py-1.5 rounded-[10px] text-[12px] font-semibold transition-all',
                    granularity === g
                      ? 'bg-surface-container-lowest text-on-surface shadow-sm'
                      : 'text-on-surface-variant hover:text-on-surface',
                  )}
                >
                  {g === 'monthly' ? 'Mensual' : 'Trimestral'}
                </button>
              ))}
            </div>
          )}

          {/* Quarter selector (Tax tab only) */}
          {activeTab === 'tax' && (
            <div className="flex bg-surface-container rounded-xl p-0.5 border border-outline-variant/20">
              {[1, 2, 3, 4].map((q) => (
                <button
                  key={q}
                  onClick={() => setQuarter(q)}
                  className={clsx(
                    'px-3 py-1.5 rounded-[10px] text-[12px] font-semibold transition-all',
                    quarter === q
                      ? 'bg-surface-container-lowest text-primary shadow-sm'
                      : 'text-on-surface-variant hover:text-on-surface',
                  )}
                >
                  T{q}
                </button>
              ))}
            </div>
          )}
        </div>
      </motion.div>

      {/* Mobile: section list or section header */}
      <motion.div variants={item} className="md:hidden">
        {mobileSection === null ? (
          <div className="space-y-2">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => { setMobileSection(id); setActiveTab(id) }}
                className="w-full flex items-center gap-4 px-5 py-4 bg-surface-container-lowest rounded-2xl border border-outline-variant/10 active:bg-surface-container transition-colors"
              >
                <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <Icon className="h-5 w-5 text-primary" />
                </div>
                <span className="flex-1 text-left text-[15px] font-medium text-on-surface">{label}</span>
                <ChevronRight className="h-5 w-5 text-on-surface-variant/40 flex-shrink-0" />
              </button>
            ))}
          </div>
        ) : (
          <div>
            <button
              type="button"
              onClick={() => setMobileSection(null)}
              className="flex items-center gap-1.5 mb-4 text-primary text-[14px] font-medium"
            >
              <ChevronLeft className="h-4 w-4" />
              Analíticas
            </button>
            <div className="flex items-center justify-between gap-3 mb-5">
              <h2 className="text-[22px] font-semibold text-on-surface">
                {TABS.find((t) => t.id === mobileSection)?.label}
              </h2>
              <div className="flex items-center gap-2 flex-wrap justify-end">
                {/* Year selector */}
                <div className="relative">
                  <select
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    className="appearance-none pl-3 pr-8 py-2 text-sm font-medium bg-surface-container-lowest border border-outline-variant/30 rounded-xl text-on-surface focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none cursor-pointer"
                  >
                    {years.map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                  <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-on-surface-variant pointer-events-none" />
                </div>
                {/* Granularity (Ingresos only) */}
                {mobileSection === 'revenue' && (
                  <div className="flex bg-surface-container rounded-xl p-0.5 border border-outline-variant/20">
                    {(['monthly', 'quarterly'] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGranularity(g)}
                        className={clsx(
                          'px-2.5 py-1.5 rounded-[10px] text-[11px] font-semibold transition-all',
                          granularity === g
                            ? 'bg-surface-container-lowest text-on-surface shadow-sm'
                            : 'text-on-surface-variant',
                        )}
                      >
                        {g === 'monthly' ? 'Mensual' : 'Trim.'}
                      </button>
                    ))}
                  </div>
                )}
                {/* Quarter (Fiscal only) */}
                {mobileSection === 'tax' && (
                  <div className="flex bg-surface-container rounded-xl p-0.5 border border-outline-variant/20">
                    {[1, 2, 3, 4].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setQuarter(q)}
                        className={clsx(
                          'px-2.5 py-1.5 rounded-[10px] text-[11px] font-semibold transition-all',
                          quarter === q
                            ? 'bg-surface-container-lowest text-primary shadow-sm'
                            : 'text-on-surface-variant',
                        )}
                      >
                        T{q}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </motion.div>

      {/* Desktop: tab bar */}
      <motion.div variants={item} className="hidden md:block">
        <div className="flex gap-1 bg-surface-container rounded-2xl p-1 border border-outline-variant/10">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={clsx(
                'flex-1 flex items-center gap-2 px-4 py-2.5 rounded-xl text-[13px] font-semibold transition-all',
                activeTab === id
                  ? 'bg-surface-container-lowest text-primary shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface',
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      </motion.div>

      {/* Tab content */}
      <motion.div variants={item} className={mobileSection === null ? 'hidden md:block' : ''}>
        {activeTab === 'revenue'   && <RevenueTab   year={year} granularity={granularity} />}
        {activeTab === 'tax'       && <TaxTab        year={year} quarter={quarter} />}
        {activeTab === 'invoices'  && <InvoicesTab   year={year} />}
        {activeTab === 'customers' && <CustomersTab  year={year} />}
      </motion.div>
    </motion.div>
  )
}
