using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;

namespace Facturas.Domain.Entities;

/// <summary>
/// A product or service in the issuer's catalog.
/// Scoped per tenant (IssuerId) for full multi-tenant isolation.
///
/// Products are snapshots of pricing defaults — they never mutate existing
/// invoice or quote lines retroactively. When a line item is created from a
/// product, the line stores its own copy of description, price and tax data.
/// </summary>
public sealed class Product : BaseEntity
{
    public Guid IssuerId { get; private set; }

    // ── Core identity ─────────────────────────────────────────────────────────
    /// <summary>Product name displayed in the catalog. Required.</summary>
    public string Name { get; private set; } = default!;

    /// <summary>
    /// Optional line description used when inserting the product into an invoice/quote.
    /// Falls back to <see cref="Name"/> when null.
    /// </summary>
    public string? Description { get; private set; }

    /// <summary>Optional product reference / stock-keeping unit code.</summary>
    public string? Sku { get; private set; }

    // ── Pricing ───────────────────────────────────────────────────────────────
    /// <summary>Default unit price without tax. Stored to 4 decimal places.</summary>
    public decimal UnitPrice { get; private set; }

    /// <summary>Unit of measure label: "Unidad", "Hora", "m²", etc.</summary>
    public string Unit { get; private set; } = default!;

    // ── Tax defaults ──────────────────────────────────────────────────────────
    public TaxType TaxType { get; private set; }

    /// <summary>Default tax rate percentage (0, 4, 10, or 21).</summary>
    public decimal TaxRate { get; private set; }

    /// <summary>Default line discount percentage. 0–100.</summary>
    public decimal DiscountRate { get; private set; }

    // ── State ─────────────────────────────────────────────────────────────────
    public bool IsActive { get; private set; } = true;

    // ── Navigation ────────────────────────────────────────────────────────────
    public Issuer Issuer { get; private set; } = default!;

    private Product() { }

    /// <summary>
    /// Creates a new product for the given tenant.
    /// All monetary values are stored with 4-decimal precision.
    /// </summary>
    public static Product Create(
        Guid     issuerId,
        string   name,
        decimal  unitPrice    = 0m,
        string   unit         = "Unidad",
        TaxType  taxType      = TaxType.IVA,
        decimal  taxRate      = 21m,
        decimal  discountRate = 0m,
        string?  description  = null,
        string?  sku          = null)
    {
        if (issuerId == Guid.Empty)
            throw new DomainException("PRODUCT_ISSUERID_REQUIRED", "IssuerId is required.");

        if (string.IsNullOrWhiteSpace(name))
            throw new DomainException("PRODUCT_NAME_REQUIRED", "Product name is required.");

        if (unitPrice < 0)
            throw new DomainException("PRODUCT_PRICE_NEGATIVE", "Unit price cannot be negative.");

        if (taxRate < 0 || taxRate > 100)
            throw new DomainException("PRODUCT_TAXRATE_RANGE", "Tax rate must be between 0 and 100.");

        if (discountRate < 0 || discountRate > 100)
            throw new DomainException("PRODUCT_DISCOUNT_RANGE", "Discount rate must be between 0 and 100.");

        return new Product
        {
            IssuerId     = issuerId,
            Name         = name.Trim(),
            Description  = NullIfBlank(description),
            Sku          = NullIfBlank(sku)?.ToUpperInvariant(),
            UnitPrice    = decimal.Round(unitPrice, 4),
            Unit         = string.IsNullOrWhiteSpace(unit) ? "Unidad" : unit.Trim(),
            TaxType      = taxType,
            TaxRate      = taxRate,
            DiscountRate = discountRate,
        };
    }

    /// <summary>Updates mutable fields. Does NOT retroactively change existing line items.</summary>
    public void Update(
        string   name,
        decimal  unitPrice,
        string   unit,
        TaxType  taxType,
        decimal  taxRate,
        decimal  discountRate,
        string?  description = null,
        string?  sku         = null)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new DomainException("PRODUCT_NAME_REQUIRED", "Product name is required.");

        if (unitPrice < 0)
            throw new DomainException("PRODUCT_PRICE_NEGATIVE", "Unit price cannot be negative.");

        if (taxRate < 0 || taxRate > 100)
            throw new DomainException("PRODUCT_TAXRATE_RANGE", "Tax rate must be between 0 and 100.");

        if (discountRate < 0 || discountRate > 100)
            throw new DomainException("PRODUCT_DISCOUNT_RANGE", "Discount rate must be between 0 and 100.");

        Name         = name.Trim();
        Description  = NullIfBlank(description);
        Sku          = NullIfBlank(sku)?.ToUpperInvariant();
        UnitPrice    = decimal.Round(unitPrice, 4);
        Unit         = string.IsNullOrWhiteSpace(unit) ? "Unidad" : unit.Trim();
        TaxType      = taxType;
        TaxRate      = taxRate;
        DiscountRate = discountRate;
    }

    public void Deactivate() => IsActive = false;
    public void Activate()   => IsActive = true;

    private static string? NullIfBlank(string? s)
        => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
}
