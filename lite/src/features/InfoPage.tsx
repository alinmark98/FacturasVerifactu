import { ArrowLeft } from 'lucide-react'
import { href } from '../ui/router'

export function InfoPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 pb-16 pt-6 sm:px-6">
      <a href={href.home} className="btn-ghost -ml-3"><ArrowLeft size={16} />Volver</a>
      <h1 className="mt-2 text-2xl font-semibold">Cómo funciona y qué límites tiene</h1>
      <div className="mt-6 space-y-8 text-[15px] leading-relaxed text-ink-soft">
        <section>
          <h2 className="mb-2 text-lg font-semibold text-ink">Tus datos</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Todo ocurre en tu navegador. No hay cuenta, servidor ni base de datos: nada de lo que escribes se envía a ningún sitio.</li>
            <li>Los documentos, clientes y ajustes se guardan en este navegador y en este dispositivo. No se sincronizan con otros equipos.</li>
            <li>Si borras los datos del navegador, usas otro navegador o cambias de ordenador, no verás tus documentos. <b>Descarga copias de seguridad</b> desde Ajustes.</li>
            <li>Cualquiera que use este dispositivo y navegador podrá ver tus documentos: la app no tiene contraseña.</li>
          </ul>
        </section>
        <section>
          <h2 className="mb-2 text-lg font-semibold text-ink">Qué es y qué no es</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Es una herramienta local para <b>redactar presupuestos y documentos de factura en PDF</b>.</li>
            <li>No envía ni registra nada en ningún sitio, ni firma los documentos. «Emitida» significa únicamente que has dado la factura por definitiva en esta app y queda bloqueada.</li>
            <li>Para dudas sobre tus obligaciones fiscales, consulta a tu asesor.</li>
            <li>El presupuesto es un documento comercial sin efectos fiscales; no sustituye a la factura.</li>
          </ul>
        </section>
        <section>
          <h2 className="mb-2 text-lg font-semibold text-ink">Numeración</h2>
          <p>La numeración es correlativa solo en este navegador. La app no puede saber qué has emitido desde otro dispositivo ni impedir que alguien modifique datos locales. Los números emitidos no se reutilizan, pero la responsabilidad de mantener una serie correlativa y sin saltos injustificados es tuya.</p>
        </section>
        <section>
          <h2 className="mb-2 text-lg font-semibold text-ink">Cálculos</h2>
          <p>Los importes se calculan con aritmética entera en céntimos. Cada línea se redondea una vez; el IVA se calcula por tipo sobre la suma de bases; la retención de IRPF sobre la base imponible total. La app no cubre recargo de equivalencia, IGIC/IPSI, inversión del sujeto pasivo ni facturas rectificativas: si los necesitas, usa otra herramienta o consulta a tu asesor.</p>
        </section>
      </div>
    </div>
  )
}
