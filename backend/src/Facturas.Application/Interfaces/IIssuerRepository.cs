using Facturas.Domain.Entities;
using Facturas.Domain.Enums;

namespace Facturas.Application.Interfaces;

/// <summary>
/// Lightweight issuer summary that excludes logo_base64 to avoid loading large blobs
/// in list queries. Used by admin paged list.
/// </summary>
public record IssuerSummary(
    Guid             Id,
    string           TaxId,
    string           Name,
    string?          TradeName,
    string           Email,
    string?          Phone,
    string           City,
    string?          CertificateThumbprint,
    bool             IsActive,
    bool             IsSuperAdmin,
    DateTimeOffset   CreatedAt,
    SubscriptionPlan Plan,
    ComplianceMode   ComplianceMode,
    DateTimeOffset?  PlanChangedAt);

/// <summary>
/// Repository for <see cref="Issuer"/> (tenant / fiscal entity) data.
///
/// After the multi-user refactor, all authentication-related lookups
/// (refresh tokens, reset tokens, email verification) live in
/// <see cref="ITenantUserRepository"/>. This interface covers only fiscal identity
/// and admin management operations.
/// </summary>
public interface IIssuerRepository
{
    Task<Issuer?> GetByIdAsync(Guid id, CancellationToken ct = default);

    /// <summary>Loads the issuer together with its logo (table-split entity). Use only when the logo is needed.</summary>
    Task<Issuer?> GetByIdWithLogoAsync(Guid id, CancellationToken ct = default);
    Task<Issuer?> GetByTaxIdAsync(string taxId, CancellationToken ct = default);

    /// <summary>Lookup by company contact email (fiscal identity, not login email).</summary>
    Task<Issuer?> GetByEmailAsync(string email, CancellationToken ct = default);

    Task<bool> ExistsByTaxIdAsync(string taxId, CancellationToken ct = default);

    /// <summary>
    /// Checks uniqueness of the company contact email.
    /// For login-email uniqueness use <see cref="ITenantUserRepository.ExistsByEmailAsync"/>.
    /// </summary>
    Task<bool> ExistsByEmailAsync(string email, CancellationToken ct = default);

    Task AddAsync(Issuer issuer, CancellationToken ct = default);

    // ── Admin-only (SuperAdmin role required at controller level) ─────────────

    /// <summary>
    /// Returns a projected list WITHOUT logo_base64 to avoid loading large binary columns
    /// in list queries. Use GetByIdAsync when the logo is needed.
    /// </summary>
    Task<(IReadOnlyList<IssuerSummary> Items, int Total)> GetAllPagedAsync(
        int page, int pageSize, string? search, CancellationToken ct = default);
}
