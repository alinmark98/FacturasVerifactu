using Facturas.Domain.Entities;

namespace Facturas.Application.Interfaces;

/// <summary>
/// Repository for <see cref="IssuerOAuthProvider"/> links.
///
/// Always look up by (Provider, ProviderUserId) — never by email alone,
/// because the provider email can change independently of the local account email.
///
/// Lookups eager-load TenantUser and its Issuer so that the caller never needs
/// additional queries to generate a JWT.
/// </summary>
public interface IOAuthProviderRepository
{
    /// <summary>
    /// Returns the OAuth link with <see cref="IssuerOAuthProvider.TenantUser"/> (and
    /// TenantUser.Issuer) eager-loaded, or null if the combination is not found.
    /// </summary>
    Task<IssuerOAuthProvider?> GetByProviderAsync(
        string provider,
        string providerUserId,
        CancellationToken ct = default);

    Task AddAsync(IssuerOAuthProvider link, CancellationToken ct = default);
}
