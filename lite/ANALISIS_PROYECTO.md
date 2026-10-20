# Análisis del proyecto original y decisiones

Fecha del análisis: 20/10/2026 · Rama de trabajo: `feature/lite-presupuestos` (creada desde `develop`, árbol limpio).

## 1. Arquitectura original (inspeccionada en el código)

| Capa | Contenido real |
|---|---|
| `backend/` | .NET 8, Clean Architecture (Domain / Application / Infrastructure / API), CQRS con MediatR, EF Core 8 + PostgreSQL con ~30 migraciones, JWT + refresh tokens, MFA, OAuth Google, multi-tenant, roles (incl. SuperAdmin), SMTP, planes de suscripción (`FeatureGateService`), analítica, exportación RGPD, retención legal. |
| Fiscal avanzado | `HashService` (huella encadenada SHA‑256), `InvoiceRecord*`, `VeriFactuSubmissionWorker` (cola en segundo plano), `AEATService`, `CertificateStore/Protector` (certificado X.509 cifrado), `FacturaeXmlService`, `QrCodeService`. Según la memoria del proyecto, el envío SOAP real a la AEAT y la firma XAdES son **stubs/pendientes**. |
| PDF servidor | `PdfService` / `InvoicePdfDocument` (QuestPDF) y `GuestDocumentService`. |
| `frontend/` | React 18 + Vite 5 + TypeScript + Tailwind 3 (~19,6 k líneas en `src/`), React Query, Zustand, react-hook-form + zod, Radix, Framer Motion, Recharts, axios, xlsx, jsPDF + autotable. Dependencias de servidor: todas las páginas (salvo las legales) llaman a `/api/v1`. |
| Pruebas | Solo `backend/tests/Facturas.Tests` (NIF, hash, registro, líneas). Sin pruebas de frontend. |
| Despliegue | Requiere .NET runtime, PostgreSQL y un proxy `/api` (Vite proxy en desarrollo; `docker-compose.yml` en backend). **No es desplegable en hosting estático.** |

Funcionalidad inspeccionada (frontend): presupuestos y facturas (lista/crear/detalle/editar), clientes, productos, panel de analítica, libro de registros, ajustes de tenant (1 369 líneas), equipo/invitaciones, admin SuperAdmin, auth completa, landing, páginas legales, cookies. Ya existían `QuickInvoicePage`/`QuickQuotePage` públicas, pero **también dependían del backend** (`generateGuestInvoice`).

> No se ejecutó el backend .NET ni sus pruebas ni la compilación del frontend original en esta sesión: no son necesarios para el nuevo alcance y no se ha tocado su código.

## 2. Inventario y decisión

| Funcionalidad original | Categoría | Dónde | Decisión |
|---|---|---|---|
| Crear/editar presupuestos y facturas, líneas, IVA, descuentos | Imprescindible | `pages/{invoices,quotes}`, `LineItemsEditor` | **Reimplementado** en cliente (núcleo único para ambos tipos). El cálculo original usaba `Math.round(x*100)/100` con floats → sustituido por aritmética entera. |
| PDF (jsPDF + autotable) | Reutilizable | `utils/pdfExport.ts` (852 l.) | **Se conserva la biblioteca y la línea visual** (jsPDF 4.2.1 + autotable); generador nuevo desacoplado del backend (sin QR, códigos de verificación ni tipos F1/R1…). |
| Clientes / productos | Sustituible por solución local | `pages/counterparties`, `products` | Sustituido por **historial local aprendido** (autocompletado), sin catálogos que mantener. |
| Datos del emisor, logo, IBAN | Imprescindible | `TenantSettingsPage` | Reducido a una pantalla de Ajustes + onboarding de 1 minuto. |
| Series y numeración | Sujeta a revisión | `InvoiceSeries*` | Reimplementada **solo local**, con contador que nunca baja y avisos de límites. |
| Huella encadenada, cola de envío, certificado, XML Facturae, QR, libro de registros | Prescindible (decisión del usuario) | `Infrastructure/Services/*`, `pages/verifactu` | **Eliminada del producto**: el alcance es solo crear presupuestos y facturas. |
| Auth, MFA, OAuth, equipos, admin, planes, RGPD | Prescindible | `pages/auth|admin|settings/TeamTab`, `FeatureGate` | Eliminado del alcance (sin cuentas). |
| Analítica, dashboard, gráficas, export Excel | Prescindible | `AnalyticsPage`, `recharts`, `xlsx` | Eliminado. |
| Landing y legales (cookies, privacidad, términos) | Prescindible | `pages/landing`, `pages/legal` | Sustituido por una pantalla de inicio y una página «Ayuda y límites». La app no usa cookies ni analítica. |
| Importación/exportación | — | no existía | **Nuevo**: copia JSON versionada. |

## 3. Decisión técnica: reaprovechar React + TS + Vite + Tailwind, pero en un proyecto nuevo (`lite/`)

- El stack del frontend ya es el adecuado para una SPA estática; el bundle inicial resultante es **81 kB gzip** (+6 kB CSS) y jsPDF (129 kB gzip) se carga solo al descargar un PDF.
- El código existente no se podía «podar»: cada página acoplaba React Query + axios + JWT. Reescribir sobre un proyecto nuevo evitó arrastrar 20 dependencias (Radix, Framer Motion, react-hook-form, zod, React Query, axios, Recharts, xlsx, Google OAuth, jszip…).
- **Dependencias de producción finales: 5** (`react`, `react-dom`, `jspdf`, `jspdf-autotable`, `lucide-react`).
- El proyecto original **no se ha borrado ni modificado** (`backend/`, `frontend/` intactos): es trabajo del usuario y sirve de referencia. Puede eliminarse cuando se desee.

## 4. Arquitectura nueva

```
lite/src
  domain/    types · money (BigInt) · calc · nif · numbering · validation · docs (crear/duplicar/convertir)
  storage/   db (IndexedDB→localStorage→memoria) · store (React) · backup (JSON v1, sanea/migra/fusiona)
  intel/     suggestions (clientes, conceptos, notas, duplicados) — todo derivado del historial real
  pdf/       model (vista única) · buildPdf (jsPDF)        ← la vista previa HTML usa el mismo modelo
  features/  Home · Editor · LinesEditor · DocPreview · Settings · Onboarding · Info
  ui/        kit (campos, autocompletado ARIA, toasts, modales) · router por hash
scripts/     make-sw (service worker con precache versionado) · e2e · check-subfolder · render-pdf
tests/       vitest (42) — cálculo, NIF/IBAN, PDF real (texto, multipágina), numeración, copia, sugerencias, IndexedDB
```

Decisiones clave:
- **Dinero**: cadenas → enteros escalados (BigInt) → céntimos. Reglas de redondeo en `domain/calc.ts` y `LIMITACIONES.md`.
- **Persistencia**: IndexedDB (mucho más capacidad que localStorage, asíncrono) con degradación a localStorage y memoria (avisando al usuario); autoguardado de borradores; sincronización entre pestañas con `BroadcastChannel`.
- **Rutas por hash** (`#/doc/…`): funciona en cualquier hosting estático sin reglas de reescritura.
- **Vista previa = réplica HTML del PDF** a partir del mismo modelo de presentación (no la imagen del PDF: pdf.js añadiría ~1 MB). La paginación exacta solo existe en el PDF.
- **PWA mínima**: service worker propio (≈40 líneas) con precache versionado por hash de contenido y actualización **explícita** (aviso «Actualizar»), sin librerías.
- **Sin servicios externos**: tipografía Inter autoalojada, CSP `default-src 'self'` en `.htaccess`.

## 5. Riesgos técnicos y legales (resumen; detalle en `LIMITACIONES.md`)

1. Numeración **no verificable** entre dispositivos y manipulable localmente.
2. Datos solo en el navegador: pérdida por borrado de datos; sin cifrado en reposo.
3. Casos fiscales no cubiertos: recargo de equivalencia, IGIC/IPSI, inversión del sujeto pasivo, rectificativas, operaciones intracomunitarias específicas.
4. Fuentes PDF estándar: algunos alfabetos (polaco, rumano, griego…) se degradan a la letra más parecida.

## 6. Plan de pruebas (ejecutado; resultados en `PRUEBAS.md`)

Unitarias (cálculo, redondeo, NIF, numeración, copia, sugerencias, PDF con extracción de texto) · e2e en Chrome real contra el build de producción (flujos, persistencia, descargas, móvil/tablet, teclado, offline, peticiones externas) · subcarpeta · auditoría de dependencias.
