using System.Text.Json;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;
using MediatR;

namespace Facturas.Application.Commands.IssueInvoice;

public sealed class IssueInvoiceCommandHandler
    : IRequestHandler<IssueInvoiceCommand, IssueInvoiceResult>
{
    private readonly IInvoiceRepository       _invoices;
    private readonly IInvoiceRecordRepository _records;
    private readonly IInvoiceSeriesRepository _series;
    private readonly IIssuerRepository        _issuers;
    private readonly ICustomerRepository      _customers;
    private readonly IAuditLogRepository      _auditLogs;
    private readonly IHashService             _hashService;
    private readonly IUnitOfWork              _uow;

    public IssueInvoiceCommandHandler(
        IInvoiceRepository invoices,
        IInvoiceRecordRepository records,
        IInvoiceSeriesRepository series,
        IIssuerRepository issuers,
        ICustomerRepository customers,
        IAuditLogRepository auditLogs,
        IHashService hashService,
        IUnitOfWork uow)
    {
        _invoices    = invoices;
        _records     = records;
        _series      = series;
        _issuers     = issuers;
        _customers   = customers;
        _auditLogs   = auditLogs;
        _hashService = hashService;
        _uow         = uow;
    }

    public async Task<IssueInvoiceResult> Handle(
        IssueInvoiceCommand command, CancellationToken ct)
    {
        var invoice = await _invoices.GetByIdAsync(command.InvoiceId, ct)
            ?? throw new DomainException("INVOICE_NOT_FOUND",
                $"Invoice '{command.InvoiceId}' not found.");

        var issuer = await _issuers.GetByIdAsync(invoice.IssuerId, ct)
            ?? throw new DomainException("ISSUER_NOT_FOUND",
                $"Issuer '{invoice.IssuerId}' not found.");

        var customer = await _customers.GetByIdAsync(invoice.CustomerId, ct);

        // ── Transaction wrapped in execution strategy ─────────────────────────
        // NpgsqlRetryingExecutionStrategy requires all operations (including queries)
        // inside a user transaction to be wrapped via CreateExecutionStrategy().
        return await _uow.ExecuteInTransactionAsync(async () =>
        {
            // Transition state: Draft → Issued
            invoice.MarkAsIssued();

            // ── Acquire VeriFactu sequence number (atomic, concurrent-safe) ───
            var sequenceNumber = await _series.AcquireNextVeriFactuSequenceAsync(invoice.IssuerId, ct);

            // ── Build hash chain ──────────────────────────────────────────────
            var now          = DateTimeOffset.UtcNow;
            var latestRecord = await _records.GetLatestByIssuerAsync(invoice.IssuerId, ct);
            var previousHash = latestRecord?.ContentHash ?? string.Empty;

            var contentHash = _hashService.ComputeInvoiceHash(
                issuerTaxId:         issuer.TaxId,
                invoiceNumber:       invoice.InvoiceNumber,
                issueDate:           invoice.IssueDate,
                invoiceType:         invoice.InvoiceType.ToString(),
                totalTaxAmount:      invoice.TotalTaxAmount,
                totalAmount:         invoice.TotalAmount,
                previousHash:        previousHash,
                generationTimestamp: now);

            // ── Desglose de IVA por tipo (obligatorio en SOAP Desglose — RD 1007/2023 Anexo II) ──
            var vatGroups = invoice.Lines
                .GroupBy(l => l.TaxRate)
                .OrderBy(g => g.Key)
                .Select(g => new
                {
                    TaxRate    = g.Key,
                    BaseAmount = Math.Round(g.Sum(l => l.TaxableBase), 2, MidpointRounding.AwayFromZero),
                    TaxAmount  = Math.Round(g.Sum(l => l.TaxAmount),   2, MidpointRounding.AwayFromZero)
                })
                .ToList();

            // ── Datos del registro anterior para Encadenamiento SOAP (RD 1007/2023 Anexo I §3) ──
            string? prevInvoiceNumber = null;
            string? prevIssueDate     = null;
            if (latestRecord is not null)
            {
                try
                {
                    var prevC = JsonSerializer.Deserialize<JsonElement>(latestRecord.ContentJson);
                    prevInvoiceNumber = prevC.TryGetProperty("InvoiceNumber", out var pn) ? pn.GetString() : null;
                    prevIssueDate     = prevC.TryGetProperty("IssueDate",     out var pd) ? pd.GetString() : null;
                }
                catch { /* no crítico — encadenamiento usa Huella como fallback */ }
            }

            var contentJson = JsonSerializer.Serialize(new
            {
                invoice.InvoiceNumber,
                invoice.SeriesCode,
                InvoiceType          = invoice.InvoiceType.ToString(),
                IssueDate            = invoice.IssueDate.ToString("O"),
                IssuerTaxId          = issuer.TaxId,
                IssuerName           = issuer.Name,
                CustomerTaxId        = customer?.TaxId ?? "",
                CustomerName         = customer?.Name  ?? "",
                DescripcionOperacion = !string.IsNullOrWhiteSpace(invoice.Notes)
                                       ? invoice.Notes
                                       : $"Factura {invoice.InvoiceType} {invoice.InvoiceNumber}",
                invoice.TotalTaxableBase,
                invoice.TotalTaxAmount,
                invoice.TotalAmount,
                invoice.CurrencyCode,
                VatGroups            = vatGroups,
                // Timestamp exacto usado en el hash — para FechaHoraHusoHorarioFirma en SOAP
                GenerationTimestamp  = now.ToString("O"),
                // Datos del registro anterior para EncadenamientoFacturaAnterior
                PreviousInvoiceNumber = prevInvoiceNumber,
                PreviousIssuerTaxId   = issuer.TaxId,
                PreviousIssueDate     = prevIssueDate,
            });

            var record = InvoiceRecord.Create(
                invoice.IssuerId,
                invoice.Id,
                RecordType.Alta,
                sequenceNumber,
                contentHash,
                previousHash,
                contentJson,
                command.UserId);

            await _records.AddAsync(record, ct);

            var audit = AuditLog.Create(
                "Invoice", invoice.Id, "INVOICE_ISSUED",
                command.UserId, command.UserEmail,
                JsonSerializer.Serialize(new
                {
                    invoice.InvoiceNumber,
                    invoice.TotalAmount,
                    Hash = contentHash[..Math.Min(16, contentHash.Length)]
                }),
                command.IpAddress);
            await _auditLogs.AddAsync(audit, ct);

            await _uow.SaveChangesAsync(ct);

            return new IssueInvoiceResult(invoice.Id, contentHash, now);
        }, ct);
    }
}
