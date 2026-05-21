import { useNavigate } from 'react-router-dom'

export default function CookiesPage() {
  const navigate = useNavigate()

  return (
    <div className="min-h-screen bg-[#F5F5F7] py-12 px-6">
      <div className="max-w-3xl mx-auto">
        <div className="mb-8">
          <button
            onClick={() => navigate(-1)}
            className="text-sm text-primary font-semibold hover:underline"
          >
            ← Volver
          </button>
        </div>

        <div className="bg-white rounded-2xl p-10 shadow-sm border border-outline-variant/10 space-y-8">
          <div>
            <h1 className="text-2xl font-bold text-on-surface mb-1">Política de cookies</h1>
            <p className="text-sm text-on-surface-variant">
              Última actualización: 1 de abril de 2026 · Conforme a la LSSI-CE (Ley 34/2002), la Directiva ePrivacy
              2002/58/CE y el RGPD (UE) 2016/679
            </p>
          </div>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">1. ¿Qué son las cookies?</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Las cookies son pequeños archivos de texto que un sitio web almacena en el dispositivo del usuario cuando
              este lo visita. Permiten que el sitio recuerde información entre páginas y visitas (por ejemplo, si el
              usuario ha iniciado sesión). Pueden ser propias (establecidas por este dominio) o de terceros (establecidas
              por dominios externos).
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">2. Cookies que utilizamos</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed mb-4">
              facturas.app utiliza <strong>exclusivamente cookies técnicas estrictamente necesarias</strong> para el
              correcto funcionamiento del servicio. No utilizamos cookies de análisis, publicidad, redes sociales
              ni seguimiento de terceros.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-on-surface-variant border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant/20">
                    <th className="text-left py-2 pr-4 font-semibold text-on-surface">Nombre</th>
                    <th className="text-left py-2 pr-4 font-semibold text-on-surface">Finalidad</th>
                    <th className="text-left py-2 pr-4 font-semibold text-on-surface">Tipo</th>
                    <th className="text-left py-2 font-semibold text-on-surface">Duración</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/10">
                  <tr>
                    <td className="py-2.5 pr-4 font-mono text-xs">refresh_token</td>
                    <td className="py-2.5 pr-4">
                      Mantiene la sesión autenticada del usuario. Permite renovar el token de acceso
                      sin que el usuario vuelva a introducir sus credenciales.
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-primary/8 text-primary">
                        Técnica · Propia
                      </span>
                    </td>
                    <td className="py-2.5">7 días</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 font-mono text-xs">cookies_consent</td>
                    <td className="py-2.5 pr-4">
                      Almacena la decisión del usuario respecto al aviso de cookies para no mostrar
                      el banner en visitas sucesivas.
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-surface-container text-on-surface-variant">
                        Técnica · localStorage
                      </span>
                    </td>
                    <td className="py-2.5">1 año</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 font-mono text-xs">__stripe_mid</td>
                    <td className="py-2.5 pr-4">
                      Identificador de dispositivo utilizado por Stripe para la prevención del fraude
                      en pagos. Se establece cuando el usuario accede a la pantalla de pago.
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700">
                        Técnica · Stripe (tercero)
                      </span>
                    </td>
                    <td className="py-2.5">1 año</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 font-mono text-xs">__stripe_sid</td>
                    <td className="py-2.5 pr-4">
                      Identificador de sesión de pago utilizado por Stripe para vincular la sesión
                      de navegación con la transacción y prevenir el fraude.
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700">
                        Técnica · Stripe (tercero)
                      </span>
                    </td>
                    <td className="py-2.5">30 minutos</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-sm text-on-surface-variant leading-relaxed mt-3">
              La cookie <code className="text-xs bg-surface-container px-1.5 py-0.5 rounded font-mono">refresh_token</code> se
              establece con los atributos <strong>HttpOnly</strong> (no accesible desde JavaScript),{' '}
              <strong>SameSite=Strict</strong> (protección CSRF) y <strong>Secure</strong> (solo HTTPS),
              siguiendo las recomendaciones del RGPD Art. 32 en materia de seguridad de datos.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">3. Base jurídica para el uso de cookies técnicas</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Las cookies técnicas estrictamente necesarias están exentas del requisito de consentimiento previo conforme
              al artículo 22.2 de la LSSI-CE y el Considerando 25 de la Directiva ePrivacy 2002/58/CE, al ser
              imprescindibles para la prestación del servicio solicitado por el usuario. Su tratamiento se basa en la
              ejecución del contrato de servicio (Art. 6.1.b RGPD).
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">4. Almacenamiento local (localStorage)</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Además de las cookies HTTP, esta aplicación utiliza el almacenamiento local del navegador
              (<em>localStorage</em>) para los siguientes fines técnicos:
            </p>
            <ul className="text-sm text-on-surface-variant leading-relaxed list-disc pl-5 space-y-1">
              <li>
                <strong>Borrador de factura</strong>{' '}
                (<code className="text-xs bg-surface-container px-1 py-0.5 rounded font-mono">guest_invoice_draft</code>):
                almacena temporalmente el formulario de la página <em>/factura</em> para que el usuario no pierda
                sus datos al cerrar el navegador. Se elimina automáticamente a los 7 días o cuando el usuario
                genera o descarta la factura.
              </li>
              <li>
                <strong>Borrador de presupuesto</strong>{' '}
                (<code className="text-xs bg-surface-container px-1 py-0.5 rounded font-mono">guest_quote_draft</code>):
                almacena temporalmente el formulario de la página <em>/presupuesto</em>. Se elimina automáticamente
                a los 7 días o cuando el usuario genera o descarta el presupuesto.
              </li>
              <li>
                <strong>Consentimiento de cookies</strong>{' '}
                (<code className="text-xs bg-surface-container px-1 py-0.5 rounded font-mono">cookies_consent</code>):
                registra si el usuario ha visto y aceptado el aviso de cookies. Se elimina al cabo de 1 año.
              </li>
            </ul>
            <p className="text-sm text-on-surface-variant leading-relaxed mt-1">
              El localStorage no es accesible por servidores externos ni por scripts de terceros y permanece en el
              dispositivo del usuario.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">5. Cookies de terceros</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              facturas.app no integra herramientas de analítica (Google Analytics, Hotjar, etc.), publicidad
              (Google Ads, Meta Pixel, etc.) ni botones de redes sociales. Las únicas cookies de terceros presentes
              son las siguientes, estrictamente necesarias para la funcionalidad del servicio:
            </p>
            <ul className="text-sm text-on-surface-variant leading-relaxed list-disc pl-5 space-y-2">
              <li>
                <strong>Stripe, Inc.</strong> — Las cookies <code className="text-xs bg-surface-container px-1 py-0.5 rounded font-mono">__stripe_mid</code> y{' '}
                <code className="text-xs bg-surface-container px-1 py-0.5 rounded font-mono">__stripe_sid</code> son establecidas
                por Stripe cuando el usuario accede a la pasarela de pago para contratar o modificar un plan. Su finalidad es
                exclusivamente la prevención del fraude en transacciones. No se utilizan con fines publicitarios ni de
                seguimiento. Más información en la{' '}
                <a href="https://stripe.com/es/privacy" target="_blank" rel="noopener noreferrer" className="text-primary underline">
                  política de privacidad de Stripe
                </a>.
              </li>
              <li>
                <strong>Google (OAuth 2.0)</strong> — La funcionalidad de inicio de sesión con Google implica una redirección
                a los servidores de Google para la autenticación. En dicho proceso, Google puede establecer sus propias cookies
                conforme a su{' '}
                <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="text-primary underline">
                  política de privacidad
                </a>.
                facturas.app no controla ni tiene acceso a dichas cookies.
              </li>
            </ul>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Las cookies de Stripe y Google están exentas del requisito de consentimiento previo por ser técnicamente
              necesarias para la prestación del servicio contratado (Art. 22.2 LSSI-CE · Art. 6.1.b RGPD).
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">6. Cómo gestionar o eliminar las cookies</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Puedes configurar tu navegador para bloquear o eliminar cookies en cualquier momento. Ten en cuenta que
              bloquear la cookie de sesión <strong>impedirá el acceso autenticado</strong> al servicio.
            </p>
            <ul className="text-sm text-on-surface-variant leading-relaxed list-disc pl-5 space-y-1">
              <li>
                <strong>Chrome:</strong> Configuración → Privacidad y seguridad → Cookies y otros datos de sitios
              </li>
              <li>
                <strong>Firefox:</strong> Ajustes → Privacidad y seguridad → Cookies y datos del sitio
              </li>
              <li>
                <strong>Safari:</strong> Preferencias → Privacidad → Gestionar datos del sitio web
              </li>
              <li>
                <strong>Edge:</strong> Configuración → Privacidad, búsqueda y servicios → Cookies
              </li>
            </ul>
            <p className="text-sm text-on-surface-variant leading-relaxed mt-1">
              Para eliminar el localStorage desde tu navegador: abre las DevTools (F12) →{' '}
              <em>Application</em> → <em>Local Storage</em> → selecciona el dominio y elimina las entradas.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">7. Actualizaciones de esta política</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Cualquier modificación en el uso de cookies será notificada mediante la actualización de esta página y,
              si fuera significativa, por correo electrónico a los usuarios registrados con al menos 30 días de
              antelación. La versión vigente siempre estará disponible en{' '}
              <strong>facturas.app/cookies</strong>.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-on-surface">8. Contacto</h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Para cualquier consulta relacionada con el uso de cookies puedes contactar con nuestro Delegado de
              Protección de Datos en{' '}
              <a href="mailto:privacy@facturas.app" className="text-primary underline">
                privacy@facturas.app
              </a>
              .
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
