using System.Text.Json;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Exceptions;
using MediatR;

namespace Facturas.Application.Commands.PromoteToProforma;

public sealed class PromoteToProformaCommandHandler : IRequestHandler<PromoteToProformaCommand>
{
    private readonly IInvoiceRepository  _invoices;
    private readonly IAuditLogRepository _auditLogs;
    private readonly IUnitOfWork         _uow;

    public PromoteToProformaCommandHandler(
        IInvoiceRepository  invoices,
        IAuditLogRepository auditLogs,
        IUnitOfWork         uow)
    {
        _invoices  = invoices;
        _auditLogs = auditLogs;
        _uow       = uow;
    }

    public async Task Handle(PromoteToProformaCommand command, CancellationToken ct)
    {
        var invoice = await _invoices.GetByIdAsync(command.InvoiceId, ct)
            ?? throw new DomainException("INVOICE_NOT_FOUND",
                $"Invoice '{command.InvoiceId}' not found.");

        // Domain enforces Draft-only constraint and throws INVOICE_INVALID_TRANSITION otherwise
        invoice.MarkAsProforma();

        var audit = AuditLog.Create(
            "Invoice", invoice.Id, "INVOICE_PROMOTED_TO_PROFORMA",
            command.UserId, command.UserEmail,
            JsonSerializer.Serialize(new
            {
                invoice.SeriesCode,
                invoice.TotalAmount,
                Note = "Document promoted to Proforma — non-fiscal, no number assigned.",
            }),
            command.IpAddress);
        await _auditLogs.AddAsync(audit, ct);

        await _uow.SaveChangesAsync(ct);
    }
}
