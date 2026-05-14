using MediatR;

namespace Facturas.Application.Commands.VoidInvoice;

/// <summary>
/// Soft-deletes a Draft invoice (Status → Voided).
/// Only callable on Drafts — issued documents cannot be voided.
/// No VeriFactu record is produced (drafts are pre-fiscal).
/// </summary>
public sealed record VoidInvoiceCommand(
    Guid    InvoiceId,
    string  UserId,
    string  UserEmail,
    string? IpAddress
) : IRequest;
