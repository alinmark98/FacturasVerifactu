using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;

namespace Facturas.Domain.Entities;

public sealed class QuoteLine : BaseEntity
{
    public Guid    QuoteId             { get; private set; }
    public int     LineNumber          { get; private set; }
    public string  Description         { get; private set; } = default!;
    public decimal Quantity            { get; private set; }
    public decimal UnitPriceWithoutTax { get; private set; }
    public decimal DiscountRate        { get; private set; }  // 0–100
    public decimal DiscountAmount      { get; private set; }
    public decimal GrossAmount         { get; private set; }
    public decimal TaxableBase         { get; private set; }
    public TaxType TaxType             { get; private set; }
    public decimal TaxRate             { get; private set; }
    public decimal TaxAmount           { get; private set; }
    public decimal TotalAmount         { get; private set; }

    // ── Navigation ────────────────────────────────────────────────────────────
    public Quote? Quote { get; private set; }

    private QuoteLine() { }

    public static QuoteLine Create(
        Guid    quoteId,
        int     lineNumber,
        string  description,
        decimal quantity,
        decimal unitPriceWithoutTax,
        TaxType taxType,
        decimal taxRate,
        decimal discountRate = 0m)
    {
        if (string.IsNullOrWhiteSpace(description))
            throw new DomainException("QUOTELINE_DESCRIPTION_REQUIRED", "Description is required.");
        if (quantity <= 0)
            throw new DomainException("QUOTELINE_QUANTITY_INVALID", "Quantity must be positive.");
        if (unitPriceWithoutTax < 0)
            throw new DomainException("QUOTELINE_PRICE_INVALID", "Unit price cannot be negative.");
        if (discountRate < 0 || discountRate > 100)
            throw new DomainException("QUOTELINE_DISCOUNT_INVALID", "Discount rate must be 0–100.");

        var gross    = Math.Round(quantity * unitPriceWithoutTax, 2, MidpointRounding.AwayFromZero);
        var discount = Math.Round(gross * discountRate / 100m, 2, MidpointRounding.AwayFromZero);
        var taxable  = Math.Round(gross - discount, 2, MidpointRounding.AwayFromZero);
        var tax      = Math.Round(taxable * taxRate / 100m, 2, MidpointRounding.AwayFromZero);
        var total    = taxable + tax;

        return new QuoteLine
        {
            QuoteId             = quoteId,
            LineNumber          = lineNumber,
            Description         = description.Trim(),
            Quantity            = quantity,
            UnitPriceWithoutTax = unitPriceWithoutTax,
            DiscountRate        = discountRate,
            DiscountAmount      = discount,
            GrossAmount         = gross,
            TaxableBase         = taxable,
            TaxType             = taxType,
            TaxRate             = taxRate,
            TaxAmount           = tax,
            TotalAmount         = total
        };
    }
}
