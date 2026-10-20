# Presupuestos y facturas (versión ultraligera)

Aplicación web estática para crear **presupuestos y facturas en PDF** desde el navegador. Sin registro, sin servidor, sin base de datos: los datos se guardan en el navegador del usuario (IndexedDB) y se pueden exportar/importar en JSON.

> Herramienta local para redactar documentos. Consulta [`LIMITACIONES.md`](LIMITACIONES.md) (almacenamiento, numeración, copias).

Qué hace: presupuesto → factura con un clic · cálculo exacto en céntimos (varios IVA, descuentos, exenciones, IRPF) · PDF A4 multipágina · autocompletado de clientes y conceptos aprendido de tus documentos (precios anteriores siempre visibles y editables) · numeración local por series · copias de seguridad · funciona sin conexión tras la primera carga.

## Requisitos

Node.js 20+ (probado con Node 24.14 / npm 11). No hace falta nada más.

## Comandos (desde `lite/`)

```bash
npm install            # instala dependencias (usa package-lock.json)
npm run dev            # desarrollo en http://localhost:5173
npm run typecheck      # TypeScript estricto
npm test               # 42 pruebas unitarias (vitest)
npm run build          # typecheck + build de producción + service worker → carpeta dist/
npm run preview        # sirve dist/ en http://localhost:4173
npm run e2e            # pruebas end-to-end en Chrome real contra el build (requiere `npm run build` antes)
node scripts/check-subfolder.mjs   # verifica que dist/ funciona en una subcarpeta
```

Publicación: ver [`DEPLOY_HOSTINGER.md`](DEPLOY_HOSTINGER.md). Pruebas ejecutadas: [`PRUEBAS.md`](PRUEBAS.md). Análisis del proyecto original y decisiones: [`ANALISIS_PROYECTO.md`](ANALISIS_PROYECTO.md).

## Estructura

```
src/domain    modelo, dinero (BigInt), cálculo, NIF/IBAN, numeración, validación, crear/duplicar/convertir
src/storage   IndexedDB (con degradación), store React, copia de seguridad (versionada, saneada, fusión)
src/intel     sugerencias locales (clientes, conceptos, notas, duplicados)
src/pdf       model.ts (vista única para preview y PDF) + buildPdf.ts (jsPDF)
src/features  pantallas: inicio, editor, ajustes, ayuda
src/ui        componentes base (campos, autocompletado ARIA, toasts, modales) y router por hash
scripts       make-sw (service worker), e2e, check-subfolder, render-pdf (revisión visual de PDFs)
tests         pruebas unitarias
public        .htaccess (cabeceras, caché), manifest, favicon
```

## Decisiones técnicas importantes

- **Dinero**: nunca se multiplica en coma flotante. Ver reglas de redondeo en `src/domain/calc.ts`.
- **Esquema de copia**: `schemaVersion: 1`; para cambiar el modelo, subir `SCHEMA_VERSION` y añadir la migración en `src/storage/backup.ts` (`MIGRATIONS`).
- **Rutas por hash** (`#/doc/…`): sin configuración de servidor.
- **Service worker**: lo genera `scripts/make-sw.mjs` tras el build con la lista exacta de archivos y una versión derivada de su contenido. Las actualizaciones las confirma el usuario.
- La tipografía Inter está autoalojada (`src/assets`, licencia OFL en `INTER-LICENSE.txt`).
