# Pruebas ejecutadas

Última ejecución completa: 20/10/2026, Windows 11, Node 24.14.1, npm 11.11, Chrome de Puppeteer 24.

| Comprobación | Comando | Resultado |
|---|---|---|
| Instalación reproducible | `npm install` (con `package-lock.json`) | OK |
| Tipos (TS estricto, sin variables sin usar) | `npm run typecheck` | OK, 0 errores |
| Pruebas unitarias | `npm test` | **42/42** en 4 archivos |
| Build de producción | `npm run build` | OK · 10 archivos precacheados · `dist/` ≈ 1,2 MB |
| End-to-end en Chrome real (build de producción) | `npm run e2e` | **40/40** |
| Publicación en subcarpeta + CSP real de `.htaccess` | `node scripts/check-subfolder.mjs` | OK: app montada, 0 respuestas ≥400, fuente cargada, PDF descargable, 0 violaciones CSP |
| Auditoría de dependencias de producción | `npm audit --omit=dev` | 0 vulnerabilidades |
| Peticiones a servicios externos | dentro del e2e | Ninguna (solo mismo origen) |
| Errores de consola | dentro del e2e | Ninguno |

**Linter:** el proyecto nuevo no incluye ESLint; la comprobación estática es `tsc` en modo estricto con `noUnusedLocals/Parameters`.

## Unitarias (`tests/`)

- **Cálculo** (`calc.test.ts`): una línea; varias líneas; varios IVA (21/10/4/0/exenta/no sujeta); descuentos (12,5 %, 100 %); cantidades fraccionarias (2,5; 0,333); precios de 4 decimales (0,0375); evitar errores de coma flotante (0,1×3; 19,99×3; 1,005×1000); redondeo half-up simétrico; IVA redondeado por grupo y no por línea; IRPF 7 % y 15 % sobre base total con redondeo; importe de 99.999.999,99 €; importes negativos; entradas inválidas; parseo `1.234,5` / `1,234.5` / basura; formato de miles en 4 cifras.
- **NIF/CIF/NIE/IBAN** (`nif.test.ts`).
- **Dominio** (`domain.test.ts`): numeración por serie/año/tipo, contador que no baja tras borrar, choque de números; presupuesto→factura sin alterar el presupuesto; duplicar; validaciones (obligatorias vs. avisos que no bloquean); sugerencias (sin historial no inventa nada, aprende clientes/conceptos, no fusiona clientes distintos de nombre parecido, mismo NIF actualiza la ficha, notas habituales); copia de seguridad (ida y vuelta sin pérdida, rechazo de archivos inválidos/versión futura, saneado de datos hostiles, fusión no destructiva); persistencia IndexedDB (guardar, reabrir, recuperar, borrar).
- **PDF real** (`pdf.test.ts`, texto extraído con pdf.js): acentos, ñ, €, totales exactos; presupuesto distinguible de factura; **120 líneas → varias páginas, cabecera repetida en cada una, ninguna línea perdida, totales solo en la última, «Página n de N»**; importes y descripciones extremos; sustitución de caracteres no soportados.

## End-to-end (`scripts/e2e.mjs`, Chrome 1366×900, 820×1180 y 390×844)

Onboarding · presupuesto con 2 conceptos (total 1.041,21 € calculado en vivo) · vista previa con los mismos datos · descarga de PDF y comprobación de su texto · persistencia tras recargar y en pestaña nueva · autocompletado de cliente · sugerencia de concepto con precio anterior visible · IRPF 15 % (848,00 €) · emisión de factura con confirmación, PDF con importes correctos y factura bloqueada · conversión presupuesto→factura (borrador, presupuesto intacto) · duplicado · exportar JSON · borrar todo · importar archivo inválido (error claro) · importar copia (se restauran los 4 documentos) · el siguiente número no reutiliza uno emitido · documento de 30 conceptos con PDF multipágina · móvil/tablet sin desbordamiento horizontal y vista previa escalada · campos con etiqueta accesible · navegación por teclado · abre **sin conexión** tras la primera carga.

Las capturas se generan en `e2e-output/` (no versionado). Los PDFs generados se inspeccionaron además visualmente (`scripts/render-pdf.mjs`).

## Hallazgos corregidos gracias a las pruebas

1. Al guardar el primer borrador, la clave de React cambiaba con la URL y el editor se **reiniciaba en blanco** → clave basada en un contador de navegaciones reales.
2. En móvil la vista previa no se escalaba (columna de la cuadrícula sin límite) y la cabecera del editor se comprimía → corregido.
3. Etiqueta «NIF / identificador fiscal» desalineaba el formulario → acortada.

## No realizado / no verificado

- **Despliegue real en Hostinger**: no hay acceso; se verificó el equivalente (estático en raíz y subcarpeta, con la CSP de `.htaccess` aplicada por un servidor local). Los pasos de hPanel de `DEPLOY_HOSTINGER.md` no se han ejecutado en una cuenta real.
- Navegadores distintos de Chrome (Safari, Firefox, Edge), dispositivos físicos y lector de pantalla.
- Contraste medido con herramienta WCAG (se usó una paleta de alto contraste, sin medición formal).
- Volúmenes grandes (miles de documentos) y los límites de cuota de cada navegador.
- Reapertura tras **cerrar y volver a abrir el navegador completo**: se probó recarga, pestaña nueva y reapertura de la base IndexedDB en proceso; IndexedDB persiste en disco por diseño, pero el cierre total del navegador no se automatizó.
- Impresión: se comprueba la generación del PDF y que no hay errores, no el diálogo de impresión físico.
- La aplicación original (backend .NET, frontend y `backend/tests`) no se ejecutó ni se compiló: no forma parte del nuevo alcance y no se modificó.
