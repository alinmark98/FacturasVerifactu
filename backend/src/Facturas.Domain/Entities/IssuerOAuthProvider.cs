namespace Facturas.Domain.Entities;

/// <summary>
/// Links an external OAuth identity (Google, etc.) to a <see cref="TenantUser"/> account.
///
/// After the multi-user refactor this entity points to TenantUser (not Issuer directly),
/// because OAuth credentials belong to an individual person, not to the company.
/// The tenant (Issuer) is accessible via <c>TenantUser.Issuer</c>.
///
/// The <see cref="ProviderUserId"/> is the stable subject claim from the IdP
/// (Google "sub" — guaranteed never to change, even if the user changes their Google email).
/// </summary>
public sealed class IssuerOAuthProvider : BaseEntity
{
    /// <summary>The individual user this OAuth link belongs to.</summary>
    public Guid TenantUserId { get; private set; }

    /// <summary>Provider name, e.g. "Google".</summary>
    public string Provider { get; private set; } = default!;

    /// <summary>
    /// Stable subject identifier from the IdP (Google "sub" = 21-digit numeric string).
    /// Never changes, even if the user changes their email.
    /// Always look up by (Provider, ProviderUserId) — never by email.
    /// </summary>
    public string ProviderUserId { get; private set; } = default!;

    /// <summary>
    /// Email address as reported by the provider at linking time.
    /// Informational only — do NOT use as a lookup key.
    /// </summary>
    public string ProviderEmail { get; private set; } = default!;

    // Navigation
    public TenantUser TenantUser { get; private set; } = default!;

    private IssuerOAuthProvider() { }

    public static IssuerOAuthProvider Create(
        Guid   tenantUserId,
        string provider,
        string providerUserId,
        string providerEmail)
        => new()
        {
            TenantUserId   = tenantUserId,
            Provider       = provider,
            ProviderUserId = providerUserId,
            ProviderEmail  = providerEmail,
        };
}
