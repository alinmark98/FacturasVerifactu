using System.Text.Json;
using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;
using MediatR;

namespace Facturas.Application.Commands.SubmitInvoiceToAEAT;

public sealed class SubmitInvoiceToAEATCommandHandler
    : IRequestHandler<SubmitInvoiceToAEATCommand, InvoiceRecordDto>
{
    private readonly IInvoiceRepository       _invoices;
    private readonly IInvoiceRecordRepository _records;
    private readonly IInvoiceSeriesRepository _series;
    private readonly IIssuerRepository        _issuers;
    private readonly IAuditLogRepository      _auditLogs;
    private readonly IFacturaeXmlService      _facturaeXml;
    private readonly IAEATService             _aeatService;
    private readonly ICertificateStore        _certificates;
    private readonly IHashService             _hashService;
    private readonly IUnitOfWork              _uow;

    public SubmitInvoiceToAEATCommandHandler(
        IInvoiceRepository       invoices,
        IInvoiceRecordRepository records,
        IInvoiceSeriesRepository series,
        IIssuerRepository        issuers,
        IAuditLogRepository      auditLogs,
        IFacturaeXmlService      facturaeXml,
        IAEATService             aeatService,
        ICertificateStore        certificates,
        IHashService             hashService,
        IUnitOfWork              uow)
    {
        _invoices     = invoices;
        _records      = records;
        _series       = series;
        _issuers      = issuers;
        _auditLogs    = auditLogs;
        _facturaeXml  = facturaeXml;
        _aeatService  = aeatService;
        _certificates = certificates;
        _hashService  = hashService;
        _uow          = uow;
    }

    public async Task<InvoiceRecordDto> Handle(SubmitInvoiceToAEATCommand command, CancellationToken ct)
    {
        var invoice = await _invoices.GetByIdAsync(command.InvoiceId, ct)
            ?? throw new DomainException("INVOICE_NOT_FOUND", $"Invoice '{command.InvoiceId}' not found.");

        var issuer = await _issuers.GetByIdAsync(invoice.IssuerId, ct)
            ?? throw new DomainException("ISSUER_NOT_FOUND", $"Issuer '{invoice.IssuerId}' not found.");

        if (invoice.Status != InvoiceStatus.Issued && invoice.Status != InvoiceStatus.Rejected)
            throw new DomainException("INVOICE_INVALID_STATUS",
                $"Invoice must be in Issued or Rejected status to submit. Current: {invoice.Status}");

        // Get the most recent pending Alta record
        var invoiceRecords = await _records.GetByInvoiceIdAsync(invoice.Id, ct);
        var pendingRecord  = invoiceRecords
            .Where(r => r.RecordType == RecordType.Alta && r.SubmissionState == SubmissionState.Pending)
            .OrderByDescending(r => r.SequenceNumber)
            .FirstOrDefault();

        // No pending record found — two scenarios:
        //   1. Legacy invoice issued before VeriFactu ledger was implemented (no record at all)
        //   2. Resubmission after AEAT rejected the previous attempt (old record is Rejected)
        // Solution: create a new Pending Alta record on-the-fly so submission can proceed.
        if (pendingRecord is null)
        {
            pendingRecord = await _uow.ExecuteInTransactionAsync(
                () => CreateAltaRecordAsync(invoice, issuer, command.UserId, ct), ct);
        }

        // ── Resolve the issuer's FNMT certificate ─────────────────────────────
        // Priority: encrypted DB blob (uploaded via UI) → OS cert store (manual install)
        System.Security.Cryptography.X509Certificates.X509Certificate2? cert = null;

        if (issuer.EncryptedCertBlob is not null && issuer.CertIv is not null)
            cert = _certificates.GetFromEncryptedBlob(issuer.EncryptedCertBlob, issuer.CertIv);
        else if (!string.IsNullOrWhiteSpace(issuer.CertificateThumbprint))
            cert = _certificates.GetByThumbprint(issuer.CertificateThumbprint);
        // cert == null → submission attempted without mTLS (valid on AEAT testing endpoint)

        // AEAT-002 FIX: Submit to AEAT FIRST, then transition states based on the response.
        // MarkSubmitted is called only after we have a definitive response (success or
        // logical rejection), preventing a crash between MarkSubmitted and SaveChanges
        // from leaving the record stranded in Submitted state without an AEAT response.
        var result = await _aeatService.SubmitAltaAsync(pendingRecord, cert, ct);

        var now = DateTimeOffset.UtcNow;
        pendingRecord.MarkSubmitted(now);
        invoice.MarkAsSubmitted();

        if (result.Success)
        {
            pendingRecord.MarkAccepted(result.Csv!, result.ResponseJson, now);
            invoice.MarkAsAccepted();
        }
        else
        {
            pendingRecord.MarkRejected(result.ResponseJson, now);
            invoice.MarkAsRejected();
        }

        var auditAction = result.Success ? "AEAT_SUBMITTED_ACCEPTED" : "AEAT_SUBMITTED_REJECTED";
        var audit = AuditLog.Create(
            "InvoiceRecord", pendingRecord.Id,
            auditAction,
            command.UserId, command.UserEmail,
            JsonSerializer.Serialize(new
            {
                InvoiceId = invoice.Id,
                Csv       = result.Csv,
                Errors    = result.Errors,
                Success   = result.Success
            }),
            command.IpAddress);

        await _auditLogs.AddAsync(audit, ct);
        await _uow.SaveChangesAsync(ct);

        return new InvoiceRecordDto(
            pendingRecord.Id, pendingRecord.InvoiceId,
            pendingRecord.RecordType, pendingRecord.SequenceNumber,
            pendingRecord.ContentHash, pendingRecord.PreviousHash,
            pendingRecord.SubmissionState, pendingRecord.SubmittedAt,
            pendingRecord.AcknowledgedAt, pendingRecord.AEATCsv,
            pendingRecord.CreatedAt);
    }

    /// <summary>
    /// Creates and persists a new Pending Alta record for an invoice that has none.
    /// Called when submitting a legacy invoice (issued before VeriFactu ledger existed)
    /// or when resubmitting after a previous AEAT rejection.
    ///
    /// MUST be called inside an active database transaction (required by
    /// AcquireNextVeriFactuSequenceWithPreviousHashAsync).
    /// </summary>
    private async Task<InvoiceRecord> CreateAltaRecordAsync(
        Invoice invoice, Issuer issuer, string userId, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;

        var (sequenceNumber, previousHash, prevContentJson) =
            await _series.AcquireNextVeriFactuSequenceWithPreviousHashAsync(invoice.IssuerId, ct);

        var contentHash = _hashService.ComputeInvoiceHash(
            issuerTaxId:         issuer.TaxId,
            invoiceNumber:       invoice.InvoiceNumber!, // Non-null: Submit only operates on issued invoices
            issueDate:           invoice.IssueDate,
            invoiceType:         invoice.InvoiceType.ToString(),
            totalTaxAmount:      invoice.TotalTaxAmount,
            totalAmount:         invoice.TotalAmount,
            previousHash:        previousHash,
            generationTimestamp: now);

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
            catch { /* non-critical — chain uses Huella as fallback */ }
        }

        var contentJson = JsonSerializer.Serialize(new
        {
            InvoiceNumber        = invoice.InvoiceNumber!, // Non-null: Submit only operates on issued invoices
            invoice.SeriesCode,
            InvoiceType          = invoice.InvoiceType.ToString(),
            IssueDate            = invoice.IssueDate.ToString("O"),
            IssuerTaxId          = issuer.TaxId,
            IssuerName           = issuer.Name,
            CustomerTaxId        = invoice.Customer?.TaxId ?? "",
            CustomerName         = invoice.Customer?.Name  ?? "",
            DescripcionOperacion = !string.IsNullOrWhiteSpace(invoice.Notes)
                                   ? invoice.Notes
                                   : $"Factura {invoice.InvoiceType} {invoice.InvoiceNumber!}",
            invoice.TotalTaxableBase,
            invoice.TotalTaxAmount,
            invoice.TotalAmount,
            invoice.CurrencyCode,
            VatGroups            = vatGroups,
            GenerationTimestamp  = now.ToString("O"),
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
            userId,
            invoice.IssueDate);

        await _records.AddAsync(record, ct);
        await _uow.SaveChangesAsync(ct);

        return record;
    }
}
