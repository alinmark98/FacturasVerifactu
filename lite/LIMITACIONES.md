# Limitaciones

Resumen: **es un editor local de presupuestos y facturas en PDF**. No envía, registra ni firma nada.

## 1. Cumplimiento fiscal

- **«Emitida»** significa únicamente que el usuario marca la factura como definitiva en la app (queda bloqueada). No se envía ni se registra en ningún sitio.
- **Contenido de la factura**: se exige número, fecha, emisor (nombre, NIF, domicilio), cliente (nombre, NIF, domicilio) en facturas completas, descripción, base, tipo, cuota y, si procede, causa de exención. Una factura **simplificada** no exige datos del cliente (aviso si supera 400 € IVA incluido). La app valida lo anterior, pero **no sustituye el criterio de un profesional** (p. ej. fecha de operación, tipo de operación, cláusulas de exención).
- **No cubiertos**: recargo de equivalencia, IGIC/IPSI, inversión del sujeto pasivo, facturas rectificativas, moneda distinta del euro, operaciones intracomunitarias con tratamiento especial. El IVA disponible es 21/10/4/0 %, exenta y no sujeta (con causa obligatoria en facturas).
- **Retención de IRPF**: se calcula sobre la base imponible total; el porcentaje lo elige el usuario (7 %, 15 % u otro). La app no sabe cuál te corresponde.
- Los textos de «Ayuda y límites» son informativos, no asesoramiento.

## 2. Reglas de cálculo y redondeo

1. Importe de línea = cantidad (hasta 3 decimales) × precio (hasta 4 decimales) × (1 − descuento %), con aritmética entera; se redondea **una sola vez** a céntimos (mitad hacia arriba, simétrico en negativos).
2. Descuento mostrado = bruto redondeado − base de la línea (siempre cuadra al céntimo).
3. IVA por tipo sobre la **suma de bases de ese tipo** (no línea a línea).
4. Retención = base total × %, redondeada una vez.
5. Total = base + IVA − retención.
6. Formato `1.234,56 €`. En los campos numéricos, un único `,` o `.` se interpreta como decimal (`1.234` = 1,234); para miles escribe `1.234,50`.
7. Importe máximo seguro: ≈ 90 billones de euros (entero seguro de JavaScript en céntimos); no es una limitación práctica.

## 3. Numeración

- Correlativa **solo en este navegador**. Series separadas para presupuestos y facturas; prefijo, año y relleno configurables.
- El contador **nunca retrocede**: borrar un documento no libera su número (queda un hueco).
- No hay forma de saber qué se emitió desde otro dispositivo/navegador ni de impedir que alguien edite los datos locales. La responsabilidad de mantener una serie coherente es del usuario.
- Una factura emitida no se puede editar en la app; para corregirla hay que emitir otra (la app no genera rectificativas).
- Avisa (y bloquea en facturas) si el número ya existe en un documento no borrador del mismo tipo.

## 4. Almacenamiento y sincronización

- Los datos viven en **IndexedDB del navegador** (si no está disponible: localStorage; si tampoco, memoria con aviso rojo permanente).
- **No se sincronizan** entre dispositivos, navegadores ni perfiles. El navegador puede borrarlos (limpiar datos del sitio, modo privado, política corporativa, falta de espacio). La app solicita almacenamiento persistente (`navigator.storage.persist()`), que el navegador puede denegar.
- Capacidad: cientos de miles de caracteres por documento son irrelevantes; el límite práctico lo marca la cuota del navegador (típicamente cientos de MB). Cada guardado reescribe las colecciones completas: con varios miles de documentos puede notarse lentitud (no probado con esos volúmenes).
- **Copias de seguridad**: JSON versionado (`schemaVersion: 1`). La copia **no está cifrada** (contiene datos fiscales en claro): guárdala con cuidado. Se recomienda una copia mensual (la home avisa pasados 30 días).
- Importación: valida y sanea cada campo, descarta registros ilegibles y **fusiona por defecto** (no pisa facturas emitidas ni repite números); «Reemplazar todo» requiere confirmación.

## 5. Seguridad y privacidad

- Sin servidor, cuenta ni analítica: nada sale del navegador. La web publicada solo sirve ficheros estáticos.
- **Sin autenticación**: quien use el mismo navegador/perfil del dispositivo puede ver los documentos. No se cifran en reposo.
- Todo el contenido del usuario se renderiza como texto (React escapa); no se usa `dangerouslySetInnerHTML`. La importación sanea tipos y valida el logotipo (`data:image/png|jpeg|webp`).
- CSP estricta recomendada en `.htaccess` (solo `'self'`; estilos inline por React). El código de jsPDF contiene una referencia a `cdnjs` de una función que la app no usa (`pdfobjectnewwindow`); la CSP la bloquearía y nunca se ejecuta.
- Dependencias de producción: React, React DOM, jsPDF 4.2.1, jspdf-autotable, lucide-react. `npm audit --omit=dev`: 0 vulnerabilidades (20/10/2026). Hay avisos solo en herramientas de desarrollo (vitest, puppeteer) que no forman parte del sitio publicado.

## 6. PDF y vista previa

- La vista previa es una **réplica HTML** generada desde el mismo modelo que el PDF (mismos textos y cifras); la paginación real solo se ve en el PDF. Los PDFs se prueban extrayendo su texto.
- Fuentes PDF estándar (Helvetica): cubre español, catalán, gallego, euskera, francés, portugués, alemán, italiano, €, comillas y rayas. Otros caracteres se sustituyen por la letra más parecida o `?`; el editor avisa de cuáles.
- Imprimir abre el PDF real en el diálogo de impresión del navegador; en algunos visores PDF embebidos puede abrirse en pestaña nueva.
- Plantilla única (con 6 colores de acento y logotipo). No hay plantillas adicionales.

## 7. Funcionamiento sin conexión

- Tras la primera carga la app abre sin conexión (service worker). Las versiones nuevas **no se aplican solas**: aparece el aviso «Actualizar». Si nunca pulsas, seguirás con la versión anterior hasta que cierres todas las pestañas.
- Safari/iOS puede eliminar datos de sitios sin uso durante ~7 días si no están instalados como app: razón de más para hacer copias.

## 8. Accesibilidad y compatibilidad

- Probado en Chrome (escritorio 1366 px, tablet 820 px, móvil 390 px) con teclado, etiquetas en todos los campos y `lang="es"`. **No** probado con lector de pantalla real ni en Safari/Firefox (previsiblemente correcto, sin verificar).
- Contraste: paleta sobria con texto oscuro sobre fondo claro; no se ha medido formalmente con una herramienta WCAG.

## 9. Pendiente / no implementado

Rectificativas, recargo de equivalencia, IGIC, multi-moneda, plantillas adicionales, atajos de teclado, importación desde la app original, envío por correo, firma/QR. No se prometen en esta versión.
