using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Facturas.Infrastructure.Persistence.Repositories;

public sealed class TenantUserRepository : ITenantUserRepository
{
    private readonly FacturasDbContext _db;

    public TenantUserRepository(FacturasDbContext db) => _db = db;

    // Auth lookups always include Issuer so JWT generation is a single round-trip.
    private IQueryable<TenantUser> WithIssuer()
        => _db.TenantUsers.Include(u => u.Issuer);

    public Task<TenantUser?> GetByIdAsync(Guid id, CancellationToken ct = default)
        => WithIssuer().FirstOrDefaultAsync(u => u.Id == id, ct);

    public Task<TenantUser?> GetByEmailAsync(string email, CancellationToken ct = default)
        => WithIssuer().FirstOrDefaultAsync(
            u => u.Email == email.Trim().ToLowerInvariant(), ct);

    public Task<bool> ExistsByEmailAsync(string email, CancellationToken ct = default)
        => _db.TenantUsers.AnyAsync(
            u => u.Email == email.Trim().ToLowerInvariant(), ct);

    public Task<TenantUser?> GetByRefreshTokenHashAsync(string tokenHash, CancellationToken ct = default)
        => WithIssuer().FirstOrDefaultAsync(
            u => u.RefreshTokenHash == tokenHash
              && u.RefreshTokenExpiresAt > DateTimeOffset.UtcNow,
            ct);

    public Task<TenantUser?> GetByPasswordResetTokenHashAsync(string tokenHash, CancellationToken ct = default)
        => WithIssuer().FirstOrDefaultAsync(
            u => u.PasswordResetTokenHash == tokenHash
              && u.PasswordResetTokenExpiresAt > DateTimeOffset.UtcNow,
            ct);

    public Task<TenantUser?> GetByEmailVerificationTokenHashAsync(string tokenHash, CancellationToken ct = default)
        => WithIssuer().FirstOrDefaultAsync(
            u => u.EmailVerificationTokenHash == tokenHash
              && u.EmailVerificationTokenExpiresAt > DateTimeOffset.UtcNow,
            ct);

    public Task<TenantUser?> GetByInviteTokenHashAsync(string tokenHash, CancellationToken ct = default)
        => WithIssuer().FirstOrDefaultAsync(
            u => u.InviteTokenHash == tokenHash
              && u.InviteTokenExpiresAt > DateTimeOffset.UtcNow,
            ct);

    public async Task<IReadOnlyList<TenantUser>> GetByIssuerAsync(
        Guid issuerId, CancellationToken ct = default)
    {
        return await _db.TenantUsers
            .Where(u => u.IssuerId == issuerId)
            .OrderBy(u => u.Role)
            .ThenBy(u => u.Email)
            .ToListAsync(ct);
    }

    public Task AddAsync(TenantUser user, CancellationToken ct = default)
    {
        _db.TenantUsers.Add(user);
        return Task.CompletedTask;
    }

    // ── Session management ────────────────────────────────────────────────────

    public Task<int> CountActiveSessionsAsync(CancellationToken ct = default)
        => _db.TenantUsers.CountAsync(
            u => !u.IsPlatformAdmin
              && u.RefreshTokenHash != null
              && u.RefreshTokenExpiresAt > DateTimeOffset.UtcNow,
            ct);

    public async Task RevokeSessionAsync(Guid tenantUserId, CancellationToken ct = default)
    {
        var user = await _db.TenantUsers.FirstOrDefaultAsync(
            u => u.Id == tenantUserId && !u.IsPlatformAdmin, ct);
        user?.ClearRefreshToken();
    }

    public async Task RevokeAllSessionsForIssuerAsync(Guid issuerId, CancellationToken ct = default)
    {
        await _db.TenantUsers
            .Where(u => u.IssuerId == issuerId && !u.IsPlatformAdmin && u.RefreshTokenHash != null)
            .ExecuteUpdateAsync(s => s
                .SetProperty(u => u.RefreshTokenHash,      (string?)null)
                .SetProperty(u => u.RefreshTokenExpiresAt, (DateTimeOffset?)null),
            ct);
    }

    public async Task RevokeAllSessionsAsync(CancellationToken ct = default)
    {
        await _db.TenantUsers
            .Where(u => !u.IsPlatformAdmin && u.RefreshTokenHash != null)
            .ExecuteUpdateAsync(s => s
                .SetProperty(u => u.RefreshTokenHash,      (string?)null)
                .SetProperty(u => u.RefreshTokenExpiresAt, (DateTimeOffset?)null),
            ct);
    }

    public async Task<HashSet<Guid>> GetIssuerIdsWithActiveSessionsAsync(
        IEnumerable<Guid> issuerIds, CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        var ids = await _db.TenantUsers
            .Where(u => issuerIds.Contains(u.IssuerId)
                     && !u.IsPlatformAdmin
                     && u.RefreshTokenHash != null
                     && u.RefreshTokenExpiresAt > now)
            .Select(u => u.IssuerId)
            .Distinct()
            .ToListAsync(ct);
        return ids.ToHashSet();
    }
}
