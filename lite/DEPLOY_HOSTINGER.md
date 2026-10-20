# Publicar en Hostinger

> **Estado de verificación:** el build se ha comprobado en local, servido como sitio estático en la raíz y en una subcarpeta (`/facturas/`) y sin conexión. **No se ha desplegado en una cuenta real de Hostinger** (no hay acceso desde aquí), así que los pasos de hPanel siguen la interfaz habitual y pueden diferir ligeramente de la tuya. Sirve cualquier plan con alojamiento web de archivos (Premium/Business/Cloud…); **no hace falta Node.js, base de datos ni PHP**.

## 1. Compilar (en tu ordenador)

```bash
cd lite
npm install
npm run build
```

Comandos y comprobación: debe terminar con `sw.js generado: versión …, N archivos precacheados`.

## 2. Qué subir

Todo el **contenido** de la carpeta `lite/dist/`:

```
index.html
sw.js
manifest.webmanifest
favicon.svg
.htaccess          ← archivo oculto: asegúrate de subirlo
assets/            ← carpeta completa (JS, CSS, fuente)
```

No subas `node_modules`, `src`, `tests` ni la carpeta `lite` entera: solo el contenido de `dist`.

## 3. Dónde

- **Dominio principal:** carpeta `public_html/` (los archivos deben quedar directamente dentro, de modo que `public_html/index.html` exista).
- **Subcarpeta o subdominio:** `public_html/facturas/` (o la carpeta del subdominio). La app usa rutas relativas y funciona igual.

### Cómo subirlos
1. hPanel → **Archivos → Administrador de archivos** → abre `public_html`.
2. Si ya había un sitio (p. ej. WordPress) en esa carpeta, **no lo mezcles**: usa una subcarpeta o un subdominio.
3. Botón **Subir** → arrastra el contenido de `dist/` (activa «mostrar archivos ocultos» en Configuración para ver `.htaccess`). Alternativa: comprime `dist` en ZIP, súbelo, **Extraer** dentro de `public_html` y mueve los archivos si queda una carpeta intermedia. También sirve FTP/SFTP con los datos de hPanel → Archivos → Cuentas FTP.

## 4. Imprescindible: HTTPS

El service worker (funcionamiento sin conexión) solo funciona en HTTPS. En hPanel → **Seguridad → SSL** instala el certificado gratuito y activa **Forzar HTTPS**. Sin HTTPS la app funciona igualmente, pero sin modo offline.

## 5. Comprobar que funciona

1. Abre `https://tudominio.com/` (o `/facturas/`). Debe verse la pantalla «Presupuestos y facturas, en minutos» (no una página en blanco ni un 404).
2. Pulsa **Nuevo presupuesto**, rellena un cliente y un concepto con precio → el total y la vista previa se actualizan; pulsa **Descargar PDF** → se descarga y se abre correctamente.
3. Recarga la página (F5) → el borrador sigue en «Documentos recientes».
4. Abre `https://tudominio.com/#/ajustes` directamente → carga Ajustes (confirma que las rutas por hash no necesitan configuración).
5. Herramientas del navegador (F12) → pestaña **Red**: no debe haber peticiones a otros dominios ni respuestas 404/500. Pestaña **Aplicación → Service Workers**: `sw.js` activado.
6. Cabeceras: en **Red → index.html → Encabezados** debe aparecer `Content-Security-Policy`. Si en su lugar la web da **error 500**, tu servidor no acepta alguna directiva de `.htaccess`: bórralo (la app funciona sin él; solo pierdes cabeceras de seguridad y caché).
7. Prueba sin conexión: carga la app, activa «Sin conexión» en F12 → Red y recarga: debe abrir.

## 6. Actualizar en el futuro

1. Haz los cambios, `npm test` y `npm run build`.
2. Sube de nuevo el contenido de `dist/` **sobrescribiendo** y borrando de `assets/` los archivos antiguos (los nombres llevan hash; los viejos sobran pero no molestan).
3. Los usuarios verán un aviso **«Hay una versión nueva de la app → Actualizar»** al volver a abrirla. `index.html` y `sw.js` no se cachean (por `.htaccess`), así que la versión nueva se detecta enseguida. Si Hostinger/LiteSpeed Cache o Cloudflare están activos, purga la caché tras subir.
4. Los datos de los usuarios **no se tocan** al actualizar (viven en su navegador). Si cambias el modelo de datos, sube `SCHEMA_VERSION` y añade la migración (ver README).

## 7. Recordatorios

- Cada persona que abra la web tiene su **propia instancia local**: tus datos no están en el servidor. Haz copias desde **Ajustes → Copia de seguridad**.
- Si publicas la web para terceros, ten en cuenta `LIMITACIONES.md`.
