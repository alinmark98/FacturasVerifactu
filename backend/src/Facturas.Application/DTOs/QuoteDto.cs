using Facturas.Domain.Enums;

namespace Facturas.Application.DTOs;

public record QuoteDto(
    Guid                       Id,
    Guid                       IssuerId,
    Guid                       CustomerId,
    string                     SeriesCode,
    string                     QuoteNumber,
    QuoteStatus                Status,
    DateTimeOffset             IssueDate,
    DateTimeOffset?            ExpiryDate,
    DateTimeOffset?            OperationDate,
    string                     CurrencyCode,
    decimal                    ExchangeRate,
    decimal                    TotalTaxableBase,
    decimal                    TotalTaxAmount,
    decimal                    TotalAmount,
    string?                    Notes,
    DateTimeOffset             CreatedAt,
    IReadOnlyList<QuoteLineDto> Lines,
    string                     CustomerName,
    string                     CustomerTaxId,
    string                     CustomerAddress,
    string                     CustomerPostalCode,
    string                     CustomerCity);

public record QuoteLineDto(
    Guid    Id,
    int     LineNumber,
    string  Description,
    decimal Quantity,
    decimal UnitPriceWithoutTax,
    decimal DiscountRate,
    decimal DiscountAmount,
    decimal GrossAmount,
    decimal TaxableBase,
    TaxType TaxType,
    decimal TaxRate,
    decimal TaxAmount,
    decimal TotalAmount);

public record CreateQuoteDto(
    Guid                               IssuerId,
    Guid                               CustomerId,
    string                             SeriesCode,
    string                             QuoteNumber,
    DateTimeOffset                     IssueDate,
    IReadOnlyList<CreateQuoteLineDto>  Lines,
    DateTimeOffset?                    ExpiryDate    = null,
    DateTimeOffset?                    OperationDate = null,
    string                             CurrencyCode  = "EUR",
    decimal                            ExchangeRate  = 1m,
    string?                            Notes         = null);

public record CreateQuoteLineDto(
    string  Description,
    decimal Quantity,
    decimal UnitPriceWithoutTax,
    TaxType TaxType,
    decimal TaxRate,
    decimal DiscountRate = 0m);

public record UpdateQuoteDto(
    Guid                               CustomerId,
    string                             SeriesCode,
    string                             QuoteNumber,
    DateTimeOffset                     IssueDate,
    IReadOnlyList<CreateQuoteLineDto>  Lines,
    DateTimeOffset?                    ExpiryDate    = null,
    DateTimeOffset?                    OperationDate = null,
    string                             CurrencyCode  = "EUR",
    decimal                            ExchangeRate  = 1m,
    string?                            Notes         = null);

public record QuoteListDto(
    Guid           Id,
    string         QuoteNumber,
    string         SeriesCode,
    QuoteStatus    Status,
    DateTimeOffset IssueDate,
    DateTimeOffset? ExpiryDate,
    decimal        TotalAmount,
    string         CurrencyCode,
    DateTimeOffset CreatedAt,
    string         CustomerName,
    string         CustomerTaxId);

public record PaginatedQuotesDto(
    IReadOnlyList<QuoteListDto> Items,
    int Page,
    int PageSize,
    int TotalCount,
    int TotalPages);
