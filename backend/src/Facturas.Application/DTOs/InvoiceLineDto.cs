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
    decimal WithholdingRate,
    decimal WithholdingAmount,
    decimal TotalAmount);

public record CreateInvoiceLineDto(
    string Description,
    decimal Quantity,
    decimal UnitPriceWithoutTax,
    TaxType TaxType,
    decimal TaxRate,
    decimal DiscountRate = 0,
    /// <summary>
    /// IRPF withholding rate — set to 15 (or 7 for new autónomos) for professional
    /// services subject to IRPF retention (RD 1619/2012 Art. 9).
    /// Zero for B2B goods without withholding obligation.
    /// </summary>
    decimal WithholdingRate = 0);
