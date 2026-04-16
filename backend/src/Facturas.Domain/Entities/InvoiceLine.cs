using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;

namespace Facturas.Domain.Entities;

/// <summary>
/// A single line item within an invoice.
/// Amounts are stored in the invoice currency; tax breakdowns per line.
/// </summary>
public sealed class InvoiceLine : BaseEntity
{
    public Guid InvoiceId { get; private set; }
    public int LineNumber { get; private set; }

    public string Description { get; private set; } = default!;
    public decimal Quantity { get; private set; }
    public decimal UnitPriceWithoutTax { get; private set; }

    public decimal DiscountRate { get; private set; }       // 0–100 %
    public decimal DiscountAmount { get; private set; }     // Derived

    public decimal GrossAmount { get; private set; }        // Qty * UnitPrice
    public decimal TaxableBase { get; private set; }        // GrossAmount - Discount

    public TaxType TaxType { get; private set; }
    public decimal TaxRate { get; private set; }            // e.g. 21.00
    public decimal TaxAmount { get; private set; }          // TaxableBase * TaxRate / 100

    /// <summary>
    /// IRPF withholding rate (retención) — 0–100 %.
    /// Applicable to autónomos (typically 15 % or 7 % for new self-employed)
    /// and professional-service B2B operations (RD 1619/2012 Art. 9).
    /// Zero for operations that do not carry withholding.
    /// </summary>
    public decimal WithholdingRate { get; private set; }    // e.g. 15.00

    /// <summary>Withholding amount = TaxableBase * WithholdingRate / 100.</summary>
    public decimal WithholdingAmount { get; private set; }

    public decimal TotalAmount { get; private set; }        // TaxableBase + TaxAmount - WithholdingAmount

    // ── Navigation ────────────────────────────────────────────────────────────
    public Invoice Invoice { get; private set; } = default!;

    private InvoiceLine() { }

    public static InvoiceLine Create(
        Guid invoiceId,
        int lineNumber,
        string description,
        decimal quantity,
        decimal unitPriceWithoutTax,
        TaxType taxType,
        decimal taxRate,
        decimal discountRate = 0,
        decimal withholdingRate = 0)
    {
        if (quantity <= 0)
            throw new DomainException("LINE_QUANTITY_INVALID", "Quantity must be greater than zero.");
        if (unitPriceWithoutTax < 0)
            throw new DomainException("LINE_UNIT_PRICE_INVALID", "Unit price cannot be negative.");
        if (taxRate < 0 || taxRate > 100)
            throw new DomainException("LINE_TAX_RATE_INVALID", "Tax rate must be between 0 and 100.");
        if (discountRate < 0 || discountRate > 100)
            throw new DomainException("LINE_DISCOUNT_RATE_INVALID", "Discount rate must be between 0 and 100.");
        if (withholdingRate < 0 || withholdingRate > 100)
            throw new DomainException("LINE_WITHHOLDING_RATE_INVALID", "Withholding rate must be between 0 and 100.");

        var gross = Math.Round(quantity * unitPriceWithoutTax, 2, MidpointRounding.AwayFromZero);
        var discountAmt = Math.Round(gross * discountRate / 100m, 2, MidpointRounding.AwayFromZero);
        var taxableBase = gross - discountAmt;
        var taxAmt = Math.Round(taxableBase * taxRate / 100m, 2, MidpointRounding.AwayFromZero);
        var withholdingAmt = Math.Round(taxableBase * withholdingRate / 100m, 2, MidpointRounding.AwayFromZero);

        return new InvoiceLine
        {
            InvoiceId = invoiceId,
            LineNumber = lineNumber,
            Description = description.Trim(),
            Quantity = quantity,
            UnitPriceWithoutTax = unitPriceWithoutTax,
            DiscountRate = discountRate,
            DiscountAmount = discountAmt,
            GrossAmount = gross,
            TaxableBase = taxableBase,
            TaxType = taxType,
            TaxRate = taxRate,
            TaxAmount = taxAmt,
            WithholdingRate = withholdingRate,
            WithholdingAmount = withholdingAmt,
            TotalAmount = taxableBase + taxAmt - withholdingAmt
        };
    }
}
