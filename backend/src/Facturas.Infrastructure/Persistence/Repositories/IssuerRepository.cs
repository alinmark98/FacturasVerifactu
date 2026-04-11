using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Facturas.Infrastructure.Persistence.Repositories;

public sealed class IssuerRepository : IIssuerRepository
{
    private readonly FacturasDbContext _db;

    public IssuerRepository(FacturasDbContext db) => _db = db;

    public Task<Issuer?> GetByIdAsync(Guid id, CancellationToken ct = default)
        => _db.Issuers.FirstOrDefaultAsync(i => i.Id == id, ct);

    public Task<Issuer?> GetByTaxIdAsync(string taxId, CancellationToken ct = default)
        => _db.Issuers.FirstOrDefaultAsync(i => i.TaxId == taxId.ToUpperInvariant(), ct);

    public Task<Issuer?> GetByEmailAsync(string email, CancellationToken ct = default)
        => _db.Issuers.FirstOrDefaultAsync(i => i.Email == email.ToLowerInvariant().Trim(), ct);

    public Task<bool> ExistsByTaxIdAsync(string taxId, CancellationToken ct = default)
        => _db.Issuers.AnyAsync(i => i.TaxId == taxId.ToUpperInvariant(), ct);

    public Task<bool> ExistsByEmailAsync(string email, CancellationToken ct = default)
        => _db.Issuers.AnyAsync(i => i.Email == email.ToLowerInvariant().Trim(), ct);

    public Task<Issuer?> GetByRefreshTokenHashAsync(string tokenHash, CancellationToken ct = default)
        => _db.Issuers.FirstOrDefaultAsync(
            i => i.RefreshTokenHash == tokenHash && i.RefreshTokenExpiresAt > DateTimeOffset.UtcNow,
            ct);

    public Task<Issuer?> GetByPasswordResetTokenHashAsync(string tokenHash, CancellationToken ct = default)
        => _db.Issuers.FirstOrDefaultAsync(
            i => i.PasswordResetTokenHash == tokenHash
              && i.PasswordResetTokenExpiresAt > DateTimeOffset.UtcNow,
            ct);

    public Task AddAsync(Issuer issuer, CancellationToken ct = default)
    {
        _db.Issuers.Add(issuer);
        return Task.CompletedTask;
    }

    // ── Admin-only ────────────────────────────────────────────────────────────

    public async Task<(IReadOnlyList<Issuer> Items, int Total)> GetAllPagedAsync(
        int page, int pageSize, string? search, CancellationToken ct = default)
    {
        var query = _db.Issuers
            .Where(i => !i.IsSuperAdmin)   // never expose the SuperAdmin account itself
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(i =>
                i.Name.ToLower().Contains(term)  ||
                i.TaxId.ToLower().Contains(term) ||
                i.Email.ToLower().Contains(term));
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(i => i.CreatedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        return (items, total);
    }

    public Task<int> CountActiveSessionsAsync(CancellationToken ct = default)
        => _db.Issuers.CountAsync(
            i => !i.IsSuperAdmin && i.RefreshTokenHash != null && i.RefreshTokenExpiresAt > DateTimeOffset.UtcNow,
            ct);

    public async Task RevokeSessionAsync(Guid issuerId, CancellationToken ct = default)
    {
        var issuer = await _db.Issuers.FirstOrDefaultAsync(
            i => i.Id == issuerId && !i.IsSuperAdmin, ct);
        issuer?.ClearRefreshToken();
    }

    public async Task RevokeAllSessionsAsync(CancellationToken ct = default)
    {
        // Bulk update via EF Core ExecuteUpdateAsync — skips change tracker for performance.
        await _db.Issuers
            .Where(i => !i.IsSuperAdmin && i.RefreshTokenHash != null)
            .ExecuteUpdateAsync(s => s
                .SetProperty(i => i.RefreshTokenHash,      (string?)null)
                .SetProperty(i => i.RefreshTokenExpiresAt, (DateTimeOffset?)null),
            ct);
    }
}
