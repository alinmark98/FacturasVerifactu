using MediatR;

namespace Facturas.Application.Commands.IssueInvoice;

/// <summary>
/// Transitions a Draft invoice to Issued and creates its VeriFactu Alta record.
/// </summary>
public record IssueInvoiceCommand(
    Guid   InvoiceId,
    string UserId,
    string UserEmail,
    string? IpAddress) : IRequest<IssueInvoiceResult>;

public record IssueInvoiceResult(
    Guid            InvoiceId,
    string          ContentHash,
    DateTimeOffset  IssuedAt);
