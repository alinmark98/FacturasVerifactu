using Facturas.Domain.Exceptions;

namespace Facturas.Domain.Entities;

/// <summary>
/// Represents a customer/recipient of invoices.
/// Scoped per issuer for multi-tenant isolation.
/// </summary>
public sealed class Customer : BaseEntity
{
    public Guid IssuerId { get; private set; }

    // ── Fiscal identity ───────────────────────────────────────────────────────
    public string TaxId { get; private set; } = default!;
    public string Name { get; private set; } = default!;
    public string? TradeName { get; private set; }

    // ── Address ───────────────────────────────────────────────────────────────
    public string Address { get; private set; } = default!;
    public string PostalCode { get; private set; } = default!;
    public string City { get; private set; } = default!;
    public string ProvinceCode { get; private set; } = default!;
    public string CountryCode { get; private set; } = "ESP";

    // ── Contact ───────────────────────────────────────────────────────────────
    public string? Email { get; private set; }
    public string? Phone { get; private set; }

    // ── State ─────────────────────────────────────────────────────────────────
    public bool IsActive { get; private set; } = true;

    // ── Navigation ────────────────────────────────────────────────────────────
    public Issuer Issuer { get; private set; } = default!;

    private Customer() { }

    public static Customer Create(
        Guid issuerId,
        string taxId,
        string name,
        string address,
        string postalCode,
        string city,
        string provinceCode,
        string? email = null,
        string? tradeName = null,
        string? phone = null,
        string countryCode = "ESP")
    {
        if (issuerId == Guid.Empty)
            throw new DomainException("CUSTOMER_ISSUERID_REQUIRED", "IssuerId is required.");
        if (string.IsNullOrWhiteSpace(taxId))
            throw new DomainException("CUSTOMER_TAXID_REQUIRED", "Customer TaxId is required.");
        if (string.IsNullOrWhiteSpace(name))
            throw new DomainException("CUSTOMER_NAME_REQUIRED", "Customer name is required.");

        return new Customer
        {
            IssuerId = issuerId,
            TaxId = taxId.ToUpperInvariant().Trim(),
            Name = name.Trim(),
            TradeName = tradeName?.Trim(),
            Address = address.Trim(),
            PostalCode = postalCode.Trim(),
            City = city.Trim(),
            ProvinceCode = provinceCode.Trim(),
            CountryCode = countryCode.Trim(),
            Email = email?.Trim().ToLowerInvariant(),
            Phone = phone?.Trim()
        };
    }

    public void Update(
        string name,
        string address,
        string postalCode,
        string city,
        string provinceCode,
        string? email,
        string? tradeName,
        string? phone)
    {
        Name = name.Trim();
        TradeName = tradeName?.Trim();
        Address = address.Trim();
        PostalCode = postalCode.Trim();
        City = city.Trim();
        ProvinceCode = provinceCode.Trim();
        Email = email?.Trim().ToLowerInvariant();
        Phone = phone?.Trim();
    }

    public void Deactivate() => IsActive = false;
    public void Activate() => IsActive = true;

    /// <summary>
    /// GDPR Art. 17 — Right to Erasure (derecho al olvido).
    ///
    /// Anonymizes personal data that is NOT required by Spanish tax law.
    /// Fiscally mandatory fields (TaxId, Name, Address, PostalCode, City) are
    /// retained for the mandatory 6-year retention period (CCom Art. 30).
    /// Non-fiscal fields (Email, Phone, TradeName) are cleared.
    ///
    /// The customer record is deactivated after anonymization.
    /// </summary>
    public void Anonymize()
    {
        // Non-fiscal contact data — can be erased (RGPD Art. 17)
        Email     = null;
        Phone     = null;
        TradeName = null;

        // Deactivate: customer should not receive new invoices after anonymization
        IsActive = false;
    }
}
