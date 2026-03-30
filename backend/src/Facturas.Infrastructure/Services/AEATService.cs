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
    // The HttpClient (and its SocketsHttpHandler) owns the certificate reference; the cert
    // object lives in memory for the process lifetime alongside the client (EphemeralKeySet).
    private readonly ConcurrentDictionary<string, HttpClient> _clients = new(StringComparer.OrdinalIgnoreCase);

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
            using var content = new StringContent(envelope, Encoding.UTF8, "text/xml");
            content.Headers.Add("SOAPAction", SoapAction);

            var response = await client.PostAsync("", content, ct);
            var body     = await response.Content.ReadAsStringAsync(ct);

            _logger.LogDebug(
                "AEAT {Operation} response for record {RecordId}: HTTP {Status}",
                operation, recordId, (int)response.StatusCode);

            return ParseSoapResponse(body);
        }
        catch (HttpRequestException ex)
        {
            _logger.LogError(ex, "AEAT HTTP error for record {RecordId}", recordId);
            return Fail(ex.Message, operation);
        }
        catch (TaskCanceledException) when (ct.IsCancellationRequested)
        {
            throw; // propagate cancellation as-is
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
                      <sum:TipoFactura>{Field(c, "InvoiceType")}</sum:TipoFactura>
                      <sum:CuotaTotal>{Field(c, "TotalTaxAmount")}</sum:CuotaTotal>
                      <sum:ImporteTotal>{Field(c, "TotalAmount")}</sum:ImporteTotal>
                      <sum:Encadenamiento>
                        <sum:PrimerRegistro>{(string.IsNullOrEmpty(record.PreviousHash) ? "S" : "N")}</sum:PrimerRegistro>
                        {(string.IsNullOrEmpty(record.PreviousHash) ? "" :
                          $"<sum:RegistroAnterior><sum:Huella>{record.PreviousHash}</sum:Huella></sum:RegistroAnterior>")}
                      </sum:Encadenamiento>
                      <sum:SistemaInformatico>
                        <sum:NombreRazon>FacturasApp SaaS</sum:NombreRazon>
                        <sum:NIF>SYSTEM</sum:NIF>
                        <sum:NombreSistemaInformatico>FacturasApp</sum:NombreSistemaInformatico>
                        <sum:Version>1.0</sum:Version>
                        <sum:NumeroInstalacion>1</sum:NumeroInstalacion>
                        <sum:TipoUsoPosibleSoloVerifactu>S</sum:TipoUsoPosibleSoloVerifactu>
                        <sum:TipoUsoPosibleMultiOT>N</sum:TipoUsoPosibleMultiOT>
                        <sum:IndicadorMultiplesOT>N</sum:IndicadorMultiplesOT>
                      </sum:SistemaInformatico>
                      <sum:FechaHoraHusoHorarioFirma>{DateTimeOffset.UtcNow:dd-MM-yyyy HH:mm:ss+00:00}</sum:FechaHoraHusoHorarioFirma>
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
                    </sum:ObligadoEmision>
                  </sum:Cabecera>
                  <sum:RegistroAnulacion>
                    <sum:IDFactura>
                      <sum:IDEmisorFactura>{Field(c, "IssuerTaxId")}</sum:IDEmisorFactura>
                      <sum:NumSerieFactura>{Xml(Field(c, "InvoiceNumber"))}</sum:NumSerieFactura>
                      <sum:FechaExpedicionFactura>{AeatDate(Field(c, "IssueDate"))}</sum:FechaExpedicionFactura>
                    </sum:IDFactura>
                    <sum:Huella>{record.ContentHash}</sum:Huella>
                  </sum:RegistroAnulacion>
                </sfdr:AnulacionRegistroFacturacion>
              </soapenv:Body>
            </soapenv:Envelope>
            """;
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

            return new AEATSubmissionResult(success, csv, responseJson, errors);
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
}
