using MediatR;

namespace Facturas.Application.Commands.CancelInvoice;

public record CancelInvoiceCommand(
    Guid InvoiceId,
    string Reason,
    string UserId,
    string UserEmail,
    string? IpAddress,
    // CA-001: IssuerId allows handlers to validate tenant ownership without
    // relying solely on controller-level IDOR guards.
    Guid IssuerId = default) : IRequest<Guid>;
