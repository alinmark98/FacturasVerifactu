using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Facturas.Infrastructure.Persistence.Repositories;

public sealed class OAuthProviderRepository : IOAuthProviderRepository
{
    private readonly FacturasDbContext _db;

    public OAuthProviderRepository(FacturasDbContext db) => _db = db;

    /// <inheritdoc />
    public Task<IssuerOAuthProvider?> GetByProviderAsync(
        string provider,
        string providerUserId,
        CancellationToken ct = default)
        => _db.IssuerOAuthProviders
              // Eager-load TenantUser + Issuer so the caller can generate a JWT without
              // additional queries.
              .Include(x => x.TenantUser)
                  .ThenInclude(u => u.Issuer)
              .FirstOrDefaultAsync(
                  x => x.Provider == provider && x.ProviderUserId == providerUserId,
                  ct);

    /// <inheritdoc />
    public Task AddAsync(IssuerOAuthProvider link, CancellationToken ct = default)
    {
        _db.IssuerOAuthProviders.Add(link);
        return Task.CompletedTask;
    }
}
