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

    public Task AddAsync(Issuer issuer, CancellationToken ct = default)
    {
        _db.Issuers.Add(issuer);
        return Task.CompletedTask;
    }
}
