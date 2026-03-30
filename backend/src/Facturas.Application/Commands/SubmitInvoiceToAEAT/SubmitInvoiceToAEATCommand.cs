using Facturas.Application.DTOs;
using MediatR;

namespace Facturas.Application.Commands.SubmitInvoiceToAEAT;

public record SubmitInvoiceToAEATCommand(
    Guid InvoiceId,
    string UserId,
    string UserEmail,
    string? IpAddress) : IRequest<InvoiceRecordDto>;
