import { useNavigate } from 'react-router-dom'

export default function PrivacyPage() {
  const navigate = useNavigate()

  return (
    <div className="min-h-screen bg-[#F5F5F7] py-12 px-6">
      <div className="max-w-3xl mx-auto">
        <div className="mb-8">
          <button onClick={() => navigate(-1)} className="text-sm text-primary font-semibold hover:underline">← Volver</button>
        </div>

        <div className="bg-white rounded-2xl p-10 shadow-sm border border-outline-variant/10 space-y-8">
          <div>
            <h1 className="text-2xl font-bold text-on-surface mb-1">Política de privacidad</h1>
            <p className="text-sm text-on-surface-variant">Última actualización: 1 de abril de 2026 · Conforme al RGPD (UE) 2016/679 y la LOPDGDD (LO 3/2018)</p>
          </div>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">1. Responsable del tratamiento</h2>
            <div className="text-sm text-on-surface-variant leading-relaxed space-y-1">
              <p><strong>Denominación:</strong> FacturasApp (pendiente de inscripción en el Registro Mercantil)</p>
              <p><strong>NIF:</strong> {/* 🔧 PENDIENTE: insertar NIF definitivo antes de lanzamiento */}PENDIENTE</p>
              <p><strong>Domicilio:</strong> España</p>
              <p><strong>Contacto DPD:</strong> privacy@facturas.app</p>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">2. Datos que tratamos (RGPD Art. 13)</h2>
            <div className="text-sm text-on-surface-variant leading-relaxed space-y-2">
              <p>Tratamos las siguientes categorías de datos personales:</p>
              <ul className="list-disc pl-5 space-y-1">
                <li><strong>Identificación y contacto:</strong> nombre, razón social, NIF/CIF, dirección fiscal, teléfono, correo electrónico.</li>
                <li><strong>Datos fiscales:</strong> facturas emitidas y recibidas, importes, tipos de IVA aplicados.</li>
                <li><strong>Datos de pago:</strong> historial de suscripción y facturación (plan, importe, fecha). Los datos de tarjeta de crédito/débito son procesados exclusivamente por Stripe, Inc. y no son almacenados en nuestros sistemas.</li>
                <li><strong>Datos de acceso:</strong> dirección IP, registros de sesión, tokens de autenticación (HttpOnly, no accesibles por JavaScript).</li>
                <li><strong>Datos de terceros:</strong> datos de clientes y proveedores introducidos por el usuario en su calidad de responsable del tratamiento.</li>
              </ul>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">3. Finalidades y base jurídica del tratamiento</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-on-surface-variant border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant/20">
                    <th className="text-left py-2 pr-4 font-semibold text-on-surface">Finalidad</th>
                    <th className="text-left py-2 font-semibold text-on-surface">Base jurídica</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/10">
                  <tr><td className="py-2 pr-4">Prestación del servicio de facturación</td><td className="py-2">Ejecución de contrato (Art. 6.1.b RGPD)</td></tr>
                  <tr><td className="py-2 pr-4">Gestión de suscripción y cobro</td><td className="py-2">Ejecución de contrato (Art. 6.1.b RGPD)</td></tr>
                  <tr><td className="py-2 pr-4">Cumplimiento obligaciones fiscales (VeriFactu)</td><td className="py-2">Obligación legal (Art. 6.1.c RGPD · RD 1007/2023)</td></tr>
                  <tr><td className="py-2 pr-4">Envío de comunicaciones del servicio</td><td className="py-2">Interés legítimo (Art. 6.1.f RGPD)</td></tr>
                  <tr><td className="py-2 pr-4">Mejora del producto (datos anonimizados)</td><td className="py-2">Interés legítimo (Art. 6.1.f RGPD)</td></tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">4. Conservación de datos</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Los registros fiscales se conservan durante <strong>6 años</strong> desde su emisión, conforme al CCom Art. 30 y la LGT Art. 66.
              Los datos de cuenta se conservan mientras el usuario mantenga la relación contractual y, tras la baja, durante el periodo
              de prescripción de obligaciones legales. Los registros de acceso se eliminan a los 12 meses.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">5. Destinatarios y transferencias internacionales</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Los datos no se ceden a terceros salvo obligación legal (p. ej. AEAT mediante el protocolo VeriFactu SOAP) o
              en los casos indicados a continuación, donde los terceros actúan como encargados del tratamiento con contratos
              DPA conforme al RGPD Art. 28:
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-on-surface-variant border-collapse mt-2">
                <thead>
                  <tr className="border-b border-outline-variant/20">
                    <th className="text-left py-2 pr-4 font-semibold text-on-surface">Encargado</th>
                    <th className="text-left py-2 pr-4 font-semibold text-on-surface">Finalidad</th>
                    <th className="text-left py-2 font-semibold text-on-surface">Ubicación / Garantías</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/10">
                  <tr>
                    <td className="py-2 pr-4 font-medium">Stripe, Inc.</td>
                    <td className="py-2 pr-4">Procesamiento de pagos y gestión de suscripción</td>
                    <td className="py-2">EEUU · SCCs (Decisión UE 2021/914)</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-4 font-medium">Proveedor de hosting</td>
                    <td className="py-2 pr-4">Infraestructura y almacenamiento</td>
                    <td className="py-2">EEE · DPA conforme RGPD Art. 28</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-4 font-medium">AEAT</td>
                    <td className="py-2 pr-4">Registro VeriFactu (obligación legal)</td>
                    <td className="py-2">España · Obligación legal Art. 6.1.c RGPD</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-sm text-on-surface-variant leading-relaxed mt-2">
              Los datos de tarjeta de crédito/débito son procesados directamente por Stripe y nunca transitan ni se
              almacenan en nuestros servidores. Stripe está certificado PCI DSS nivel 1.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">6. Medidas de seguridad (RGPD Art. 32)</h2>
            <ul className="text-sm text-on-surface-variant leading-relaxed list-disc pl-5 space-y-1">
              <li>Contraseñas almacenadas con PBKDF2-SHA256 (100 000 iteraciones) — nunca en texto plano.</li>
              <li>Comunicaciones cifradas con TLS 1.2+ en tránsito.</li>
              <li>Certificados digitales cifrados con AES-256-GCM en reposo.</li>
              <li>Tokens de sesión mediante JWT de corta duración (15 min) + refresh token HttpOnly SameSite=Strict.</li>
              <li>Cadena de integridad SHA-256 conforme al Anexo II del RD 1007/2023.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">7. Derechos del interesado</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Puedes ejercer los siguientes derechos dirigiéndote a <strong>privacy@facturas.app</strong> con copia de tu DNI:
            </p>
            <ul className="text-sm text-on-surface-variant leading-relaxed list-disc pl-5 space-y-1">
              <li><strong>Acceso (Art. 15):</strong> conocer qué datos tratamos sobre ti.</li>
              <li><strong>Rectificación (Art. 16):</strong> corregir datos inexactos.</li>
              <li><strong>Supresión (Art. 17):</strong> solicitar el borrado, salvo obligación legal de conservación.</li>
              <li><strong>Portabilidad (Art. 20):</strong> exportar tus datos en formato JSON o CSV desde la configuración de cuenta.</li>
              <li><strong>Oposición y limitación (Arts. 18-21):</strong> limitar el tratamiento en determinadas circunstancias.</li>
              <li><strong>Reclamación:</strong> puedes presentar una reclamación ante la AEPD (www.aepd.es).</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">8. Cookies</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Utilizamos únicamente cookies técnicas estrictamente necesarias para la autenticación (refresh token HttpOnly).
              No utilizamos cookies de seguimiento, publicidad ni analítica de terceros.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">9. Cambios en esta política</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Cualquier modificación relevante será notificada por correo electrónico con al menos 30 días de antelación.
              La versión vigente estará siempre disponible en esta página.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
