using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Facturas.Infrastructure.Persistence.Repositories;

public sealed class ProductRepository : IProductRepository
{
    private readonly FacturasDbContext _db;

    public ProductRepository(FacturasDbContext db) => _db = db;

    public Task<Product?> GetByIdAsync(Guid id, CancellationToken ct = default)
        => _db.Products.FirstOrDefaultAsync(p => p.Id == id, ct);

    public async Task<IReadOnlyList<Product>> GetByIssuerAsync(
        Guid issuerId, string? search, CancellationToken ct = default)
    {
        var query = _db.Products
            .Where(p => p.IssuerId == issuerId && p.IsActive)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(p =>
                p.Name.ToLower().Contains(term)
             || (p.Sku != null && p.Sku.ToLower().Contains(term))
             || (p.Description != null && p.Description.ToLower().Contains(term)));
        }

        return await query
            .OrderBy(p => p.Name)
            .ToListAsync(ct);
    }

    public async Task<(IReadOnlyList<Product> Items, int Total)> GetPagedAsync(
        Guid issuerId,
        string? search,
        int page,
        int pageSize,
        CancellationToken ct = default)
    {
        var query = _db.Products
            .Where(p => p.IssuerId == issuerId && p.IsActive)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(p =>
                p.Name.ToLower().Contains(term)
             || (p.Sku != null && p.Sku.ToLower().Contains(term))
             || (p.Description != null && p.Description.ToLower().Contains(term)));
        }

        var ordered = query.OrderBy(p => p.Name);
        var total   = await ordered.CountAsync(ct);
        var items   = await ordered
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        return (items, total);
    }

    public Task AddAsync(Product product, CancellationToken ct = default)
    {
        _db.Products.Add(product);
        return Task.CompletedTask;
    }

    public async Task<bool> DeactivateAsync(Guid id, Guid issuerId, CancellationToken ct = default)
    {
        var product = await _db.Products
            .FirstOrDefaultAsync(p => p.Id == id && p.IssuerId == issuerId && p.IsActive, ct);

        if (product is null) return false;

        product.Deactivate();
        return true;
    }
}
