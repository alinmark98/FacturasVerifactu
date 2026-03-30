using Facturas.Domain.Enums;

namespace Facturas.Application.DTOs;

public record InvoiceLineDto(
    Guid Id,
    int LineNumber,
    string Description,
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

public record CreateInvoiceLineDto(
    string Description,
    decimal Quantity,
    decimal UnitPriceWithoutTax,
    TaxType TaxType,
    decimal TaxRate,
    decimal DiscountRate = 0);
