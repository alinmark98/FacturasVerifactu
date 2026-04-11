using Facturas.Domain.Exceptions;

namespace Facturas.Domain.Entities;

/// <summary>
/// Represents the fiscal entity (empresa/autónomo) that issues invoices.
/// In a multi-tenant SaaS this maps 1-to-1 with a tenant.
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
    public string Email { get; private set; } = default!;
    public string? Phone { get; private set; }
    public string? Iban { get; private set; }

    // ── Credentials ───────────────────────────────────────────────────────────
    /// <summary>PBKDF2-SHA256 password hash (null for demo/legacy accounts).</summary>
    public string? PasswordHash { get; private set; }

    // ── Refresh token ─────────────────────────────────────────────────────────
    /// <summary>SHA-256 hex hash of the refresh token. Never store the raw token.</summary>
    public string? RefreshTokenHash { get; private set; }

    /// <summary>UTC expiry of the current refresh token. Null when no token is active.</summary>
    public DateTimeOffset? RefreshTokenExpiresAt { get; private set; }

    // ── VeriFactu / AEAT certificate ─────────────────────────────────────────
    /// <summary>SHA-1 thumbprint of the FNMT certificate — used as cache key and for status display.</summary>
    public string? CertificateThumbprint { get; private set; }

    /// <summary>AES-256-GCM encrypted PFX bytes. Never null when a certificate is configured via upload.</summary>
    public byte[]? EncryptedCertBlob { get; private set; }

    /// <summary>12-byte GCM nonce paired with <see cref="EncryptedCertBlob"/>.</summary>
    public byte[]? CertIv { get; private set; }

    // ── Logo ──────────────────────────────────────────────────────────────────
    /// <summary>Base64-encoded company logo (PNG/JPEG). Used in quotes PDF export.</summary>
    public string? LogoBase64 { get; private set; }

    // ── Password reset ────────────────────────────────────────────────────────
    /// <summary>SHA-256 hex hash of the one-time password-reset token. Never store the raw token.</summary>
    public string? PasswordResetTokenHash { get; private set; }

    /// <summary>UTC expiry of the current password-reset token. Null when no token is active.</summary>
    public DateTimeOffset? PasswordResetTokenExpiresAt { get; private set; }

    // ── State ─────────────────────────────────────────────────────────────────
    public bool IsActive { get; private set; } = true;

    /// <summary>
    /// Platform-level super-admin flag. Only set via direct DB seed — never via the
    /// public registration flow. SuperAdmins receive a "SuperAdmin" JWT role claim
    /// and have cross-tenant read access + account management capabilities.
    /// SECURITY: This flag is intentionally not settable via any API endpoint.
    /// </summary>
    public bool IsSuperAdmin { get; private set; } = false;

    // ── Navigation ────────────────────────────────────────────────────────────
    public IReadOnlyCollection<Invoice> Invoices => _invoices.AsReadOnly();
    private readonly List<Invoice> _invoices = [];

    public IReadOnlyCollection<Customer> Customers => _customers.AsReadOnly();
    private readonly List<Customer> _customers = [];

    private Issuer() { }

    public static Issuer Create(
        string taxId,
        string name,
        string address,
        string postalCode,
        string city,
        string provinceCode,
        string email,
        string? tradeName = null,
        string? phone = null,
        string countryCode = "ESP")
    {
        if (string.IsNullOrWhiteSpace(taxId))
            throw new DomainException("ISSUER_TAXID_REQUIRED", "TaxId is required.");
        if (string.IsNullOrWhiteSpace(name))
            throw new DomainException("ISSUER_NAME_REQUIRED", "Issuer name is required.");

        return new Issuer
        {
            TaxId = taxId.ToUpperInvariant().Trim(),
            Name = name.Trim(),
            TradeName = tradeName?.Trim(),
            Address = address.Trim(),
            PostalCode = postalCode.Trim(),
            City = city.Trim(),
            ProvinceCode = provinceCode.Trim(),
            CountryCode = countryCode.Trim(),
            Email = email.Trim().ToLowerInvariant(),
            Phone = phone?.Trim()
        };
    }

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

    /// <summary>
    /// Records a certificate sourced from the Windows/OS certificate store.
    /// The certificate bytes are NOT stored — it must be present in the store at runtime.
    /// </summary>
    public void UpdateCertificateFromStore(string thumbprint)
    {
        if (string.IsNullOrWhiteSpace(thumbprint))
            throw new DomainException("CERT_THUMBPRINT_REQUIRED", "Certificate thumbprint is required.");

        CertificateThumbprint = thumbprint.Trim();
        EncryptedCertBlob     = null;
        CertIv                = null;
    }

    /// <summary>
    /// Records a certificate uploaded as a PFX file.
    /// The encrypted bytes are stored in the database; no OS-level install is required.
    /// </summary>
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

    public void SetRefreshToken(string tokenHash, DateTimeOffset expiresAt)
    {
        if (string.IsNullOrWhiteSpace(tokenHash))
            throw new DomainException("REFRESH_TOKEN_REQUIRED", "Token hash is required.");
        RefreshTokenHash      = tokenHash;
        RefreshTokenExpiresAt = expiresAt;
    }

    public void ClearRefreshToken()
    {
        RefreshTokenHash      = null;
        RefreshTokenExpiresAt = null;
    }

    public bool IsRefreshTokenValid(string tokenHash)
        => RefreshTokenHash is not null
        && RefreshTokenExpiresAt > DateTimeOffset.UtcNow
        && RefreshTokenHash == tokenHash;

    public void SetPasswordHash(string passwordHash)
    {
        if (string.IsNullOrWhiteSpace(passwordHash))
            throw new DomainException("PASSWORD_HASH_REQUIRED", "Password hash is required.");
        PasswordHash = passwordHash;
    }

    // ── Password reset token ──────────────────────────────────────────────────

    /// <summary>
    /// Stores a hashed one-time reset token valid for a limited window.
    /// SECURITY: Always pass the SHA-256 hash — never the raw token.
    /// </summary>
    public void SetPasswordResetToken(string tokenHash, DateTimeOffset expiresAt)
    {
        if (string.IsNullOrWhiteSpace(tokenHash))
            throw new DomainException("RESET_TOKEN_REQUIRED", "Token hash is required.");
        PasswordResetTokenHash      = tokenHash;
        PasswordResetTokenExpiresAt = expiresAt;
    }

    /// <summary>Invalidates any active password-reset token.</summary>
    public void ClearPasswordResetToken()
    {
        PasswordResetTokenHash      = null;
        PasswordResetTokenExpiresAt = null;
    }

    /// <summary>
    /// Returns true only when the stored hash matches AND the token has not expired.
    /// Uses direct string comparison — the hash is already a fixed-length hex string,
    /// so timing-safe equality is not strictly required, but consider it equivalent.
    /// </summary>
    public bool IsPasswordResetTokenValid(string tokenHash)
        => PasswordResetTokenHash is not null
        && PasswordResetTokenExpiresAt > DateTimeOffset.UtcNow
        && PasswordResetTokenHash == tokenHash;

    public void Deactivate() => IsActive = false;
    public void Activate() => IsActive = true;

    public void SetLogo(string? logoBase64) => LogoBase64 = logoBase64;

    public void SetIban(string? iban)
    {
        Iban = string.IsNullOrWhiteSpace(iban) ? null : iban.Trim().Replace(" ", "").ToUpperInvariant();
    }
}
