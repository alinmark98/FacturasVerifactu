using System.Collections.Concurrent;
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
/// de todos los registros de facturación a la AEAT.
///
/// FIXES aplicados en esta versión:
///   AEAT-001: _inFlight ConcurrentDictionary previene que múltiples threads del
///             mismo proceso procesen el mismo registro en paralelo.
///   AEAT-002: AceptadoConErrores ahora llama a MarkAcceptedWithWarnings en lugar
///             de MarkAccepted, propagando el estado correcto.
///   LOG-001:  SaveChanges se reintenta hasta 3 veces antes de dar por fallido,
///             reduciendo el riesgo de doble envío a AEAT por error transitorio de DB.
/// </summary>
public sealed class VeriFactuSubmissionWorker : BackgroundService
{
    // IAEATService e ICertificateStore son singleton — se inyectan directamente.
    // Los repositorios y UoW son scoped — se resuelven por iteración.
    private readonly IServiceScopeFactory               _scopeFactory;
    private readonly IAEATService                       _aeatService;
    private readonly ICertificateStore                  _certificates;
    private readonly ILogger<VeriFactuSubmissionWorker> _logger;

    // AEAT-001 FIX: tracks records currently being processed by any thread in this
    // process instance. Prevents duplicate AEAT submissions from parallel threads
    // within the same process when the polling interval is shorter than processing time.
    private static readonly ConcurrentDictionary<Guid, byte> _inFlight = new();

    private static readonly TimeSpan StartupDelay    = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan PollingInterval = TimeSpan.FromMinutes(5);

    // Retry con backoff exponencial (RD 1007/2023 Art. 12 — garantizar el envío)
    private static readonly int      MaxRetries      = 5;
    private static readonly TimeSpan RetryBaseDelay  = TimeSpan.FromSeconds(30);

    // LOG-001 FIX: max retries for persisting the final submission state to DB.
    private const int MaxSaveRetries = 3;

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

    // PERF: Max degree of parallelism for AEAT submissions within one polling cycle.
    // Higher values reduce latency but risk overloading AEAT SOAP endpoint.
    private const int MaxParallelSubmissions = 4;

    private async Task ProcessPendingRecordsAsync(CancellationToken ct)
    {
        await using var scope   = _scopeFactory.CreateAsyncScope();
        var records = scope.ServiceProvider.GetRequiredService<IInvoiceRecordRepository>();
        var issuers = scope.ServiceProvider.GetRequiredService<IIssuerRepository>();

        // MULTI-001 FIX: GetPendingSubmissionsAsync now uses SELECT FOR UPDATE SKIP LOCKED
        // at the DB level, so multiple worker instances (Kubernetes replicas) each claim
        // a disjoint set of records and cannot process the same record simultaneously.
        var pending = await records.GetPendingSubmissionsAsync(ct);

        if (pending.Count == 0)
        {
            _logger.LogDebug("VeriFactu worker: sin registros pendientes.");
            return;
        }

        _logger.LogInformation(
            "VeriFactu worker: procesando {Count} registros en estado Pending.", pending.Count);

        // PERF FIX: process in parallel (bounded) instead of sequentially.
        await Parallel.ForEachAsync(
            pending,
            new ParallelOptions
            {
                MaxDegreeOfParallelism = MaxParallelSubmissions,
                CancellationToken      = ct
            },
            async (record, innerCt) =>
            {
                // Each parallel task needs its own DI scope (scoped services like DbContext
                // are NOT thread-safe and cannot be shared across parallel tasks).
                await using var taskScope = _scopeFactory.CreateAsyncScope();
                var taskIssuers = taskScope.ServiceProvider.GetRequiredService<IIssuerRepository>();
                var taskUow     = taskScope.ServiceProvider.GetRequiredService<IUnitOfWork>();

                await SubmitRecordAsync(record, taskIssuers, taskUow, innerCt);
            });
    }

    private async Task SubmitRecordAsync(
        InvoiceRecord         record,
        IIssuerRepository     issuers,
        IUnitOfWork           uow,
        CancellationToken     ct)
    {
        // AEAT-001 FIX: Prevent multiple threads within this process from
        // processing the same record simultaneously.
        if (!_inFlight.TryAdd(record.Id, 0))
        {
            _logger.LogDebug(
                "VeriFactu worker: registro {Id} ya está en proceso en este servidor — ignorando.",
                record.Id);
            return;
        }

        try
        {
            await SubmitRecordCoreAsync(record, issuers, uow, ct);
        }
        finally
        {
            _inFlight.TryRemove(record.Id, out _);
        }
    }

    private async Task SubmitRecordCoreAsync(
        InvoiceRecord         record,
        IIssuerRepository     issuers,
        IUnitOfWork           uow,
        CancellationToken     ct)
    {
        var cert = await ResolveCertificateAsync(record.IssuerId, issuers, ct);

        // Estrategia de retry para errores transitorios (red, timeout AEAT).
        Exception? lastException = null;
        AEATSubmissionResult? result = null;

        for (var attempt = 1; attempt <= MaxRetries; attempt++)
        {
            try
            {
                result = record.RecordType == RecordType.Alta
                    ? await _aeatService.SubmitAltaAsync(record, cert, ct)
                    : await _aeatService.SubmitAnulacionAsync(record, cert, ct);

                lastException = null;
                break;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                lastException = ex;
                if (attempt < MaxRetries)
                {
                    var delay = TimeSpan.FromSeconds(
                        RetryBaseDelay.TotalSeconds * Math.Pow(2, attempt - 1));
                    _logger.LogWarning(ex,
                        "VeriFactu worker: fallo transitorio al enviar registro {Id} " +
                        "(intento {Attempt}/{Max}). Reintentando en {Delay}s.",
                        record.Id, attempt, MaxRetries, delay.TotalSeconds);
                    await Task.Delay(delay, ct);
                }
            }
        }

        // AEAT-002 FIX: MarkSubmitted is now called ONLY when we have a definitive response
        // from AEAT (success OR logical rejection). Transient network failures that exhaust
        // all retries go directly to Error state without transitioning through Submitted.
        // This prevents the previous bug where a crash between MarkSubmitted and SaveChanges
        // would leave the record as Pending and cause a duplicate AEAT submission.
        var now = DateTimeOffset.UtcNow;

        if (lastException is not null)
        {
            // All retries exhausted with only transient errors — no AEAT response received.
            // Mark as Error directly from Pending (no MarkSubmitted needed).
            _logger.LogError(lastException,
                "VeriFactu worker: registro {Id} falló en {Max} intentos. Marcando como Error.",
                record.Id, MaxRetries);
            record.MarkError(JsonSerializer.Serialize(new
            {
                Error     = lastException.Message,
                Attempts  = MaxRetries,
                Timestamp = now
            }));
        }
        else if (result!.Success)
        {
            // We have a definitive AEAT response — transition through Submitted then to final state.
            record.MarkSubmitted(now);

            if (result.Estado == "AceptadoConErrores")
            {
                record.MarkAcceptedWithWarnings(result.Csv!, result.ResponseJson, now);
                _logger.LogWarning(
                    "VeriFactu worker: registro {Id} aceptado CON ADVERTENCIAS por AEAT (CSV: {Csv}). " +
                    "Revisar la respuesta AEAT para corregir los errores indicados.",
                    record.Id, result.Csv);
            }
            else
            {
                record.MarkAccepted(result.Csv!, result.ResponseJson, now);
                _logger.LogInformation(
                    "VeriFactu worker: registro {Id} aceptado por AEAT (CSV: {Csv}).",
                    record.Id, result.Csv);
            }
        }
        else
        {
            // Logical rejection by AEAT (well-formed response with rejection codes).
            record.MarkSubmitted(now);
            record.MarkRejected(result.ResponseJson, now);
            _logger.LogWarning(
                "VeriFactu worker: registro {Id} rechazado por AEAT. Errores: {Errors}",
                record.Id, string.Join("; ", result.Errors));
        }

        // LOG-001 FIX: Retry SaveChanges up to MaxSaveRetries times for transient DB errors.
        // Without retries, a single DB failure after a successful AEAT call would leave the
        // record in Pending state, causing a re-submission to AEAT on the next poll cycle.
        var saved = false;
        for (var saveAttempt = 1; saveAttempt <= MaxSaveRetries && !saved; saveAttempt++)
        {
            try
            {
                await uow.SaveChangesAsync(ct);
                saved = true;
            }
            catch (Exception saveEx) when (saveEx is not OperationCanceledException
                                                && saveAttempt < MaxSaveRetries)
            {
                _logger.LogWarning(saveEx,
                    "VeriFactu worker: fallo al persistir estado del registro {Id} " +
                    "(intento {Attempt}/{Max}). Reintentando en {Delay}s.",
                    record.Id, saveAttempt, MaxSaveRetries, saveAttempt * 2);
                await Task.Delay(TimeSpan.FromSeconds(saveAttempt * 2), ct);
            }
            catch (Exception saveEx) when (saveEx is not OperationCanceledException)
            {
                _logger.LogError(saveEx,
                    "VeriFactu worker: no se pudo persistir el estado final para registro {Id} " +
                    "tras {Max} intentos. El registro quedará como Pending y será reintentado " +
                    "en el siguiente ciclo de polling.",
                    record.Id, MaxSaveRetries);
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

        return null;
    }
}
