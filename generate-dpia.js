/**
 * Generador de DPIA (Evaluación de Impacto en la Protección de Datos)
 * FacturasApp SaaS — VeriFactu
 * GDPR Art. 35 / LOPDGDD Art. 28 / RGPD considerando 84
 */
const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');

const TODAY = new Date().toLocaleDateString('es-ES', {
  day: '2-digit', month: 'long', year: 'numeric'
});

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8"/>
<title>DPIA — FacturasApp SaaS</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

  * { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    font-family: 'Inter', 'Segoe UI', Arial, sans-serif;
    font-size: 10.5pt;
    line-height: 1.6;
    color: #1a1a2e;
    background: #fff;
  }

  /* ── Cover page ────────────────────────────────── */
  .cover {
    page-break-after: always;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: flex-start;
    min-height: 100vh;
    padding: 60px 72px;
    background: linear-gradient(135deg, #0f3460 0%, #16213e 60%, #0f3460 100%);
    color: #fff;
  }
  .cover-badge {
    background: rgba(255,255,255,0.15);
    border: 1px solid rgba(255,255,255,0.3);
    border-radius: 4px;
    padding: 4px 12px;
    font-size: 9pt;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    margin-bottom: 40px;
  }
  .cover h1 {
    font-size: 34pt;
    font-weight: 700;
    line-height: 1.15;
    margin-bottom: 12px;
  }
  .cover h1 span { color: #e94560; }
  .cover .subtitle {
    font-size: 14pt;
    font-weight: 400;
    color: rgba(255,255,255,0.75);
    margin-bottom: 60px;
  }
  .cover-meta {
    border-top: 1px solid rgba(255,255,255,0.2);
    padding-top: 28px;
    width: 100%;
  }
  .cover-meta-row {
    display: flex;
    justify-content: space-between;
    margin-bottom: 8px;
    font-size: 9.5pt;
  }
  .cover-meta-label { color: rgba(255,255,255,0.55); }
  .cover-meta-value { color: #fff; font-weight: 500; }
  .cover-warning {
    margin-top: 40px;
    background: rgba(233,69,96,0.18);
    border-left: 3px solid #e94560;
    padding: 12px 16px;
    font-size: 8.5pt;
    color: rgba(255,255,255,0.85);
  }

  /* ── Table of contents ─────────────────────────── */
  .toc-page {
    page-break-after: always;
    padding: 60px 72px;
  }
  .toc-title {
    font-size: 20pt;
    font-weight: 700;
    color: #0f3460;
    margin-bottom: 32px;
    padding-bottom: 12px;
    border-bottom: 2px solid #e94560;
  }
  .toc-entry {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    padding: 7px 0;
    border-bottom: 1px dotted #d0d0d8;
    font-size: 10pt;
  }
  .toc-entry.level2 { padding-left: 20px; font-size: 9.5pt; color: #444; }
  .toc-num { color: #0f3460; font-weight: 600; margin-right: 10px; }
  .toc-page-num { color: #888; font-size: 9pt; }

  /* ── Main content ──────────────────────────────── */
  .content {
    padding: 52px 72px;
  }

  /* Page break helper */
  .pb { page-break-before: always; }
  .pb-after { page-break-after: always; }

  /* Section headers */
  .section-number {
    font-size: 9pt;
    font-weight: 700;
    color: #e94560;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    margin-bottom: 6px;
  }
  h2 {
    font-size: 18pt;
    font-weight: 700;
    color: #0f3460;
    margin-bottom: 20px;
    padding-bottom: 10px;
    border-bottom: 2px solid #e94560;
  }
  h3 {
    font-size: 12pt;
    font-weight: 700;
    color: #0f3460;
    margin: 24px 0 10px;
  }
  h4 {
    font-size: 10.5pt;
    font-weight: 600;
    color: #333;
    margin: 16px 0 8px;
  }

  p { margin-bottom: 10px; }

  ul, ol { margin: 8px 0 12px 22px; }
  li { margin-bottom: 5px; }

  /* Info box */
  .box {
    border-radius: 6px;
    padding: 14px 18px;
    margin: 14px 0;
    font-size: 9.5pt;
  }
  .box-blue   { background: #e8f0fe; border-left: 4px solid #1a73e8; }
  .box-green  { background: #e6f4ea; border-left: 4px solid #34a853; }
  .box-yellow { background: #fef9e7; border-left: 4px solid #f9ab00; }
  .box-red    { background: #fce8e6; border-left: 4px solid #ea4335; }
  .box-title  { font-weight: 700; margin-bottom: 6px; }

  /* Tables */
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 14px 0 18px;
    font-size: 9.5pt;
  }
  thead th {
    background: #0f3460;
    color: #fff;
    text-align: left;
    padding: 9px 12px;
    font-weight: 600;
  }
  tbody tr:nth-child(even) { background: #f7f8fc; }
  tbody td { padding: 8px 12px; border-bottom: 1px solid #e0e0e8; vertical-align: top; }
  .td-center { text-align: center; }

  /* Risk badges */
  .risk-critical { color: #fff; background: #d93025; border-radius: 4px; padding: 2px 8px; font-weight: 700; font-size: 8.5pt; }
  .risk-high     { color: #fff; background: #e37400; border-radius: 4px; padding: 2px 8px; font-weight: 700; font-size: 8.5pt; }
  .risk-medium   { color: #fff; background: #f9ab00; border-radius: 4px; padding: 2px 8px; font-weight: 700; font-size: 8.5pt; color: #333; }
  .risk-low      { color: #fff; background: #34a853; border-radius: 4px; padding: 2px 8px; font-weight: 700; font-size: 8.5pt; }
  .risk-residual { color: #fff; background: #1a73e8; border-radius: 4px; padding: 2px 8px; font-weight: 700; font-size: 8.5pt; }

  /* Signature block */
  .sig-block {
    margin-top: 40px;
    display: flex;
    gap: 60px;
  }
  .sig-box {
    flex: 1;
    border-top: 2px solid #0f3460;
    padding-top: 10px;
    font-size: 9pt;
    color: #555;
  }
  .sig-box strong { display: block; color: #0f3460; margin-bottom: 4px; }

  /* Footer — via @page */
  @page {
    margin: 15mm 18mm 18mm 18mm;
    @bottom-center {
      content: "CONFIDENCIAL — Evaluación de Impacto en la Protección de Datos — FacturasApp SaaS";
      font-size: 7.5pt;
      color: #999;
    }
    @bottom-right {
      content: counter(page) " / " counter(pages);
      font-size: 7.5pt;
      color: #999;
    }
  }
  @page:first { margin: 0; }
</style>
</head>
<body>

<!-- ══════════════════════════════════════════════════════════
     PORTADA
════════════════════════════════════════════════════════════ -->
<div class="cover">
  <div class="cover-badge">Documento Confidencial — Uso Interno</div>
  <h1>Evaluación de Impacto<br/>en la Protección de <span>Datos</span></h1>
  <div class="subtitle">FacturasApp SaaS · Sistema de Facturación VeriFactu</div>

  <div class="cover-meta">
    <div class="cover-meta-row">
      <span class="cover-meta-label">Marco normativo</span>
      <span class="cover-meta-value">RGPD Art. 35 · LOPDGDD Art. 28 · AEPD Guía EIPD 2021</span>
    </div>
    <div class="cover-meta-row">
      <span class="cover-meta-label">Responsable del tratamiento</span>
      <span class="cover-meta-value">FacturasApp S.L. (pendiente denominación definitiva)</span>
    </div>
    <div class="cover-meta-row">
      <span class="cover-meta-label">Versión</span>
      <span class="cover-meta-value">1.0 — Revisión inicial pre-lanzamiento</span>
    </div>
    <div class="cover-meta-row">
      <span class="cover-meta-label">Fecha</span>
      <span class="cover-meta-value">${TODAY}</span>
    </div>
    <div class="cover-meta-row">
      <span class="cover-meta-label">Clasificación</span>
      <span class="cover-meta-value">Confidencial — Restringido a Dirección y DPO</span>
    </div>
  </div>

  <div class="cover-warning">
    ⚠ Este documento contiene información confidencial sobre medidas de seguridad y riesgos en el tratamiento de datos personales.
    Su distribución debe estar autorizada por el Responsable del Tratamiento o el Delegado de Protección de Datos.
  </div>
</div>

<!-- ══════════════════════════════════════════════════════════
     ÍNDICE
════════════════════════════════════════════════════════════ -->
<div class="toc-page">
  <div class="toc-title">Índice</div>

  <div class="toc-entry"><span><span class="toc-num">1.</span> Introducción y base legal</span><span class="toc-page-num">3</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">1.1</span> Objeto y alcance</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">1.2</span> Obligatoriedad de la DPIA</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">1.3</span> Metodología empleada</span></div>

  <div class="toc-entry"><span><span class="toc-num">2.</span> Descripción del sistema y los tratamientos</span><span class="toc-page-num">4</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">2.1</span> Descripción funcional</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">2.2</span> Flujos de datos personales</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">2.3</span> Ciclo de vida del dato</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">2.4</span> Encargados del tratamiento y transferencias</span></div>

  <div class="toc-entry"><span><span class="toc-num">3.</span> Inventario de tratamientos</span><span class="toc-page-num">6</span></div>

  <div class="toc-entry"><span><span class="toc-num">4.</span> Necesidad y proporcionalidad</span><span class="toc-page-num">7</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">4.1</span> Base jurídica por tratamiento</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">4.2</span> Minimización y exactitud</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">4.3</span> Limitación de la finalidad</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">4.4</span> Plazos de conservación</span></div>

  <div class="toc-entry"><span><span class="toc-num">5.</span> Identificación y evaluación de riesgos</span><span class="toc-page-num">9</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">5.1</span> Metodología de valoración</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">5.2</span> Catálogo de riesgos</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">5.3</span> Mapa de riesgos residuales</span></div>

  <div class="toc-entry"><span><span class="toc-num">6.</span> Medidas de mitigación</span><span class="toc-page-num">12</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">6.1</span> Medidas técnicas</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">6.2</span> Medidas organizativas</span></div>
  <div class="toc-entry level2"><span><span class="toc-num">6.3</span> Derechos de los interesados</span></div>

  <div class="toc-entry"><span><span class="toc-num">7.</span> Plan de acción y seguimiento</span><span class="toc-page-num">14</span></div>

  <div class="toc-entry"><span><span class="toc-num">8.</span> Conclusiones y decisión</span><span class="toc-page-num">15</span></div>

  <div class="toc-entry"><span><span class="toc-num">Anexo A.</span> Registro de tratamientos (Art. 30 RGPD)</span><span class="toc-page-num">16</span></div>
  <div class="toc-entry"><span><span class="toc-num">Anexo B.</span> Historial de revisiones</span><span class="toc-page-num">17</span></div>
</div>

<!-- ══════════════════════════════════════════════════════════
     SECCIÓN 1 — INTRODUCCIÓN
════════════════════════════════════════════════════════════ -->
<div class="content pb">
  <div class="section-number">Sección 1</div>
  <h2>Introducción y base legal</h2>

  <h3>1.1 Objeto y alcance</h3>
  <p>La presente Evaluación de Impacto en la Protección de Datos (EIPD/DPIA) analiza los tratamientos de datos personales llevados a cabo por <strong>FacturasApp SaaS</strong>, plataforma de facturación electrónica multi-tenant conforme al Real Decreto 1007/2023 (VeriFactu) y la Ley 11/2021 de Medidas de Prevención y Lucha contra el Fraude Fiscal.</p>
  <p>El alcance de esta evaluación comprende:</p>
  <ul>
    <li>El sistema backend (API REST, .NET 8 / ASP.NET Core) y su base de datos (PostgreSQL 16).</li>
    <li>El frontend web (React 18 / TypeScript) accesible por los usuarios registrados.</li>
    <li>La integración con la AEAT mediante el servicio web SOAP VeriFactu.</li>
    <li>Los datos de personas físicas recogidos como emisores de facturas, receptores (clientes) y usuarios del sistema.</li>
  </ul>
  <p>Quedan fuera del alcance los sistemas internos de los clientes empresariales que integren la API de FacturasApp mediante sus propios desarrollos, que deberán realizar su propia DPIA.</p>

  <h3>1.2 Obligatoriedad de la DPIA</h3>
  <p>La realización de esta DPIA es obligatoria conforme al <strong>RGPD Art. 35</strong> y a las directrices WP248rev.01 del Comité Europeo de Protección de Datos (CEPD) por concurrir los siguientes criterios de alto riesgo:</p>

  <table>
    <thead><tr><th>Criterio CEPD (WP248)</th><th>Aplica</th><th>Justificación</th></tr></thead>
    <tbody>
      <tr><td>Evaluación o puntuación, incluida la elaboración de perfiles</td><td class="td-center">No</td><td>—</td></tr>
      <tr><td>Decisiones automatizadas con efectos jurídicos</td><td class="td-center">No</td><td>—</td></tr>
      <tr><td>Observación sistemática</td><td class="td-center">Parcial</td><td>Registro de IPs y actividad para auditoría fiscal</td></tr>
      <tr><td>Datos sensibles o de naturaleza muy personal</td><td class="td-center"><strong>Sí</strong></td><td>Datos económico-financieros (facturas, importes, relaciones comerciales)</td></tr>
      <tr><td>Datos a gran escala</td><td class="td-center"><strong>Sí</strong></td><td>SaaS multi-tenant diseñado para miles de emisores y millones de facturas</td></tr>
      <tr><td>Combinación o cotejo de conjuntos de datos</td><td class="td-center">Parcial</td><td>Datos de emisor + receptor en cada factura; logs de auditoría correlacionados</td></tr>
      <tr><td>Datos relativos a personas vulnerables</td><td class="td-center">No</td><td>—</td></tr>
      <tr><td>Uso innovador o aplicación de nuevas soluciones tecnológicas</td><td class="td-center"><strong>Sí</strong></td><td>Cadena de hash VeriFactu, firma XAdES-BES, mTLS con FNMT</td></tr>
      <tr><td>Tratamiento que impide el ejercicio de derechos</td><td class="td-center">Parcial</td><td>Inmutabilidad legal de registros fiscales limita el derecho de supresión</td></tr>
    </tbody>
  </table>

  <p>Se identifican <strong>al menos 3 criterios de alto riesgo</strong> (umbral que activa la obligatoriedad según CEPD WP248). Adicionalmente, la LOPDGDD Art. 28 confirma esta obligatoriedad para tratamientos de datos económico-financieros a gran escala.</p>

  <h3>1.3 Metodología empleada</h3>
  <p>Esta DPIA sigue la metodología establecida por la <strong>AEPD</strong> en su <em>Guía para la Evaluación de Impacto en la Protección de Datos</em> (2021) y el estándar <strong>ISO/IEC 29134:2017</strong>. Las fases ejecutadas son:</p>
  <ol>
    <li><strong>Descripción del tratamiento</strong> — inventario de flujos de datos y actores.</li>
    <li><strong>Evaluación de necesidad y proporcionalidad</strong> — base jurídica, minimización, plazos.</li>
    <li><strong>Identificación y valoración de riesgos</strong> — amenazas, vulnerabilidades, impacto y probabilidad.</li>
    <li><strong>Definición de medidas de mitigación</strong> — técnicas y organizativas.</li>
    <li><strong>Plan de acción y decisión de viabilidad</strong>.</li>
  </ol>
</div>

<!-- ══════════════════════════════════════════════════════════
     SECCIÓN 2 — DESCRIPCIÓN DEL SISTEMA
════════════════════════════════════════════════════════════ -->
<div class="content pb">
  <div class="section-number">Sección 2</div>
  <h2>Descripción del sistema y los tratamientos</h2>

  <h3>2.1 Descripción funcional</h3>
  <p><strong>FacturasApp SaaS</strong> es un sistema de facturación electrónica multi-tenant que permite a empresas y autónomos (emisores) crear, emitir, gestionar y enviar facturas a la AEAT conforme al Reglamento VeriFactu (RD 1007/2023). Las funcionalidades principales son:</p>
  <ul>
    <li>Registro y autenticación de emisores (empresas/autónomos) con NIF/CIF validado.</li>
    <li>Creación y emisión de facturas completas (F1), simplificadas (F2), rectificativas (R1–R5) y de sustitución de simplificadas (F3).</li>
    <li>Generación automática de numeración correlativa sin huecos.</li>
    <li>Cálculo de IVA, IGIC e IPSI por línea de factura.</li>
    <li>Registro inmutable en ledger VeriFactu con cadena de hash SHA-256.</li>
    <li>Envío SOAP a la AEAT con autenticación mTLS mediante certificado FNMT.</li>
    <li>Generación de XML Facturae 3.2.2 con firma XAdES-BES.</li>
    <li>Generación de código QR de verificación VeriFactu.</li>
    <li>Gestión de clientes/receptores (contrapartes).</li>
    <li>Exportación de datos (portabilidad RGPD Art. 20).</li>
    <li>Auditoría inmutable de todas las acciones.</li>
  </ul>

  <div class="box box-blue">
    <div class="box-title">Arquitectura técnica relevante para la protección de datos</div>
    Backend: ASP.NET Core 8 — Base de datos: PostgreSQL 16 — Frontend: React 18/TypeScript —
    Autenticación: JWT HS256 + cookie HttpOnly (refresh token SHA-256) —
    Cifrado en reposo de certificados: AES-256-GCM —
    Cifrado en tránsito: TLS 1.2/1.3 — Contraseñas: PBKDF2-SHA256 (100.000 iteraciones)
  </div>

  <h3>2.2 Flujos de datos personales</h3>

  <h4>Flujo 1 — Registro de emisor (empresa/autónomo)</h4>
  <p>El usuario introduce: email, contraseña, NIF/CIF, razón social, nombre comercial, dirección fiscal, código de provincia, teléfono (opcional). El sistema valida el NIF/CIF (algoritmo dígito de control), comprueba unicidad y almacena el hash PBKDF2 de la contraseña. Se requiere aceptación explícita de la política de privacidad (consentimiento documentado en BD).</p>

  <h4>Flujo 2 — Gestión de clientes/receptores</h4>
  <p>El emisor registra datos de sus clientes: nombre/razón social, NIF/CIF, email, teléfono, dirección. Estos datos son tratados por cuenta del emisor bajo la relación responsable–encargado cuando el receptor es persona física (B2C).</p>

  <h4>Flujo 3 — Emisión de factura</h4>
  <p>Al emitir una factura, el sistema consolida: datos del emisor, datos del receptor, importes fiscales, fecha, líneas de detalle. Genera un snapshot JSON inmutable que se almacena en el ledger VeriFactu (ContentJson) y se envía a la AEAT.</p>

  <h4>Flujo 4 — Transmisión a la AEAT</h4>
  <p>Los datos fiscales (NIF emisor, NIF receptor, importes, fecha, tipo de factura, huella hash) se transmiten a los servidores de la AEAT mediante SOAP/HTTPS con mTLS. La AEAT actúa como destinatario conforme al Art. 66 LGT.</p>

  <h4>Flujo 5 — Logs de auditoría</h4>
  <p>Cada acción relevante genera un registro inmutable que incluye: ID de usuario, email, dirección IP, User-Agent, tipo de acción, entidad afectada, cambios (before/after JSON). Retención: 4 años.</p>

  <h3>2.3 Ciclo de vida del dato</h3>
  <table>
    <thead><tr><th>Dato</th><th>Creación</th><th>Uso</th><th>Conservación</th><th>Supresión</th></tr></thead>
    <tbody>
      <tr><td>Datos del emisor (NIF, email, dirección)</td><td>Registro</td><td>Autenticación, facturación</td><td>Mientras activo + 6 años cierre ejercicio</td><td>Anonimización datos no fiscales tras baja</td></tr>
      <tr><td>Contraseña (hash PBKDF2)</td><td>Registro / cambio</td><td>Autenticación</td><td>Hasta cambio o baja</td><td>Eliminación inmediata en baja</td></tr>
      <tr><td>Refresh token (hash SHA-256)</td><td>Login</td><td>Renovación sesión</td><td>30 días</td><td>Expiración automática + logout</td></tr>
      <tr><td>Datos del receptor (cliente)</td><td>Alta cliente</td><td>Facturación</td><td>6 años desde cierre ejercicio última factura</td><td>Soft-delete + retención legal</td></tr>
      <tr><td>Registro VeriFactu (ledger)</td><td>Emisión/anulación</td><td>AEAT, auditoría</td><td><strong>6 años desde fin ejercicio fiscal</strong> (CCom Art. 30)</td><td>Nunca — inmutable por ley</td></tr>
      <tr><td>Factura completa</td><td>Creación</td><td>Gestión, AEAT</td><td>6 años desde fin ejercicio fiscal</td><td>No eliminable tras emisión</td></tr>
      <tr><td>Logs de auditoría</td><td>Cada acción</td><td>Trazabilidad, RGPD Art. 5.2</td><td>4 años</td><td>Eliminación automática por RetentionService</td></tr>
      <tr><td>Dirección IP (audit log)</td><td>Cada acción</td><td>Seguridad, auditoría</td><td>4 años</td><td>Eliminación automática</td></tr>
      <tr><td>Certificado FNMT cifrado</td><td>Configuración</td><td>mTLS con AEAT</td><td>Hasta renovación o baja</td><td>Eliminación en baja del emisor</td></tr>
    </tbody>
  </table>

  <h3>2.4 Encargados del tratamiento y transferencias internacionales</h3>
  <p>Los encargados del tratamiento previstos son:</p>
  <table>
    <thead><tr><th>Encargado</th><th>Rol</th><th>Datos accesibles</th><th>País</th><th>Garantías</th></tr></thead>
    <tbody>
      <tr><td>Proveedor de infraestructura cloud (AWS/Azure/GCP — por definir)</td><td>Hosting BD y API</td><td>Todos los datos almacenados</td><td>UE (obligatorio)</td><td>DPA + SCCs si fuera EEE</td></tr>
      <tr><td>Agencia Estatal de Administración Tributaria (AEAT)</td><td>Destinatario legal</td><td>Datos fiscales de facturas</td><td>España</td><td>Art. 66 LGT — obligación legal</td></tr>
      <tr><td>Proveedor FNMT-RCM</td><td>Autoridad certificadora</td><td>Datos del certificado</td><td>España</td><td>Contrato prestación de servicios</td></tr>
    </tbody>
  </table>

  <div class="box box-yellow">
    <div class="box-title">⚠ Importante — Transferencias internacionales</div>
    Si el proveedor cloud seleccionado procesa datos fuera del EEE (p.ej. en EEUU), debe evaluarse la adecuación conforme al RGPD Cap. V. Se recomienda exigir contractualmente que los datos se almacenen y procesen exclusivamente en regiones UE/EEE.
  </div>
</div>

<!-- ══════════════════════════════════════════════════════════
     SECCIÓN 3 — INVENTARIO DE TRATAMIENTOS
════════════════════════════════════════════════════════════ -->
<div class="content pb">
  <div class="section-number">Sección 3</div>
  <h2>Inventario de tratamientos</h2>

  <table>
    <thead>
      <tr>
        <th>ID</th><th>Tratamiento</th><th>Responsable</th><th>Finalidad</th><th>Base jurídica</th><th>Categoría datos</th><th>Interesados</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>T-01</strong></td>
        <td>Registro y autenticación de emisores</td>
        <td>FacturasApp S.L.</td>
        <td>Gestión de acceso a la plataforma</td>
        <td>RGPD Art. 6.1(b) — ejecución contrato</td>
        <td>Identificativos, económicos, NIF/CIF</td>
        <td>Personas físicas y representantes de personas jurídicas</td>
      </tr>
      <tr>
        <td><strong>T-02</strong></td>
        <td>Gestión del perfil de la empresa emisora</td>
        <td>FacturasApp S.L.</td>
        <td>Configuración y personalización del tenant</td>
        <td>RGPD Art. 6.1(b) — ejecución contrato</td>
        <td>Identificativos, dirección fiscal, datos comerciales</td>
        <td>Autónomos y administradores de empresas</td>
      </tr>
      <tr>
        <td><strong>T-03</strong></td>
        <td>Gestión del catálogo de clientes (receptores)</td>
        <td>Emisor (responsable) / FacturasApp S.L. (encargado)</td>
        <td>Cumplimentación automática de facturas</td>
        <td>RGPD Art. 6.1(b) para personas jurídicas; Art. 6.1(b)/(f) para personas físicas</td>
        <td>Identificativos, dirección, NIF/CIF, contacto</td>
        <td>Clientes personas físicas y jurídicas del emisor</td>
      </tr>
      <tr>
        <td><strong>T-04</strong></td>
        <td>Emisión y gestión de facturas</td>
        <td>Emisor (responsable) / FacturasApp S.L. (encargado)</td>
        <td>Facturación, cumplimiento RD 1619/2012</td>
        <td>RGPD Art. 6.1(c) — obligación legal</td>
        <td>Identificativos, económico-financieros, NIF fiscal</td>
        <td>Emisores y receptores de facturas</td>
      </tr>
      <tr>
        <td><strong>T-05</strong></td>
        <td>Registro VeriFactu (ledger inmutable)</td>
        <td>Emisor (responsable) / FacturasApp S.L. (encargado)</td>
        <td>Cumplimiento RD 1007/2023 (VeriFactu)</td>
        <td>RGPD Art. 6.1(c) — obligación legal</td>
        <td>Fiscales, económicos, huella hash</td>
        <td>Emisores y receptores de facturas</td>
      </tr>
      <tr>
        <td><strong>T-06</strong></td>
        <td>Transmisión de registros a la AEAT</td>
        <td>Emisor (responsable) / FacturasApp S.L. (encargado)</td>
        <td>Cumplimiento Ley 11/2021 y RD 1007/2023</td>
        <td>RGPD Art. 6.1(c) — obligación legal</td>
        <td>Fiscales, NIF, importes, hash</td>
        <td>Emisores y receptores</td>
      </tr>
      <tr>
        <td><strong>T-07</strong></td>
        <td>Registro de logs de auditoría</td>
        <td>FacturasApp S.L.</td>
        <td>Seguridad, trazabilidad, RGPD Art. 5.2</td>
        <td>RGPD Art. 6.1(c)/(f) — obligación legal e interés legítimo</td>
        <td>Identificativos, IPs, acciones, timestamps</td>
        <td>Usuarios del sistema (empleados del emisor)</td>
      </tr>
      <tr>
        <td><strong>T-08</strong></td>
        <td>Exportación de datos (portabilidad)</td>
        <td>FacturasApp S.L.</td>
        <td>Ejercicio de derecho RGPD Art. 20</td>
        <td>RGPD Art. 6.1(b) — ejecución contrato</td>
        <td>Todos los datos del tenant</td>
        <td>Emisor registrado</td>
      </tr>
      <tr>
        <td><strong>T-09</strong></td>
        <td>Almacenamiento de certificado FNMT cifrado</td>
        <td>FacturasApp S.L.</td>
        <td>mTLS para conexión con AEAT</td>
        <td>RGPD Art. 6.1(b)/(c) — contrato y obligación legal</td>
        <td>Datos del certificado digital (NIF, nombre)</td>
        <td>Emisores registrados</td>
      </tr>
    </tbody>
  </table>
</div>

<!-- ══════════════════════════════════════════════════════════
     SECCIÓN 4 — NECESIDAD Y PROPORCIONALIDAD
════════════════════════════════════════════════════════════ -->
<div class="content pb">
  <div class="section-number">Sección 4</div>
  <h2>Necesidad y proporcionalidad</h2>

  <h3>4.1 Base jurídica por tratamiento</h3>

  <h4>Tratamientos T-04, T-05, T-06 — Obligación legal (Art. 6.1.c)</h4>
  <p>La emisión de facturas, el registro VeriFactu y la transmisión a la AEAT son obligaciones legales directas establecidas por:</p>
  <ul>
    <li><strong>Real Decreto 1619/2012</strong> — Reglamento de facturación: obligación de emitir y conservar facturas.</li>
    <li><strong>Real Decreto 1007/2023</strong> — Reglamento VeriFactu: obligación de registro inmutable y envío a la AEAT.</li>
    <li><strong>Ley 11/2021</strong> — Medidas de prevención y lucha contra el fraude fiscal: obligación de uso de sistemas informáticos que garanticen la integridad de los registros.</li>
    <li><strong>Ley 37/1992 (LIVA)</strong> — Obligación de documentar las operaciones sujetas a IVA.</li>
  </ul>
  <p>Para estos tratamientos <strong>no cabe negativa por parte del interesado</strong>, ya que su base es una obligación legal que prevalece sobre el interés particular.</p>

  <h4>Tratamientos T-01, T-02, T-08 — Ejecución de contrato (Art. 6.1.b)</h4>
  <p>El registro del emisor y la gestión de su perfil son estrictamente necesarios para la prestación del servicio contratado. Sin estos datos no es posible identificar al emisor, validar su NIF/CIF ante la AEAT ni emitir facturas válidas.</p>

  <h4>Tratamiento T-07 — Obligación legal e interés legítimo (Art. 6.1.c/f)</h4>
  <p>El registro de logs de auditoría responde a la obligación de demostrar el cumplimiento (RGPD Art. 5.2 — principio de responsabilidad proactiva) y al interés legítimo de FacturasApp en la seguridad de la plataforma. Se ha realizado la ponderación de intereses: los registros son necesarios, proporcionales y no lesivos para los derechos fundamentales de los interesados, dado que se limitan al contexto profesional.</p>

  <h3>4.2 Minimización y exactitud (RGPD Art. 5.1.c y 5.1.d)</h3>
  <p>El sistema aplica los siguientes principios de minimización:</p>
  <ul>
    <li>El hash del refresh token (no el token en claro) se almacena en BD — principio de minimización aplicado a credenciales de sesión.</li>
    <li>Los logs de auditoría registran solo el prefijo de 16 caracteres del hash VeriFactu, no el hash completo.</li>
    <li>Los teléfonos y direcciones de los emisores son opcionales.</li>
    <li>Los clientes (receptores) pueden crearse sin email ni teléfono cuando no son estrictamente necesarios.</li>
    <li>Las contraseñas nunca se almacenan en claro; solo el hash PBKDF2-SHA256 con salt aleatorio de 16 bytes.</li>
  </ul>

  <div class="box box-yellow">
    <div class="box-title">⚠ Pendiente de mejora — Minimización en logs</div>
    Las direcciones IP se almacenan en los registros de auditoría (datos personales per RGPD considerando 30).
    Se recomienda valorar la pseudonimización de IPs (enmascarar el último octeto en IPv4) para los registros
    que superen los 30 días, reservando la IP completa para incidentes de seguridad documentados.
  </div>

  <h3>4.3 Limitación de la finalidad (RGPD Art. 5.1.b)</h3>
  <p>Los datos recogidos para cada tratamiento se utilizan exclusivamente para los fines declarados. El sistema garantiza la separación mediante:</p>
  <ul>
    <li><strong>Aislamiento multi-tenant por IssuerId</strong>: todas las consultas incluyen <code>WHERE issuer_id = @issuerId</code>, impidiendo el acceso cruzado entre tenants.</li>
    <li><strong>JWT con claim <code>tenantId</code></strong>: el token de acceso vincula la sesión al tenant del emisor.</li>
    <li>No se realizan análisis de comportamiento, perfilado publicitario ni cesiones a terceros con fines distintos a los declarados.</li>
  </ul>

  <h3>4.4 Plazos de conservación (RGPD Art. 5.1.e)</h3>
  <table>
    <thead><tr><th>Dato</th><th>Plazo</th><th>Base legal</th><th>Implementación técnica</th></tr></thead>
    <tbody>
      <tr><td>Registros VeriFactu (ledger)</td><td>6 años desde el 31-dic del ejercicio de emisión</td><td>CCom Art. 30 (>LGT Art. 66)</td><td>Columna <code>retain_until</code> calculada desde fin de ejercicio fiscal. Inmutabilidad de BD garantizada por trigger PostgreSQL.</td></tr>
      <tr><td>Facturas</td><td>6 años desde el 31-dic del ejercicio de emisión</td><td>CCom Art. 30; RD 1619/2012 Art. 19</td><td>Columna <code>retain_until</code>. No eliminables tras emisión (estado máquina).</td></tr>
      <tr><td>Datos del emisor (perfil)</td><td>Mientras activo + 6 años</td><td>CCom Art. 30 (datos contables)</td><td>Soft-delete; retención garantizada por servicio de retención.</td></tr>
      <tr><td>Datos del receptor (cliente)</td><td>6 años desde última factura</td><td>CCom Art. 30</td><td>Soft-delete + <code>retain_until</code> actualizado en cada factura.</td></tr>
      <tr><td>Logs de auditoría</td><td>4 años</td><td>RGPD Art. 5.2 + interés legítimo proporcionado</td><td>RetentionComplianceService — servicio background de purga automática.</td></tr>
      <tr><td>Refresh tokens</td><td>30 días desde emisión</td><td>Interés legítimo (seguridad)</td><td>Campo <code>refresh_token_expires_at</code>; validación en cada uso.</td></tr>
    </tbody>
  </table>
</div>

<!-- ══════════════════════════════════════════════════════════
     SECCIÓN 5 — RIESGOS
════════════════════════════════════════════════════════════ -->
<div class="content pb">
  <div class="section-number">Sección 5</div>
  <h2>Identificación y evaluación de riesgos</h2>

  <h3>5.1 Metodología de valoración</h3>
  <p>Cada riesgo se evalúa en dos dimensiones:</p>
  <ul>
    <li><strong>Probabilidad</strong>: 1 (muy baja) — 4 (muy alta)</li>
    <li><strong>Impacto</strong>: 1 (leve) — 4 (muy grave)</li>
  </ul>
  <p>El <strong>nivel de riesgo inherente</strong> = Probabilidad × Impacto. El <strong>riesgo residual</strong> se calcula tras aplicar las medidas de mitigación descritas en la Sección 6.</p>

  <table>
    <thead><tr><th>Puntuación</th><th>Nivel</th><th>Acción requerida</th></tr></thead>
    <tbody>
      <tr><td>12–16</td><td><span class="risk-critical">CRÍTICO</span></td><td>Tratamiento no permitido sin medidas inmediatas. Posible consulta previa a AEPD.</td></tr>
      <tr><td>8–11</td><td><span class="risk-high">ALTO</span></td><td>Medidas de mitigación obligatorias antes del lanzamiento.</td></tr>
      <tr><td>4–7</td><td><span class="risk-medium">MEDIO</span></td><td>Medidas recomendadas en el plan de acción.</td></tr>
      <tr><td>1–3</td><td><span class="risk-low">BAJO</span></td><td>Riesgo aceptable. Monitorización periódica.</td></tr>
    </tbody>
  </table>

  <h3>5.2 Catálogo de riesgos</h3>

  <table>
    <thead>
      <tr>
        <th>ID</th><th>Amenaza</th><th>Descripción</th><th>Afectados</th><th>Prob.</th><th>Impacto</th><th>Riesgo inherente</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>R-01</strong></td>
        <td>Acceso no autorizado a la BD</td>
        <td>Un atacante obtiene acceso directo a PostgreSQL (credenciales comprometidas, misconfiguration) y extrae facturas, NIFs y datos económicos de todos los tenants.</td>
        <td>Todos los emisores y receptores</td>
        <td class="td-center">2</td>
        <td class="td-center">4</td>
        <td class="td-center"><span class="risk-high">ALTO (8)</span></td>
      </tr>
      <tr>
        <td><strong>R-02</strong></td>
        <td>Compromiso de credenciales de usuario (fuerza bruta)</td>
        <td>Un atacante realiza ataques de diccionario o credential stuffing contra el endpoint de login para tomar control de cuentas.</td>
        <td>Emisores individuales</td>
        <td class="td-center">3</td>
        <td class="td-center">3</td>
        <td class="td-center"><span class="risk-high">ALTO (9)</span></td>
      </tr>
      <tr>
        <td><strong>R-03</strong></td>
        <td>Pérdida de integridad del ledger VeriFactu</td>
        <td>Manipulación del ContentJson de un registro sin actualizar el ContentHash, generando evidencia fiscal inválida que pasa verificación de cadena.</td>
        <td>Emisores; AEAT; Hacienda</td>
        <td class="td-center">2</td>
        <td class="td-center">4</td>
        <td class="td-center"><span class="risk-high">ALTO (8)</span></td>
      </tr>
      <tr>
        <td><strong>R-04</strong></td>
        <td>Rotura de cadena hash por concurrencia</td>
        <td>Dos usuarios del mismo emisor emiten facturas simultáneamente y ambos registros referencian el mismo PreviousHash, rompiendo la cadena VeriFactu.</td>
        <td>Emisores; cumplimiento VeriFactu</td>
        <td class="td-center">3</td>
        <td class="td-center">4</td>
        <td class="td-center"><span class="risk-critical">CRÍTICO (12)</span></td>
      </tr>
      <tr>
        <td><strong>R-05</strong></td>
        <td>Exfiltración mediante IDOR (acceso a datos de otro tenant)</td>
        <td>Un usuario autenticado manipula IDs en la URL para acceder a facturas o datos de clientes de otros emisores.</td>
        <td>Todos los tenants</td>
        <td class="td-center">2</td>
        <td class="td-center">4</td>
        <td class="td-center"><span class="risk-high">ALTO (8)</span></td>
      </tr>
      <tr>
        <td><strong>R-06</strong></td>
        <td>Compromiso del certificado FNMT almacenado</td>
        <td>El atacante obtiene el blob cifrado del certificado FNMT y la clave maestra de cifrado AES, permitiéndole suplantar la identidad del emisor ante la AEAT.</td>
        <td>Emisores con certificado en BD</td>
        <td class="td-center">1</td>
        <td class="td-center">4</td>
        <td class="td-center"><span class="risk-medium">MEDIO (4)</span></td>
      </tr>
      <tr>
        <td><strong>R-07</strong></td>
        <td>Robo de token JWT</td>
        <td>Interceptación o robo del access token JWT (p.ej. via XSS), permitiendo acceso a la cuenta sin contraseña.</td>
        <td>Emisores individuales</td>
        <td class="td-center">2</td>
        <td class="td-center">3</td>
        <td class="td-center"><span class="risk-medium">MEDIO (6)</span></td>
      </tr>
      <tr>
        <td><strong>R-08</strong></td>
        <td>Pérdida de datos por fallo de infraestructura</td>
        <td>Fallo catastrófico del servidor de BD sin backup, resultando en pérdida permanente de registros fiscales (obligación de conservación 6 años).</td>
        <td>Todos los emisores; obligación legal</td>
        <td class="td-center">2</td>
        <td class="td-center">4</td>
        <td class="td-center"><span class="risk-high">ALTO (8)</span></td>
      </tr>
      <tr>
        <td><strong>R-09</strong></td>
        <td>Inyección SQL / NoSQL</td>
        <td>Parámetros no saneados en queries EF Core permiten exfiltrar o modificar datos de la BD.</td>
        <td>Todos los tenants</td>
        <td class="td-center">1</td>
        <td class="td-center">4</td>
        <td class="td-center"><span class="risk-medium">MEDIO (4)</span></td>
      </tr>
      <tr>
        <td><strong>R-10</strong></td>
        <td>Violación de derechos RGPD por retención excesiva</td>
        <td>Los logs de auditoría o datos de usuarios inactivos no se purgan en plazo, incumpliendo el principio de limitación de conservación (Art. 5.1.e).</td>
        <td>Usuarios del sistema</td>
        <td class="td-center">2</td>
        <td class="td-center">2</td>
        <td class="td-center"><span class="risk-medium">MEDIO (4)</span></td>
      </tr>
      <tr>
        <td><strong>R-11</strong></td>
        <td>Incumplimiento del derecho de supresión (Art. 17)</td>
        <td>Un receptor solicita la eliminación de sus datos. El sistema no tiene flujo para gestionar la solicitud ni comunicar la base de retención legal fiscal, exponiendo al responsable a reclamación.</td>
        <td>Receptores personas físicas</td>
        <td class="td-center">3</td>
        <td class="td-center">2</td>
        <td class="td-center"><span class="risk-medium">MEDIO (6)</span></td>
      </tr>
      <tr>
        <td><strong>R-12</strong></td>
        <td>Brecha de seguridad (data breach) sin notificación</td>
        <td>Un acceso no autorizado o fuga de datos no es detectado y/o no se notifica a la AEPD en 72 horas conforme a RGPD Art. 33.</td>
        <td>Todos los interesados</td>
        <td class="td-center">2</td>
        <td class="td-center">3</td>
        <td class="td-center"><span class="risk-medium">MEDIO (6)</span></td>
      </tr>
      <tr>
        <td><strong>R-13</strong></td>
        <td>Envío duplicado a AEAT por escalado horizontal</td>
        <td>En despliegue multi-instancia, dos workers VeriFactu procesan el mismo registro simultáneamente enviando dos SOAP a la AEAT.</td>
        <td>Cumplimiento fiscal del emisor</td>
        <td class="td-center">3</td>
        <td class="td-center">3</td>
        <td class="td-center"><span class="risk-high">ALTO (9)</span></td>
      </tr>
      <tr>
        <td><strong>R-14</strong></td>
        <td>Indisponibilidad del servicio (DoS)</td>
        <td>Ataque de denegación de servicio impide la emisión de facturas, incumpliendo plazos fiscales de los emisores.</td>
        <td>Todos los emisores</td>
        <td class="td-center">2</td>
        <td class="td-center">2</td>
        <td class="td-center"><span class="risk-medium">MEDIO (4)</span></td>
      </tr>
    </tbody>
  </table>

  <h3>5.3 Mapa de riesgos residuales</h3>
  <p>Tras aplicar las medidas de la Sección 6:</p>
  <table>
    <thead><tr><th>ID</th><th>Riesgo inherente</th><th>Medidas aplicadas</th><th>Riesgo residual</th></tr></thead>
    <tbody>
      <tr><td>R-01</td><td><span class="risk-high">ALTO (8)</span></td><td>Cifrado BD, red privada, credenciales secretas gestionadas, acceso restringido</td><td><span class="risk-low">BAJO (2)</span></td></tr>
      <tr><td>R-02</td><td><span class="risk-high">ALTO (9)</span></td><td>Rate limiting 5/15min, PBKDF2 100k iter, bloqueo en producción</td><td><span class="risk-low">BAJO (3)</span></td></tr>
      <tr><td>R-03</td><td><span class="risk-high">ALTO (8)</span></td><td>VF-001 corregido: VerifyChain recomputa hash desde ContentJson</td><td><span class="risk-low">BAJO (2)</span></td></tr>
      <tr><td>R-04</td><td><span class="risk-critical">CRÍTICO (12)</span></td><td>CONC-001 corregido: pg_advisory_xact_lock serializa escrituras por emisor</td><td><span class="risk-low">BAJO (2)</span></td></tr>
      <tr><td>R-05</td><td><span class="risk-high">ALTO (8)</span></td><td>Todas las queries filtran por IssuerId del JWT; tests de aislamiento</td><td><span class="risk-low">BAJO (2)</span></td></tr>
      <tr><td>R-06</td><td><span class="risk-medium">MEDIO (4)</span></td><td>AES-256-GCM + MasterKey en variables de entorno; EphemeralKeySet</td><td><span class="risk-low">BAJO (1)</span></td></tr>
      <tr><td>R-07</td><td><span class="risk-medium">MEDIO (6)</span></td><td>JWT 15min, refresh HttpOnly, CSP restrictiva, HSTS 365d</td><td><span class="risk-low">BAJO (2)</span></td></tr>
      <tr><td>R-08</td><td><span class="risk-high">ALTO (8)</span></td><td><strong>Pendiente</strong>: política de backups aún no implementada</td><td><span class="risk-high">ALTO (8)</span></td></tr>
      <tr><td>R-09</td><td><span class="risk-medium">MEDIO (4)</span></td><td>EF Core parametrizado; raw SQL con NpgsqlParameter tipado; CodeQL CI</td><td><span class="risk-low">BAJO (1)</span></td></tr>
      <tr><td>R-10</td><td><span class="risk-medium">MEDIO (4)</span></td><td>RetentionComplianceService automático; RetainUntil en BD</td><td><span class="risk-low">BAJO (1)</span></td></tr>
      <tr><td>R-11</td><td><span class="risk-medium">MEDIO (6)</span></td><td><strong>Parcial</strong>: proceso manual de respuesta a solicitudes Art. 17 pendiente</td><td><span class="risk-medium">MEDIO (4)</span></td></tr>
      <tr><td>R-12</td><td><span class="risk-medium">MEDIO (6)</span></td><td>Serilog estructurado; procedimiento de notificación a AEPD pendiente de formalizar</td><td><span class="risk-medium">MEDIO (4)</span></td></tr>
      <tr><td>R-13</td><td><span class="risk-high">ALTO (9)</span></td><td>AEAT-001 corregido: ConcurrentDictionary _inFlight; máquina de estados</td><td><span class="risk-low">BAJO (3)</span></td></tr>
      <tr><td>R-14</td><td><span class="risk-medium">MEDIO (4)</span></td><td>Rate limiting; HSTS; infraestructura cloud con CDN/WAF recomendado</td><td><span class="risk-low">BAJO (2)</span></td></tr>
    </tbody>
  </table>

  <div class="box box-red">
    <div class="box-title">⚠ Riesgos residuales no aceptables antes del lanzamiento</div>
    <strong>R-08 (ALTO)</strong>: La ausencia de una política de backups documentada y testada mantiene el riesgo residual en nivel ALTO.
    Los registros VeriFactu tienen obligación legal de conservación de 6 años (CCom Art. 30) y su pérdida
    constituiría una infracción grave. <strong>Este riesgo debe mitigarse antes del lanzamiento en producción.</strong>
  </div>
</div>

<!-- ══════════════════════════════════════════════════════════
     SECCIÓN 6 — MEDIDAS DE MITIGACIÓN
════════════════════════════════════════════════════════════ -->
<div class="content pb">
  <div class="section-number">Sección 6</div>
  <h2>Medidas de mitigación</h2>

  <h3>6.1 Medidas técnicas implementadas</h3>

  <h4>Autenticación y control de acceso</h4>
  <ul>
    <li><strong>JWT Bearer (HS256)</strong> con expiración de 15 minutos. ClockSkew de 30 segundos.</li>
    <li><strong>Refresh token</strong>: 64 bytes aleatorios (CSPRNG), almacenado como hash SHA-256 en BD. Cookie HttpOnly + Secure + SameSite=Strict. Expiración 30 días.</li>
    <li><strong>PBKDF2-SHA256</strong> con 100.000 iteraciones y salt de 16 bytes (NIST SP 800-132 compliant).</li>
    <li><strong>Comparación timing-safe</strong> (<code>CryptographicOperations.FixedTimeEquals</code>) para prevenir timing attacks.</li>
    <li><strong>Rate limiting</strong>: 5 intentos / 15 min en endpoints de autenticación (por IP).</li>
    <li><strong>Validación de NIF/CIF</strong> en el registro — previene inscripciones con identidades inexistentes.</li>
  </ul>

  <h4>Cifrado y protección de datos en reposo</h4>
  <ul>
    <li><strong>Contraseñas</strong>: solo hash PBKDF2, nunca en claro.</li>
    <li><strong>Certificados FNMT</strong>: AES-256-GCM con nonce aleatorio de 12 bytes y tag de autenticación de 16 bytes. Clave maestra de 256 bits en variable de entorno (nunca en código).</li>
    <li><strong>Columnas sensibles</strong>: base de datos PostgreSQL 16 con cifrado de volumen recomendado a nivel de infraestructura.</li>
    <li><strong>EphemeralKeySet</strong>: los certificados cargados desde BD no se persisten en el almacén de certificados del SO.</li>
  </ul>

  <h4>Cifrado en tránsito</h4>
  <ul>
    <li><strong>TLS 1.2/1.3</strong> en todas las comunicaciones.</li>
    <li><strong>HSTS</strong> con preload, IncludeSubDomains, MaxAge 365 días.</li>
    <li><strong>mTLS</strong> con certificado FNMT para la conexión con la AEAT.</li>
    <li><strong>HTTPS enforced</strong> en producción (<code>UseHttpsRedirection</code>).</li>
  </ul>

  <h4>Headers de seguridad HTTP</h4>
  <ul>
    <li><code>Content-Security-Policy</code>: default-src 'self'; frame-ancestors 'none'; base-uri 'self'.</li>
    <li><code>X-Frame-Options: DENY</code> — previene clickjacking.</li>
    <li><code>X-Content-Type-Options: nosniff</code> — previene MIME sniffing.</li>
    <li><code>Referrer-Policy: strict-origin-when-cross-origin</code>.</li>
    <li><code>Permissions-Policy</code>: geolocation=(), microphone=(), camera=(), payment=().</li>
  </ul>

  <h4>Integridad del ledger VeriFactu</h4>
  <ul>
    <li><strong>Inmutabilidad triple capa</strong>: (1) Repository solo expone Add, (2) DbContext.SaveChanges intercepta modificaciones de columnas fiscales, (3) trigger PostgreSQL BEFORE UPDATE/DELETE.</li>
    <li><strong>Cadena hash SHA-256</strong> conforme a RD 1007/2023 Anexo I. Cada registro referencia el hash del anterior.</li>
    <li><strong>VerifyChain</strong> recomputa el ContentHash desde los campos del ContentJson para detectar manipulaciones.</li>
    <li><strong>pg_advisory_xact_lock</strong> por emisor serializa las escrituras concurrentes al ledger.</li>
  </ul>

  <h4>Aislamiento multi-tenant</h4>
  <ul>
    <li>Todas las queries de negocio filtran por <code>IssuerId</code> extraído del claim <code>tenantId</code> del JWT.</li>
    <li>Restricciones de FK en BD garantizan que líneas, registros y clientes pertenezcan al emisor correcto.</li>
    <li>Los tests de integración deben incluir casos de cruce de tenants (pendiente — ver Plan de Acción).</li>
  </ul>

  <h4>Auditoría y trazabilidad</h4>
  <ul>
    <li>Registro inmutable de cada acción fiscal: emisión, cancelación, rectificación, envío a AEAT.</li>
    <li>Cada entrada incluye: UserId, UserEmail, IpAddress, UserAgent, timestamp UTC, cambios JSON.</li>
    <li>Serilog con rolling files (30 días local) y enrichment (MachineName, EnvironmentName).</li>
  </ul>

  <h3>6.2 Medidas organizativas</h3>
  <ul>
    <li><strong>Política de secrets</strong>: las claves JWT, MasterKey AES, connection strings y NIF de fabricante AEAT se configuran exclusivamente mediante variables de entorno o gestor de secretos (AWS Secrets Manager / Azure Key Vault). El arranque en producción bloquea si detecta placeholders.</li>
    <li><strong>Segregación de entornos</strong>: Development (endpoint AEAT testing, demo account activa) y Production (endpoint AEAT producción, demo deshabilitada).</li>
    <li><strong>CI/CD con seguridad integrada</strong>: CodeQL (SAST para C# y JavaScript), Gitleaks (escaneo de secrets en historial git), npm audit (dependencias vulnerables).</li>
    <li><strong>Acceso a producción</strong>: principio de mínimo privilegio — el personal con acceso a la BD de producción debe estar documentado y revisado periódicamente.</li>
    <li><strong>Formación</strong>: el equipo de desarrollo debe recibir formación en RGPD y seguridad de datos con carácter previo al lanzamiento.</li>
    <li><strong>Acuerdos de confidencialidad</strong>: todo el personal con acceso a datos de producción debe tener firmado un NDA.</li>
    <li><strong>Procedimiento de gestión de brechas</strong>: debe elaborarse el protocolo de detección, evaluación, notificación a AEPD (72h — RGPD Art. 33) y comunicación a interesados (Art. 34).</li>
  </ul>

  <h3>6.3 Derechos de los interesados</h3>
  <table>
    <thead><tr><th>Derecho</th><th>Art. RGPD</th><th>Implementación actual</th><th>Estado</th></tr></thead>
    <tbody>
      <tr><td>Acceso</td><td>Art. 15</td><td>Endpoint <code>GET /api/v1/issuers/{id}/export</code> exporta todos los datos del tenant en JSON</td><td><span class="risk-low">Implementado</span></td></tr>
      <tr><td>Portabilidad</td><td>Art. 20</td><td>Mismo endpoint de exportación — formato JSON estructurado y legible por máquina</td><td><span class="risk-low">Implementado</span></td></tr>
      <tr><td>Rectificación</td><td>Art. 16</td><td>Los datos del perfil del emisor son editables. Los datos fiscales (facturas emitidas) son inmutables por ley — se comunica al usuario</td><td><span class="risk-low">Implementado</span></td></tr>
      <tr><td>Supresión</td><td>Art. 17</td><td>Los datos fiscales no pueden eliminarse (CCom Art. 30 / LGT Art. 66). El sistema debe implementar un flujo de gestión de solicitudes que documente la respuesta y la base de excepción legal</td><td><span class="risk-medium">Pendiente (proceso manual)</span></td></tr>
      <tr><td>Oposición</td><td>Art. 21</td><td>No aplica a tratamientos con base en obligación legal (T-04, T-05, T-06). Para T-07 (logs): procedimiento de revisión pendiente</td><td><span class="risk-medium">Parcial</span></td></tr>
      <tr><td>Limitación del tratamiento</td><td>Art. 18</td><td>Procedimiento de gestión manual pendiente de formalizar</td><td><span class="risk-medium">Pendiente</span></td></tr>
      <tr><td>Información (transparencia)</td><td>Art. 13/14</td><td>Política de privacidad en frontend (/privacy). Cláusula informativa incluida en XML Facturae generado</td><td><span class="risk-low">Implementado</span></td></tr>
    </tbody>
  </table>
</div>

<!-- ══════════════════════════════════════════════════════════
     SECCIÓN 7 — PLAN DE ACCIÓN
════════════════════════════════════════════════════════════ -->
<div class="content pb">
  <div class="section-number">Sección 7</div>
  <h2>Plan de acción y seguimiento</h2>

  <p>Las siguientes acciones son necesarias antes del lanzamiento en producción. Las acciones marcadas como <strong>BLOQUEANTE</strong> impiden el lanzamiento.</p>

  <table>
    <thead>
      <tr><th>ID</th><th>Acción</th><th>Riesgos mitigados</th><th>Responsable</th><th>Plazo</th><th>Prioridad</th></tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>A-01</strong></td>
        <td>Implementar política de backups automatizados de PostgreSQL (WAL archiving o pg_basebackup diario). Documentar RTO/RPO. Testear restore al menos una vez al mes.</td>
        <td>R-08</td>
        <td>DevOps</td>
        <td>Antes de lanzamiento</td>
        <td><span class="risk-critical">BLOQUEANTE</span></td>
      </tr>
      <tr>
        <td><strong>A-02</strong></td>
        <td>Registrar el SIF (Sistema Informático de Facturación) en la AEAT y configurar <code>AEAT:SoftwareNif</code> con el NIF real del fabricante (Orden HAC/1177/2024 Art. 8).</td>
        <td>VF-002</td>
        <td>Legal / Dirección</td>
        <td>Antes de lanzamiento</td>
        <td><span class="risk-critical">BLOQUEANTE</span></td>
      </tr>
      <tr>
        <td><strong>A-03</strong></td>
        <td>Elaborar procedimiento escrito de gestión de brechas de seguridad: detección, evaluación de impacto, notificación a AEPD en 72h, comunicación a interesados.</td>
        <td>R-12</td>
        <td>DPO / Legal</td>
        <td>Antes de lanzamiento</td>
        <td><span class="risk-high">ALTO</span></td>
      </tr>
      <tr>
        <td><strong>A-04</strong></td>
        <td>Implementar flujo de gestión de solicitudes de derechos RGPD: registro de la solicitud, respuesta en 30 días, justificación de retención legal para Art. 17, acuse de recibo automático.</td>
        <td>R-11</td>
        <td>Dev / Legal</td>
        <td>Antes de lanzamiento</td>
        <td><span class="risk-high">ALTO</span></td>
      </tr>
      <tr>
        <td><strong>A-05</strong></td>
        <td>Elaborar y firmar el Contrato de Encargo de Tratamiento (CET/DPA) con el proveedor de infraestructura cloud. Verificar que los datos se almacenen en región UE/EEE.</td>
        <td>R-01</td>
        <td>Legal</td>
        <td>Antes de lanzamiento</td>
        <td><span class="risk-high">ALTO</span></td>
      </tr>
      <tr>
        <td><strong>A-06</strong></td>
        <td>Redactar el Registro de Actividades de Tratamiento (Art. 30 RGPD) completo y mantenerlo actualizado con cada nueva funcionalidad. Nombramiento formal del DPO si aplica (Art. 37).</td>
        <td>Accountability</td>
        <td>DPO / Legal</td>
        <td>Antes de lanzamiento</td>
        <td><span class="risk-high">ALTO</span></td>
      </tr>
      <tr>
        <td><strong>A-07</strong></td>
        <td>Añadir tests de integración para: aislamiento multi-tenant (cruce de IDs), IssueInvoiceCommandHandler bajo carga concurrente, VeriFactuSubmissionWorker con mocks AEAT.</td>
        <td>R-04, R-05</td>
        <td>Dev</td>
        <td>Antes de lanzamiento</td>
        <td><span class="risk-medium">MEDIO</span></td>
      </tr>
      <tr>
        <td><strong>A-08</strong></td>
        <td>Implementar logs centralizados (envío a Datadog, ELK o Azure Monitor) con retención de 90 días y alertas automáticas para eventos de seguridad (5xx en masa, rate-limit excedido, errores JWT).</td>
        <td>R-12</td>
        <td>DevOps</td>
        <td>Antes de lanzamiento</td>
        <td><span class="risk-medium">MEDIO</span></td>
      </tr>
      <tr>
        <td><strong>A-09</strong></td>
        <td>Implementar rate limiting distribuido (Redis) para entornos multi-instancia. El rate limiting actual es in-process y no se aplica consistentemente en escalado horizontal.</td>
        <td>R-02, R-14</td>
        <td>Dev</td>
        <td>Antes de escalar a multi-instancia</td>
        <td><span class="risk-medium">MEDIO</span></td>
      </tr>
      <tr>
        <td><strong>A-10</strong></td>
        <td>Añadir SELECT FOR UPDATE SKIP LOCKED en el worker VeriFactu para entornos multi-instancia, complementando el ConcurrentDictionary in-process ya implementado.</td>
        <td>R-13</td>
        <td>Dev</td>
        <td>Antes de escalar a multi-instancia</td>
        <td><span class="risk-medium">MEDIO</span></td>
      </tr>
      <tr>
        <td><strong>A-11</strong></td>
        <td>Valorar la pseudonimización de IPs en logs de auditoría después de 30 días (enmascarar último octeto IPv4 / últimos 80 bits IPv6).</td>
        <td>R-10</td>
        <td>Dev</td>
        <td>Primer trimestre tras lanzamiento</td>
        <td><span class="risk-low">BAJO</span></td>
      </tr>
      <tr>
        <td><strong>A-12</strong></td>
        <td>Revisión anual de esta DPIA, o ante cambios materiales en el tratamiento (nuevos tipos de datos, nuevas funcionalidades, nuevos encargados).</td>
        <td>Todos</td>
        <td>DPO</td>
        <td>Revisión anual (próxima: ${new Date(Date.now() + 365*24*60*60*1000).toLocaleDateString('es-ES', {month: 'long', year: 'numeric'})})</td>
        <td><span class="risk-low">BAJO</span></td>
      </tr>
    </tbody>
  </table>
</div>

<!-- ══════════════════════════════════════════════════════════
     SECCIÓN 8 — CONCLUSIONES
════════════════════════════════════════════════════════════ -->
<div class="content pb">
  <div class="section-number">Sección 8</div>
  <h2>Conclusiones y decisión</h2>

  <h3>Valoración global</h3>
  <p>El sistema FacturasApp SaaS presenta una arquitectura técnica sólida con controles de seguridad bien implementados. Los riesgos críticos identificados durante la evaluación técnica (race condition en la cadena hash, integridad del contenido VeriFactu, doble envío a AEAT) han sido <strong>corregidos en el código fuente</strong> antes de la elaboración de esta DPIA, lo que reduce significativamente el perfil de riesgo residual.</p>

  <p>Los tratamientos de datos personales se basan mayoritariamente en <strong>obligaciones legales</strong> (RD 1007/2023, RD 1619/2012, Ley 11/2021) que no requieren consentimiento del interesado y justifican plenamente la inmutabilidad de los registros fiscales. Los tratamientos basados en contrato (registro, gestión de perfil) son estrictamente necesarios para la prestación del servicio.</p>

  <h3>Riesgos residuales inaceptables</h3>
  <p>En el momento de redacción de esta DPIA, se identifican <strong>dos riesgos con nivel residual no aceptable</strong> que deben resolverse antes del lanzamiento en producción:</p>
  <ol>
    <li><strong>R-08 — Ausencia de política de backups (ALTO)</strong>: La pérdida de los registros VeriFactu por fallo de infraestructura constituiría una infracción de la obligación de conservación de 6 años.</li>
    <li><strong>A-02 — SoftwareNif AEAT sin registrar (BLOQUEANTE legal)</strong>: El envío a producción sin el NIF del fabricante registrado ante la AEAT vulnera la Orden HAC/1177/2024.</li>
  </ol>

  <h3>Decisión</h3>
  <div class="box box-yellow">
    <div class="box-title">⚠ LANZAMIENTO CONDICIONADO</div>
    El tratamiento puede iniciarse en producción una vez se completen las acciones A-01 y A-02 (backups y registro SIF en AEAT), que son bloqueantes. Las acciones A-03 a A-06 (gestión de brechas, derechos RGPD, DPA cloud, registro de actividades) deben completarse en el plazo máximo de 30 días desde el lanzamiento. El resto de acciones siguen el calendario indicado en la Sección 7.
  </div>

  <div class="box box-blue">
    <div class="box-title">Consulta previa a la AEPD (Art. 36 RGPD)</div>
    Dado que los riesgos residuales identificados son manejables mediante medidas técnicas y organizativas ya planificadas, y que la base legal principal del tratamiento es la obligación legal (Art. 6.1.c), <strong>no se considera necesaria la consulta previa a la AEPD</strong> en este momento. Si durante la implementación de las acciones pendientes se identificaran nuevos riesgos no mitigables, deberá reconsiderarse esta decisión.
  </div>

  <h3>Aprobación y firmas</h3>
  <div class="sig-block">
    <div class="sig-box">
      <strong>Responsable del Tratamiento</strong>
      Nombre: ___________________________<br/>
      Cargo: ___________________________<br/>
      Fecha: ___________________________<br/>
      Firma: ___________________________
    </div>
    <div class="sig-box">
      <strong>Delegado de Protección de Datos (DPO)</strong>
      Nombre: ___________________________<br/>
      Cargo: DPO<br/>
      Fecha: ___________________________<br/>
      Firma: ___________________________
    </div>
    <div class="sig-box">
      <strong>Responsable Técnico</strong>
      Nombre: ___________________________<br/>
      Cargo: CTO / Lead Developer<br/>
      Fecha: ___________________________<br/>
      Firma: ___________________________
    </div>
  </div>
</div>

<!-- ══════════════════════════════════════════════════════════
     ANEXO A — REGISTRO DE ACTIVIDADES (ART. 30)
════════════════════════════════════════════════════════════ -->
<div class="content pb">
  <div class="section-number">Anexo A</div>
  <h2>Registro de actividades de tratamiento (Art. 30 RGPD)</h2>

  <div class="box box-blue">
    Este anexo constituye el borrador del Registro de Actividades de Tratamiento (RAT) exigido por el RGPD Art. 30.
    Debe ser completado con los datos definitivos del responsable (NIF, dirección, DPO) antes del lanzamiento.
  </div>

  <h4>Datos del Responsable del Tratamiento</h4>
  <table>
    <tbody>
      <tr><td><strong>Nombre / Razón social</strong></td><td>FacturasApp S.L. (pendiente denominación definitiva)</td></tr>
      <tr><td><strong>NIF/CIF</strong></td><td>Pendiente de constitución</td></tr>
      <tr><td><strong>Dirección</strong></td><td>Pendiente</td></tr>
      <tr><td><strong>Email contacto</strong></td><td>soporte@facturas.app</td></tr>
      <tr><td><strong>Delegado de Protección de Datos</strong></td><td>Pendiente de designación (evaluar obligatoriedad Art. 37)</td></tr>
      <tr><td><strong>Representante en la UE</strong></td><td>No aplica (establecido en España)</td></tr>
    </tbody>
  </table>

  <h4>Actividades de tratamiento</h4>
  <table>
    <thead><tr><th>Actividad</th><th>Finalidad</th><th>Categorías de datos</th><th>Categorías de interesados</th><th>Destinatarios</th><th>Transferencias</th><th>Plazos supresión</th><th>Medidas seguridad</th></tr></thead>
    <tbody>
      <tr>
        <td>Gestión de emisores (registro, autenticación, perfil)</td>
        <td>Prestación del servicio SaaS</td>
        <td>Nombre, NIF/CIF, email, dirección, teléfono, hash contraseña</td>
        <td>Autónomos y representantes de empresas</td>
        <td>Ninguno externo (solo procesadores)</td>
        <td>Solo UE/EEE</td>
        <td>6 años desde cierre del ejercicio de baja</td>
        <td>PBKDF2, TLS, JWT, HSTS, rate limiting</td>
      </tr>
      <tr>
        <td>Gestión de clientes (receptores)</td>
        <td>Facturación por cuenta del emisor</td>
        <td>Nombre/razón social, NIF, dirección, email, teléfono</td>
        <td>Clientes del emisor (físicos y jurídicos)</td>
        <td>Emisor (acceso a sus propios datos)</td>
        <td>Solo UE/EEE</td>
        <td>6 años desde última factura</td>
        <td>Aislamiento tenant, TLS, JWT</td>
      </tr>
      <tr>
        <td>Emisión y conservación de facturas</td>
        <td>Cumplimiento RD 1619/2012 y RD 1007/2023</td>
        <td>NIF emisor/receptor, importes, fechas, líneas de detalle, huella VeriFactu</td>
        <td>Emisores y receptores de facturas</td>
        <td>AEAT (obligación legal), emisor</td>
        <td>Solo España (AEAT)</td>
        <td>6 años desde 31-dic del ejercicio de emisión — <strong>INMUTABLE</strong></td>
        <td>Hash chain VeriFactu, trigger BD, TLS, mTLS FNMT</td>
      </tr>
      <tr>
        <td>Logs de auditoría</td>
        <td>Accountability RGPD Art. 5.2, seguridad</td>
        <td>ID usuario, email, IP, User-Agent, acción, timestamp, cambios</td>
        <td>Usuarios del sistema</td>
        <td>Ninguno</td>
        <td>No</td>
        <td>4 años — purga automática</td>
        <td>Tabla inmutable, TLS, acceso restringido</td>
      </tr>
      <tr>
        <td>Certificados FNMT (almacenamiento)</td>
        <td>mTLS con AEAT</td>
        <td>Datos del certificado digital (NIF, nombre, clave privada cifrada)</td>
        <td>Emisores con certificado en plataforma</td>
        <td>AEAT (durante conexión)</td>
        <td>No</td>
        <td>Hasta renovación o baja del emisor</td>
        <td>AES-256-GCM, EphemeralKeySet, variable entorno</td>
      </tr>
    </tbody>
  </table>
</div>

<!-- ══════════════════════════════════════════════════════════
     ANEXO B — HISTORIAL DE REVISIONES
════════════════════════════════════════════════════════════ -->
<div class="content">
  <div class="section-number">Anexo B</div>
  <h2>Historial de revisiones</h2>

  <table>
    <thead><tr><th>Versión</th><th>Fecha</th><th>Autor</th><th>Descripción del cambio</th><th>Aprobado por</th></tr></thead>
    <tbody>
      <tr>
        <td>1.0</td>
        <td>${TODAY}</td>
        <td>Equipo técnico FacturasApp</td>
        <td>Versión inicial. Elaborada tras auditoría técnica y de cumplimiento del sistema. Incorpora correcciones de código previas al lanzamiento (CONC-001, VF-001, AEAT-001, AEAT-002, LOG-001, LEG-001, LEG-002).</td>
        <td>Pendiente de firma del Responsable del Tratamiento y DPO</td>
      </tr>
    </tbody>
  </table>

  <div class="box box-green" style="margin-top: 40px;">
    <div class="box-title">Próxima revisión obligatoria</div>
    Esta DPIA deberá revisarse en las siguientes circunstancias (RGPD Art. 35.11):<br/>
    • Anualmente, con carácter general.<br/>
    • Antes de implementar nuevas funcionalidades que impliquen nuevas categorías de datos o nuevos tratamientos.<br/>
    • Cuando se cambie de proveedor de infraestructura cloud o se produzca una transferencia internacional de datos.<br/>
    • Tras una brecha de seguridad significativa.<br/>
    • Cuando la AEPD publique nuevas directrices que afecten a este tipo de tratamiento.
  </div>
</div>

</body>
</html>`;

(async () => {
  const outputPath = path.join(__dirname, 'DPIA-FacturasApp-v1.0.pdf');

  console.log('Iniciando Chromium...');
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0' });

    console.log('Generando PDF...');
    await page.pdf({
      path: outputPath,
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: false,
      margin: { top: '15mm', right: '18mm', bottom: '18mm', left: '18mm' }
    });

    console.log('✅ PDF generado correctamente:', outputPath);
  } finally {
    await browser.close();
  }
})();
