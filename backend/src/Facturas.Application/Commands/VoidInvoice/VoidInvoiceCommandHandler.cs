using System.Text.Json;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Exceptions;
using MediatR;

namespace Facturas.Application.Commands.VoidInvoice;

public sealed class VoidInvoiceCommandHandler : IRequestHandler<VoidInvoiceCommand>
{
    private readonly IInvoiceRepository  _invoices;
    private readonly IAuditLogRepository _auditLogs;
    private readonly IUnitOfWork         _uow;

    public VoidInvoiceCommandHandler(
        IInvoiceRepository  invoices,
        IAuditLogRepository auditLogs,
        IUnitOfWork         uow)
    {
        _invoices  = invoices;
        _auditLogs = auditLogs;
        _uow       = uow;
    }

    public async Task Handle(VoidInvoiceCommand command, CancellationToken ct)
    {
        var invoice = await _invoices.GetByIdAsync(command.InvoiceId, ct)
            ?? throw new DomainException("INVOICE_NOT_FOUND",
                $"Invoice '{command.InvoiceId}' not found.");

        // Domain validates Draft-only constraint and throws INVOICE_VOID_FORBIDDEN otherwise
        invoice.MarkAsVoided();

        var audit = AuditLog.Create(
            "Invoice", invoice.Id, "INVOICE_DRAFT_VOIDED",
            command.UserId, command.UserEmail,
            JsonSerializer.Serialize(new
            {
                invoice.SeriesCode,
                invoice.TotalAmount,
                Reason = "Draft discarded by user before issuance — no fiscal record created.",
            }),
            command.IpAddress);
        await _auditLogs.AddAsync(audit, ct);

        await _uow.SaveChangesAsync(ct);
    }
}
