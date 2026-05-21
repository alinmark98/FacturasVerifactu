using Facturas.Domain.Entities;

namespace Facturas.Application.Interfaces;

public interface IProductRepository
{
    Task<Product?> GetByIdAsync(Guid id, CancellationToken ct = default);

    /// <summary>
    /// Returns active products for an issuer, optionally filtered by full-text search
    /// across name, SKU and description.
    /// </summary>
    Task<IReadOnlyList<Product>> GetByIssuerAsync(
        Guid issuerId, string? search, CancellationToken ct = default);

    Task<(IReadOnlyList<Product> Items, int Total)> GetPagedAsync(
        Guid issuerId,
        string? search,
        int page,
        int pageSize,
        CancellationToken ct = default);

    Task AddAsync(Product product, CancellationToken ct = default);

    /// <summary>
    /// Soft-deletes (deactivates) a product that belongs to the given issuer.
    /// Returns false if not found or not owned by the issuer.
    /// </summary>
    Task<bool> DeactivateAsync(Guid id, Guid issuerId, CancellationToken ct = default);
}
