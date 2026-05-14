using Facturas.Application.DTOs;
using Facturas.Domain.Enums;
using MediatR;

namespace Facturas.Application.Commands.UpdateInvoice;

/// <summary>
/// Updates a Draft invoice. Only Draft invoices are editable;
/// once issued, the document is fiscally immutable.
/// </summary>
public sealed record UpdateInvoiceCommand(
    Guid              InvoiceId,
    UpdateInvoiceDto  Dto,
    string            UserId,
    string            UserEmail,
    string?           IpAddress
) : IRequest<InvoiceDto>;

public sealed record UpdateInvoiceDto(
    Guid                         CustomerId,
    string                       SeriesCode,
    InvoiceType                  InvoiceType,
    DateTimeOffset               IssueDate,
    IReadOnlyList<CreateInvoiceLineDto> Lines,
    string                       CurrencyCode       = "EUR",
    decimal                      ExchangeRate        = 1m,
    DateTimeOffset?              OperationDate       = null,
    string?                      Notes               = null,
    string?                      RectificationReason = null,
    string?                      RectificationMethod = null
);
