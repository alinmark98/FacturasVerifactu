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

    public Task<Issuer?> GetByIdWithLogoAsync(Guid id, CancellationToken ct = default)
        => _db.Issuers.Include(i => i.Logo).FirstOrDefaultAsync(i => i.Id == id, ct);

    public Task<Issuer?> GetByTaxIdAsync(string taxId, CancellationToken ct = default)
        => _db.Issuers.FirstOrDefaultAsync(
            i => i.TaxId == taxId.ToUpperInvariant(), ct);

    public Task<Issuer?> GetByEmailAsync(string email, CancellationToken ct = default)
        => _db.Issuers.FirstOrDefaultAsync(
            i => i.Email == email.ToLowerInvariant().Trim(), ct);

    public Task<bool> ExistsByTaxIdAsync(string taxId, CancellationToken ct = default)
        => _db.Issuers.AnyAsync(i => i.TaxId == taxId.ToUpperInvariant(), ct);

    public Task<bool> ExistsByEmailAsync(string email, CancellationToken ct = default)
        => _db.Issuers.AnyAsync(
            i => i.Email == email.ToLowerInvariant().Trim(), ct);

    public Task AddAsync(Issuer issuer, CancellationToken ct = default)
    {
        _db.Issuers.Add(issuer);
        return Task.CompletedTask;
    }

    // ── Admin-only ────────────────────────────────────────────────────────────

    // PERF: Projects to IssuerSummary (excludes logo_base64) so list queries
    // don't load potentially hundreds of KB per row.
    public async Task<(IReadOnlyList<IssuerSummary> Items, int Total)> GetAllPagedAsync(
        int page, int pageSize, string? search, CancellationToken ct = default)
    {
        var query = _db.Issuers
            .Where(i => !i.IsSuperAdmin)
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
            .Select(i => new IssuerSummary(
                i.Id, i.TaxId, i.Name, i.TradeName, i.Email, i.Phone,
                i.City, i.CertificateThumbprint, i.IsActive, i.IsSuperAdmin, i.CreatedAt,
                i.Plan, i.ComplianceMode, i.PlanChangedAt))
            .ToListAsync(ct);

        return (items, total);
    }
}
