using MediatR;

namespace Facturas.Application.Commands.PromoteToProforma;

/// <summary>
/// Promotes a Draft invoice to Proforma status.
/// Proforma = non-fiscal preview sent to the customer before official issuance.
/// The document remains editable and voidable; no number or VeriFactu record is created.
/// </summary>
public sealed record PromoteToProformaCommand(
    Guid    InvoiceId,
    string  UserId,
    string  UserEmail,
    string? IpAddress
) : IRequest;
