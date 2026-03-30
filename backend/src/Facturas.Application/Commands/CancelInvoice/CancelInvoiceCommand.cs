using MediatR;

namespace Facturas.Application.Commands.CancelInvoice;

public record CancelInvoiceCommand(
    Guid InvoiceId,
    string Reason,
    string UserId,
    string UserEmail,
    string? IpAddress) : IRequest<Guid>;
