namespace Facturas.Application.DTOs;

// ── Account ───────────────────────────────────────────────────────────────────

public record GdprUserDto(
    Guid   Id,
    string Email,
    string Role,
    bool   EmailConfirmed,
    bool   IsActive,
    DateTimeOffset CreatedAt);

public record GdprIssuerDto(
    Guid    Id,
    string  TaxId,
    string  Name,
    string? TradeName,
    string  Address,
    string  PostalCode,
    string  City,
    string  ProvinceCode,
    string  CountryCode,
    string  Email,
    string? Phone,
    string? Iban,
    bool    VeriFactuMandatory,
    DateTimeOffset CreatedAt);

// ── Customers ─────────────────────────────────────────────────────────────────

public record GdprCustomerDto(
    Guid    Id,
    string  TaxId,
    string  Name,
    string? TradeName,
    string? Address,
    string? PostalCode,
    string? City,
    string? CountryCode,
    string? Email,
    string? Phone,
    bool    IsActive,
    DateTimeOffset CreatedAt);

// ── Products ──────────────────────────────────────────────────────────────────

public record GdprProductDto(
    Guid     Id,
    string   Name,
    string?  Description,
    string?  Sku,
    decimal  UnitPrice,
    string?  Unit,
    string   TaxType,
    decimal  TaxRate,
    decimal  DiscountRate,
    bool     IsActive,
    DateTimeOffset CreatedAt);

// ── Invoices ──────────────────────────────────────────────────────────────────

public record GdprInvoiceLineDto(
    int     LineNumber,
    string  Description,
    decimal Quantity,
    decimal UnitPriceWithoutTax,
    decimal TaxRate,
    decimal TotalAmount);

public record GdprInvoiceDto(
    Guid     Id,
    string   InvoiceNumber,
    string   SeriesCode,
    string   InvoiceType,
    string   Status,
    string   IssueDate,
    decimal  TotalTaxableBase,
    decimal  TotalTaxAmount,
    decimal  TotalAmount,
    string?  Notes,
    IReadOnlyList<GdprInvoiceLineDto> Lines);

// ── Quotes ────────────────────────────────────────────────────────────────────

public record GdprQuoteLineDto(
    int     LineNumber,
    string  Description,
    decimal Quantity,
    decimal UnitPriceWithoutTax,
    decimal TaxRate,
    decimal TotalAmount);

public record GdprQuoteDto(
    Guid     Id,
    string   QuoteNumber,
    string   SeriesCode,
    string   Status,
    string   IssueDate,
    string?  ExpiryDate,
    decimal  TotalTaxableBase,
    decimal  TotalTaxAmount,
    decimal  TotalAmount,
    string?  Notes,
    IReadOnlyList<GdprQuoteLineDto> Lines);

// ── VeriFactu ledger ──────────────────────────────────────────────────────────

public record GdprInvoiceRecordDto(
    Guid   Id,
    Guid   InvoiceId,
    string RecordType,
    long   SequenceNumber,
    string ContentHash,
    string SubmissionState,
    DateTimeOffset CreatedAt);

// ── Root export ───────────────────────────────────────────────────────────────

public record GdprExportDto(
    DateTimeOffset              ExportedAt,
    string                      ExportVersion,
    GdprIssuerDto               Issuer,
    IReadOnlyList<GdprUserDto>  Users,
    IReadOnlyList<GdprCustomerDto>      Customers,
    IReadOnlyList<GdprProductDto>       Products,
    IReadOnlyList<GdprInvoiceDto>       Invoices,
    IReadOnlyList<GdprQuoteDto>         Quotes,
    IReadOnlyList<GdprInvoiceRecordDto> VeriFactuLedger);
