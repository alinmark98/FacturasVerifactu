using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Facturas.Infrastructure.Services;

/// <summary>
/// Background service that verifies RD 1007/2023 Art. 3.6 data retention compliance.
///
/// Runs daily at ~02:00 UTC and logs any records that have passed their 4-year
/// retain_until threshold. The system is immutable — nothing is deleted. This service
/// only provides observability so operators can take appropriate archival action.
/// </summary>
public sealed class RetentionComplianceService : BackgroundService
{
    private readonly IServiceScopeFactory                   _scopeFactory;
    private readonly ILogger<RetentionComplianceService>    _logger;

    public RetentionComplianceService(
        IServiceScopeFactory                scopeFactory,
        ILogger<RetentionComplianceService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger       = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Initial delay to let the app fully start before the first check.
        await Task.Delay(TimeSpan.FromMinutes(1), stoppingToken);

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await RunComplianceCheckAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "RETENTION_COMPLIANCE_CHECK failed");
            }

            // Run again in 24 hours.
            await Task.Delay(TimeSpan.FromHours(24), stoppingToken);
        }
    }

    private async Task RunComplianceCheckAsync(CancellationToken ct)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<FacturasDbContext>();

        var now = DateTimeOffset.UtcNow;

        var expiredRecords   = await db.InvoiceRecords.CountAsync(r => r.RetainUntil < now, ct);
        var expiredInvoices  = await db.Invoices.CountAsync(i => i.RetainUntil < now, ct);
        var expiredAuditLogs = await db.AuditLogs.CountAsync(a => a.RetainUntil < now, ct);

        if (expiredRecords > 0 || expiredInvoices > 0 || expiredAuditLogs > 0)
        {
            // These records have fulfilled their 4-year legal retention period.
            // Per RD 1007/2023 the system remains immutable; this log entry serves
            // as the signal to consider archival to cold storage if operational policy requires it.
            _logger.LogWarning(
                "RETENTION_COMPLIANCE_CHECK — Records past 4-year retain_until threshold as of {Now}: " +
                "{Records} invoice_records, {Invoices} invoices, {AuditLogs} audit_logs. " +
                "Data remains accessible (RD 1007/2023 immutability). " +
                "Consider archival to cold storage if required by your data governance policy.",
                now, expiredRecords, expiredInvoices, expiredAuditLogs);
        }
        else
        {
            _logger.LogInformation(
                "RETENTION_COMPLIANCE_CHECK — All records within their 4-year retention window as of {Now}.",
                now);
        }
    }
}
