using System.Security.Cryptography.X509Certificates;
using System.Text.Json;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Facturas.Infrastructure.Services;

/// <summary>
/// Worker que implementa el patrón outbox para el envío a VeriFactu/AEAT.
///
/// CUMPLIMIENTO: RD 1007/2023 Art. 12 — el sistema debe garantizar el envío
/// de todos los registros de facturación a la AEAT. Los registros con estado
/// Pending son procesados automáticamente cada 5 minutos, de forma que ningún
/// registro quede huérfano aunque el servidor se reinicie entre operaciones.
///
/// Nota sobre concurrencia: si hay varias instancias del servicio corriendo
/// (horizontal scaling), pueden procesarse el mismo registro en paralelo.
/// La máquina de estados de InvoiceRecord y el guard del DbContext previenen
/// dobles envíos — el segundo SaveChanges fallará con RECORD_INVALID_STATE.
/// </summary>
public sealed class VeriFactuSubmissionWorker : BackgroundService
{
    // IAEATService e ICertificateStore son singleton — se inyectan directamente.
    // Los repositorios y UoW son scoped — se resuelven por iteración.
    private readonly IServiceScopeFactory                     _scopeFactory;
    private readonly IAEATService                             _aeatService;
    private readonly ICertificateStore                        _certificates;
    private readonly ILogger<VeriFactuSubmissionWorker>       _logger;

    private static readonly TimeSpan StartupDelay  = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan PollingInterval = TimeSpan.FromMinutes(5);

    public VeriFactuSubmissionWorker(
        IServiceScopeFactory                scopeFactory,
        IAEATService                        aeatService,
        ICertificateStore                   certificates,
        ILogger<VeriFactuSubmissionWorker>  logger)
    {
        _scopeFactory  = scopeFactory;
        _aeatService   = aeatService;
        _certificates  = certificates;
        _logger        = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Breve espera al arrancar para que la BD esté disponible y las migraciones aplicadas.
        _logger.LogInformation("VeriFactu submission worker iniciado. Esperando {Delay}s...",
            StartupDelay.TotalSeconds);

        await Task.Delay(StartupDelay, stoppingToken);

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await ProcessPendingRecordsAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex,
                    "VeriFactu worker: error inesperado en iteración. " +
                    "Se reintentará en {Minutes} minutos.", PollingInterval.TotalMinutes);
            }

            await Task.Delay(PollingInterval, stoppingToken);
        }

        _logger.LogInformation("VeriFactu submission worker detenido.");
    }

    // ── Core logic ────────────────────────────────────────────────────────────

    private async Task ProcessPendingRecordsAsync(CancellationToken ct)
    {
        await using var scope = _scopeFactory.CreateAsyncScope();
        var records = scope.ServiceProvider.GetRequiredService<IInvoiceRecordRepository>();
        var issuers = scope.ServiceProvider.GetRequiredService<IIssuerRepository>();
        var uow     = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();

        var pending = await records.GetPendingSubmissionsAsync(ct);

        if (pending.Count == 0)
        {
            _logger.LogDebug("VeriFactu worker: sin registros pendientes.");
            return;
        }

        _logger.LogInformation(
            "VeriFactu worker: procesando {Count} registros en estado Pending.", pending.Count);

        foreach (var record in pending)
        {
            if (ct.IsCancellationRequested) break;
            await SubmitRecordAsync(record, issuers, uow, ct);
        }
    }

    private async Task SubmitRecordAsync(
        InvoiceRecord         record,
        IIssuerRepository     issuers,
        IUnitOfWork           uow,
        CancellationToken     ct)
    {
        try
        {
            var cert = await ResolveCertificateAsync(record.IssuerId, issuers, ct);

            record.MarkSubmitted(DateTimeOffset.UtcNow);

            var result = record.RecordType == RecordType.Alta
                ? await _aeatService.SubmitAltaAsync(record, cert, ct)
                : await _aeatService.SubmitAnulacionAsync(record, cert, ct);

            var now = DateTimeOffset.UtcNow;

            if (result.Success)
            {
                record.MarkAccepted(result.Csv!, result.ResponseJson, now);
                _logger.LogInformation(
                    "VeriFactu worker: registro {Id} aceptado por AEAT (CSV: {Csv}).",
                    record.Id, result.Csv);
            }
            else
            {
                record.MarkRejected(result.ResponseJson, now);
                _logger.LogWarning(
                    "VeriFactu worker: registro {Id} rechazado por AEAT. Errores: {Errors}",
                    record.Id, string.Join("; ", result.Errors));
            }

            await uow.SaveChangesAsync(ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogError(ex,
                "VeriFactu worker: fallo al enviar registro {Id}. Marcando como Error.", record.Id);

            try
            {
                record.MarkError(JsonSerializer.Serialize(new
                {
                    Error     = ex.Message,
                    Timestamp = DateTimeOffset.UtcNow
                }));
                await uow.SaveChangesAsync(ct);
            }
            catch (Exception saveEx)
            {
                _logger.LogError(saveEx,
                    "VeriFactu worker: no se pudo persistir el estado Error para registro {Id}.", record.Id);
            }
        }
    }

    // ── Certificate resolution ────────────────────────────────────────────────

    private async Task<X509Certificate2?> ResolveCertificateAsync(
        Guid              issuerId,
        IIssuerRepository issuers,
        CancellationToken ct)
    {
        var issuer = await issuers.GetByIdAsync(issuerId, ct);
        if (issuer is null) return null;

        if (issuer.EncryptedCertBlob is not null && issuer.CertIv is not null)
            return _certificates.GetFromEncryptedBlob(issuer.EncryptedCertBlob, issuer.CertIv);

        if (!string.IsNullOrWhiteSpace(issuer.CertificateThumbprint))
            return _certificates.GetByThumbprint(issuer.CertificateThumbprint);

        return null; // Sin certificado — solo válido en entorno de pruebas AEAT
    }
}
