# SOP — Procedimiento de Respuesta a Brechas de Seguridad (Data Breach)

**Referencia:** RGPD Arts. 33–34 | LOPDGDD LO 3/2018 | Directrices AEPD 1/2021  
**Sistema afectado:** Facturas SaaS  
**Versión:** 1.0 · 02/04/2026  
**Clasificación:** Confidencial — Uso Interno  
**Propietario:** Responsable de Tratamiento / DPO  
**Revisión:** Anual o tras cualquier incidente real

---

## ÍNDICE

1. [Objetivo y Alcance](#1-objetivo-y-alcance)
2. [Definiciones](#2-definiciones)
3. [Roles y Responsabilidades](#3-roles-y-responsabilidades)
4. [Capacidades de Detección del Sistema](#4-capacidades-de-detección-del-sistema)
5. [Clasificación de Brechas](#5-clasificación-de-brechas)
6. [Proceso de Respuesta: Las 72 Horas](#6-proceso-de-respuesta-las-72-horas)
7. [Notificación a la AEPD](#7-notificación-a-la-aepd)
8. [Notificación a los Interesados](#8-notificación-a-los-interesados)
9. [Contención por Escenario](#9-contención-por-escenario)
10. [Preservación de Evidencias](#10-preservación-de-evidencias)
11. [Registro del Incidente](#11-registro-del-incidente)
12. [Revisión Post-Incidente](#12-revisión-post-incidente)
13. [Simulacros](#13-simulacros)
14. [Contactos de Emergencia](#14-contactos-de-emergencia)

---

## 1. OBJETIVO Y ALCANCE

### 1.1 Objetivo

Este procedimiento define los pasos a seguir desde el momento en que se detecta o se sospecha de una brecha de seguridad hasta su cierre, incluyendo las obligaciones de notificación a la **Agencia Española de Protección de Datos (AEPD)** en el plazo máximo de **72 horas** y a los interesados afectados.

### 1.2 Alcance

Aplica a **cualquier incidente** que cause o pueda causar:

- Acceso no autorizado a datos personales almacenados en la base de datos PostgreSQL
- Pérdida, destrucción o alteración de facturas, clientes o datos de emisores
- Divulgación no autorizada de datos a terceros no previstos
- Compromiso de credenciales (JWT keys, contraseñas, certificados FNMT)
- Interrupción del servicio que afecte a la integridad o disponibilidad de datos fiscales

### 1.3 Marco Normativo

| Norma | Artículo | Obligación |
|---|---|---|
| **RGPD (UE) 2016/679** | Art. 33 | Notificar a la AEPD en 72 h si hay riesgo para los derechos y libertades de las personas |
| **RGPD (UE) 2016/679** | Art. 34 | Notificar a los interesados sin dilación si el riesgo es alto |
| **RGPD (UE) 2016/679** | Art. 5.1.f | Integridad y confidencialidad como principio fundamental |
| **RGPD (UE) 2016/679** | Art. 32 | Medidas técnicas y organizativas proporcionales al riesgo |
| **LOPDGDD 3/2018** | Art. 73 | Infracciones graves: notificación tardía o incompleta a la AEPD |
| **Directrices AEPD 1/2021** | — | Guía práctica de respuesta a brechas para Responsables del Tratamiento |
| **RD 1007/2023 (VeriFactu)** | Art. 3.6 | Obligación de conservar registros de facturación; integridad de la cadena de hash |

> **Sanción máxima por incumplimiento del Art. 33:** hasta 10 millones de euros o el 2% del volumen de negocio global anual (el mayor de los dos), conforme al RGPD Art. 83.4.

---

## 2. DEFINICIONES

| Término | Definición en el contexto de Facturas SaaS |
|---|---|
| **Brecha de seguridad** | Todo incidente que cause, de forma accidental o ilícita, la destrucción, pérdida, alteración, comunicación no autorizada o acceso no autorizado a datos personales almacenados o procesados por el sistema |
| **Datos personales** | NIF/CIF, razón social, email, teléfono, dirección fiscal, hash de contraseña, IP, User-Agent, tokens de sesión, datos de facturas (emisor y cliente), certificados FNMT cifrados |
| **Interesado afectado** | Cualquier emisor registrado (empresa/autónomo) o cliente de un emisor cuyos datos estén en la base de datos |
| **Responsable del tratamiento** | El emisor que usa el SaaS; también el proveedor SaaS respecto a sus usuarios directos |
| **Encargado del tratamiento** | El proveedor de infraestructura (hosting, base de datos) |
| **AEPD** | Agencia Española de Protección de Datos — autoridad de control competente en España |
| **DPO/DPD** | Delegado de Protección de Datos |
| **RTO** | Recovery Time Objective — tiempo máximo aceptable de interrupción del servicio |
| **RPO** | Recovery Point Objective — pérdida máxima aceptable de datos |
| **Huella (hash)** | SHA-256 de cada InvoiceRecord; forma la cadena de integridad VeriFactu |

---

## 3. ROLES Y RESPONSABILIDADES

### 3.1 Equipo de Respuesta a Incidentes (ERI)

| Rol | Persona/Cargo | Responsabilidad principal | Contacto |
|---|---|---|---|
| **Coordinador del Incidente** | CTO / Responsable Técnico | Liderar la respuesta técnica; tomar decisiones de contención | [RELLENAR] |
| **DPO / Responsable de Privacidad** | DPD o Asesoría Legal | Evaluar el riesgo RGPD; redactar y enviar notificación a la AEPD | [RELLENAR] |
| **Responsable de Infraestructura** | DevOps / Sysadmin | Acceso a logs, BD, backups, cortafuegos | [RELLENAR] |
| **Responsable Legal** | Abogado / Asesoría | Revisar comunicaciones externas; valorar obligaciones contractuales | [RELLENAR] |
| **Responsable de Comunicación** | CEO / Dirección | Comunicar con clientes afectados y medios si procede | [RELLENAR] |

### 3.2 Árbol de Escalado

```
Cualquier empleado detecta anomalía
            ↓
  Coordinador del Incidente
  (máx. 15 min para activar ERI)
            ↓
  ERI se reúne (presencial o videollamada)
  (máx. 1 hora desde detección)
            ↓
  Clasificación del incidente (ver sección 5)
            ↓
  ¿Implica datos personales?
     Sí → DPO activa protocolo AEPD (reloj 72h empieza)
     No → Respuesta técnica estándar
```

### 3.3 Cuándo Activar Este SOP

Activar **inmediatamente** ante cualquiera de estos indicadores:

- Acceso no autorizado detectado en logs de auditoría (`AuditLog.IpAddress` desconocida, `UserEmail` no reconocida)
- Múltiples intentos fallidos de login en AuthController (rate limiter activado masivamente)
- Error 500 masivo en `ExceptionHandlingMiddleware` con trazas en logs de fichero
- Alerta del proveedor de hosting sobre acceso anómalo a la base de datos
- Empleado reporta credenciales filtradas (JWT key, connection string, master key de cifrado)
- Correo externo reportando recepción de datos confidenciales de emisores
- Respuesta anómala de la AEAT que indique datos incorrectos o duplicados en registros VeriFactu
- Compromiso de la clave privada del certificado FNMT de un emisor

---

## 4. CAPACIDADES DE DETECCIÓN DEL SISTEMA

### 4.1 Mecanismos Existentes en la App

| Mecanismo | Ubicación en el código | Qué detecta |
|---|---|---|
| **Tabla `AuditLog`** | `Facturas.Domain/Entities/AuditLog.cs` | Toda acción sobre Invoice, Customer, Issuer con userId, email, IP, UserAgent, timestamp |
| **GET /api/v1/audit/{entityType}/{entityId}** | `AuditController.cs` | Permite consultar el trail de auditoría de cualquier entidad |
| **Logs Serilog** | `logs/facturas-YYYY-MM-DD.log` | Errores HTTP, fallos JWT, excepciones no controladas, AEAT responses |
| **Rate limiter auth** | `AuthController.cs` — `[EnableRateLimiting("auth")]` | 5 intentos/15 min por IP → bloquea fuerza bruta |
| **InvoiceImmutabilityException** | `ExceptionHandlingMiddleware.cs` | Intento de modificar un InvoiceRecord — log Warning automático |
| **RetentionComplianceService** | `RetentionComplianceService.cs` | Alerta diaria si registros superan su RetainUntil |
| **JWT validation** | `Program.cs` | Tokens inválidos, expirados, issuer/audience incorrecto → 401 en log |

### 4.2 Cómo Hacer una Consulta de Auditoría ante un Incidente

```bash
# Consultar trail de auditoría de una factura sospechosa
GET /api/v1/audit/Invoice/{invoiceId}
Authorization: Bearer {admin_token}

# Consultar trail de un emisor
GET /api/v1/audit/Issuer/{issuerId}
Authorization: Bearer {admin_token}

# Buscar en logs de fichero accesos de una IP sospechosa
grep "192.168.X.X" logs/facturas-$(date +%Y-%m-%d).log

# Ver todos los errores de autenticación del día
grep "Unauthorized\|401\|failed" logs/facturas-$(date +%Y-%m-%d).log
```

### 4.3 Limitaciones Actuales (GAPs — ver sección al final)

- No existe endpoint para **revocar todas las sesiones** de un emisor de forma inmediata
- No hay **alertas automáticas** por email ante anomalías de seguridad
- Los logs son **texto plano en fichero local** — riesgo de pérdida si el servidor se ve comprometido
- No hay **panel de administración** centralizado para ver actividad sospechosa en tiempo real

---

## 5. CLASIFICACIÓN DE BRECHAS

### 5.1 Niveles de Severidad

| Nivel | Criterio | Ejemplos en Facturas SaaS | Tiempo de respuesta inicial |
|---|---|---|---|
| **CRÍTICO (P0)** | Acceso masivo no autorizado a datos de múltiples emisores; compromiso de claves maestras; exfiltración de base de datos completa | Volcado de la BD PostgreSQL; robo de `Jwt:Key` o `CertificateProtection:MasterKey`; acceso root al servidor | < 15 minutos |
| **ALTO (P1)** | Acceso no autorizado a datos de un emisor específico; compromiso de un certificado FNMT; token JWT de larga duración comprometido | Un emisor accede a facturas de otro; certificado FNMT de un cliente robado | < 1 hora |
| **MEDIO (P2)** | Exposición de logs con datos PII; acceso no autorizado a datos no financieros; borrado accidental de datos no críticos | Logs con emails e IPs expuestos públicamente; borrado accidental de borradores de facturas | < 4 horas |
| **BAJO (P3)** | Intentos fallidos sin éxito confirmado; anomalías menores sin exfiltración | Campaña de fuerza bruta bloqueada por rate limiter; error de configuración sin exposición de datos | < 24 horas |

### 5.2 Tipo de Brecha RGPD

| Tipo | Descripción | ¿Notificar AEPD? | ¿Notificar interesados? |
|---|---|---|---|
| **Confidencialidad** | Acceso o divulgación no autorizada | Sí (si hay riesgo) | Sí (si riesgo alto) |
| **Integridad** | Alteración o modificación no autorizada de datos | Sí (si hay riesgo) | Sí (si riesgo alto) |
| **Disponibilidad** | Pérdida o destrucción de datos; datos inaccesibles | Sí (si no hay backup) | Sí (si afecta derechos) |

> En Facturas SaaS, una brecha de **integridad de InvoiceRecord** es especialmente grave porque rompe la cadena de hash VeriFactu y puede implicar sanciones adicionales de la AEAT (RD 1007/2023).

---

## 6. PROCESO DE RESPUESTA: LAS 72 HORAS

### 6.1 Diagrama de Flujo General

```
T+0h   DETECCIÓN del incidente
         ↓
T+0:15  NOTIFICACIÓN al Coordinador del Incidente
         ↓
T+1h   EVALUACIÓN inicial:
        • ¿Qué datos están afectados?
        • ¿Cuántos interesados?
        • ¿Cuál es la naturaleza?
        • ¿Sigue activa la brecha?
         ↓
T+1h   CONTENCIÓN inmediata (ver sección 9)
         ↓
T+2h   COMUNICACIÓN interna al ERI
         ↓
T+4h   ¿Implica datos personales con riesgo?
        SÍ → Iniciar proceso de notificación AEPD (sección 7)
        NO → Continuar respuesta técnica sin notificación
         ↓
T+24h  NOTIFICACIÓN PROVISIONAL a la AEPD
        (si aún no hay datos completos — se puede completar después)
         ↓
T+48h  ANÁLISIS forense: qué pasó, cómo, qué datos
         ↓
T+72h  NOTIFICACIÓN COMPLETA a la AEPD (plazo máximo RGPD Art. 33)
        + Notificación a interesados si riesgo alto (RGPD Art. 34)
         ↓
T+7d   INFORME POST-INCIDENTE interno
         ↓
T+30d  REVISIÓN de controles y medidas correctoras
```

### 6.2 Fase 1: Detección y Evaluación Inicial (T+0h → T+2h)

**Checklist obligatorio al detectar un incidente:**

```
□ ¿Cuándo se produjo? (fecha/hora exacta o estimada)
□ ¿Quién lo detectó? (empleado, cliente, sistema, tercero)
□ ¿Cómo se detectó? (log, alerta, reporte externo, accidental)
□ ¿Está activa la brecha en este momento?
□ ¿Qué sistemas están afectados? (API, BD, logs, certificados)
□ ¿Qué tipos de datos están involucrados?
   □ NIF/CIF de emisores
   □ NIF/CIF de clientes en facturas
   □ Emails / teléfonos
   □ Hashes de contraseñas
   □ Certificados FNMT cifrados
   □ Tokens JWT / refresh tokens
   □ Datos financieros (importes, facturas)
   □ Registros VeriFactu (InvoiceRecord + hash chain)
   □ Logs de auditoría (IP, User-Agent)
□ ¿Cuántos interesados potencialmente afectados? (emisores + clientes)
□ ¿Se ha transferido a terceros? (AEAT, proveedor hosting)
```

### 6.3 Fase 2: Contención (T+1h → T+4h)

Ver **sección 9** para pasos específicos por tipo de brecha.

**Acciones universales de contención:**

```
□ Preservar evidencias ANTES de cualquier cambio (sección 10)
□ Aislar sistemas comprometidos sin destruir logs
□ Revocar credenciales comprometidas (JWT key, connection string, master key)
□ Invalidar todas las sesiones activas (RefreshToken → null para emisores afectados)
□ Bloquear la IP o rango de IPs atacante en cortafuegos
□ Si brecha activa en BD: aislar la instancia PostgreSQL (no apagar — preservar logs)
□ Contactar al proveedor de hosting/cloud con evidencias
```

### 6.4 Fase 3: Investigación Forense (T+4h → T+48h)

**Fuentes de evidencia disponibles en Facturas SaaS:**

| Fuente | Qué buscar | Cómo acceder |
|---|---|---|
| **Tabla `AuditLog`** (BD) | Acciones no autorizadas, IPs desconocidas, emails de atacantes | `GET /api/v1/audit/{entityType}/{entityId}` o consulta SQL directa |
| **Logs Serilog** (fichero) | Errores 500, intentos auth fallidos, queries lentas | `tail -f logs/facturas-YYYY-MM-DD.log` |
| **Tabla `Issuers`** | `RefreshTokenHash` modificados inesperadamente, `IsActive` cambiado | Consulta SQL directa (solo DBA autorizado) |
| **Tabla `InvoiceRecords`** | Intentos de modificación (trigger bloqueó → log de error) | Consulta SQL + verificación de hash chain |
| **Logs del servidor web / proxy** | IPs, tiempos, payloads de requests | Depende del proveedor de hosting |
| **Logs PostgreSQL** | Queries ejecutadas, conexiones, errores de autenticación BD | `pg_log/` en servidor PostgreSQL |

**Verificación de integridad de la cadena VeriFactu:**

```sql
-- Verificar que ningún InvoiceRecord ha sido alterado
-- (el hash de cada registro debe derivar del registro anterior)
SELECT 
    ir.id,
    ir.sequence_number,
    ir.content_hash,
    ir.previous_hash,
    ir.created_at,
    ir.issuer_id
FROM invoice_records ir
ORDER BY ir.issuer_id, ir.sequence_number;
-- Comparar previous_hash[n] == content_hash[n-1] para cada emisor
```

### 6.5 Fase 4: Recuperación (T+48h → T+72h)

```
□ Aplicar parche/corrección que tapó la vulnerabilidad
□ Restaurar datos desde backup cifrado si hubo pérdida/corrupción
□ Verificar integridad de la cadena de hash VeriFactu post-restauración
□ Restablecer certificados FNMT comprometidos (revocar en FNMT + reemitir)
□ Forzar cambio de contraseña a todos los emisores afectados
□ Regenerar JWT signing key (invalida todos los access tokens activos)
□ Actualizar variables de entorno: Jwt:Key, CertificateProtection:MasterKey
□ Comunicar a la AEPD el resultado de la investigación (completar notificación)
□ Monitorización reforzada durante 7 días post-incidente
```

---

## 7. NOTIFICACIÓN A LA AEPD

### 7.1 Plazo Legal

| Situación | Plazo | Base legal |
|---|---|---|
| **Brecha con riesgo para los derechos y libertades** | **72 horas** desde el conocimiento | RGPD Art. 33.1 |
| **Brecha sin riesgo significativo** | No es obligatorio notificar, pero sí **documentar** internamente | RGPD Art. 33.5 |
| **Notificación tardía** (>72h) | Permitida si se justifica el retraso por escrito | RGPD Art. 33.1 in fine |

> **INICIO DEL PLAZO:** El reloj de las 72 horas comienza cuando el responsable del tratamiento **tiene conocimiento** del incidente — no cuando se confirma técnicamente. Si hay sospechas fundadas, el plazo ya corre.

### 7.2 Canal de Notificación

**Sede electrónica de la AEPD (método recomendado):**
- URL: https://sedeagpd.gob.es/sede-electronica-web/vistas/formBrechaSeguridad/brechaSeguridad.jsf
- Acceso con: certificado digital, DNI electrónico o Cl@ve
- Disponible 24/7

**Alternativa telefónica (solo para consultas, no notificación oficial):**
- Teléfono: 901 100 099 / 91 266 35 17

### 7.3 Información Obligatoria en la Notificación (RGPD Art. 33.3)

La notificación a la AEPD **debe incluir como mínimo**:

```
a) NATURALEZA DE LA BRECHA
   □ Tipo: confidencialidad / integridad / disponibilidad
   □ Categorías de datos afectados (NIF/CIF, emails, datos financieros, etc.)
   □ Categorías de interesados afectados (emisores, clientes B2B, clientes B2C)
   □ Número aproximado de interesados afectados
   □ Número aproximado de registros afectados

b) DATOS DEL DPO / PUNTO DE CONTACTO
   □ Nombre y apellidos del DPD o responsable designado
   □ Email de contacto
   □ Teléfono

c) CONSECUENCIAS PROBABLES
   □ Impacto sobre los interesados (riesgo financiero, suplantación, fraude fiscal)
   □ Impacto en la cadena VeriFactu si procede
   □ Datos enviados a AEAT que puedan estar comprometidos

d) MEDIDAS ADOPTADAS O PROPUESTAS
   □ Contención técnica aplicada
   □ Investigación en curso
   □ Medidas para evitar recurrencia
   □ Si se notificará a los interesados (y cuándo)
```

### 7.4 Plantilla de Notificación a la AEPD

```
NOTIFICACIÓN DE BRECHA DE SEGURIDAD — RGPD ART. 33

Fecha y hora de la notificación: [DD/MM/YYYY HH:MM UTC]
Fecha y hora de detección de la brecha: [DD/MM/YYYY HH:MM UTC]
Motivo del retraso si >72h: [explicación o "no aplica"]

IDENTIFICACIÓN DEL RESPONSABLE
Nombre/Razón Social: FacturasApp / [Razón Social Real]
NIF: [RELLENAR]
Dirección: [RELLENAR]
DPD / Punto de contacto: [Nombre] — privacy@facturas.app

NATURALEZA DE LA BRECHA
Tipo de brecha: [Confidencialidad / Integridad / Disponibilidad / Combinada]
Descripción: [Descripción técnica clara y concisa de lo ocurrido]

DATOS Y INTERESADOS AFECTADOS
Categorías de datos: [Ej.: NIF/CIF, razón social, email, datos de facturación]
Categorías de interesados: [Ej.: emisores registrados, clientes B2B de los emisores]
Nº aproximado de interesados: [número o estimación]
Nº aproximado de registros: [número o estimación]

CONSECUENCIAS PROBABLES
[Describir el riesgo real: fraude fiscal, suplantación de identidad, acceso a datos 
financieros, alteración de registros VeriFactu, etc.]

MEDIDAS ADOPTADAS O PROPUESTAS
1. [Medida de contención — ej.: revocación de credenciales comprometidas]
2. [Medida de investigación — ej.: análisis forense en curso]
3. [Medida correctora — ej.: actualización del sistema de autenticación]
4. [Comunicación a interesados: sí/no/pendiente de evaluación]

Firma del Responsable del Tratamiento / DPD: _______________
```

### 7.5 Notificación Provisional vs. Completa

Si a las 72 horas **no se dispone de toda la información**, se puede enviar una **notificación provisional**:

1. Enviar lo que se sabe a las 72h con indicación explícita: *"Esta notificación es provisional. Se completará con información adicional en el plazo de [X] días"*
2. Enviar una **notificación complementaria** tan pronto como se disponga de datos completos
3. Hacer referencia al número de expediente de la notificación original

---

## 8. NOTIFICACIÓN A LOS INTERESADOS

### 8.1 Cuándo es Obligatorio Notificar (RGPD Art. 34)

La notificación a los interesados es **obligatoria** cuando la brecha pueda suponer un **alto riesgo** para sus derechos y libertades.

En Facturas SaaS, el riesgo es **automáticamente ALTO** si:

- Se han expuesto NIF/CIF + datos de facturación (riesgo de fraude fiscal o suplantación)
- Se han expuesto hashes de contraseñas (riesgo de acceso a la cuenta)
- Se han comprometido certificados FNMT (riesgo de firma fraudulenta de facturas)
- Se han expuesto datos de clientes B2B (riesgo para terceros que no son usuarios del SaaS)

### 8.2 Cuándo NO es Obligatorio (RGPD Art. 34.3)

No es necesario notificar a los interesados si:

- Se han aplicado medidas técnicas adecuadas (ej.: datos cifrados con AES-256-GCM y la clave no fue comprometida)
- Se han tomado medidas posteriores que eliminan el riesgo alto
- Supondría un esfuerzo desproporcionado → sustitución por comunicación pública (informar en el panel del usuario del SaaS)

### 8.3 Canal de Notificación a Emisores

Los emisores (usuarios directos del SaaS) serán notificados por:

1. **Email** al email registrado en la cuenta (`Issuer.Email`)
2. **Banner de alerta** en la interfaz web al hacer login
3. Si el email no llega: **notificación visible** en el panel de control tras autenticarse

### 8.4 Plantilla de Comunicación a los Interesados

**Asunto:** [URGENTE] Aviso de seguridad — Acceso no autorizado a datos en FacturasApp

```
Estimado/a [Razón Social / Nombre],

Le contactamos para informarle de un incidente de seguridad que puede 
haber afectado a sus datos en FacturasApp.

¿QUÉ OCURRIÓ?
[Descripción clara en lenguaje no técnico. Ej.: "Detectamos acceso no autorizado 
a nuestra base de datos el [fecha], lo que puede haber expuesto datos de su cuenta."]

¿QUÉ DATOS PUEDEN ESTAR AFECTADOS?
[Listar específicamente: ej. "su dirección de email, NIF/CIF y datos de 
facturación emitida"]

¿QUÉ RIESGO SUPONE PARA USTED?
[Explicar el riesgo real en términos concretos. Ej.: "Podría recibir intentos 
de phishing usando sus datos fiscales. Le recomendamos estar alerta ante 
comunicaciones que soliciten datos bancarios."]

¿QUÉ HEMOS HECHO?
1. Hemos bloqueado el acceso no autorizado de forma inmediata.
2. Hemos notificado a la Agencia Española de Protección de Datos (AEPD).
3. Hemos reforzado nuestras medidas de seguridad.
4. [Otras medidas adoptadas]

¿QUÉ DEBE HACER USTED?
□ Cambie su contraseña en FacturasApp inmediatamente: [enlace directo]
□ Revise sus facturas emitidas para detectar cualquier irregularidad.
□ Si nota actividad sospechosa en el sistema, contáctenos en: 
  privacy@facturas.app o en el formulario de la AEPD: www.aepd.es

Sus derechos (RGPD Arts. 15–22) siguen plenamente vigentes. Puede ejercerlos 
contactando con nuestro DPD en: privacy@facturas.app

Disculpe los inconvenientes causados. La seguridad de sus datos es 
nuestra máxima prioridad.

Atentamente,
[Nombre del Responsable]
FacturasApp
```

---

## 9. CONTENCIÓN POR ESCENARIO

### Escenario 1: Volcado / Exfiltración de la Base de Datos PostgreSQL

**Indicadores:** alertas del proveedor de hosting, queries masivas en logs de BD, picos de tráfico de salida

**Pasos de contención:**

```
INMEDIATO (T+0:15):
□ 1. Aislar la instancia de BD del acceso externo (firewall rule: denegar todo excepto app)
□ 2. NO apagar el servidor — preservar logs de pg_log/
□ 3. Capturar snapshot del estado actual (pg_dump + logs)
□ 4. Verificar qué tablas fueron accedidas: Issuers, Customers, Invoices, InvoiceRecords, AuditLogs

CONTENCIÓN (T+1h):
□ 5. Rotar contraseña de BD inmediatamente (actualizar connection string en variables de entorno)
□ 6. Rotar Jwt:Key → invalida TODOS los access tokens activos en el sistema
□ 7. Rotar CertificateProtection:MasterKey si los certificados FNMT pudieron ser descifrados
□ 8. Reiniciar la aplicación con nuevas credenciales
□ 9. Forzar logout de todos los emisores (limpiar RefreshTokenHash en tabla Issuers):
     UPDATE issuers SET refresh_token_hash = NULL, refresh_token_expires_at = NULL;

INVESTIGACIÓN:
□ 10. Determinar qué registros fueron accedidos (pg_log + AuditLog)
□ 11. Verificar integridad de la cadena de hash VeriFactu (sección 6.4)
□ 12. Notificar a AEPD (T+72h máximo)
□ 13. Notificar a todos los emisores afectados
□ 14. Considerar notificar a la AEAT si registros VeriFactu fueron comprometidos
```

**Datos en riesgo:** NIF/CIF, emails, hashes de contraseñas (PBKDF2 — no reversibles directamente), datos financieros, IPs, certificados cifrados (AES-256-GCM — riesgo solo si también se obtuvo la master key)

---

### Escenario 2: Compromiso de Credenciales (Jwt:Key, MasterKey, Connection String)

**Indicadores:** aparición de estas variables en repositorios públicos, foro de hackers, notificación de GitHub Secret Scanning

**Pasos de contención:**

```
INMEDIATO:
□ 1. Rotar INMEDIATAMENTE la credencial comprometida en variables de entorno del servidor
□ 2. Reiniciar la aplicación
□ 3. Si Jwt:Key fue comprometida: todos los tokens activos quedan invalidados automáticamente
□ 4. Si CertificateProtection:MasterKey fue comprometida:
     - Evaluar si los blobs PFX cifrados fueron exfiltrados
     - Si sí: notificar a cada emisor para que revoque su certificado FNMT
□ 5. Si Connection String fue comprometida: cambiar usuario/contraseña de PostgreSQL
□ 6. Limpiar historial de git si la fuga fue por commit: git rewrite history
□ 7. Si fue en repositorio público: asumir que el secreto ha sido comprometido aunque
     ya no esté visible (cacheado por bots de escaneo)

NOTIFICACIÓN:
□ 8. Si los certificados FNMT de emisores están en riesgo:
     - Notificar individualmente a cada emisor afectado
     - Instrucciones para revocar certificado en FNMT y reemitir
□ 9. Notificar a AEPD si datos personales pudieron ser descifrados
```

---

### Escenario 3: Compromiso de Certificado FNMT de un Emisor

**Indicadores:** reporte del emisor, uso fraudulento de su certificado en AEAT, alerta del sistema de firma

**Pasos de contención:**

```
□ 1. Identificar el emisor afectado (IssuerId, TaxId)
□ 2. Eliminar el certificado comprometido de la BD:
     UPDATE issuers SET encrypted_cert_blob = NULL, cert_thumbprint = NULL WHERE id = '{id}';
□ 3. Notificar al emisor para que:
     a. Revoque el certificado en la FNMT (fnmt.es → Revocar certificado)
     b. Solicite un nuevo certificado
     c. Lo configure de nuevo en FacturasApp
□ 4. Verificar si se enviaron facturas fraudulentas a AEAT con ese certificado:
     SELECT * FROM invoice_records WHERE issuer_id = '{id}' AND submission_state IN ('Submitted', 'Accepted')
     ORDER BY created_at DESC LIMIT 50;
□ 5. Si hay facturas fraudulentas enviadas a AEAT:
     - Notificar a la AEAT directamente (aeat.es — Sede Electrónica)
     - El emisor debe emitir facturas de Anulación (tipo Anulacion en InvoiceRecord)
□ 6. Auditar qué otros datos del emisor pudieron ser accedidos
□ 7. Notificar a la AEPD si hay datos personales expuestos
```

---

### Escenario 4: Acceso No Autorizado a Datos de Otro Emisor (Cross-Tenant)

**Indicadores:** emisor reporta ver facturas que no son suyas; AuditLog muestra userId de emisor A accediendo a entidades de emisor B

**Pasos de contención:**

```
□ 1. Verificar el AuditLog de las entidades afectadas:
     GET /api/v1/audit/Invoice/{invoiceId}
     Buscar entradas con UserId que no corresponde al IssuerId propietario

□ 2. Invalidar sesión del emisor sospechoso inmediatamente:
     UPDATE issuers SET refresh_token_hash = NULL WHERE id = '{atacanteId}';

□ 3. Identificar el vector de acceso:
     - ¿SQL injection en filtros de búsqueda?
     - ¿Bug en validación del claim JWT?
     - ¿Compartición accidental de URL con token válido?

□ 4. Notificar a AMBOS emisores:
     - Al afectado: qué datos fueron vistos
     - Al que accedió: si fue error o ataque deliberado

□ 5. Revisar TODOS los endpoints con filtrado por IssuerId
□ 6. Notificar a AEPD (brecha de confidencialidad confirmada)
```

---

### Escenario 5: Exfiltración de Logs con PII

**Indicadores:** logs accesibles públicamente en servidor web; directorio /logs sin autenticación; logs en servicio cloud mal configurado

**Pasos de contención:**

```
□ 1. Asegurar el directorio de logs INMEDIATAMENTE (chmod 600 / permisos restrictivos)
□ 2. Si estaban en URL pública: revocar acceso y purgar caché CDN
□ 3. Evaluar qué PII contenían los logs:
     - IPs de acceso (siempre presentes)
     - Emails de usuarios (presentes en logs de auth)
     - UserAgents (presentes)
     - IDs de entidades (presentes pero no directamente PII)
□ 4. Los logs NO contienen: contraseñas, tokens en bruto, NIF/CIF, importes
     (por diseño del sistema — sólo acciones y metadatos)
□ 5. Evaluar número de interesados afectados (cada línea de log = 1 posible interesado)
□ 6. Notificar a AEPD si el volumen es significativo o el período de exposición fue largo
□ 7. Implementar inmediatamente: rotación de logs, restricción de acceso, sanitización de PII en logs
```

---

## 10. PRESERVACIÓN DE EVIDENCIAS

### 10.1 Principio Fundamental

**Preservar SIEMPRE antes de contener.** La destrucción de evidencias puede dificultar la investigación y agravar la responsabilidad legal.

### 10.2 Qué Preservar y Cómo

| Evidencia | Método de preservación | Responsable |
|---|---|---|
| **Logs Serilog del día** | `cp logs/facturas-$(date +%Y-%m-%d).log /evidencias/incidente-$(date +%Y%m%d)/` | Responsable Infraestructura |
| **Logs PostgreSQL** | `cp -r /var/log/postgresql/ /evidencias/incidente-$(date +%Y%m%d)/pg_log/` | Responsable Infraestructura |
| **Snapshot de BD** | `pg_dump -Fc facturas_db > /evidencias/incidente-$(date +%Y%m%d)/db_snapshot.dump` | Responsable Infraestructura |
| **Tabla AuditLog completa** | `psql -c "COPY audit_logs TO '/evidencias/audit_$(date +%Y%m%d).csv' CSV HEADER;"` | Responsable Infraestructura |
| **Tabla InvoiceRecords** | Ídem — para verificar integridad de cadena de hash | Responsable Infraestructura |
| **Variables de entorno** (sin secrets) | Documentar qué variables existían y sus nombres | Coordinador del Incidente |
| **Capturas de pantalla** | De cualquier panel de administración que muestre actividad | Cualquier miembro del ERI |
| **Logs del servidor web/proxy** | Nginx/Apache access.log + error.log del período | Responsable Infraestructura |

### 10.3 Cadena de Custodia

Para cada evidencia preservada, documentar:

```
Evidencia: [nombre del fichero/artefacto]
Fecha/hora de captura: [DD/MM/YYYY HH:MM UTC]
Capturado por: [nombre y rol]
Hash SHA-256 del fichero: [hash]
Ubicación de almacenamiento: [ruta o sistema]
Acceso restringido a: [nombres de personas autorizadas]
```

> Las evidencias deben almacenarse en un sistema **separado y seguro**, no en el mismo servidor comprometido.

---

## 11. REGISTRO DEL INCIDENTE

### 11.1 Registro Obligatorio (RGPD Art. 33.5)

**Todos los incidentes**, incluso los que no requieran notificación a la AEPD, deben quedar documentados internamente en el **Registro de Brechas de Seguridad**.

### 11.2 Plantilla del Registro de Incidente

```
═══════════════════════════════════════════════════════
REGISTRO DE BRECHA DE SEGURIDAD — ID: BREACH-[YYYY]-[NNN]
═══════════════════════════════════════════════════════

1. IDENTIFICACIÓN
   ID del incidente:       BREACH-[YYYY]-[NNN]
   Fecha de detección:     [DD/MM/YYYY HH:MM UTC]
   Fecha de ocurrencia:    [DD/MM/YYYY HH:MM UTC] o "Desconocida"
   Detectado por:          [Nombre / Sistema]
   Reportado a:            [Coordinador del Incidente]

2. DESCRIPCIÓN
   Tipo de brecha:         [Confidencialidad / Integridad / Disponibilidad]
   Severidad:              [P0 / P1 / P2 / P3]
   Descripción técnica:    [Descripción detallada de lo ocurrido]
   Sistemas afectados:     [BD, API, Logs, Certificados, etc.]

3. DATOS AFECTADOS
   Categorías de datos:    [NIF/CIF, emails, datos financieros, etc.]
   Interesados afectados:  [Número o estimación]
   Registros afectados:    [Número o estimación]
   Duración de exposición: [Período estimado]

4. CRONOLOGÍA
   [HH:MM] [Acción / Evento]
   [HH:MM] [Acción / Evento]
   ...

5. MEDIDAS DE CONTENCIÓN
   [Descripción de cada medida con fecha/hora]

6. NOTIFICACIÓN A LA AEPD
   ¿Requería notificación?: [Sí / No / Evaluación en curso]
   Fecha de notificación:   [DD/MM/YYYY HH:MM]
   Nº de expediente AEPD:   [XXXXXXXXXX]
   ¿Notificación provisional?: [Sí / No]
   Notificación complementaria: [Fecha si aplica]

7. NOTIFICACIÓN A INTERESADOS
   ¿Requería notificación?: [Sí / No]
   Fecha de notificación:   [DD/MM/YYYY HH:MM]
   Canal utilizado:         [Email / Banner en app / Ambos]
   Nº de interesados notificados: [Número]

8. ANÁLISIS DE CAUSA RAÍZ
   Causa raíz identificada: [Descripción técnica]
   Vector de ataque:        [SQL injection / Credential theft / Misconfiguration / etc.]

9. MEDIDAS CORRECTORAS
   [Medida 1] — Responsable: [X] — Plazo: [DD/MM/YYYY]
   [Medida 2] — Responsable: [X] — Plazo: [DD/MM/YYYY]
   ...

10. LECCIONES APRENDIDAS
    [Conclusiones para mejorar el sistema y los procedimientos]

11. CIERRE DEL INCIDENTE
    Fecha de cierre:         [DD/MM/YYYY]
    Aprobado por:            [DPO / Responsable del Tratamiento]

═══════════════════════════════════════════════════════
```

---

## 12. REVISIÓN POST-INCIDENTE

### 12.1 Reunión Obligatoria

Dentro de los **7 días** siguientes al cierre del incidente, el ERI debe celebrar una reunión de revisión post-incidente con el siguiente orden del día:

1. **Línea de tiempo del incidente** — ¿cuándo ocurrió realmente vs. cuándo se detectó?
2. **Análisis de causa raíz** — ¿por qué ocurrió?
3. **Evaluación de la respuesta** — ¿qué funcionó? ¿qué falló?
4. **Impacto real** — ¿cuántos datos/personas afectadas?
5. **Medidas correctoras** — ¿qué cambios técnicos/organizativos se implementarán?
6. **Actualización de este SOP** — ¿algún paso debe actualizarse?

### 12.2 Informe Post-Incidente

El informe debe completarse en **30 días** y distribuirse a:
- Dirección / CEO
- DPO
- Equipo técnico
- Asesoría legal

---

## 13. SIMULACROS

### 13.1 Obligatoriedad

Se realizará al menos **un simulacro anual** para verificar que el equipo conoce este procedimiento y los tiempos de respuesta son realistas.

### 13.2 Tipos de Simulacro

| Tipo | Frecuencia | Descripción |
|---|---|---|
| **Tabletop exercise** | 2 veces/año | Reunión donde se describe un escenario hipotético y el equipo debate los pasos sin ejecutar acciones reales |
| **Simulacro técnico** | 1 vez/año | Ejecución controlada de pasos de contención en entorno de staging (no producción) |
| **Drill de notificación** | 1 vez/año | Redactar la notificación AEPD completa para un escenario ficticio; cronometrar el tiempo hasta la "notificación" |

### 13.3 Escenarios de Simulacro Recomendados

1. **Volcado de BD por ex-empleado** con acceso a credenciales antiguas
2. **Certificado FNMT comprometido** por phishing al emisor
3. **Fuga accidental de secrets** en repositorio Git público (GitHub)
4. **Brecha multi-tenant**: emisor A accede a facturas de emisor B por bug en API

### 13.4 Registro de Simulacros

| Fecha | Tipo | Escenario | Tiempo de "notificación AEPD" | Hallazgos | Medidas correctoras |
|---|---|---|---|---|---|
| [Fecha] | Tabletop | [Escenario] | [H:MM] | [Hallazgos] | [Acciones] |

---

## 14. CONTACTOS DE EMERGENCIA

### 14.1 Equipo Interno

| Rol | Nombre | Email | Teléfono | Disponibilidad |
|---|---|---|---|---|
| Coordinador del Incidente | [RELLENAR] | [RELLENAR] | [RELLENAR] | 24/7 |
| DPO / Responsable de Privacidad | [RELLENAR] | privacy@facturas.app | [RELLENAR] | 24/7 incidentes P0/P1 |
| Responsable de Infraestructura | [RELLENAR] | [RELLENAR] | [RELLENAR] | 24/7 |
| Responsable Legal | [RELLENAR] | [RELLENAR] | [RELLENAR] | Horario laboral + guardia |

### 14.2 Entidades Externas

| Entidad | Propósito | Contacto |
|---|---|---|
| **AEPD** | Notificación de brechas | https://sedeagpd.gob.es · 901 100 099 |
| **AEAT** | Si hay facturas VeriFactu comprometidas | https://www.aeat.es · Sede Electrónica |
| **FNMT** | Revocación de certificados digitales | https://www.fnmt.es · 91 596 66 99 |
| **Proveedor hosting/cloud** | Incidentes de infraestructura | [RELLENAR según proveedor] |
| **Proveedor de PostgreSQL** | Si es base de datos gestionada | [RELLENAR según proveedor] |
| **INCIBE-CERT** | Soporte técnico en ciberseguridad para empresas españolas | https://www.incibe.es · 017 |

### 14.3 Recursos de Referencia

- **Herramienta de notificación AEPD:** https://sedeagpd.gob.es/sede-electronica-web/vistas/formBrechaSeguridad/brechaSeguridad.jsf
- **Directrices AEPD sobre brechas:** https://www.aepd.es/guias/gestion-brechas-rgpd.pdf
- **Directrices EDPB 01/2021:** https://edpb.europa.eu/our-work-tools/documents/public-consultations/2021/guidelines-012021-examples-regarding-personal_en
- **INCIBE Gestión de Incidentes:** https://www.incibe.es/empresas/tematicas/gestion-incidentes

---

## APÉNDICE — CAMBIOS RECOMENDADOS EN LA APP

Basándose en el análisis de este SOP frente al código actual, se identifican los siguientes cambios técnicos necesarios para que el procedimiento sea ejecutable de forma eficiente:

### CAMBIO 1 — Endpoint de Revocación Masiva de Sesiones `[ALTA PRIORIDAD]`

**Problema:** El paso de contención *"invalidar todas las sesiones activas"* actualmente requiere acceso directo a PostgreSQL y ejecutar SQL manualmente. No existe un endpoint de API para ello.

**Necesidad:** Un endpoint `POST /api/v1/admin/revoke-sessions/{issuerId}` (o para todos los emisores) que limpie `RefreshTokenHash` y `RefreshTokenExpiresAt`, forzando el logout inmediato de todos los dispositivos.

**Ficheros a modificar:**
- `backend/src/Facturas.API/Controllers/AuthController.cs` — añadir endpoint
- `backend/src/Facturas.Application/Interfaces/IIssuerRepository.cs` — añadir método `RevokeAllSessionsAsync`
- `backend/src/Facturas.Infrastructure/Persistence/Repositories/IssuerRepository.cs` — implementarlo

---

### CAMBIO 2 — Endpoint de Bloqueo de Cuenta `[ALTA PRIORIDAD]`

**Problema:** No existe forma rápida de bloquear el acceso de un emisor comprometido sin acceso a BD.

**Necesidad:** Un endpoint `POST /api/v1/admin/lock-account/{issuerId}` que establezca `IsActive = false` e invalide sesiones simultáneamente.

**Ficheros a modificar:**
- `backend/src/Facturas.API/Controllers/IssuersController.cs` — añadir endpoint de admin
- `backend/src/Facturas.Domain/Entities/Issuer.cs` — verificar que `Deactivate()` existe o añadirlo

---

### CAMBIO 3 — Acción `SECURITY_BREACH` en AuditLog `[MEDIA PRIORIDAD]`

**Problema:** El `AuditLog` registra acciones de negocio, pero no hay una acción específica para eventos de seguridad. Un incidente no queda trazado automáticamente en el audit trail.

**Necesidad:** Definir acciones de seguridad explícitas en el registro de auditoría:
- `SECURITY_SUSPICIOUS_LOGIN` — múltiples intentos fallidos desde misma IP
- `SECURITY_SESSION_REVOKED` — cuando se ejecuta el endpoint del CAMBIO 1
- `SECURITY_ACCOUNT_LOCKED` — cuando se bloquea una cuenta
- `SECURITY_CERT_REMOVED` — cuando se elimina un certificado FNMT por seguridad

**Ficheros a modificar:**
- `backend/src/Facturas.Domain/Entities/AuditLog.cs` — documentar las nuevas acciones (el modelo ya soporta cualquier string)
- `backend/src/Facturas.API/Controllers/AuthController.cs` — registrar en AuditLog cuando el rate limiter rechaza peticiones

---

### CAMBIO 4 — Exportación Segura de Logs para Análisis Forense `[MEDIA PRIORIDAD]`

**Problema:** Los logs están en fichero local en el servidor. Si el servidor está comprometido, el atacante puede borrarlos. Además no hay un endpoint para que el DPO/admin descargue el AuditLog completo.

**Necesidad:**
1. Configurar Serilog para enviar logs a un **destino secundario** (ej.: Seq, Elasticsearch, Azure Monitor, o simplemente un bucket S3 separado) en tiempo real
2. Añadir endpoint `GET /api/v1/admin/audit/export?from=&to=` que permita descargar el AuditLog completo en CSV/JSON para uso forense

**Ficheros a modificar:**
- `backend/src/Facturas.API/Program.cs` — añadir sink secundario a Serilog
- `backend/src/Facturas.API/Controllers/AuditController.cs` — añadir endpoint de exportación con rango de fechas

---

*Documento elaborado conforme al RGPD (UE) 2016/679 Art. 33–34, LOPDGDD 3/2018 y Directrices AEPD 1/2021 sobre gestión de brechas de seguridad.*

*Próxima revisión: 02/04/2027 o tras el primer incidente real o simulacro.*
