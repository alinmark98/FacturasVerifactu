using MediatR;

namespace Facturas.Application.Commands.IssueInvoice;

/// <summary>
/// Transitions a Draft invoice to Issued and creates its VeriFactu Alta record.
/// </summary>
public record IssueInvoiceCommand(
    Guid    InvoiceId,
    string  UserId,
    string  UserEmail,
    string? IpAddress,
    // CA-001: IssuerId allows handlers to validate tenant ownership without
    // relying solely on controller-level IDOR guards.
    Guid IssuerId = default) : IRequest<IssueInvoiceResult>;

public record IssueInvoiceResult(
    Guid            InvoiceId,
    string          ContentHash,
    DateTimeOffset  IssuedAt);
