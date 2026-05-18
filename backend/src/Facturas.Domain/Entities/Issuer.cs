using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;

namespace Facturas.Domain.Entities;

/// <summary>
/// Represents the fiscal entity (empresa / autónomo) that issues invoices.
///
/// Responsibility after the multi-user refactor:
///   This aggregate owns FISCAL identity and VeriFactu configuration only.
///   Authentication data (passwords, tokens, sessions) lives in <see cref="TenantUser"/>.
///
///   One Issuer = one tenant.
///   One Issuer may have many TenantUsers (Owner, Manager, Accountant, Viewer).
/// </summary>
public sealed class Issuer : BaseEntity
{
    // ── Fiscal identity ───────────────────────────────────────────────────────
    public string TaxId { get; private set; } = default!;       // NIF / CIF
    public string Name { get; private set; } = default!;         // Razón social
    public string? TradeName { get; private set; }               // Nombre comercial

    // ── Address ───────────────────────────────────────────────────────────────
    public string Address { get; private set; } = default!;
    public string PostalCode { get; private set; } = default!;
    public string City { get; private set; } = default!;
    public string ProvinceCode { get; private set; } = default!; // ISO 3166-2:ES
    public string CountryCode { get; private set; } = "ESP";     // ISO 3166-1 alpha-3

    // ── Contact ───────────────────────────────────────────────────────────────
    /// <summary>
    /// Company contact email used on invoices and fiscal documents.
    /// This is NOT the login email — login is handled via TenantUser.Email.
    /// At registration time both are set to the same value, but they can diverge.
    /// </summary>
    public string Email { get; private set; } = default!;
    public string? Phone { get; private set; }
    public string? Iban { get; private set; }

    // ── VeriFactu / AEAT certificate ─────────────────────────────────────────
    /// <summary>SHA-1 thumbprint of the FNMT certificate — used as cache key and status display.</summary>
    public string? CertificateThumbprint { get; private set; }

    /// <summary>AES-256-GCM encrypted PFX bytes. Non-null when a certificate is uploaded.</summary>
    public byte[]? EncryptedCertBlob { get; private set; }

    /// <summary>12-byte GCM nonce paired with <see cref="EncryptedCertBlob"/>.</summary>
    public byte[]? CertIv { get; private set; }

    // ── Logo (table-split entity — only loaded with explicit Include) ─────────
    private IssuerLogo? _logo;
    public IssuerLogo? Logo => _logo;

    // ── Subscription & compliance ─────────────────────────────────────────────

    /// <summary>
    /// Billing tier. Controls which workspace features are accessible.
    /// Default: Growth (all existing tenants before plan system was introduced).
    /// </summary>
    public SubscriptionPlan Plan { get; private set; } = SubscriptionPlan.Growth;

    /// <summary>
    /// Timestamp of the last plan change. Null for tenants created before plan tracking was introduced.
    /// Used for billing history, churn analysis, and future trial-period enforcement.
    /// </summary>
    public DateTimeOffset? PlanChangedAt { get; private set; }

    /// <summary>
    /// Whether and how fiscal compliance (VeriFactu / hash chain) applies at issuance.
    ///
    /// BACKWARDS-COMPAT NOTE:
    ///   Pre-existing field VeriFactuMandatory is now a derived property of this enum.
    ///   Setting ComplianceMode automatically keeps VeriFactuMandatory in sync.
    ///   All callers that read VeriFactuMandatory continue to work unchanged.
    /// </summary>
    public ComplianceMode ComplianceMode { get; private set; } = ComplianceMode.VeriFactu;

    /// <summary>
    /// Derived from ComplianceMode for backwards compatibility.
    /// True when this issuer submits VeriFactu records to AEAT.
    /// </summary>
    public bool VeriFactuMandatory => ComplianceMode == ComplianceMode.VeriFactu;

    // ── State ─────────────────────────────────────────────────────────────────
    public bool IsActive { get; private set; } = true;

    /// <summary>
    /// Platform-level marker. True only for the seeded SuperAdmin Issuer.
    /// Authentication is still via TenantUser.IsPlatformAdmin — this flag is kept
    /// for filtering (exclude SuperAdmin from tenant listings) and seeding idempotency.
    /// SECURITY: Not settable via any public API endpoint.
    /// </summary>
    public bool IsSuperAdmin { get; private set; } = false;

    // ── Navigation ────────────────────────────────────────────────────────────
    public IReadOnlyCollection<Invoice> Invoices => _invoices.AsReadOnly();
    private readonly List<Invoice> _invoices = [];

    public IReadOnlyCollection<Customer> Customers => _customers.AsReadOnly();
    private readonly List<Customer> _customers = [];

    /// <summary>All users who have access to this tenant.</summary>
    public IReadOnlyCollection<TenantUser> TenantUsers => _tenantUsers.AsReadOnly();
    private readonly List<TenantUser> _tenantUsers = [];

    private Issuer() { }

    // ── Factory ───────────────────────────────────────────────────────────────

    public static Issuer Create(
        string taxId,
        string name,
        string address,
        string postalCode,
        string city,
        string provinceCode,
        string email,
        string? tradeName  = null,
        string? phone      = null,
        string countryCode = "ESP")
    {
        if (string.IsNullOrWhiteSpace(taxId))
            throw new DomainException("ISSUER_TAXID_REQUIRED", "TaxId is required.");
        if (string.IsNullOrWhiteSpace(name))
            throw new DomainException("ISSUER_NAME_REQUIRED", "Issuer name is required.");

        return new Issuer
        {
            TaxId        = taxId.ToUpperInvariant().Trim(),
            Name         = name.Trim(),
            TradeName    = tradeName?.Trim(),
            Address      = address.Trim(),
            PostalCode   = postalCode.Trim(),
            City         = city.Trim(),
            ProvinceCode = provinceCode.Trim(),
            CountryCode  = countryCode.Trim(),
            Email        = email.Trim().ToLowerInvariant(),
            Phone        = phone?.Trim(),
        };
    }

    // ── Mutation ──────────────────────────────────────────────────────────────

    public void Update(
        string  name,
        string  address,
        string  postalCode,
        string  city,
        string  provinceCode,
        string  email,
        string? tradeName = null,
        string? phone     = null)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new DomainException("ISSUER_NAME_REQUIRED", "Issuer name is required.");

        Name         = name.Trim();
        TradeName    = tradeName?.Trim();
        Address      = address.Trim();
        PostalCode   = postalCode.Trim();
        City         = city.Trim();
        ProvinceCode = provinceCode.Trim();
        Email        = email.Trim().ToLowerInvariant();
        Phone        = phone?.Trim();
    }

    // ── Certificate ───────────────────────────────────────────────────────────

    /// <summary>Records a certificate sourced from the OS certificate store.</summary>
    public void UpdateCertificateFromStore(string thumbprint)
    {
        if (string.IsNullOrWhiteSpace(thumbprint))
            throw new DomainException("CERT_THUMBPRINT_REQUIRED", "Certificate thumbprint is required.");
        CertificateThumbprint = thumbprint.Trim();
        EncryptedCertBlob     = null;
        CertIv                = null;
    }

    /// <summary>Records a certificate uploaded as an AES-256-GCM encrypted PFX.</summary>
    public void UpdateCertificateFromUpload(string thumbprint, byte[] encryptedBlob, byte[] iv)
    {
        if (string.IsNullOrWhiteSpace(thumbprint))
            throw new DomainException("CERT_THUMBPRINT_REQUIRED", "Certificate thumbprint is required.");
        if (encryptedBlob.Length == 0)
            throw new DomainException("CERT_BLOB_REQUIRED", "Encrypted certificate blob is required.");
        if (iv.Length == 0)
            throw new DomainException("CERT_IV_REQUIRED", "Certificate IV is required.");

        CertificateThumbprint = thumbprint.Trim();
        EncryptedCertBlob     = encryptedBlob;
        CertIv                = iv;
    }

    // ── Configuration ─────────────────────────────────────────────────────────

    /// <summary>
    /// Sets the compliance mode for this issuer.
    /// Updates how issuance works: None (simple), LocalChain (internal audit), VeriFactu (full AEAT).
    /// </summary>
    public void SetComplianceMode(ComplianceMode mode) => ComplianceMode = mode;

    /// <summary>
    /// Backwards-compatible shim. Use SetComplianceMode for new code.
    /// mandatory=true  → ComplianceMode.VeriFactu
    /// mandatory=false → ComplianceMode.LocalChain (keeps hash chain, skips AEAT submission)
    /// </summary>
    public void SetVeriFactuMode(bool mandatory)
        => ComplianceMode = mandatory ? ComplianceMode.VeriFactu : ComplianceMode.LocalChain;

    /// <summary>Upgrades or downgrades the subscription plan for this tenant.</summary>
    public void SetPlan(SubscriptionPlan plan)
    {
        Plan          = plan;
        PlanChangedAt = DateTimeOffset.UtcNow;
    }

    public void SetLogo(string? logoBase64)
    {
        _logo ??= new IssuerLogo { IssuerId = Id };
        _logo.SetData(logoBase64);
    }

    public void SetIban(string? iban)
        => Iban = string.IsNullOrWhiteSpace(iban)
            ? null
            : iban.Trim().Replace(" ", "").ToUpperInvariant();

    public void Deactivate() => IsActive = false;
    public void Activate()   => IsActive = true;
}
