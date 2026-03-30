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
    private readonly IIssuerRepository        _issuers;
    private readonly IAuditLogRepository      _auditLogs;
    private readonly IFacturaeXmlService      _facturaeXml;
    private readonly IAEATService             _aeatService;
    private readonly ICertificateStore        _certificates;
    private readonly IUnitOfWork              _uow;

    public SubmitInvoiceToAEATCommandHandler(
        IInvoiceRepository       invoices,
        IInvoiceRecordRepository records,
        IIssuerRepository        issuers,
        IAuditLogRepository      auditLogs,
        IFacturaeXmlService      facturaeXml,
        IAEATService             aeatService,
        ICertificateStore        certificates,
        IUnitOfWork              uow)
    {
        _invoices     = invoices;
        _records      = records;
        _issuers      = issuers;
        _auditLogs    = auditLogs;
        _facturaeXml  = facturaeXml;
        _aeatService  = aeatService;
        _certificates = certificates;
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
            .FirstOrDefault()
            ?? throw new DomainException("RECORD_NOT_FOUND",
                "No pending Alta record found for this invoice.");

        // ── Resolve the issuer's FNMT certificate ─────────────────────────────
        // Priority: encrypted DB blob (uploaded via UI) → OS cert store (manual install)
        System.Security.Cryptography.X509Certificates.X509Certificate2? cert = null;

        if (issuer.EncryptedCertBlob is not null && issuer.CertIv is not null)
            cert = _certificates.GetFromEncryptedBlob(issuer.EncryptedCertBlob, issuer.CertIv);
        else if (!string.IsNullOrWhiteSpace(issuer.CertificateThumbprint))
            cert = _certificates.GetByThumbprint(issuer.CertificateThumbprint);
        // cert == null → submission attempted without mTLS (valid on AEAT testing endpoint)

        // Mark as submitted
        var submittedAt = DateTimeOffset.UtcNow;
        pendingRecord.MarkSubmitted(submittedAt);
        invoice.MarkAsSubmitted();

        // Submit to AEAT SOAP endpoint
        var result = await _aeatService.SubmitAltaAsync(pendingRecord, cert, ct);

        // Update final state based on AEAT response
        var now = DateTimeOffset.UtcNow;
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
}
