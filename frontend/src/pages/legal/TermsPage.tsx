import { useNavigate } from 'react-router-dom'

export default function TermsPage() {
  const navigate = useNavigate()

  return (
    <div className="min-h-screen bg-[#F5F5F7] py-12 px-6">
      <div className="max-w-3xl mx-auto">
        <div className="mb-8">
          <button onClick={() => navigate(-1)} className="text-sm text-primary font-semibold hover:underline">← Volver</button>
        </div>

        <div className="bg-white rounded-2xl p-10 shadow-sm border border-outline-variant/10 space-y-8">
          <div>
            <h1 className="text-2xl font-bold text-on-surface mb-1">Términos de uso</h1>
            <p className="text-sm text-on-surface-variant">Última actualización: 1 de abril de 2026</p>
          </div>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">1. Objeto y ámbito de aplicación</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Los presentes Términos de Uso regulan el acceso y la utilización del servicio de software de facturación electrónica
              FacturasApp (en adelante, «el Servicio»), puesto a disposición de empresas y autónomos con residencia fiscal en España,
              conforme al Real Decreto 1007/2023 (Reglamento VeriFactu) y la Orden HAC/1177/2024.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">2. Condiciones de acceso</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Para utilizar el Servicio es necesario ser persona física mayor de 18 años o representante legal de una persona jurídica,
              disponer de un NIF/NIE/CIF válido emitido por la Agencia Tributaria española, y aceptar la presente política en su totalidad.
              El registro implica la aceptación expresa de estos términos (RGPD Art. 7).
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">3. Obligaciones del usuario</h2>
            <ul className="text-sm text-on-surface-variant leading-relaxed list-disc pl-5 space-y-1">
              <li>Introducir datos fiscales verídicos y mantenerlos actualizados.</li>
              <li>No compartir credenciales de acceso con terceros.</li>
              <li>Utilizar el Servicio de acuerdo con la normativa fiscal española vigente (LGT, LIVA, RD 1007/2023).</li>
              <li>No intentar manipular, alterar o eludir la cadena de integridad VeriFactu.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">4. Inmutabilidad de registros fiscales</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              De acuerdo con el RD 1007/2023 Arts. 8–12, los registros de facturación generados mediante el Servicio son inmutables
              una vez emitidos. El usuario reconoce que las facturas emitidas no pueden modificarse ni eliminarse, y que cualquier
              corrección requiere la emisión de una factura rectificativa (tipo R1–R5 según el RIVA Art. 15).
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">5. Disponibilidad y nivel de servicio</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              El proveedor se compromete a mantener una disponibilidad del Servicio del 99 % mensual, excluidos los periodos de
              mantenimiento programado notificados con al menos 48 horas de antelación. No se garantiza la disponibilidad continuada
              de los servicios externos de la AEAT.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">6. Limitación de responsabilidad</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              El Servicio es una herramienta de asistencia a la facturación. El usuario es el único responsable de la corrección
              fiscal y legal de los documentos generados. El proveedor no asume responsabilidad por sanciones derivadas de errores
              en los datos introducidos por el usuario ni por la interpretación de la normativa tributaria aplicable.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">7. Propiedad intelectual</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              El software, diseño y documentación del Servicio son propiedad exclusiva del proveedor y están protegidos por la
              Ley de Propiedad Intelectual (Real Decreto Legislativo 1/1996). Queda prohibida su reproducción, distribución o
              modificación sin autorización expresa y por escrito.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">8. Planes, precios y facturación</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              El Servicio se ofrece en modalidad de suscripción mensual bajo los planes <strong>Starter (€9/mes)</strong>,{' '}
              <strong>Growth (€19/mes)</strong> y <strong>Compliance (€39/mes)</strong>, todos ellos con IVA (21%) no incluido
              en el precio base para clientes con NIF español. Las empresas de la UE con NIF intracomunitario válido quedan
              exentas de IVA por aplicación de la regla de inversión del sujeto pasivo (Directiva 2006/112/CE Art. 196).
            </p>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              El cobro se realiza mensualmente de forma anticipada mediante la pasarela de pago Stripe. El usuario recibirá
              un recibo electrónico por cada cargo en la dirección de correo electrónico registrada. Los precios podrán
              actualizarse con un preaviso mínimo de 30 días por correo electrónico.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">9. Cambio de plan y renovación</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              El <strong>upgrade</strong> (cambio a un plan superior) es efectivo de forma inmediata tras el pago; el importe
              se prorratea por los días restantes del ciclo en curso. El <strong>downgrade</strong> (cambio a un plan inferior)
              o la cancelación de la suscripción surten efecto al inicio del siguiente ciclo de facturación, manteniéndose el
              acceso al plan actual hasta dicha fecha. La suscripción se renueva automáticamente cada mes en la fecha de
              contratación original, salvo que el usuario la cancele con anterioridad.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">10. Política de reembolsos y derecho de desistimiento</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Conforme al artículo 72 de la Ley 3/2014 y el artículo 103.a) del Real Decreto Legislativo 1/2007 (TRLGDCU),
              el usuario dispone de un plazo de <strong>14 días naturales</strong> desde la contratación para ejercer el
              derecho de desistimiento, sin necesidad de justificación y sin coste alguno, siempre que no haya emitido
              facturas con número oficial durante dicho periodo.
            </p>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Transcurrido dicho plazo, o cuando el usuario haya hecho uso efectivo del servicio de facturación oficial,
              no procederá devolución por el periodo ya facturado. Para ejercer el derecho de desistimiento, el usuario
              deberá comunicarlo a <strong>soporte@facturas.app</strong> dentro del plazo indicado.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">11. Resolución y baja del servicio</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              El usuario puede cancelar su suscripción en cualquier momento desde la configuración de su cuenta o
              contactando con soporte. La cancelación impide la renovación automática pero no interrumpe el acceso
              hasta el final del periodo pagado. Conforme al CCom Art. 30 y la LGT Art. 66, los registros fiscales
              se conservarán durante 6 años desde su emisión aun tras la baja, disponibles para exportación
              (RGPD Art. 20 — portabilidad de datos).
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">12. Ley aplicable y jurisdicción</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Los presentes Términos se rigen por la legislación española. Para cualquier controversia, las partes se someten
              a los Juzgados y Tribunales de Madrid, con renuncia expresa a cualquier otro fuero.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">13. Modificaciones</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              El proveedor podrá modificar los presentes Términos notificando al usuario con al menos 30 días de antelación
              por correo electrónico. El uso continuado del Servicio tras dicho plazo implicará la aceptación de las nuevas condiciones.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
