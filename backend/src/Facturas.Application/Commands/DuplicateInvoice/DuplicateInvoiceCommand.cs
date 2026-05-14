using Facturas.Application.DTOs;
using MediatR;

namespace Facturas.Application.Commands.DuplicateInvoice;

/// <summary>
/// Creates a new Draft invoice as a copy of an existing invoice (any status).
/// The duplicate gets a new ID, no invoice number, and today's date by default.
/// Useful for recurring invoices and correcting mistakes without modifying the original.
/// </summary>
public sealed record DuplicateInvoiceCommand(
    Guid    SourceInvoiceId,
    string  UserId,
    string  UserEmail,
    string? IpAddress
) : IRequest<InvoiceDto>;
