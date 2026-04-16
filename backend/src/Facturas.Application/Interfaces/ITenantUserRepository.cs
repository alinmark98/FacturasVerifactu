using Facturas.Domain.Entities;

namespace Facturas.Application.Interfaces;

/// <summary>
/// Repository for <see cref="TenantUser"/> entities.
///
/// Auth-related lookups (by token hash) always eager-load the Issuer navigation
/// so that JWT generation never needs a separate round-trip to the database.
/// </summary>
public interface ITenantUserRepository
{
    /// <summary>Returns the user by PK, with Issuer eager-loaded.</summary>
    Task<TenantUser?> GetByIdAsync(Guid id, CancellationToken ct = default);

    /// <summary>Returns the user whose login email matches, with Issuer eager-loaded.</summary>
    Task<TenantUser?> GetByEmailAsync(string email, CancellationToken ct = default);

    Task<bool> ExistsByEmailAsync(string email, CancellationToken ct = default);

    /// <summary>Returns the user whose current refresh token hash matches, with Issuer eager-loaded.</summary>
    Task<TenantUser?> GetByRefreshTokenHashAsync(string tokenHash, CancellationToken ct = default);

    /// <summary>Returns the user whose current password-reset token hash matches, with Issuer eager-loaded.</summary>
    Task<TenantUser?> GetByPasswordResetTokenHashAsync(string tokenHash, CancellationToken ct = default);

    /// <summary>Returns the user whose current email-verification token hash matches, with Issuer eager-loaded.</summary>
    Task<TenantUser?> GetByEmailVerificationTokenHashAsync(string tokenHash, CancellationToken ct = default);

    /// <summary>Returns the pending-invitation user whose invite token hash matches, with Issuer eager-loaded.</summary>
    Task<TenantUser?> GetByInviteTokenHashAsync(string tokenHash, CancellationToken ct = default);

    /// <summary>Returns all active users for a given tenant, ordered by role then email.</summary>
    Task<IReadOnlyList<TenantUser>> GetByIssuerAsync(Guid issuerId, CancellationToken ct = default);

    Task AddAsync(TenantUser user, CancellationToken ct = default);

    // ── Session management (admin use) ────────────────────────────────────────

    /// <summary>Count of tenant users with an active (non-expired) refresh token.</summary>
    Task<int> CountActiveSessionsAsync(CancellationToken ct = default);

    /// <summary>Revokes the refresh token for a specific user (by TenantUser.Id).</summary>
    Task RevokeSessionAsync(Guid tenantUserId, CancellationToken ct = default);

    /// <summary>Revokes all refresh tokens for all users belonging to a specific issuer.</summary>
    Task RevokeAllSessionsForIssuerAsync(Guid issuerId, CancellationToken ct = default);

    /// <summary>Revokes all refresh tokens across all tenants (platform admin only).</summary>
    Task RevokeAllSessionsAsync(CancellationToken ct = default);

    /// <summary>
    /// Returns the subset of issuer IDs (from the provided list) that have at least one
    /// tenant user with an active (non-expired) refresh token.
    /// Used by the admin dashboard to show HasActiveSession per issuer.
    /// </summary>
    Task<HashSet<Guid>> GetIssuerIdsWithActiveSessionsAsync(
        IEnumerable<Guid> issuerIds, CancellationToken ct = default);
}
