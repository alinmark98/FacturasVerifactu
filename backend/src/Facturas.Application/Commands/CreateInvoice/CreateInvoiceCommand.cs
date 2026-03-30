using Facturas.Application.DTOs;
using MediatR;

namespace Facturas.Application.Commands.CreateInvoice;

/// <summary>
/// Issues a new invoice: creates the Invoice aggregate, builds the immutable
/// InvoiceRecord with hash chain, and persists both atomically.
/// </summary>
public record CreateInvoiceCommand(
    CreateInvoiceDto Dto,
    string UserId,
    string UserEmail,
    string? IpAddress) : IRequest<InvoiceDto>;
