# EVALUACIÓN DE IMPACTO EN PROTECCIÓN DE DATOS (EIPD / DPIA)

**Proyecto:** Facturas SaaS — Sistema de Facturación Electrónica con Cumplimiento VeriFactu  
**Versión:** 1.0  
**Fecha de elaboración:** 02/04/2026  
**Clasificación:** Confidencial — Uso Interno  
**Elaborado por:** Responsable de Tratamiento / DPO  
**Referencia normativa:** RGPD Art. 35 | LOPDGDD 3/2018 | RD 1007/2023 | CCom Art. 30

---

## ÍNDICE

1. [Descripción del Tratamiento](#1-descripción-del-tratamiento)
2. [Necesidad y Proporcionalidad](#2-necesidad-y-proporcionalidad)
3. [Datos Personales Tratados](#3-datos-personales-tratados)
4. [Interesados Afectados](#4-interesados-afectados)
5. [Responsable y Encargados del Tratamiento](#5-responsable-y-encargados-del-tratamiento)
6. [Flujos de Datos](#6-flujos-de-datos)
7. [Bases Jurídicas del Tratamiento](#7-bases-jurídicas-del-tratamiento)
8. [Plazos de Conservación](#8-plazos-de-conservación)
9. [Medidas de Seguridad Implementadas](#9-medidas-de-seguridad-implementadas)
10. [Evaluación de Riesgos](#10-evaluación-de-riesgos)
11. [Derechos de los Interesados](#11-derechos-de-los-interesados)
12. [Notificación de Brechas](#12-notificación-de-brechas)
13. [Conclusiones y Recomendaciones](#13-conclusiones-y-recomendaciones)
14. [Plan de Acción](#14-plan-de-acción)
15. [Revisión y Aprobación](#15-revisión-y-aprobación)
16. [Apéndices](#16-apéndices)

---

## 1. DESCRIPCIÓN DEL TRATAMIENTO

### 1.1 Identificación del Sistema

**Facturas SaaS** es una plataforma web de facturación electrónica para empresas y autónomos españoles, diseñada para emitir, gestionar y enviar facturas electrónicas a la Agencia Estatal de Administración Tributaria (AEAT) en cumplimiento con el sistema VeriFactu (RD 1007/2023).

| Atributo | Detalle |
|---|---|
| **Nombre del sistema** | Facturas SaaS |
| **Tipo de sistema** | Aplicación web SaaS (Software as a Service) |
| **Stack tecnológico** | ASP.NET Core 8, PostgreSQL 16, React/TypeScript |
| **Arquitectura** | Clean Architecture (Domain / Application / Infrastructure / API) |
| **Entorno** | Producción — servidor web + base de datos PostgreSQL |
| **Colectivo afectado** | Empresas emisoras de facturas, sus clientes, autónomos |

### 1.2 Finalidad del Tratamiento

| Finalidad | Descripción | Obligatoria/Opcional |
|---|---|---|
| **Autenticación y gestión de cuentas** | Registro, inicio de sesión y gestión de sesiones de usuarios (emisores) | Obligatoria |
| **Gestión de emisores (issuers)** | Almacenamiento de datos fiscales del emisor para la emisión de facturas | Obligatoria |
| **Gestión de clientes** | Registro de destinatarios de facturas con datos fiscales y de contacto | Obligatoria |
| **Emisión de facturas electrónicas** | Creación, almacenamiento y gestión del ciclo de vida de facturas | Obligatoria |
| **Cumplimiento VeriFactu** | Generación de registros inmutables con cadena de hash y envío a AEAT | Legal (RD 1007/2023) |
| **Registro de auditoría** | Trazabilidad de acciones sobre entidades del sistema (Ley Antifraude) | Legal (Ley 11/2021) |
| **Firma digital y exportación XML** | Generación de ficheros Facturae 3.2.x con firma XAdES-BES | Legal (RD 1619/2012) |
| **Portabilidad de datos** | Exportación de datos del emisor en formato JSON (RGPD Art. 20) | Legal |

### 1.3 Razón para Realizar la EIPD

Conforme al artículo 35 del RGPD, esta EIPD es preceptiva por concurrir los siguientes factores de alto riesgo:

- Tratamiento a gran escala de datos fiscales (NIF/CIF) y datos financieros (facturas, importes)
- Transmisión sistemática de datos a la Administración Pública (AEAT)
- Sistema multiusuario (SaaS multi-tenant) con datos de distintos responsables en infraestructura compartida
- Registros inmutables con retención legal de 6 años
- Potencial impacto financiero grave sobre los interesados en caso de brecha

---

## 2. NECESIDAD Y PROPORCIONALIDAD

### 2.1 Justificación del Tratamiento

El tratamiento es necesario para:

1. **Obligación legal:** La Ley 11/2021 y el RD 1007/2023 imponen la obligación de enviar registros de facturación a la AEAT con datos de identificación del emisor y el destinatario, importes y firma digital.
2. **Ejecución de contrato:** La prestación del servicio SaaS requiere procesar los datos del emisor para generar facturas válidas en el tráfico mercantil.
3. **Minimización de datos:** Solo se recogen los datos estrictamente necesarios para cada finalidad. Los campos opcionales (teléfono, nombre comercial, logo) no condicionan la funcionalidad principal.

### 2.2 Datos No Recogidos (Privacidad por Diseño)

El sistema no recoge ni procesa:

- Datos de categoría especial (salud, origen étnico, religión, datos biométricos)
- Datos de menores de 14 años
- Datos de geolocalización en tiempo real
- Datos de comportamiento o perfilado
- Datos de pago (tarjetas, cuentas bancarias — el sistema no gestiona pagos)
- Números de teléfono móvil con fines de marketing

---

## 3. DATOS PERSONALES TRATADOS

### 3.1 Datos del Emisor (Issuer)

| Campo | Tipo | Finalidad | Base Jurídica |
|---|---|---|---|
| Email | Dirección de email | Autenticación, comunicaciones | Contrato |
| Contraseña (hash PBKDF2-SHA256) | Hash irreversible | Autenticación | Contrato |
| NIF/CIF | Identificador fiscal español | Identidad fiscal, VeriFactu, AEAT | Obligación legal |
| Razón Social | Texto | Identidad fiscal, facturas, AEAT | Obligación legal, contrato |
| Nombre comercial | Texto (opcional) | Presentación en facturas PDF | Interés legítimo |
| Teléfono | Número de teléfono (opcional) | Comunicación | Interés legítimo |
| Dirección fiscal | Texto | Facturación, envío AEAT | Obligación legal |
| Código postal | Texto | Datos de dirección | Obligación legal |
| Municipio | Texto | Datos de dirección | Obligación legal |
| Código de provincia (ISO) | Código 2 letras | Datos de dirección | Obligación legal |
| País (ISO 3166-1 alpha-3) | Código 3 letras | Identificación, defecto "ESP" | Interés legítimo |
| Hash token de refresco | SHA-256 del token | Gestión de sesión | Contrato |
| Fecha expiración token | Timestamp ISO 8601 | Ciclo de vida del token | Contrato |
| Huella certificado FNMT | Hex SHA-1 | Identificación del certificado AEAT | Obligación legal |
| Blob certificado cifrado | AES-256-GCM (PFX cifrado) | Firma digital para AEAT (mTLS) | Obligación legal |
| Logo (Base64, ≤700 KB) | Imagen codificada | Exportación PDF de facturas | Interés legítimo |
| IsActive | Booleano | Gestión del ciclo de vida de la cuenta | Contrato |
| FechaAlta | Timestamp ISO 8601 | Auditoría | Interés legítimo |

### 3.2 Datos de Clientes (Destinatarios de Facturas)

| Campo | Tipo | Finalidad | Base Jurídica |
|---|---|---|---|
| NIF/CIF | Identificador fiscal | Identidad fiscal, facturas B2B, AEAT | Obligación legal, contrato |
| Razón Social | Texto | Facturación, AEAT | Obligación legal, contrato |
| Nombre comercial | Texto (opcional) | Presentación en facturas | Interés legítimo |
| Dirección | Texto (opcional) | Detalle de factura | Contrato |
| Código postal | Texto (opcional) | Detalle de factura | Contrato |
| Municipio | Texto (opcional) | Detalle de factura | Contrato |
| Código de provincia | Texto (opcional) | Detalle de factura | Contrato |
| País | Código ISO (opcional) | Identificación, defecto "ESP" | Interés legítimo |
| Email | Dirección email (opcional) | Envío de facturas, comunicación | Interés legítimo |
| Teléfono | Número (opcional) | Comunicación | Interés legítimo |
| IsActive | Booleano | Baja lógica del cliente | Contrato |
| FechaAlta | Timestamp ISO 8601 | Auditoría | Interés legítimo |

### 3.3 Datos de Facturas e Información Financiera

| Campo | Tipo | Incluye |
|---|---|---|
| Número de factura | Identificador de serie | Cumplimiento VeriFactu (RD 1007/2023) |
| Código de serie | Texto | Esquema de numeración |
| Fecha de emisión | Timestamp ISO 8601 | Obligatorio RD 1007/2023 |
| Fecha de operación | Timestamp (opcional) | Directiva IVA Art. 234(7) |
| Tipo de factura | Enum (A, R1–R5, F1, F2, F3) | Estándar / simplificada / rectificativa |
| Base imponible total | Decimal (EUR, 2 decimales) | Cálculo IVA |
| Cuota IVA total | Decimal (EUR, 2 decimales) | Importe IVA |
| Importe total | Decimal (EUR, 2 decimales) | Total factura |
| Código de moneda | ISO 4217 | Multi-divisa (defecto "EUR") |
| Tipo de cambio | Decimal | Conversión de divisa |
| Motivo rectificación | Texto (opcional) | Facturas tipo R |
| Método rectificación | Enum (Sustitución, Diferencias) | RD 1619/2012 Art. 15 |
| Observaciones | Texto (opcional) | Uso interno |
| Estado | Enum (Borrador, Emitida, Enviada, Aceptada, Rechazada, Anulada) | Workflow de envío AEAT |
| Líneas de factura | Agregado anidado | Ver sección 3.4 |
| FechaCreación | Timestamp ISO 8601 | Auditoría |
| ConservarHasta | Timestamp ISO 8601 | Fecha fin retención (6 años fin ejercicio) |

### 3.4 Líneas de Factura

| Campo | Tipo |
|---|---|
| Número de línea | Entero |
| Descripción | Texto |
| Cantidad | Decimal |
| Precio unitario (sin IVA) | Decimal (EUR) |
| Tipo impositivo | Enum (categorías IVA) |
| Tipo impositivo (%) | Decimal |
| Descuento (%) | Decimal |
| Importe descuento | Decimal (EUR) |
| Importe bruto | Decimal (EUR) |
| Base imponible | Decimal (EUR) |
| Cuota IVA | Decimal (EUR) |
| Importe total | Decimal (EUR) |

### 3.5 Registro de Auditoría

| Campo | Tipo | Finalidad |
|---|---|---|
| ID registro | UUID | Inmutabilidad |
| Tipo de entidad | Texto | "Invoice", "Customer", "Issuer" |
| ID de entidad | UUID | Entidad afectada |
| Acción | Texto | Ej.: "INVOICE_ISSUED", "CUSTOMER_UPDATED" |
| ID usuario | Texto (del JWT) | Atribución |
| Email usuario | Email | Atribución |
| Dirección IP | IPv4/IPv6 (opcional) | Seguridad, trazabilidad |
| User-Agent | Texto (opcional) | Información del cliente HTTP |
| Cambios (JSON) | Objeto JSON | Instantánea antes/después |
| FechaCreación | Timestamp ISO 8601 | Inmutable |
| ConservarHasta | Timestamp ISO 8601 | Mínimo 4 años (RD 1007/2023 Art. 3.6) |

### 3.6 Registro de Facturas VeriFactu (InvoiceRecord)

| Campo | Tipo | Finalidad |
|---|---|---|
| ID registro | UUID | Libro mayor inmutable |
| ID factura | UUID | Enlace a factura |
| Tipo de registro | Enum (Alta, Anulación) | Tipo de envío AEAT |
| Número de secuencia | Entero largo | Posición en cadena de hash |
| Huella (hash SHA-256) | Hex SHA-256 | Prueba de integridad |
| Hash anterior | Hex SHA-256 | Enlace cadena de bloques |
| Contenido JSON | Instantánea JSON completa | Imagen puntual del documento |
| Estado de envío | Enum (Pendiente, Enviado, Aceptado, AceptadoConAvisos, Rechazado, Error) | Workflow AEAT |
| Enviado en | Timestamp (nulo) | Momento de envío AEAT |
| Reconocido en | Timestamp (nulo) | Momento de aceptación AEAT |
| Respuesta AEAT (JSON) | Objeto JSON (nulo) | Respuesta completa SOAP |
| CSV AEAT | Texto (nulo) | Número de referencia AEAT |
| Creado por | Texto | Atribución del envío |
| FechaCreación | Timestamp ISO 8601 | Creación del registro |
| ConservarHasta | Timestamp ISO 8601 | 6 años fin ejercicio (CCom Art. 30) |

---

## 4. INTERESADOS AFECTADOS

### 4.1 Categorías de Interesados

| Categoría | Descripción | Volumen estimado | Protecciones especiales |
|---|---|---|---|
| **Responsables de empresa / Administradores** | Representantes legales que se registran y gestionan cuentas (emisores) | 1–10 por cuenta | Personas físicas identificadas por email empresarial |
| **Clientes B2B (Destinatarios)** | Otras empresas o entidades que reciben facturas del emisor | Variable (10–1.000 por emisor) | Entidades jurídicas; sin categorías especiales |
| **Clientes B2C (Facturas Simplificadas)** | Consumidores en facturas F2 simplificadas (sin NIF obligatorio) | Potencialmente elevado si el emisor emite muchas facturas B2C | Pueden ser personas físicas; email/teléfono no obligatorios en simplificadas |

### 4.2 Datos de Categoría Especial

**No se tratan datos de categoría especial** (RGPD Art. 9): no hay datos de salud, biométricos, religiosos, sindicales, de origen racial ni de condenas penales en el sistema.

---

## 5. RESPONSABLE Y ENCARGADOS DEL TRATAMIENTO

### 5.1 Responsable del Tratamiento

**El emisor** (empresa o autónomo que utiliza el SaaS) es el **responsable del tratamiento** respecto a los datos de sus clientes y facturas, porque determina:
- Los fines del tratamiento (por qué facturan)
- El alcance (qué clientes añaden)
- La duración (cuándo eliminar)
- Los destinatarios (si exportan datos)

### 5.2 Encargado del Tratamiento

**El proveedor del SaaS Facturas** actúa como **encargado del tratamiento**, ya que:
- Trata los datos por cuenta de los emisores
- No tiene finalidad propia para los datos
- Está contractualmente obligado a tratar solo según instrucciones del emisor
- Gestiona certificados y el envío a la AEAT en nombre del emisor

> Se requiere la firma de un **Contrato de Encargo de Tratamiento** (RGPD Art. 28) entre el emisor y el proveedor SaaS.

### 5.3 Corresponsables del Tratamiento

**AEAT (Agencia Estatal de Administración Tributaria):**
- Actúa como **responsable** cuando recibe los registros VeriFactu
- Determina finalidades: administración tributaria, detección de fraude
- Las solicitudes de derechos sobre datos en sistemas AEAT deben dirigirse a la AEAT, no al SaaS

### 5.4 Delegado de Protección de Datos (DPD)

Se recomienda el nombramiento de un DPD si el volumen de tratamiento supera los umbrales del RGPD Art. 37 o cuando se traten datos a gran escala. Para pequeñas empresas, puede cubrirse mediante asesoría jurídica especializada.

---

## 6. FLUJOS DE DATOS

### 6.1 Flujo de Tratamiento Interno

```
[Registro de Emisor]
  → Almacenamiento: email, NIF/CIF, razón social, dirección, teléfono
  → Hash de contraseña (PBKDF2-SHA256, 100.000 iteraciones + sal 16 bytes)
  → Base de datos (conexión cifrada TLS)

[Gestión de Clientes]
  → Emisor añade NIF/CIF, nombre, dirección, email, teléfono del cliente
  → Almacenado en BD con aislamiento por emisor (IssuerId)
  → Consultable solo por el emisor autenticado

[Creación de Facturas]
  → Emisor crea borrador con referencia al cliente y líneas de factura
  → Almacenado como Invoice + InvoiceLines en BD

[Emisión de Factura]
  → Se crea InvoiceRecord inmutable (tipo Alta)
  → Hash SHA-256 calculado siguiendo Anexo I del RD 1007/2023
  → Encadenamiento con hash anterior (cadena de bloques)

[Autenticación]
  → Access token JWT (HS256, expiración 15 min)
  → Refresh token: 64 bytes aleatorios → hash SHA-256 → almacenado en BD
  → Claims JWT: sub, email, tenantId, tenantName, role
  → Cookie: HttpOnly, Secure, SameSite=Strict

[Registro de Auditoría]
  → Cada acción (crear/actualizar/anular factura, actualizar emisor, etc.)
  → Registrado en tabla AuditLog: userId, email, acción, IP, UserAgent, cambios
  → Inmutable; retención 4 años mínimo
```

### 6.2 Transferencias a Terceros

| Destinatario | Datos Compartidos | Frecuencia | Mecanismo | Justificación |
|---|---|---|---|---|
| **AEAT** | Registro completo (Alta/Anulación) en XML SOAP | Por envío del emisor | mTLS con certificado FNMT | RD 1007/2023 (obligación legal) |
| **FNMT** | Implícito: validación de certificado | Al configurar certificado | Consulta por huella | Autoridad de certificación |
| **Base de Datos (PostgreSQL)** | Todas las entidades | Persistente | Conexión cifrada TLS | Almacenamiento principal |
| **Logs del Sistema** | Acciones, estados, timestamps; opcionales IP y UserAgent | Por evento | Serilog (fichero + consola) | Auditoría, cumplimiento |
| **Aplicación Frontend** | Datos del JWT (email, tenantId, tenantName, roles) | Por solicitud | HTTPS + cookies HttpOnly | Gestión de sesión del navegador |

**Datos enviados a AEAT en el XML SOAP:**

```xml
- NIF/CIF del emisor, Razón Social del emisor
- Número de factura, Fecha de emisión, Tipo de factura
- NIF/CIF del cliente (si B2B), Nombre del cliente
- Desglose de IVA (grupos impositivos, bases, cuotas)
- Encadenamiento (hash anterior, NIF emisor anterior)
- Huella SHA-256 (hash del registro actual)
- SistemaInformatico (NIF software, nombre, versión)
```

**No se comparte con AEAT:** contraseñas, tokens, certificados PFX, emails de clientes, teléfonos, logs de auditoría.

### 6.3 Transferencias Internacionales

**No se realizan transferencias internacionales de datos** fuera del Espacio Económico Europeo (EEE). AEAT y el proveedor de infraestructura deben estar ubicados en España o el EEE.

> Si se utilizan servicios cloud (AWS, Azure, GCP) con regiones fuera del EEE, se requiere garantizar que los datos se almacenen en regiones europeas con las Cláusulas Contractuales Tipo (CCT) aplicables.

---

## 7. BASES JURÍDICAS DEL TRATAMIENTO

| Categoría de datos | Base jurídica | Justificación |
|---|---|---|
| Autenticación (email, hash de contraseña) | Ejecución de contrato (Art. 6.1.b RGPD) | Necesario para prestar el servicio SaaS |
| NIF/CIF del emisor y clientes | Obligación legal (Art. 6.1.c RGPD) | RD 1007/2023, Ley Antifraude 11/2021, CCom Art. 30 |
| Datos de contacto empresariales (teléfono, dirección) | Contrato + Interés legítimo (Art. 6.1.b y 6.1.f RGPD) | Necesario para la facturación y operativa empresarial |
| Datos de clientes en facturas | Contrato + Obligación legal (Art. 6.1.b y 6.1.c RGPD) | El emisor requiere incluir al cliente; RD 1007/2023 lo exige |
| Logs de auditoría (IP, User-Agent) | Interés legítimo + Obligación legal (Art. 6.1.c y 6.1.f RGPD) | Prevención de fraude, trazabilidad de cumplimiento |
| Envío a AEAT | Obligación legal (Art. 6.1.c RGPD) | RD 1007/2023 Arts. 3–8 (cumplimiento VeriFactu) |
| Datos de branding (logo, nombre comercial) | Interés legítimo (Art. 6.1.f RGPD) | Personalización determinada por el propio emisor |
| Firma digital y certificado FNMT | Obligación legal (Art. 6.1.c RGPD) | RD 1007/2023 y Facturae 3.2.x exigen firma digital |

---

## 8. PLAZOS DE CONSERVACIÓN

### 8.1 Datos de Facturación

| Entidad | Plazo de conservación | Base legal | Método de destrucción |
|---|---|---|---|
| **Factura** (borrador) | Hasta que el emisor elimine o 6 años desde fin de ejercicio si emitida | CCom Art. 30; LGT Art. 66 | Baja lógica (estado = Anulada); eliminación definitiva tras retención |
| **InvoiceRecord** (libro VeriFactu) | 6 años desde fin del ejercicio fiscal | RD 1007/2023 Art. 3.6 | Solo-añadir (sin DELETE); campo ConservarHasta |
| **Líneas de factura** | Vinculadas a la factura padre | CCom Art. 30 | Misma regla que la factura |

### 8.2 Auditoría y Metadatos

| Entidad | Plazo | Base legal | Notas |
|---|---|---|---|
| **Registro de auditoría** | 4 años desde creación (mínimo); recomendado 6 años | RD 1007/2023 Art. 3.6; CCom Art. 30 | Inmutable; cubre RGPD Art. 5.2 (responsabilidad proactiva) |
| **Hash de refresh token** | 30 días desde emisión | Contrato | Eliminado en logout; expiración automática |
| **Certificado FNMT cifrado** | Mientras el emisor mantenga la cuenta | Contrato | Puede ser reemplazado/eliminado por el emisor |

### 8.3 Limitaciones al Derecho de Supresión (RGPD Art. 17)

**No puede ejercerse plenamente** en los siguientes casos:

- Facturas emitidas: retención obligatoria por CCom Art. 30 (6 años)
- Registros de auditoría: retención obligatoria por Ley Antifraude
- Envíos a AEAT: inmutables una vez reconocidos por la AEAT

**Sí puede ejercerse parcialmente:**

- Desactivación de cuenta del emisor (IsActive = false)
- Desactivación lógica del cliente
- Eliminación de facturas en borrador (antes de emitir)
- Exportación de todos los datos propios (portabilidad RGPD Art. 20)

---

## 9. MEDIDAS DE SEGURIDAD IMPLEMENTADAS

### 9.1 Autenticación y Control de Acceso

| Control | Implementación | Nivel | Observaciones |
|---|---|---|---|
| **Hash de contraseña** | PBKDF2-SHA256, 100.000 iteraciones + sal 16 bytes aleatoria | Alto | Estándar industrial; resistente a ataques GPU |
| **Tokens JWT** | HS256, clave 256 bits, expiración 15 min | Medio-Alto | Corta expiración reduce la ventana de ataque |
| **Refresh tokens** | 64 bytes aleatorios (base64), hash SHA-256 antes de almacenar | Alto | Solo se persiste el hash; token bruto nunca almacenado |
| **Rotación de tokens** | El refresco invalida el token anterior en cada uso | Correcto | Reduce ataques de replay |
| **Cookies HttpOnly** | refresh_token con HttpOnly, Secure, SameSite=Strict, path específico | Alto | Impide acceso JavaScript; resistente a XSS |
| **Limitación de tasa (rate limiting)** | Auth: 5 intentos/15 min por IP; API: 200 req/min por IP | Correcto | Mitiga ataques de fuerza bruta |
| **Validación JWT** | Issuer, audience, vigencia, firma | Alto | ClockSkew = 30s para tolerancia a deriva de reloj |

### 9.2 Cifrado de Datos

**En reposo:**

| Dato | Cifrado | Gestión de claves | Notas |
|---|---|---|---|
| **Certificado FNMT (PFX)** | AES-256-GCM con nonce 12 bytes | Clave maestra desde configuración (variable de entorno) | Blob cifrado en BD; nunca descifrado a disco |
| **Hash de contraseña** | N/A (hash, no cifrado) | N/A | No reversible; intencional |
| **Hash de refresh token** | N/A (hash) | N/A | Almacenamiento unidireccional intencional |
| **Conexión a BD** | TLS 1.2 (PostgreSQL) | Gestionado por driver | Transparente a la aplicación |
| **Logs** | Texto plano | Permisos del sistema de ficheros | Deben restringirse (chmod 600) en producción |

**En tránsito:**

| Dato | Cifrado | Protocolo | Detalle |
|---|---|---|---|
| **Respuestas HTTP API** | TLS 1.2/1.3 | HTTPS obligatorio | Cabeceras CSP previenen scripts inline |
| **Tokens JWT** | En cuerpo HTTPS | Bearer token en cabecera Authorization | También en claims JWT (a prueba de manipulación) |
| **Envío a AEAT** | mTLS (TLS mutuo) | TLS 1.2/1.3 + certificado FNMT | Autenticación bidireccional; AEAT valida cert del emisor |
| **Cookies del navegador** | Solo HTTPS | HttpOnly impide acceso JS | SameSite=Strict previene CSRF |

### 9.3 Control de Acceso Multi-Tenant

| Control | Implementación | Cobertura |
|---|---|---|
| **Autorización** | Claims JWT (sub=IssuerID, role=Admin) extraídas por solicitud | Todos los endpoints marcados con [Authorize] |
| **Multi-tenencia** | IssuerId forzado en todas las consultas (WHERE IssuerId = @IssuerId) | Previene fugas de datos entre inquilinos |
| **Restricción de exportación** | Solo el propietario puede exportar sus datos (comprobación requesterGuid == id) | Endpoint ExportData (Art. 20 RGPD) |
| **Restricción de certificado** | Operaciones de certificado gestionadas por propiedad del emisor | ConfigureCertificate, GetCertificateStatus |

### 9.4 Inmutabilidad y Prueba de Integridad (VeriFactu)

| Característica | Implementación | Cumplimiento |
|---|---|---|
| **InvoiceRecord (VeriFactu)** | Solo-añadir; sin UPDATE/DELETE a nivel de aplicación ni trigger de BD | RD 1007/2023 Art. 8 (requisito de inmutabilidad) |
| **Cadena de hash** | Huellas SHA-256 que vinculan el registro anterior → prueba de integridad | RD 1007/2023 Art. 12 (a prueba de manipulación) |
| **Registro de auditoría** | Inmutable; creado una vez, nunca actualizado | RGPD Art. 5.2 (responsabilidad proactiva) |
| **Triggers de BD** | PostgreSQL BEFORE UPDATE/DELETE lanza excepción en tabla InvoiceRecord | Fuerza inmutabilidad en capa de base de datos |

### 9.5 Seguridad de Red e Infraestructura

| Control | Configuración | Detalle |
|---|---|---|
| **CORS** | Lista blanca de orígenes frontend; defecto localhost:5173 | Previene solicitudes de orígenes cruzados no permitidos |
| **HSTS** | Preload, includeSubDomains, maxAge=365 días | Fuerza HTTPS durante 1 año; incluido en lista preload de navegadores (producción) |
| **Cabecera CSP** | Estricto (default-src 'self', script-src 'self') | Previene XSS; restringe carga de recursos |
| **X-Frame-Options** | DENY | Previene clickjacking |
| **X-Content-Type-Options** | nosniff | Previene ataques de detección MIME |
| **Referrer-Policy** | strict-origin-when-cross-origin | Filtra información de referencia |
| **Permissions-Policy** | Geolocalización, micrófono, cámara, pago deshabilitados | Restringe APIs de sensores y pago |
| **Validación de secretos** | Comprobación en arranque: Jwt:Key, CertificateProtection:MasterKey, AEAT:SoftwareNif, ConnectionString | Bloquea arranque en producción si la configuración es insegura |

### 9.6 Registro y Monitorización

| Dato registrado | Nivel | Almacenamiento | Retención |
|---|---|---|---|
| **Solicitudes HTTP** | Information | Fichero (logs/facturas-YYYY-MM-DD.log) | 30 días (rolling) |
| **Errores** | Error/Critical | Consola + Fichero | Persistente hasta rotación |
| **Fallos de autenticación JWT** | Warning | Fichero | Logs rotativos |
| **Envíos a AEAT** | Information/Debug | Fichero | Logs rotativos |
| **SQL de EF Core** | Warning (si habilitado) | Fichero | Logs rotativos |
| **Datos sensibles** | **No registrados**: contraseñas, tokens brutos, contenido PFX | — | Excluidos explícitamente |

---

## 10. EVALUACIÓN DE RIESGOS

### 10.1 Metodología

La evaluación sigue la metodología de la AEPD (Guía práctica para las EIPD, 2021) combinada con el marco ISO/IEC 27005, valorando:

- **Probabilidad:** Muy baja (1) / Baja (2) / Media (3) / Alta (4) / Muy alta (5)
- **Impacto:** Muy bajo (1) / Bajo (2) / Medio (3) / Alto (4) / Muy alto (5)
- **Nivel de riesgo:** Probabilidad × Impacto = 1–4 (Bajo) / 5–9 (Medio) / 10–16 (Alto) / 17–25 (Crítico)

### 10.2 Riesgos Identificados

#### RIESGOS DE NIVEL ALTO/CRÍTICO

| # | Riesgo | Prob. | Impacto | Nivel | Control actual | Riesgo residual |
|---|---|---|---|---|---|---|
| R01 | **Acceso no autorizado a datos de clientes (brecha multi-tenant)** | 2 | 5 | 10 | Filtrado por IssuerId en consultas; claims JWT | Alto |
| R02 | **Compromiso del certificado FNMT (mTLS)** | 1 | 5 | 5 | AES-256-GCM; EphemeralKeySet en validación | Medio |
| R03 | **Sin MFA: toma de control de cuenta por robo de contraseña** | 3 | 4 | 12 | Rate limiting (5/15 min); tokens de corta duración | Alto |
| R04 | **Inyección SQL en filtros de búsqueda** | 2 | 4 | 8 | Consultas parametrizadas (EF Core) | Medio |
| R05 | **Conflicto entre derecho de supresión y retención fiscal** | 4 | 3 | 12 | Reglas de retención documentadas; baja lógica | Alto (residual aceptado por ley) |
| R06 | **Sin procedimiento de respuesta a brechas (72h RGPD Art. 33)** | 3 | 4 | 12 | No existe SOP documentado | Alto |
| R07 | **Logs en texto plano con datos PII (email, IP)** | 3 | 3 | 9 | Exclusión de contraseñas/tokens documentada | Medio |
| R08 | **Backups de BD no cifrados** | 2 | 4 | 8 | No observable en código; depende de infraestructura | Medio |

#### RIESGOS DE NIVEL MEDIO

| # | Riesgo | Prob. | Impacto | Nivel | Control actual | Riesgo residual |
|---|---|---|---|---|---|---|
| R09 | **Tokens refresh expirados no purgados de BD** | 2 | 2 | 4 | Comparación de fecha en validación | Bajo |
| R10 | **Política de contraseñas débil (mínimo 8 caracteres)** | 3 | 3 | 9 | Rate limiting como compensación | Medio |
| R11 | **Sin cifrado a nivel de campo para datos sensibles en BD** | 2 | 3 | 6 | Aislamiento lógico por IssuerId; TLS en tránsito | Medio |
| R12 | **Exportación de datos no anonimizada incluye PII completo** | 2 | 2 | 4 | Solo el titular puede exportar sus datos | Bajo |
| R13 | **Gestión de certificados sin HSM** | 1 | 4 | 4 | AES-256-GCM como alternativa | Bajo-Medio |

#### RIESGOS DE NIVEL BAJO (MITIGADOS)

| # | Riesgo | Mitigación actual |
|---|---|---|
| R14 | Ataques XSS | CSP strict-src 'self'; escape React/TSX |
| R15 | Ataques CSRF | Cookies SameSite=Strict; rotación de token en refresco |
| R16 | Clickjacking | X-Frame-Options: DENY |
| R17 | Detección de tipo MIME | X-Content-Type-Options: nosniff |
| R18 | Divulgación de información (stack traces) | ExceptionHandlingMiddleware; respuestas de error personalizadas en producción |
| R19 | Manipulación de registros de factura | Trigger PostgreSQL + inmutabilidad en aplicación + hash chain |

---

## 11. DERECHOS DE LOS INTERESADOS

### 11.1 Resumen de Derechos RGPD

| Derecho | Art. RGPD | Implementado | Método | Limitación |
|---|---|---|---|---|
| **Información** | 13/14 | Parcial | Aviso de privacidad en registro | Pendiente política de privacidad completa |
| **Acceso** | 15 | Sí | GET /api/v1/issuers/{id}/export | Solo datos propios del emisor |
| **Rectificación** | 16 | Sí | PUT /api/v1/issuers/{id} / PUT /api/v1/customers/{id} | Facturas emitidas: solo rectificación formal (R1–R5) |
| **Supresión** | 17 | Parcial | IsActive = false; eliminación de borradores | Facturas emitidas y auditoría no pueden eliminarse (retención legal) |
| **Limitación** | 18 | Parcial | Desactivación de cuenta | No hay endpoint específico de "restricción de tratamiento" |
| **Portabilidad** | 20 | Sí | GET /api/v1/issuers/{id}/export (JSON) | Solo JSON; no transferencia automática a terceros |
| **Oposición** | 21 | N/A | No aplica a tratamiento por necesidad contractual/legal | — |
| **Notificación a terceros** | 19 | No documentado | Requiere SOP | Pendiente procedimiento |

### 11.2 Endpoint de Portabilidad (RGPD Art. 20)

```
GET /api/v1/issuers/{id}/export
Authorization: Bearer JWT

Respuesta:
{
  "exportDate": "2026-04-02T10:30:00Z",
  "rgpdArticle": "RGPD Art. 20 — Derecho a la portabilidad de los datos",
  "issuer": {
    "id", "taxId", "name", "tradeName", "email", "phone",
    "address", "postalCode", "city", "provinceCode", "countryCode", "createdAt"
  },
  "customers": [ { "id", "taxId", "name", "tradeName", "email", "phone", ... } ],
  "invoices": [ { "id", "invoiceNumber", "seriesCode", "type", "status", "date", "amounts", ... } ]
}
```

**Restricciones:**
- Solo el emisor puede exportar sus propios datos (verificación de claim JWT)
- Incluye todas las facturas y clientes (sin filtrado)
- No incluye logs de auditoría ni respuestas AEAT (datos operacionales sensibles)
- No incluye detalles de líneas de factura (solo resumen de factura)

### 11.3 Ejercicio del Derecho de Supresión — Matriz de Decisión

| Dato solicitado | ¿Puede suprimirse? | Justificación | Alternativa |
|---|---|---|---|
| Facturas en borrador | Sí | Sin retención legal; antes de publicación | Eliminación definitiva posible |
| Facturas emitidas | No | RD 1007/2023; CCom Art. 30 (6 años) | Marcado como anulada (registro de Anulación) |
| Registros de auditoría | No | Ley Antifraude; RD 1007/2023 Art. 3.6 (4 años) | Anonimización no aplicable (inmutable) |
| Cuentas de clientes | Parcial | IsActive = false; datos retenidos por impuestos | Desactivación iniciada por el emisor |
| Cuenta de emisor | Parcial | IsActive = false; facturas + auditoría retenidas | Cierre de cuenta; retención de datos 6 años post-cierre |

---

## 12. NOTIFICACIÓN DE BRECHAS

### 12.1 Obligaciones (RGPD Arts. 33–34)

- **A la autoridad de control (AEPD):** Dentro de las **72 horas** desde el conocimiento de la brecha (Art. 33)
- **A los interesados afectados:** Sin dilación indebida, cuando la brecha pueda suponer un alto riesgo para sus derechos y libertades (Art. 34)

**Contacto AEPD:**
- Web: https://www.aepd.es
- Notificación de brechas: https://sedeagpd.gob.es/sede-electronica-web/vistas/formBrechaSeguridad/brechaSeguridad.jsf

### 12.2 Estado Actual

> **GAP IDENTIFICADO:** No existe un Procedimiento de Operación Estándar (SOP) documentado para la respuesta a brechas de seguridad. Este es un riesgo ALTO que debe remediarse antes de la puesta en producción.

### 12.3 Escenarios de Brecha Identificados

| Escenario | Detección | Notificación | Remediación |
|---|---|---|---|
| **Base de datos expuesta (credenciales filtradas)** | Logs de auditoría muestran consultas no autorizadas | 72h a AEPD; notificar a todos los afectados | Rotar credenciales BD; cambiar clave JWT; forzar reset de contraseñas |
| **Certificado FNMT robado (compromiso mTLS)** | Cert accedido por entidad no autorizada (registrado) | 72h a AEPD; notificar al emisor | Revocar cert en FNMT; reemitir; bloquear cert antiguo en AEAT |
| **Logs exponen PII (emails/IP en texto plano)** | Fichero de log accedido; revisión de auditoría | Según alcance (cliente vs. emisor vs. AEAT) | Implementar sanitización de logs; restringir acceso (chmod 600) |
| **Token JWT interceptado en tránsito** | No detectable (TLS previene); forzar siempre HTTPS | N/A si solo userId, email afectados (valor limitado) | Forzar HTTPS; exigir TLS 1.2+ |
| **Inyección SQL en búsqueda** | Consulta anómala en logs BD | 72h a AEPD si datos exfiltrados | Parchar filtro; auditar consultas; forzar reset de contraseñas |

---

## 13. CONCLUSIONES Y RECOMENDACIONES

### 13.1 Nivel de Riesgo Global

**MEDIO-ALTO**

**Justificación:**
- Gran volumen de datos fiscales sensibles (NIF/CIF, listas de clientes, facturas)
- Transmisión sistemática a la AEAT (obligación legal, no opcional)
- SaaS multi-tenant con infraestructura compartida (aislamiento solo lógico)
- Inmutabilidad en conflicto con derecho de supresión (restricción legal)
- Ausencia de módulo de seguridad hardware (HSM) para gestión de certificados
- Sin autenticación multifactor (MFA)
- Sin procedimiento documentado de respuesta a brechas

### 13.2 Fortalezas Identificadas

- Hash de contraseña robusto (PBKDF2-SHA256, 100K iteraciones)
- Registro de auditoría inmutable y cadena de hash VeriFactu (a prueba de manipulación)
- Gestión correcta de tokens JWT (corta expiración, cookies HttpOnly, rotación de refresco)
- HTTPS + TLS moderno (1.2+) forzado
- Aislamiento multi-tenant mediante filtrado SQL + claims JWT
- Endpoint de portabilidad de datos RGPD Art. 20 implementado
- Cumplimiento de ley tributaria española documentado (CCom, LGT, RD 1007/2023)
- Limitación de tasa en endpoints de autenticación
- Cabeceras de seguridad HTTP modernas (CSP, HSTS, X-Frame-Options, etc.)

### 13.3 Brechas y Riesgos

| Prioridad | Brecha/Riesgo |
|---|---|
| CRÍTICA | Sin SOP de respuesta a brechas de seguridad |
| ALTA | Sin MFA/2FA: protección débil ante toma de control de cuentas |
| ALTA | Logs pueden contener PII (emails, IPs) sin enmascaramiento automático |
| ALTA | Backups de BD sin cifrado verificado |
| MEDIA | Sin cumplimiento técnico de retención: sin purga automática tras RetainUntil |
| MEDIA | Política de contraseñas débil (mínimo 8 caracteres, sin bloqueo de cuenta) |
| MEDIA | Sin cifrado a nivel de campo para datos sensibles en BD |
| MEDIA | Riesgo de inyección SQL en filtros de búsqueda de texto libre |
| BAJA | Gestión de certificados sin HSM (opción para despliegues de alta seguridad) |

---

## 14. PLAN DE ACCIÓN

### 14.1 Acciones CRÍTICAS (Antes de Producción)

| ID | Acción | Responsable | Plazo |
|---|---|---|---|
| A01 | **Completar datos del responsable en la Política de Privacidad** ya publicada en `/privacy`: sustituir `PENDIENTE-NIF-FABRICANTE` por el NIF real y completar el domicilio fiscal (`frontend/src/pages/legal/PrivacyPage.tsx` líneas 21–22) | Legal / DPO | Antes de producción |
| A02 | **Redactar SOP de respuesta a brechas de seguridad** (RGPD Art. 33) incluyendo: equipo de respuesta, escalado 72h AEPD, plantillas de comunicación, simulacro trimestral | CISO / DPO | Antes de producción |
| A03 | **Cifrar backups de base de datos** (cifrado completo de disco o snapshots cifrados); documentar gestión de claves; probar restauración mensual | Infraestructura | Antes de producción |
| A04 | **Forzar HTTPS en todos los entornos**; enviar lista de precarga HSTS (ya configurado); renovación automática TLS (Let's Encrypt) | DevOps | Antes de producción |
| A05 | **Firmar Contrato de Encargo de Tratamiento** (RGPD Art. 28) con cada emisor que use el SaaS como clientes finales | Legal | Antes de producción |

### 14.2 Acciones de ALTA PRIORIDAD (Primeros 3 meses)

| ID | Acción | Responsable | Plazo |
|---|---|---|---|
| A06 | **Implementar MFA/2FA**: verificación por email (enlace válido 15 min) + TOTP opcional (Google Authenticator/Authy) + códigos de recuperación | Backend Dev | 1 mes |
| A07 | **Implementar sanitización de logs**: enmascarar emails (a***@domain.com), NIF/CIF (B*******); excluir tokens brutos, certificados, campos sensibles; filtro centralizado en librería de logging | Backend Dev | 1 mes |
| A08 | **Reforzar política de contraseñas**: mínimo 10 caracteres; al menos mayúscula + minúscula + dígito; rechazar las 1000 contraseñas más comunes; bloqueo de cuenta tras 10 intentos fallidos (bloqueo 15 min) | Backend Dev | 2 meses |
| A09 | **Implementar trabajo de retención de datos**: servicio en segundo plano para eliminar definitivamente registros tras RetainUntil; entradas de log de auditoría para acciones de eliminación; probar política de retención trimestralmente | Backend Dev | 3 meses |
| A10 | **Añadir registro de auditoría detallado para envíos AEAT**: registrar cada petición/respuesta SOAP (XML completo); rastrear certificado usado, timestamp, emisor; implementar panel de auditoría para visibilidad del emisor | Backend Dev | 3 meses |

### 14.3 Acciones de MEDIA PRIORIDAD (3–6 meses)

| ID | Acción | Responsable | Plazo |
|---|---|---|---|
| A11 | **Implementar validación de entrada en filtros de búsqueda**: lista blanca de caracteres seguros (alfanumérico, espacio, guión, punto); documentar protecciones de ORM | Backend Dev | 4 meses |
| A12 | **Añadir alertas de expiración de certificado FNMT**: notificación por email cuando el cert expira en 30 días; panel de administración mostrando estado del cert (vista del emisor) | Backend Dev | 5 meses |
| A13 | **Implementar exportación granular de registro de auditoría**: endpoint AuditController para listar logs de auditoría (cumplimiento RGPD); filtrar por rango de fechas, acción, tipo de entidad; restringir al titular de la cuenta + rol auditor opcional | Backend Dev | 6 meses |
| A14 | **Revisar y actualizar Registro de Actividades de Tratamiento (RAT)**: RGPD Art. 30 | DPO | 4 meses |

### 14.4 Acciones de BAJA PRIORIDAD (Nice-to-Have)

| ID | Acción | Responsable | Plazo |
|---|---|---|---|
| A15 | **HSM para gestión de certificados** (solo despliegues de alta seguridad): Azure Key Vault, AWS CloudHSM, o YubiHSM; elimina descifrado en memoria de aplicación | Infraestructura | Según demanda |
| A16 | **Notarización externa de registros de facturas**: envío de hash a servicio de notaría externa o árbol de Merkle; evidencia independiente de la BD del sistema | Backend Dev | Según demanda |
| A17 | **Cifrado a nivel de campo para emails/teléfonos de clientes en BD**: cifrado con ID de cliente como sal; campos indexados exentos; reduce riesgo si la BD es volcada | Backend Dev | Según demanda |
| A18 | **Portal de cliente (B2B)**: los destinatarios de facturas pueden ver/descargar facturas enviadas; requiere autenticación de cliente | Backend Dev | Según hoja de ruta |

---

## 15. REVISIÓN Y APROBACIÓN

### 15.1 Programa de Revisión

| Revisión | Fecha | Revisor | Desencadenante |
|---|---|---|---|
| **EIPD Inicial** | 02/04/2026 | DPO / Asesoría Legal | Evaluación previa a producción |
| **Revisión a 6 meses** | 02/10/2026 | DPO / Product Manager | Revisión rutinaria; verificar estado de recomendaciones |
| **Revisión anual** | 02/04/2027 | DPO / Equipo de Seguridad | Cambios, incidentes, actualizaciones normativas |
| **Revisión ad hoc** | Según necesidad | DPO | Nuevas integraciones de terceros, cambios en datos o normativa |

### 15.2 Eventos que Desencadenan una Actualización Inmediata de la EIPD

- Nuevas integraciones con terceros (pago, analítica, CRM)
- Cambios en la política de retención de datos
- Cambios significativos en mecanismos de contraseña/autenticación
- Nuevos campos de datos de clientes añadidos al sistema
- Incidentes de seguridad reportados
- Orientación de la AEPD o cambios normativos
- Renovación de gestión de certificados
- Cambio de proveedor de infraestructura cloud
- Expansión a nuevos mercados o países

### 15.3 Firmas de Aprobación

| Rol | Nombre | Fecha | Firma |
|---|---|---|---|
| **Responsable del Tratamiento** | | 02/04/2026 | ______________ |
| **Delegado de Protección de Datos (DPD)** | | 02/04/2026 | ______________ |
| **Responsable de Seguridad (CISO)** | | 02/04/2026 | ______________ |
| **Asesoría Legal** | | 02/04/2026 | ______________ |
| **Director Técnico (CTO)** | | 02/04/2026 | ______________ |

---

## 16. APÉNDICES

### Apéndice A — Inventario de Datos (Referencia Rápida)

| Entidad | Campos de Datos Personales | Responsable | Retención | Sensibilidad |
|---|---|---|---|---|
| **Emisor (Issuer)** | email, NIF/CIF, nombre, dirección, teléfono, hash contraseña | Emisor | 6 años post-cierre | Alta |
| **Cliente (Customer)** | NIF/CIF, nombre, email, teléfono, dirección | Emisor | 6 años desde última factura | Alta |
| **Factura (Invoice)** | importe, fecha, tipo, referencia cliente, referencia emisor | Emisor | 6 años fin ejercicio | Media |
| **InvoiceRecord** | Instantánea completa (JSON), hash, respuesta AEAT | Emisor | 6 años fin ejercicio | Alta (inmutable) |
| **AuditLog** | acción, userId, email, IP, UserAgent, cambios | Emisor | Mínimo 4 años | Media |
| **RefreshToken** | Hash del token, expiración | Emisor | 30 días | Media |
| **Certificado** | Huella digital, blob PFX cifrado | Emisor | Vigencia de la cuenta | Crítica |

### Apéndice B — Marco Normativo de Referencia

**Reglamentos y Directivas Europeas:**
- **RGPD (Reglamento 2016/679)** — Arts. 5, 6, 13–14, 15–22, 25, 28, 30, 32–36
- **Directiva IVA 2006/112/CE** — Art. 234(7): regla IVA para facturas electrónicas

**Legislación Española:**
- **Ley Orgánica 3/2018 (LOPDGDD)** — Implementación española del RGPD
- **Real Decreto 1007/2023 (VeriFactu)** — Envío de facturas electrónicas a AEAT; inmutabilidad, cadena de hash, retención
- **Real Decreto 1619/2012** — Reglamento de IVA y facturación; métodos de rectificación
- **Código de Comercio (CCom) Art. 30** — Retención de registros contables (6 años desde fin de ejercicio)
- **Ley General Tributaria (LGT) Art. 66** — Retención de registros fiscales (4 años)
- **Ley Antifraude 11/2021** — Obligaciones de trazabilidad y auditoría
- **Orden HAC/1177/2024** — Registro del Sistema de Información del Software (SIS)

**Estándares Técnicos:**
- **OWASP Top 10 (2021)** — Riesgos de seguridad en aplicaciones
- **Marco de Ciberseguridad NIST** — Gestión de riesgos
- **ISO/IEC 27001** — Sistema de gestión de seguridad de la información
- **Facturae 3.2.x** — Estándar XML de factura electrónica española

### Apéndice C — Contacto AEPD y AEAT

**Agencia Española de Protección de Datos (AEPD):**
- Web: https://www.aepd.es
- Notificación de brechas: https://sedeagpd.gob.es/sede-electronica-web/
- Sede electrónica: https://sedeagpd.gob.es

**Agencia Estatal de Administración Tributaria (AEAT):**
- Web: https://www.aeat.es
- Solicitudes LOPD/GDPR: https://www.aeat.es/es/privacidad

### Apéndice D — Estructura del Contrato de Encargo de Tratamiento (Art. 28 RGPD)

El contrato entre el emisor (responsable) y el proveedor SaaS (encargado) debe cubrir:

1. Alcance del tratamiento (datos de facturas, logs de auditoría, certificados)
2. Instrucciones de tratamiento (envío AEAT, retención, controles de acceso)
3. Obligaciones del encargado (confidencialidad, medidas de seguridad, subencargados)
4. Facilitación de derechos de los interesados (exportación, acceso, rectificación)
5. Plazo y terminación (devolución o eliminación de datos)
6. Responsabilidad e indemnización
7. Derechos de auditoría (verificación de cumplimiento)

**Plantilla estándar:** Plantilla de Acuerdo de Tratamiento de Datos del RGPD UE Art. 28 (EDPB)

---

*Documento elaborado en cumplimiento del artículo 35 del Reglamento (UE) 2016/679 (RGPD) y la Ley Orgánica 3/2018 de Protección de Datos Personales y garantía de los derechos digitales (LOPDGDD).*

*Para consultas o ejercicio de derechos, contactar con el Delegado de Protección de Datos.*
