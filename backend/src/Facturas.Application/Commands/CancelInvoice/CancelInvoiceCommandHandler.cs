using System.Text.Json;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;
using MediatR;

namespace Facturas.Application.Commands.CancelInvoice;

public sealed class CancelInvoiceCommandHandler : IRequestHandler<CancelInvoiceCommand, Guid>
{
    private readonly IInvoiceRepository       _invoices;
    private readonly IInvoiceRecordRepository _records;
    private readonly IInvoiceSeriesRepository _series;
    private readonly IIssuerRepository        _issuers;
    private readonly IAuditLogRepository      _auditLogs;
    private readonly IHashService             _hashService;
    private readonly IUnitOfWork              _uow;

    public CancelInvoiceCommandHandler(
        IInvoiceRepository invoices,
        IInvoiceRecordRepository records,
        IInvoiceSeriesRepository series,
        IIssuerRepository issuers,
        IAuditLogRepository auditLogs,
        IHashService hashService,
        IUnitOfWork uow)
    {
        _invoices    = invoices;
        _records     = records;
        _series      = series;
        _issuers     = issuers;
        _auditLogs   = auditLogs;
        _hashService = hashService;
        _uow         = uow;
    }

    public async Task<Guid> Handle(CancelInvoiceCommand command, CancellationToken ct)
    {
        var invoice = await _invoices.GetByIdAsync(command.InvoiceId, ct)
            ?? throw new DomainException("INVOICE_NOT_FOUND",
                $"Invoice '{command.InvoiceId}' not found.");

        // CA-001: Defense-in-depth tenant check (same pattern as IssueInvoiceCommandHandler).
        if (command.IssuerId != default && invoice.IssuerId != command.IssuerId)
            throw new DomainException("INVOICE_TENANT_MISMATCH",
                "Invoice does not belong to the requesting tenant.");

        var issuer = await _issuers.GetByIdAsync(invoice.IssuerId, ct)
            ?? throw new DomainException("ISSUER_NOT_FOUND", "Issuer not found.");

        // Draft and Proforma invoices were never assigned a number and never entered the
        // VeriFactu chain. Cancelling them is a local discard only — no Anulacion record.
        // Voided invoices are already in a terminal state and cannot be cancelled (the
        // domain Cancel() method will throw for them, so this check never matches Voided).
        var isPreFiscal = invoice.Status is InvoiceStatus.Draft or InvoiceStatus.Proforma;

        // Domain enforces valid transition (throws for Cancelled, Rectified, Voided)
        invoice.Cancel();

        if (isPreFiscal)
        {
            var auditOnly = AuditLog.Create(
                "Invoice", invoice.Id, "INVOICE_DISCARDED",
                command.UserId, command.UserEmail,
                JsonSerializer.Serialize(new { Reason = command.Reason }),
                command.IpAddress);
            await _auditLogs.AddAsync(auditOnly, ct);
            await _uow.SaveChangesAsync(ct);
            return invoice.Id;
        }

        // ── Transaction wrapped in execution strategy ─────────────────────────
        return await _uow.ExecuteInTransactionAsync(async () =>
        {
            var now = DateTimeOffset.UtcNow;

            // ── Acquire VeriFactu sequence number + previous hash (atomic, concurrent-safe) ──
            // CONC-002 FIX: Uses pg_advisory_xact_lock to serialize hash chain operations.
            var (sequenceNumber, previousHash, prevContentJson) =
                await _series.AcquireNextVeriFactuSequenceWithPreviousHashAsync(invoice.IssuerId, ct);

            var contentHash = _hashService.ComputeInvoiceHash(
                issuerTaxId:         issuer.TaxId,
                invoiceNumber:       invoice.InvoiceNumber!, // Non-null: Cancel only reaches here for issued invoices
                issueDate:           invoice.IssueDate,
                invoiceType:         invoice.InvoiceType.ToString(),
                totalTaxAmount:      invoice.TotalTaxAmount,
                totalAmount:         invoice.TotalAmount,
                previousHash:        previousHash,
                generationTimestamp: now);

            // ── Datos del registro anterior para Encadenamiento SOAP ──────────
            string? prevInvoiceNumber = null;
            string? prevIssueDate     = null;
            if (prevContentJson is not null)
            {
                try
                {
                    var prevC = JsonSerializer.Deserialize<JsonElement>(prevContentJson);
                    prevInvoiceNumber = prevC.TryGetProperty("InvoiceNumber", out var pn) ? pn.GetString() : null;
                    prevIssueDate     = prevC.TryGetProperty("IssueDate",     out var pd) ? pd.GetString() : null;
                }
                catch { /* no crítico */ }
            }

            var contentJson = JsonSerializer.Serialize(new
            {
                InvoiceNumber = invoice.InvoiceNumber!, // Non-null: Cancel VeriFactu path only for issued invoices
                invoice.SeriesCode,
                IssueDate            = invoice.IssueDate.ToString("O"),
                IssuerTaxId          = issuer.TaxId,
                IssuerName           = issuer.Name,
                RecordType           = RecordType.Anulacion.ToString(),
                CancellationReason   = command.Reason,
                CancelledAt          = now.ToString("O"),
                GenerationTimestamp  = now.ToString("O"),
                PreviousInvoiceNumber = prevInvoiceNumber,
                PreviousIssuerTaxId   = issuer.TaxId,
                PreviousIssueDate     = prevIssueDate,
            });

            var record = InvoiceRecord.Create(
                invoice.IssuerId,
                invoice.Id,
                RecordType.Anulacion,
                sequenceNumber,
                contentHash,
                previousHash,
                contentJson,
                command.UserId,
                invoice.IssueDate);

            await _records.AddAsync(record, ct);

            var audit = AuditLog.Create(
                "Invoice", invoice.Id, "INVOICE_CANCELLED",
                command.UserId, command.UserEmail,
                JsonSerializer.Serialize(new { Reason = command.Reason }),
                command.IpAddress);
            await _auditLogs.AddAsync(audit, ct);

            await _uow.SaveChangesAsync(ct);

            return invoice.Id;
        }, ct);
    }
}
