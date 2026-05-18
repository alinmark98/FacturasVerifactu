import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, useInView } from 'framer-motion'
import { Icon } from '../../components/ui/Icon'

// ── Mock data for the demo section ───────────────────────────────────────────

const MOCK_STATS = [
  { label: 'Facturado este mes', value: '€12.840', icon: 'trending_up' },
  { label: 'Facturas emitidas',  value: '23',      icon: 'description'  },
  { label: 'Pendientes de envío',value: '4',       icon: 'schedule'     },
  { label: 'Confirmadas',         value: '19',      icon: 'verified'     },
]

const MOCK_INVOICES = [
  { num: 'FACT-001', customer: 'Acme Corp S.L.',     date: '15/11/2024', status: 'Accepted', amount: '€2.420,00' },
  { num: 'FACT-002', customer: 'Digital Studio SL',  date: '12/11/2024', status: 'Issued',   amount: '€850,00'   },
  { num: 'FACT-003', customer: 'TechStart S.L.',     date: '08/11/2024', status: 'Submitted',amount: '€3.180,00' },
  { num: 'FACT-004', customer: 'Consulting Group',   date: '01/11/2024', status: 'Draft',    amount: '€1.560,00' },
]

const STATUS_CFG: Record<string, { label: string; bg: string; text: string }> = {
  Accepted:  { label: 'Confirmada', bg: 'bg-emerald-50', text: 'text-emerald-700' },
  Issued:    { label: 'Emitida',   bg: 'bg-blue-50',    text: 'text-blue-700'    },
  Submitted: { label: 'Enviada',   bg: 'bg-violet-50',  text: 'text-violet-700'  },
  Draft:     { label: 'Borrador',  bg: 'bg-gray-100',   text: 'text-gray-500'    },
}

const PLANS = [
  {
    name: 'Libre',
    price: '€0',
    period: 'siempre',
    description: 'Crea facturas al instante sin cuenta.',
    cta: 'Crear factura',
    href: '/factura',
    highlight: false,
    features: [
      'Factura sin registro',
      'PDF de alta calidad',
      'XML Facturae 3.2.x',
      'Firma sin guardar datos',
    ],
  },
  {
    name: 'Starter',
    price: '€9',
    period: '/mes',
    description: 'Workspace completo para autónomos.',
    cta: 'Empezar gratis',
    href: '/register',
    highlight: false,
    features: [
      'Todo lo de Libre',
      'Clientes y productos',
      'Borradores y proformas',
      'Dashboard y analytics',
      'Series de facturación',
    ],
  },
  {
    name: 'Growth',
    price: '€19',
    period: '/mes',
    description: 'Para equipos que escalan.',
    cta: 'Empezar gratis',
    href: '/register',
    highlight: true,
    features: [
      'Todo lo de Starter',
      'Presupuestos / Quotes',
      'Analytics avanzado',
      'Facturas rectificativas',
      'Exportación masiva PDF/XML',
    ],
  },
  {
    name: 'Compliance',
    price: '€39',
    period: '/mes',
    description: 'Cumplimiento VeriFactu total.',
    cta: 'Contactar',
    href: '/register',
    highlight: false,
    features: [
      'Todo lo de Growth',
      'Hash chain SHA-256',
      'QR fiscal por factura',
      'Envío automático a AEAT',
      'Registro inmutable',
      'Retención 4 años (RGPD)',
    ],
  },
]

// ── Animation helpers ─────────────────────────────────────────────────────────

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  show:   { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] } },
}
const stagger = { show: { transition: { staggerChildren: 0.08 } } }

function Section({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '-80px' })
  return (
    <motion.div
      ref={ref}
      variants={stagger}
      initial="hidden"
      animate={inView ? 'show' : 'hidden'}
      className={className}
    >
      {children}
    </motion.div>
  )
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function LandingPage() {
  const [scrolled, setScrolled] = useState(false)
  const demoRef   = useRef<HTMLElement>(null)
  const planesRef = useRef<HTMLElement>(null)
  const pasosRef  = useRef<HTMLElement>(null)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const scrollTo = (ref: React.RefObject<HTMLElement>) => () =>
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <div className="min-h-screen bg-background text-on-surface antialiased">

      {/* ── Nav ─────────────────────────────────────────────────────────── */}
      <header
        className={`fixed top-0 w-full z-50 transition-all duration-300 ${
          scrolled
            ? 'bg-surface/90 backdrop-blur-md border-b border-outline-variant/30 shadow-sm'
            : 'bg-transparent'
        }`}
      >
        <nav className="flex justify-between items-center px-6 py-4 max-w-[1280px] mx-auto">
          <div className="flex items-center gap-10">
            <span className="text-[17px] font-bold text-on-surface tracking-tight">
              facturas<span className="text-on-surface-variant font-normal">.app</span>
            </span>
            <div className="hidden md:flex gap-7 text-[14px]">
              <button onClick={scrollTo(demoRef)}   className="text-on-surface-variant hover:text-primary transition-colors font-medium">Demo</button>
              <button onClick={scrollTo(planesRef)} className="text-on-surface-variant hover:text-primary transition-colors font-medium">Planes</button>
              <button onClick={scrollTo(pasosRef)}  className="text-on-surface-variant hover:text-primary transition-colors font-medium">Cómo funciona</button>
            </div>
          </div>
          <div className="flex items-center gap-5">
            <Link
              to="/login"
              className="text-[14px] text-on-surface font-medium hover:text-primary transition-colors hidden sm:block"
            >
              Iniciar sesión
            </Link>
            <Link
              to="/factura"
              className="bg-primary-container text-on-primary-container px-5 py-2 rounded-lg text-[14px] font-bold hover:opacity-90 active:scale-95 transition-all"
            >
              Crear factura gratis
            </Link>
          </div>
        </nav>
      </header>

      <main className="pt-20">

        {/* ── Hero ────────────────────────────────────────────────────────── */}
        <section className="max-w-[1280px] mx-auto px-6 py-24 grid md:grid-cols-2 gap-16 items-center">
          <Section className="flex flex-col gap-4">
            <motion.div variants={fadeUp}>
              <span className="inline-flex items-center gap-2 bg-primary/8 text-primary text-[12px] font-bold uppercase tracking-widest px-3 py-1.5 rounded-full mb-6">
                <Icon name="verified" size={14} className="text-primary" />
                Cumplimiento VeriFactu · RD 1007/2023
              </span>
            </motion.div>
            <motion.h1
              variants={fadeUp}
              className="text-[3.25rem] leading-[1.08] font-semibold tracking-[-0.04em] text-on-surface"
            >
              Factura rápido.<br />
              <span className="text-primary">Cobra con confianza.</span>
            </motion.h1>
            <motion.p variants={fadeUp} className="text-[18px] text-on-surface-variant leading-relaxed max-w-lg mt-2">
              La plataforma de facturación más completa para autónomos y empresas españolas.
              PDF + XML Facturae, VeriFactu y cumplimiento AEAT desde el día uno.
            </motion.p>
            <motion.div variants={fadeUp} className="flex flex-wrap gap-3 mt-6">
              <Link
                to="/factura"
                className="bg-primary text-white px-8 py-3.5 rounded-lg font-bold text-[15px] hover:brightness-110 active:scale-95 transition-all shadow-lg shadow-primary/20"
              >
                Crear factura gratis
              </Link>
              <Link
                to="/presupuesto"
                className="border border-outline-variant text-on-surface px-8 py-3.5 rounded-lg font-bold text-[15px] hover:bg-surface-container transition-all active:scale-95"
              >
                Crear presupuesto
              </Link>
            </motion.div>
            <motion.div variants={fadeUp} className="flex items-center gap-3 mt-8 text-[13px] text-on-surface-variant">
              <div className="flex -space-x-2">
                {['AC', 'BM', 'LR', 'TP'].map((initials) => (
                  <div
                    key={initials}
                    className="w-8 h-8 rounded-full bg-primary-fixed border-2 border-white flex items-center justify-center text-[10px] font-bold text-primary"
                  >
                    {initials}
                  </div>
                ))}
              </div>
              <span>+2.000 negocios ya confían en nosotros</span>
            </motion.div>
          </Section>

          {/* Hero mockup */}
          <motion.div
            initial={{ opacity: 0, x: 32 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative hidden md:block"
          >
            <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 shadow-2xl overflow-hidden">
              {/* mini nav */}
              <div className="flex items-center gap-3 px-5 py-3 border-b border-outline-variant/10 bg-surface-container-low">
                <div className="flex gap-1.5">
                  {['bg-red-400','bg-amber-400','bg-green-400'].map(c => (
                    <div key={c} className={`w-2.5 h-2.5 rounded-full ${c}`} />
                  ))}
                </div>
                <div className="flex-1 bg-surface-container rounded-md h-5 mx-4" />
              </div>
              {/* KPI cards */}
              <div className="grid grid-cols-2 gap-3 p-5">
                {MOCK_STATS.slice(0, 4).map((s) => (
                  <div key={s.label} className="bg-surface-container-low rounded-xl p-4 border border-outline-variant/10">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant mb-2">{s.label}</p>
                    <p className="text-[22px] font-semibold text-on-surface">{s.value}</p>
                  </div>
                ))}
              </div>
              {/* table preview */}
              <div className="mx-5 mb-5 rounded-xl border border-outline-variant/10 overflow-hidden">
                <div className="grid grid-cols-[1fr_auto_auto] gap-4 px-4 py-2 bg-surface-container-low border-b border-outline-variant/10">
                  {['Cliente','Estado','Total'].map(h => (
                    <span key={h} className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">{h}</span>
                  ))}
                </div>
                {MOCK_INVOICES.slice(0,3).map((inv) => {
                  const cfg = STATUS_CFG[inv.status]
                  return (
                    <div key={inv.num} className="grid grid-cols-[1fr_auto_auto] gap-4 px-4 py-2.5 border-b border-outline-variant/5 last:border-0 bg-surface-container-lowest">
                      <span className="text-[12px] font-medium text-on-surface truncate">{inv.customer}</span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.text}`}>{cfg.label}</span>
                      <span className="text-[12px] font-semibold text-on-surface tabular-nums">{inv.amount}</span>
                    </div>
                  )
                })}
              </div>
            </div>
            {/* floating badge */}
            <div className="absolute -bottom-5 -left-6 bg-surface-container-lowest px-5 py-4 rounded-xl border border-outline-variant/30 shadow-xl flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center">
                <Icon name="verified" size={18} className="text-primary" />
              </div>
              <div>
                <p className="text-[10px] text-on-surface-variant font-medium">AEAT · Aceptada</p>
                <p className="text-[14px] font-bold text-on-surface">€3.180,00</p>
              </div>
            </div>
          </motion.div>
        </section>

        {/* ── Benefits ────────────────────────────────────────────────────── */}
        <section className="bg-surface-container-low py-20">
          <div className="max-w-[1280px] mx-auto px-6">
            <Section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              {[
                { icon: 'bolt',           title: 'Sin registro',        desc: 'Genera tu factura en segundos, descarga el PDF y el XML Facturae. Sin crear cuenta.' },
                { icon: 'picture_as_pdf', title: 'PDF + XML Facturae',  desc: 'Documentos conformes al estándar Facturae 3.2.x, listos para Hacienda y tu contable.' },
                { icon: 'verified_user',  title: 'VeriFactu · AEAT',    desc: 'Hash chain SHA-256, QR fiscal y envío automático a la Sede Electrónica de la AEAT.' },
                { icon: 'monitoring',     title: 'Dashboard completo',  desc: 'Controla tu facturación, analiza por período y anticipa tu IVA trimestral.' },
              ].map(({ icon, title, desc }) => (
                <motion.div
                  key={title}
                  variants={fadeUp}
                  className="bg-surface-container-lowest p-8 rounded-xl border border-outline-variant/30 hover:shadow-lg transition-shadow"
                >
                  <div className="w-11 h-11 bg-primary/8 rounded-lg flex items-center justify-center mb-5">
                    <Icon name={icon} size={22} className="text-primary" />
                  </div>
                  <h3 className="text-[17px] font-semibold text-on-surface mb-2">{title}</h3>
                  <p className="text-[14px] text-on-surface-variant leading-relaxed">{desc}</p>
                </motion.div>
              ))}
            </Section>
          </div>
        </section>

        {/* ── Live demo ───────────────────────────────────────────────────── */}
        <section ref={demoRef} className="py-24 max-w-[1280px] mx-auto px-6">
          <Section className="text-center mb-14">
            <motion.h2 variants={fadeUp} className="text-[2rem] font-semibold tracking-[-0.02em] text-on-surface mb-3">
              Así es la experiencia
            </motion.h2>
            <motion.p variants={fadeUp} className="text-[16px] text-on-surface-variant max-w-xl mx-auto">
              Un workspace diseñado para que tardes menos de 30 segundos en emitir una factura.
            </motion.p>
          </Section>

          <motion.div
            initial={{ opacity: 0, y: 32 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 shadow-2xl overflow-hidden flex h-[520px] md:h-[600px]"
          >
            {/* Sidebar mockup — only visible on md+ */}
            <aside className="hidden md:flex w-60 bg-surface-container border-r border-outline-variant/20 p-5 flex-col gap-6 flex-shrink-0">
              <span className="text-[15px] font-bold text-on-surface px-2 pt-1">
                facturas<span className="text-on-surface-variant font-normal">.app</span>
              </span>
              <nav className="flex flex-col gap-1">
                {[
                  { icon: 'dashboard',    label: 'Dashboard',    active: true  },
                  { icon: 'description',  label: 'Facturas',     active: false },
                  { icon: 'request_quote',label: 'Presupuestos', active: false },
                  { icon: 'group',        label: 'Clientes',     active: false },
                  { icon: 'inventory_2',  label: 'Productos',    active: false },
                  { icon: 'monitoring',   label: 'Analytics',    active: false },
                  { icon: 'receipt_long', label: 'VeriFactu',    active: false },
                  { icon: 'settings',     label: 'Ajustes',      active: false },
                ].map(({ icon, label, active }) => (
                  <div
                    key={label}
                    className={`flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                      active
                        ? 'bg-primary/10 text-primary'
                        : 'text-on-surface-variant'
                    }`}
                  >
                    <Icon name={icon} size={18} />
                    {label}
                  </div>
                ))}
              </nav>
            </aside>

            {/* Main content mockup */}
            <div className="flex-1 p-4 md:p-8 bg-surface-container-lowest flex flex-col gap-4 md:gap-6 overflow-hidden min-w-0">
              {/* Header */}
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-[22px] font-semibold text-on-surface tracking-tight">Buenos días, Empresa</h3>
                  <p className="text-[13px] text-on-surface-variant mt-0.5">Resumen del mes en curso</p>
                </div>
                <div className="flex items-center gap-2 bg-primary text-white text-[13px] font-semibold px-4 py-2 rounded-full">
                  <Icon name="add" size={16} className="text-white" />
                  Nueva factura
                </div>
              </div>

              {/* KPI cards */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {MOCK_STATS.map((s) => (
                  <div key={s.label} className="bg-surface-container-low rounded-2xl p-4 border border-outline-variant/10">
                    <p className="text-[9px] font-bold uppercase tracking-widest text-on-surface-variant mb-2">{s.label}</p>
                    <p className="text-[20px] font-semibold text-on-surface">{s.value}</p>
                  </div>
                ))}
              </div>

              {/* Invoice table */}
              <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/10 overflow-hidden flex-1">
                <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant/10">
                  <span className="text-[13px] font-bold text-on-surface">Últimas facturas</span>
                  <span className="text-[12px] text-primary font-semibold">Ver todas →</span>
                </div>
                {MOCK_INVOICES.map((inv) => {
                  const cfg = STATUS_CFG[inv.status]
                  return (
                    <div
                      key={inv.num}
                      className="grid grid-cols-[auto_1fr_1fr_auto_auto] gap-4 items-center px-6 py-3.5 border-b border-outline-variant/5 last:border-0 hover:bg-surface-container-low transition-colors cursor-pointer"
                    >
                      <div className="w-7 h-7 rounded-full bg-primary-fixed flex items-center justify-center text-[10px] font-bold text-on-primary-fixed-variant">
                        {inv.customer[0]}
                      </div>
                      <span className="text-[13px] font-medium text-on-surface truncate">{inv.customer}</span>
                      <span className="text-[11px] text-on-surface-variant">{inv.num} · {inv.date}</span>
                      <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${cfg.bg} ${cfg.text}`}>
                        {cfg.label}
                      </span>
                      <span className="text-[13px] font-semibold text-on-surface tabular-nums">{inv.amount}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          </motion.div>

          <div className="text-center mt-6">
            <Link
              to="/factura"
              className="inline-flex items-center gap-2 bg-primary text-white font-semibold px-7 py-3 rounded-full text-[14px] hover:brightness-110 transition-all shadow-lg shadow-primary/20"
            >
              Probar ahora — sin registro
              <Icon name="arrow_forward" size={16} className="text-white" />
            </Link>
          </div>
        </section>

        {/* ── Steps ───────────────────────────────────────────────────────── */}
        <section ref={pasosRef} className="py-20 bg-surface-container-lowest">
          <div className="max-w-[1280px] mx-auto px-6">
            <Section className="text-center mb-16">
              <motion.h2 variants={fadeUp} className="text-[2rem] font-semibold tracking-[-0.02em] text-on-surface mb-3">
                Empieza en tres pasos
              </motion.h2>
              <motion.p variants={fadeUp} className="text-[16px] text-on-surface-variant">
                Facturar nunca ha sido tan sencillo y legalmente correcto.
              </motion.p>
            </Section>

            <Section className="grid grid-cols-1 md:grid-cols-3 gap-10 relative">
              {[
                { n: '1', title: 'Rellena',   desc: 'Introduce tus datos de emisor, el cliente y los conceptos. Tarda menos de un minuto.' },
                { n: '2', title: 'Genera',    desc: 'Obtienes al instante un PDF de alta calidad y el XML Facturae firmado.' },
                { n: '3', title: 'Registra',  desc: 'Con el Plan Compliance, la factura se envía sola a la AEAT con hash chain y QR fiscal.' },
              ].map(({ n, title, desc }, i) => (
                <motion.div key={n} variants={fadeUp} className="flex flex-col items-center text-center gap-5 relative">
                  {i < 2 && (
                    <div className="hidden md:block absolute top-10 left-[calc(50%+40px)] right-[calc(-50%+40px)] h-px bg-outline-variant/40" />
                  )}
                  <div className="w-20 h-20 rounded-full bg-primary text-white flex items-center justify-center text-[28px] font-bold shadow-xl shadow-primary/20 relative z-10">
                    {n}
                  </div>
                  <h3 className="text-[19px] font-semibold text-on-surface">{title}</h3>
                  <p className="text-[14px] text-on-surface-variant leading-relaxed max-w-xs">{desc}</p>
                </motion.div>
              ))}
            </Section>
          </div>
        </section>

        {/* ── Planes ──────────────────────────────────────────────────────── */}
        <section ref={planesRef} className="py-24 max-w-[1280px] mx-auto px-6">
          <Section className="text-center mb-14">
            <motion.h2 variants={fadeUp} className="text-[2rem] font-semibold tracking-[-0.02em] text-on-surface mb-3">
              Un plan para cada etapa
            </motion.h2>
            <motion.p variants={fadeUp} className="text-[16px] text-on-surface-variant max-w-xl mx-auto">
              Empieza gratis sin tarjeta. Escala cuando lo necesites.
            </motion.p>
          </Section>

          <Section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {PLANS.map((plan) => (
              <motion.div
                key={plan.name}
                variants={fadeUp}
                className={`rounded-xl border p-6 flex flex-col gap-5 transition-shadow hover:shadow-lg ${
                  plan.highlight
                    ? 'border-primary bg-primary/4 ring-2 ring-primary/20'
                    : 'border-outline-variant/30 bg-surface-container-lowest'
                }`}
              >
                {plan.highlight && (
                  <span className="self-start bg-primary text-white text-[10px] font-bold uppercase tracking-widest px-2.5 py-1 rounded-full">
                    Popular
                  </span>
                )}
                <div>
                  <p className="text-[13px] font-bold text-on-surface-variant uppercase tracking-widest mb-1">{plan.name}</p>
                  <div className="flex items-baseline gap-1">
                    <span className="text-[2rem] font-bold text-on-surface">{plan.price}</span>
                    <span className="text-[14px] text-on-surface-variant">{plan.period}</span>
                  </div>
                  <p className="text-[13px] text-on-surface-variant mt-1">{plan.description}</p>
                </div>
                <ul className="flex flex-col gap-2 flex-1">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-[13px] text-on-surface-variant">
                      <Icon name="check_circle" size={15} className="text-primary flex-shrink-0 mt-0.5" />
                      {f}
                    </li>
                  ))}
                </ul>
                <Link
                  to={plan.href}
                  className={`w-full text-center py-2.5 rounded-lg text-[14px] font-bold transition-all active:scale-95 ${
                    plan.highlight
                      ? 'bg-primary text-white hover:brightness-110 shadow-md shadow-primary/20'
                      : 'border border-outline-variant/40 text-on-surface hover:bg-surface-container'
                  }`}
                >
                  {plan.cta}
                </Link>
              </motion.div>
            ))}
          </Section>
        </section>

        {/* ── VeriFactu strip ─────────────────────────────────────────────── */}
        <section className="bg-surface-container-low border-y border-outline-variant/20 py-12">
          <div className="max-w-[1280px] mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-8">
            <div className="flex items-center gap-5">
              <div className="w-12 h-12 rounded-xl bg-primary flex items-center justify-center flex-shrink-0">
                <Icon name="verified_user" size={24} className="text-white" />
              </div>
              <div>
                <p className="text-[15px] font-semibold text-on-surface">Cumplimiento VeriFactu</p>
                <p className="text-[13px] text-on-surface-variant">
                  Real Decreto 1007/2023 · Ley Antifraude 11/2021 · Facturae 3.2.x · RGPD
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3 text-[12px]">
              {['Hash chain SHA-256','QR fiscal','Envío AEAT','Registro inmutable','Retención 4 años'].map((badge) => (
                <span
                  key={badge}
                  className="flex items-center gap-1.5 bg-surface-container-lowest border border-outline-variant/30 text-on-surface-variant px-3 py-1.5 rounded-full font-medium"
                >
                  <Icon name="check" size={12} className="text-primary" />
                  {badge}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* ── CTA final ───────────────────────────────────────────────────── */}
        <section className="py-24 bg-primary">
          <div className="max-w-[1280px] mx-auto px-6 text-center flex flex-col items-center gap-8">
            <motion.h2
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.45 }}
              className="text-[2.75rem] font-semibold tracking-[-0.04em] text-white leading-tight max-w-2xl"
            >
              Empieza a facturar hoy mismo
            </motion.h2>
            <motion.p
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.45, delay: 0.08 }}
              className="text-[17px] text-white/80 max-w-lg"
            >
              Únete a miles de autónomos y empresas que ya confían en facturas.app para su facturación diaria.
            </motion.p>
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.45, delay: 0.15 }}
              className="flex flex-col items-center gap-4"
            >
              <Link
                to="/factura"
                className="bg-white text-primary px-10 py-4 rounded-lg font-bold text-[17px] hover:scale-105 transition-transform active:scale-95 shadow-2xl"
              >
                Crear factura gratis
              </Link>
              <div className="flex items-center gap-6 text-[13px] font-medium text-white/80 mt-2">
                <span className="flex items-center gap-1.5">
                  <Icon name="check_circle" size={16} className="text-white/70" />
                  Sin tarjeta de crédito
                </span>
                <span className="flex items-center gap-1.5">
                  <Icon name="check_circle" size={16} className="text-white/70" />
                  Sin registro para empezar
                </span>
                <span className="flex items-center gap-1.5">
                  <Icon name="check_circle" size={16} className="text-white/70" />
                  Conforme al RD 1007/2023
                </span>
              </div>
            </motion.div>
          </div>
        </section>

      </main>

      {/* ── Footer ──────────────────────────────────────────────────────────── */}
      <footer className="bg-background border-t border-outline-variant/30">
        <div className="max-w-[1280px] mx-auto px-6 py-14 flex flex-col md:flex-row justify-between gap-10">
          <div className="flex flex-col gap-4">
            <span className="text-[17px] font-bold text-on-surface">
              facturas<span className="text-on-surface-variant font-normal">.app</span>
            </span>
            <p className="text-[13px] text-on-surface-variant max-w-xs leading-relaxed">
              Facturación profesional con cumplimiento VeriFactu para autónomos y empresas españolas.
            </p>
            <p className="text-[12px] text-on-surface-variant/60">
              © {new Date().getFullYear()} facturas.app · Todos los derechos reservados.
            </p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-10 text-[13px]">
            <div className="flex flex-col gap-3">
              <p className="font-semibold text-on-surface text-[11px] uppercase tracking-widest">Producto</p>
              <Link to="/factura"      className="text-on-surface-variant hover:text-primary transition-colors">Crear factura</Link>
              <Link to="/presupuesto" className="text-on-surface-variant hover:text-primary transition-colors">Crear presupuesto</Link>
              <Link to="/register"    className="text-on-surface-variant hover:text-primary transition-colors">Registrarse</Link>
              <Link to="/login"    className="text-on-surface-variant hover:text-primary transition-colors">Iniciar sesión</Link>
            </div>
            <div className="flex flex-col gap-3">
              <p className="font-semibold text-on-surface text-[11px] uppercase tracking-widest">Legal</p>
              <Link to="/privacy" className="text-on-surface-variant hover:text-primary transition-colors">Política de privacidad</Link>
              <Link to="/terms"   className="text-on-surface-variant hover:text-primary transition-colors">Términos de uso</Link>
              <Link to="/cookies" className="text-on-surface-variant hover:text-primary transition-colors">Cookies</Link>
            </div>
            <div className="flex flex-col gap-3">
              <p className="font-semibold text-on-surface text-[11px] uppercase tracking-widest">Normativa</p>
              <a href="#" className="text-on-surface-variant">RD 1007/2023 · VeriFactu</a>
              <a href="#" className="text-on-surface-variant">Ley 11/2021 Antifraude</a>
              <a href="#" className="text-on-surface-variant">Facturae 3.2.x</a>
            </div>
          </div>
        </div>
      </footer>

    </div>
  )
}
