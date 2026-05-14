using Facturas.Domain.Enums;

namespace Facturas.Application.DTOs;

// ── Guest invoice: stateless document generation (no auth, no DB) ─────────────
// Used for the Free tier "quick invoice" flow.
// The caller provides ALL data manually — no client/product lookup possible.

public record GuestIssuerInfo(
    string  TaxId,
    string  Name,
    string  Address,
    string  PostalCode,
    string  City,
    string  ProvinceCode,
    string? TradeName      = null,
    string? Iban           = null,
    string? Email          = null,
    string? Phone          = null
);

public record GuestCustomerInfo(
    string  Name,
    string? TaxId          = null,
    string? Address        = null,
    string? PostalCode     = null,
    string? City           = null
);

public record GuestInvoiceLineInfo(
    string  Description,
    decimal Quantity,
    decimal UnitPriceWithoutTax,
    TaxType TaxType           = TaxType.IVA,
    decimal TaxRate           = 21m,
    decimal DiscountRate      = 0m,
    decimal WithholdingRate   = 0m
);

public record GuestInvoiceRequest(
    string                          InvoiceNumber,
    string                          SeriesCode,
    DateTimeOffset                  IssueDate,
    InvoiceType                     InvoiceType,
    GuestIssuerInfo                 Issuer,
    GuestCustomerInfo               Customer,
    IReadOnlyList<GuestInvoiceLineInfo> Lines,
    string                          CurrencyCode  = "EUR",
    string?                         Notes         = null,
    string?                         LogoBase64    = null
);

public record GuestDocumentResult(
    string PdfBase64,
    string Xml,
    string FileName
);

// Computed line — shared between PDF and XML generation (calculated from GuestInvoiceLineInfo)
public sealed record GuestComputedLine(
    string  Description,
    int     LineNumber,
    decimal Quantity,
    decimal UnitPriceWithoutTax,
    TaxType TaxType,
    decimal TaxRate,
    decimal DiscountRate,
    decimal DiscountAmount,
    decimal GrossAmount,
    decimal TaxableBase,
    decimal TaxAmount,
    decimal WithholdingRate,
    decimal WithholdingAmount,
    decimal TotalAmount)
{
    public static GuestComputedLine From(GuestInvoiceLineInfo l, int index)
    {
        var gross       = Math.Round(l.Quantity * l.UnitPriceWithoutTax, 2, MidpointRounding.AwayFromZero);
        var discount    = Math.Round(gross * l.DiscountRate / 100m, 2, MidpointRounding.AwayFromZero);
        var taxable     = gross - discount;
        var tax         = Math.Round(taxable * l.TaxRate / 100m, 2, MidpointRounding.AwayFromZero);
        var withholding = Math.Round(taxable * l.WithholdingRate / 100m, 2, MidpointRounding.AwayFromZero);
        var total       = taxable + tax - withholding;
        return new(l.Description, index + 1, l.Quantity, l.UnitPriceWithoutTax,
            l.TaxType, l.TaxRate, l.DiscountRate, discount, gross,
            taxable, tax, l.WithholdingRate, withholding, total);
    }
}
