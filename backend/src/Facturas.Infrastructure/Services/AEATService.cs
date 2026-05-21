using System.Collections.Concurrent;
using System.Net.Http.Headers;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;
using System.Xml;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Polly;
using Polly.CircuitBreaker;

namespace Facturas.Infrastructure.Services;

/// <summary>
/// SOAP client for AEAT VeriFactu web service.
///
/// Endpoints (RD 1007/2023):
///   Production : https://www7.aeat.es/wlpl/TIKE-FACT/ws/SistemaFacturacion/VerifactuSOAP
///   Testing    : https://prewww10.aeat.es/wlpl/TIKE-FACT/ws/SistemaFacturacion/VerifactuSOAP
///
/// Authentication: mutual TLS with FNMT certificate issued to the issuer's NIF.
///
/// HttpClient lifecycle:
///   One HttpClient is created per unique certificate thumbprint and cached
///   for the process lifetime.  SocketsHttpHandler manages the TCP connection
///   pool per handler instance, so this is both correct and efficient.
///   For the AEAT use case (low-frequency calls, one cert per company) this
///   approach avoids both socket exhaustion and repeated TLS handshakes.
/// </summary>
public sealed class AEATService : IAEATService
{
    // Key: certificate thumbprint (lower-case) or "no-cert" for unauthenticated fallback.
    // Value: lazily created, cached HttpClient with the correct mTLS handler.
    private readonly ConcurrentDictionary<string, HttpClient> _clients = new(StringComparer.OrdinalIgnoreCase);

    // Circuit breaker: after 5 consecutive HTTP failures, the circuit opens for 30 s.
    // This prevents hammering a down AEAT endpoint — the worker's exponential retry
    // handles per-record retries; this handles sustained outages at the transport level.
    private readonly ResiliencePipeline _circuitBreaker = new ResiliencePipelineBuilder()
        .AddCircuitBreaker(new CircuitBreakerStrategyOptions
        {
            FailureRatio          = 1.0,          // open after 100 % failures in the window
            MinimumThroughput     = 5,             // need at least 5 attempts before tripping
            SamplingDuration      = TimeSpan.FromSeconds(60),
            BreakDuration         = TimeSpan.FromSeconds(30),
            ShouldHandle          = new PredicateBuilder()
                .Handle<HttpRequestException>()
                .Handle<TaskCanceledException>(),
        })
        .Build();

    private readonly IConfiguration       _config;
    private readonly ILogger<AEATService> _logger;

    private const string SoapAction =
        "https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/" +
        "es/aeat/tike/cont/ws/SistemaFacturacion/VerifactuSOAP";

    public AEATService(
        IConfiguration       config,
        ILogger<AEATService> logger)
    {
        _config = config;
        _logger = logger;
    }

    // ── Public interface ───────────────────────────────────────────────────────

    public async Task<AEATSubmissionResult> SubmitAltaAsync(
        InvoiceRecord     record,
        X509Certificate2? certificate,
        CancellationToken ct = default)
    {
        _logger.LogInformation(
            "Submitting Alta record {RecordId} (seq {Seq}) to AEAT",
            record.Id, record.SequenceNumber);

        var envelope = BuildAltaEnvelope(record);
        return await SendSoapAsync(envelope, "Alta", record.Id, certificate, ct);
    }

    public async Task<AEATSubmissionResult> SubmitAnulacionAsync(
        InvoiceRecord     record,
        X509Certificate2? certificate,
        CancellationToken ct = default)
    {
        _logger.LogInformation(
            "Submitting Anulacion record {RecordId} (seq {Seq}) to AEAT",
            record.Id, record.SequenceNumber);

        var envelope = BuildAnulacionEnvelope(record);
        return await SendSoapAsync(envelope, "Anulacion", record.Id, certificate, ct);
    }

    public async Task<bool> PingAsync(CancellationToken ct = default)
    {
        try
        {
            var client = GetOrCreateClient(null); // no cert needed for ping
            var response = await client.GetAsync("", ct);
            return response.IsSuccessStatusCode;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "AEAT ping failed");
            return false;
        }
    }

    // ── HTTP transport ─────────────────────────────────────────────────────────

    private async Task<AEATSubmissionResult> SendSoapAsync(
        string            envelope,
        string            operation,
        Guid              recordId,
        X509Certificate2? certificate,
        CancellationToken ct)
    {
        var client = GetOrCreateClient(certificate);

        try
        {
            return await _circuitBreaker.ExecuteAsync(async innerCt =>
            {
                using var content = new StringContent(envelope, Encoding.UTF8, "text/xml");
                content.Headers.Add("SOAPAction", SoapAction);

                var response = await client.PostAsync("", content, innerCt);
                var body     = await response.Content.ReadAsStringAsync(innerCt);
                var httpCode = (int)response.StatusCode;

                _logger.LogDebug(
                    "AEAT {Operation} response for record {RecordId}: HTTP {Status}",
                    operation, recordId, httpCode);

                if (!response.IsSuccessStatusCode)
                {
                    var httpError = httpCode switch
                    {
                        403 => "Error 403 — La AEAT rechazó la conexión por falta de certificado electrónico (mTLS). " +
                               "Configura el certificado FNMT del emisor en Ajustes → Perfil fiscal para poder enviar facturas.",
                        401 => "Error 401 — Sin autorización en el endpoint AEAT. Verifica el certificado configurado.",
                        404 => "Error 404 — Endpoint AEAT no encontrado. Verifica la URL en la configuración del servidor.",
                        500 or 502 or 503 or 504
                             => $"Error {httpCode} — El servicio AEAT no está disponible temporalmente. Inténtalo más tarde.",
                        _    => $"HTTP {httpCode} — Error inesperado del endpoint AEAT."
                    };

                    _logger.LogWarning(
                        "AEAT returned HTTP {Status} for record {RecordId} ({Operation}): {Error}",
                        httpCode, recordId, operation, httpError);

                    return Fail(httpError, JsonSerializer.Serialize(new
                    {
                        HttpStatus = httpCode,
                        Error      = httpError,
                    }));
                }

                return ParseSoapResponse(body);
            }, ct);
        }
        catch (BrokenCircuitException ex)
        {
            _logger.LogWarning(
                "AEAT circuit breaker is OPEN for record {RecordId}. " +
                "AEAT endpoint appears to be down — skipping until circuit resets. {Message}",
                recordId, ex.Message);
            return Fail("Circuit breaker open — AEAT endpoint unavailable", operation);
        }
        catch (HttpRequestException ex)
        {
            _logger.LogError(ex, "AEAT HTTP error for record {RecordId}", recordId);
            return Fail(ex.Message, operation);
        }
        catch (TaskCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error submitting record {RecordId} to AEAT", recordId);
            return Fail(ex.Message, operation);
        }
    }

    // ── HttpClient factory (one per unique certificate) ────────────────────────

    private HttpClient GetOrCreateClient(X509Certificate2? certificate)
    {
        // Cache key: thumbprint of the provided cert, or global config thumbprint, or "no-cert"
        var cacheKey = certificate?.Thumbprint
                    ?? _config["AEAT:CertificateThumbprint"]?.Trim()
                    ?? "no-cert";

        // GetOrAdd factory: if the client for this thumbprint already exists, the provided
        // certificate object is not used (the handler already holds its own cert reference).
        return _clients.GetOrAdd(cacheKey, _ => CreateClient(certificate, cacheKey));
    }

    private HttpClient CreateClient(X509Certificate2? certificate, string cacheKey)
    {
        var aeat       = _config.GetSection("AEAT");
        var baseUrl    = aeat["BaseUrl"]
                         ?? "https://prewww10.aeat.es/wlpl/TIKE-FACT/ws/SistemaFacturacion/VerifactuSOAP";
        var timeoutSec = aeat.GetValue<int>("TimeoutSeconds", 30);

        var handler = new SocketsHttpHandler
        {
            PooledConnectionLifetime = TimeSpan.FromMinutes(15),
            SslOptions = new System.Net.Security.SslClientAuthenticationOptions
            {
                EnabledSslProtocols =
                    System.Security.Authentication.SslProtocols.Tls12 |
                    System.Security.Authentication.SslProtocols.Tls13,
            }
        };

        if (certificate is not null)
        {
            handler.SslOptions.ClientCertificates =
                new X509CertificateCollection { certificate };

            _logger.LogInformation(
                "AEAT client created with certificate {Thumbprint}…",
                cacheKey[..Math.Min(8, cacheKey.Length)]);
        }
        else
        {
            _logger.LogWarning(
                "No FNMT certificate available — AEAT connection without mTLS " +
                "(testing endpoint only; production requires a valid FNMT certificate)");
        }

        var client = new HttpClient(handler, disposeHandler: true)
        {
            BaseAddress = new Uri(baseUrl),
            Timeout     = TimeSpan.FromSeconds(timeoutSec)
        };

        client.DefaultRequestHeaders.Accept.Add(
            new MediaTypeWithQualityHeaderValue("text/xml"));

        return client;
    }

    // ── SOAP envelope builders ─────────────────────────────────────────────────

    private string BuildAltaEnvelope(InvoiceRecord record)
    {
        var c = JsonSerializer.Deserialize<JsonElement>(record.ContentJson);

        var destinatarios = BuildDestinatariosXml(c);
        var desglose      = BuildDesgloseXml(c);
        var encadenamiento = BuildEncadenamientoXml(record, c);
        var sistemaInf    = BuildSistemaInformaticoXml();
        var fechaFirma    = FormatFirmaTimestamp(record, c);

        return $"""
            <?xml version="1.0" encoding="UTF-8"?>
            <soapenv:Envelope
                xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"
                xmlns:sum="https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/es/aeat/tike/cont/ws/SuministroLR"
                xmlns:sfdr="https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/es/aeat/tike/cont/ws/SistemaFacturacion/VerifactuSOAP">
              <soapenv:Header/>
              <soapenv:Body>
                <sfdr:RegFactuSistemaFacturacion>
                  <sum:Cabecera>
                    <sum:ObligadoEmision>
                      <sum:NIF>{Field(c, "IssuerTaxId")}</sum:NIF>
                      <sum:NombreRazon>{Xml(Field(c, "IssuerName"))}</sum:NombreRazon>
                    </sum:ObligadoEmision>
                  </sum:Cabecera>
                  <sum:RegistroFactura>
                    <sum:RegistroAlta>
                      <sum:IDVersion>1.0</sum:IDVersion>
                      <sum:IDFactura>
                        <sum:IDEmisorFactura>{Field(c, "IssuerTaxId")}</sum:IDEmisorFactura>
                        <sum:NumSerieFactura>{Xml(Field(c, "InvoiceNumber"))}</sum:NumSerieFactura>
                        <sum:FechaExpedicionFactura>{AeatDate(Field(c, "IssueDate"))}</sum:FechaExpedicionFactura>
                      </sum:IDFactura>
                      <sum:NombreRazonEmisor>{Xml(Field(c, "IssuerName"))}</sum:NombreRazonEmisor>
                      {destinatarios}
                      <sum:TipoFactura>{Field(c, "InvoiceType")}</sum:TipoFactura>
                      <sum:DescripcionOperacion>{Xml(Field(c, "DescripcionOperacion"))}</sum:DescripcionOperacion>
                      {desglose}
                      <sum:CuotaTotal>{FormatDecimal(Field(c, "TotalTaxAmount"))}</sum:CuotaTotal>
                      <sum:ImporteTotal>{FormatDecimal(Field(c, "TotalAmount"))}</sum:ImporteTotal>
                      {encadenamiento}
                      {sistemaInf}
                      <sum:FechaHoraHusoHorarioFirma>{fechaFirma}</sum:FechaHoraHusoHorarioFirma>
                      <sum:TipoHuella>01</sum:TipoHuella>
                      <sum:Huella>{record.ContentHash}</sum:Huella>
                    </sum:RegistroAlta>
                  </sum:RegistroFactura>
                </sfdr:RegFactuSistemaFacturacion>
              </soapenv:Body>
            </soapenv:Envelope>
            """;
    }

    private string BuildAnulacionEnvelope(InvoiceRecord record)
    {
        var c = JsonSerializer.Deserialize<JsonElement>(record.ContentJson);

        var encadenamiento = BuildEncadenamientoXml(record, c);
        var sistemaInf     = BuildSistemaInformaticoXml();
        var fechaFirma     = FormatFirmaTimestamp(record, c);

        return $"""
            <?xml version="1.0" encoding="UTF-8"?>
            <soapenv:Envelope
                xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"
                xmlns:sum="https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/es/aeat/tike/cont/ws/SuministroLR"
                xmlns:sfdr="https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/es/aeat/tike/cont/ws/SistemaFacturacion/VerifactuSOAP">
              <soapenv:Header/>
              <soapenv:Body>
                <sfdr:AnulacionRegistroFacturacion>
                  <sum:Cabecera>
                    <sum:ObligadoEmision>
                      <sum:NIF>{Field(c, "IssuerTaxId")}</sum:NIF>
                      <sum:NombreRazon>{Xml(Field(c, "IssuerName"))}</sum:NombreRazon>
                    </sum:ObligadoEmision>
                  </sum:Cabecera>
                  <sum:RegistroAnulacion>
                    <sum:IDFactura>
                      <sum:IDEmisorFactura>{Field(c, "IssuerTaxId")}</sum:IDEmisorFactura>
                      <sum:NumSerieFactura>{Xml(Field(c, "InvoiceNumber"))}</sum:NumSerieFactura>
                      <sum:FechaExpedicionFactura>{AeatDate(Field(c, "IssueDate"))}</sum:FechaExpedicionFactura>
                    </sum:IDFactura>
                    {encadenamiento}
                    {sistemaInf}
                    <sum:FechaHoraHusoHorarioFirma>{fechaFirma}</sum:FechaHoraHusoHorarioFirma>
                    <sum:TipoHuella>01</sum:TipoHuella>
                    <sum:Huella>{record.ContentHash}</sum:Huella>
                  </sum:RegistroAnulacion>
                </sfdr:AnulacionRegistroFacturacion>
              </soapenv:Body>
            </soapenv:Envelope>
            """;
    }

    // ── SOAP block helpers ─────────────────────────────────────────────────────

    /// <summary>
    /// Genera el bloque Destinatarios si hay NIF de cliente (facturas B2B).
    /// Las facturas simplificadas F2 (B2C) pueden no tener NIF receptor.
    /// </summary>
    private static string BuildDestinatariosXml(JsonElement c)
    {
        var customerTaxId = Field(c, "CustomerTaxId");
        var customerName  = Field(c, "CustomerName");

        if (string.IsNullOrWhiteSpace(customerTaxId))
            return string.Empty;

        return $"""
                      <sum:Destinatarios>
                        <sum:IDDestinatario>
                          <sum:NIF>{Xml(customerTaxId)}</sum:NIF>
                          <sum:NombreRazon>{Xml(customerName)}</sum:NombreRazon>
                        </sum:IDDestinatario>
                      </sum:Destinatarios>
            """;
    }

    /// <summary>
    /// Genera el bloque Desglose con un DetalleIVA por cada tipo impositivo.
    /// Si VatGroups no está en ContentJson (registros antiguos), genera un
    /// bloque único con los totales agregados.
    /// </summary>
    private static string BuildDesgloseXml(JsonElement c)
    {
        var sb = new StringBuilder();
        sb.AppendLine("                      <sum:Desglose>");

        if (c.TryGetProperty("VatGroups", out var groups) &&
            groups.ValueKind == JsonValueKind.Array &&
            groups.GetArrayLength() > 0)
        {
            foreach (var g in groups.EnumerateArray())
            {
                var rate = g.TryGetProperty("TaxRate",    out var r) ? r.GetDecimal() : 0m;
                var base_ = g.TryGetProperty("BaseAmount", out var b) ? b.GetDecimal() : 0m;
                var tax   = g.TryGetProperty("TaxAmount",  out var t) ? t.GetDecimal() : 0m;

                sb.AppendLine("                        <sum:DetalleIVA>");
                sb.AppendLine($"                          <sum:TipoImpositivo>{FormatDecimal(rate.ToString())}</sum:TipoImpositivo>");
                sb.AppendLine($"                          <sum:BaseImponible>{FormatDecimal(base_.ToString())}</sum:BaseImponible>");
                sb.AppendLine($"                          <sum:CuotaRepercutida>{FormatDecimal(tax.ToString())}</sum:CuotaRepercutida>");
                sb.AppendLine("                        </sum:DetalleIVA>");
            }
        }
        else
        {
            // Fallback para registros generados antes de la actualización.
            // Se usan los totales del registro; el tipo impositivo se fija a 21%
            // (tipo general IVA en España) ya que no puede determinarse con certeza.
            // IMPORTANTE: estos registros deberían re-emitirse con VatGroups correcto.
            var base_ = decimal.TryParse(Field(c, "TotalTaxableBase"),
                System.Globalization.NumberStyles.Any,
                System.Globalization.CultureInfo.InvariantCulture, out var bb) ? bb : 0m;
            var tax   = decimal.TryParse(Field(c, "TotalTaxAmount"),
                System.Globalization.NumberStyles.Any,
                System.Globalization.CultureInfo.InvariantCulture, out var tt) ? tt : 0m;

            // Inferir tipo: solo si la base es suficientemente grande para evitar
            // errores de división. Redondear a múltiplo de 0.5% para evitar artefactos.
            decimal rate = 0m;
            if (base_ > 0.01m)
            {
                var rawRate = tax / base_ * 100m;
                // Redondear al tipo IVA estándar más cercano (4, 10, 21)
                rate = rawRate switch
                {
                    < 7m  => 4m,
                    < 15m => 10m,
                    _     => 21m
                };
            }

            var rateStr  = rate.ToString("F2",  System.Globalization.CultureInfo.InvariantCulture);
            var baseStr  = base_.ToString("F2", System.Globalization.CultureInfo.InvariantCulture);
            var taxStr   = tax.ToString("F2",   System.Globalization.CultureInfo.InvariantCulture);

            sb.AppendLine("                        <sum:DetalleIVA>");
            sb.AppendLine($"                          <sum:TipoImpositivo>{rateStr}</sum:TipoImpositivo>");
            sb.AppendLine($"                          <sum:BaseImponible>{baseStr}</sum:BaseImponible>");
            sb.AppendLine($"                          <sum:CuotaRepercutida>{taxStr}</sum:CuotaRepercutida>");
            sb.AppendLine("                        </sum:DetalleIVA>");
        }

        sb.AppendLine("                      </sum:Desglose>");
        return sb.ToString();
    }

    /// <summary>
    /// Genera el bloque Encadenamiento completo con los tres campos del registro anterior
    /// requeridos por RD 1007/2023 Anexo I §3.
    /// </summary>
    private static string BuildEncadenamientoXml(InvoiceRecord record, JsonElement c)
    {
        if (string.IsNullOrEmpty(record.PreviousHash))
            return "<sum:Encadenamiento><sum:PrimerRegistro>S</sum:PrimerRegistro></sum:Encadenamiento>";

        var prevNif  = Xml(Field(c, "PreviousIssuerTaxId"));
        var prevNum  = Xml(Field(c, "PreviousInvoiceNumber"));
        var prevDate = AeatDate(Field(c, "PreviousIssueDate"));

        return $"""
                      <sum:Encadenamiento>
                        <sum:PrimerRegistro>N</sum:PrimerRegistro>
                        <sum:RegistroAnterior>
                          <sum:IDEmisorFacturaAnterior>{prevNif}</sum:IDEmisorFacturaAnterior>
                          <sum:NumSerieFacturaAnterior>{prevNum}</sum:NumSerieFacturaAnterior>
                          <sum:FechaExpedicionFacturaAnterior>{prevDate}</sum:FechaExpedicionFacturaAnterior>
                          <sum:Huella>{record.PreviousHash}</sum:Huella>
                        </sum:RegistroAnterior>
                      </sum:Encadenamiento>
            """;
    }

    /// <summary>
    /// Genera el bloque SistemaInformatico con datos del fabricante del SIF.
    /// TipoUsoPosibleMultiOT e IndicadorMultiplesOT = "S" porque es un SaaS
    /// multi-tenant (RD 1007/2023 Art. 8; Orden HAC/1177/2024 Anexo II §1).
    ///
    /// IMPORTANTE: configurar AEAT:SoftwareNif con el NIF real del fabricante
    /// antes de enviar al entorno de producción de la AEAT.
    /// </summary>
    private string BuildSistemaInformaticoXml()
    {
        var aeat    = _config.GetSection("AEAT");
        var nif     = Xml(aeat["SoftwareNif"]     ?? "PENDIENTE-NIF-FABRICANTE");
        var name    = Xml(aeat["SoftwareName"]    ?? "FacturasApp");
        var version = Xml(aeat["SoftwareVersion"] ?? "1.0");

        return $"""
                      <sum:SistemaInformatico>
                        <sum:NombreRazon>FacturasApp SaaS</sum:NombreRazon>
                        <sum:NIF>{nif}</sum:NIF>
                        <sum:NombreSistemaInformatico>{name}</sum:NombreSistemaInformatico>
                        <sum:Version>{version}</sum:Version>
                        <sum:NumeroInstalacion>1</sum:NumeroInstalacion>
                        <sum:TipoUsoPosibleSoloVerifactu>S</sum:TipoUsoPosibleSoloVerifactu>
                        <sum:TipoUsoPosibleMultiOT>S</sum:TipoUsoPosibleMultiOT>
                        <sum:IndicadorMultiplesOT>S</sum:IndicadorMultiplesOT>
                      </sum:SistemaInformatico>
            """;
    }

    /// <summary>
    /// Devuelve FechaHoraHusoHorarioFirma en hora España.
    /// Usa el GenerationTimestamp almacenado en ContentJson (momento exacto
    /// en que se calculó el hash) para garantizar coherencia con la cadena.
    /// Fallback a record.CreatedAt para registros antiguos.
    /// </summary>
    private static string FormatFirmaTimestamp(InvoiceRecord record, JsonElement c)
    {
        DateTimeOffset ts;

        if (c.TryGetProperty("GenerationTimestamp", out var genProp) &&
            DateTimeOffset.TryParse(genProp.GetString(), out var parsed))
            ts = parsed;
        else
            ts = record.CreatedAt;

        try
        {
            var spainZone = TimeZoneInfo.FindSystemTimeZoneById("Europe/Madrid");
            ts = TimeZoneInfo.ConvertTime(ts, spainZone);
        }
        catch
        {
            ts = ts.ToOffset(TimeSpan.FromHours(1)); // CET fallback
        }

        var sign   = ts.Offset >= TimeSpan.Zero ? "+" : "-";
        var offset = $"{sign}{Math.Abs(ts.Offset.Hours):D2}:{Math.Abs(ts.Offset.Minutes):D2}";
        return ts.ToString("dd-MM-yyyy HH:mm:ss") + offset;
    }

    // ── SOAP response parser ───────────────────────────────────────────────────

    private static AEATSubmissionResult ParseSoapResponse(string soapXml)
    {
        try
        {
            var doc = new XmlDocument();
            doc.LoadXml(soapXml);

            var ns = new XmlNamespaceManager(doc.NameTable);
            ns.AddNamespace("soapenv", "http://schemas.xmlsoap.org/soap/envelope/");
            ns.AddNamespace("sum",
                "https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/" +
                "aplicaciones/es/aeat/tike/cont/ws/SuministroLR");

            var fault = doc.SelectSingleNode("//soapenv:Fault", ns);
            if (fault is not null)
            {
                var msg = fault.SelectSingleNode("faultstring")?.InnerText ?? "SOAP fault";
                return Fail(msg, JsonSerializer.Serialize(new { Fault = msg, Raw = soapXml }));
            }

            var csv    = doc.SelectSingleNode("//sum:CSV", ns)?.InnerText;
            var estado = doc.SelectSingleNode("//sum:EstadoRegistro", ns)?.InnerText;
            var desc   = doc.SelectSingleNode("//sum:DescripcionError", ns)?.InnerText;

            var responseJson = JsonSerializer.Serialize(new
            {
                CSV    = csv,
                Estado = estado,
                Error  = desc,
                Raw    = soapXml
            });

            var success = estado is "Correcto" or "AceptadoConErrores";
            var errors  = success
                ? Array.Empty<string>()
                : new[] { desc ?? "Error desconocido de la AEAT" };

            // AEAT-002 FIX: Include Estado so the worker can distinguish
            // between Accepted (Correcto) and AcceptedWithWarnings (AceptadoConErrores).
            return new AEATSubmissionResult(success, csv, responseJson, errors, estado);
        }
        catch (XmlException)
        {
            return Fail("La AEAT devolvió una respuesta no válida (non-XML)",
                JsonSerializer.Serialize(new { Raw = soapXml }));
        }
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private static AEATSubmissionResult Fail(string message, string? json = null)
        => new(false, null, json ?? JsonSerializer.Serialize(new { Error = message }), [message]);

    private static string Field(JsonElement e, string name)
        => e.TryGetProperty(name, out var v) ? v.ToString() : string.Empty;

    private static string Xml(string value)
        => System.Security.SecurityElement.Escape(value) ?? value;

    private static string AeatDate(string iso)
        => DateTimeOffset.TryParse(iso, out var d) ? d.ToString("dd-MM-yyyy") : iso;

    /// <summary>
    /// Formatea un decimal o su representación string a 2 decimales con punto separador,
    /// tal como requiere la AEAT (p.ej. "210.00", no "210,00").
    /// </summary>
    private static string FormatDecimal(string raw)
    {
        if (decimal.TryParse(raw,
                System.Globalization.NumberStyles.Any,
                System.Globalization.CultureInfo.InvariantCulture,
                out var d))
            return d.ToString("F2", System.Globalization.CultureInfo.InvariantCulture);
        return raw;
    }
}
