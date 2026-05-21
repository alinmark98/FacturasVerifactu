using System.Text.Json;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Exceptions;
using MediatR;

namespace Facturas.Application.Commands.ResetInvoiceRecord;

public sealed class ResetInvoiceRecordCommandHandler
    : IRequestHandler<ResetInvoiceRecordCommand, Guid>
{
    private readonly IInvoiceRecordRepository _records;
    private readonly IAuditLogRepository      _auditLogs;
    private readonly IUnitOfWork              _uow;

    public ResetInvoiceRecordCommandHandler(
        IInvoiceRecordRepository records,
        IAuditLogRepository      auditLogs,
        IUnitOfWork              uow)
    {
        _records   = records;
        _auditLogs = auditLogs;
        _uow       = uow;
    }

    public async Task<Guid> Handle(ResetInvoiceRecordCommand command, CancellationToken ct)
    {
        var record = await _records.GetByIdAsync(command.RecordId, ct)
            ?? throw new DomainException("RECORD_NOT_FOUND",
                $"InvoiceRecord '{command.RecordId}' not found.");

        // Tenant isolation: the record's issuer must match the caller's issuer
        if (record.IssuerId != command.IssuerId)
            throw new DomainException("RECORD_TENANT_MISMATCH",
                "Record does not belong to the requesting tenant.");

        var previousState = record.SubmissionState.ToString();

        // Domain enforces valid transition (Rejected/Error → Pending only)
        record.ResetToPending();

        var audit = AuditLog.Create(
            entityType:  "InvoiceRecord",
            entityId:    record.Id,
            action:      "RECORD_RESET_TO_PENDING",
            userId:      command.UserId,
            userEmail:   command.UserEmail,
            changesJson: JsonSerializer.Serialize(new
            {
                PreviousState   = previousState,
                Reason          = command.Reason,
                SequenceNumber  = record.SequenceNumber,
                InvoiceId       = record.InvoiceId
            }),
            ipAddress:   command.IpAddress);

        await _auditLogs.AddAsync(audit, ct);
        await _uow.SaveChangesAsync(ct);

        return record.Id;
    }
}
