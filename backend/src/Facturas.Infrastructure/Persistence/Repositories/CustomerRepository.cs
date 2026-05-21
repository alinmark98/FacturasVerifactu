using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Facturas.Infrastructure.Persistence.Repositories;

public sealed class CustomerRepository : ICustomerRepository
{
    private readonly FacturasDbContext _db;

    public CustomerRepository(FacturasDbContext db) => _db = db;

    public Task<Customer?> GetByIdAsync(Guid id, CancellationToken ct = default)
        => _db.Customers.FirstOrDefaultAsync(c => c.Id == id, ct);

    public async Task<IReadOnlyList<Customer>> GetByIssuerAsync(
        Guid issuerId,
        string? search    = null,
        CancellationToken ct = default)
    {
        var query = _db.Customers
            .Where(c => c.IssuerId == issuerId && c.IsActive);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(c =>
                c.Name.ToLower().Contains(term)  ||
                c.TaxId.ToLower().Contains(term) ||
                (c.TradeName != null && c.TradeName.ToLower().Contains(term)));
        }

        return await query
            .OrderBy(c => c.Name)
            .ToListAsync(ct);
    }

    public async Task<(IReadOnlyList<Customer> Items, int Total)> GetPagedAsync(
        Guid issuerId,
        string? search,
        int page,
        int pageSize,
        CancellationToken ct = default)
    {
        var query = _db.Customers
            .Where(c => c.IssuerId == issuerId && c.IsActive);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(c =>
                c.Name.ToLower().Contains(term)  ||
                c.TaxId.ToLower().Contains(term) ||
                (c.TradeName != null && c.TradeName.ToLower().Contains(term)));
        }

        var ordered = query.OrderBy(c => c.Name);
        var total   = await ordered.CountAsync(ct);
        var items   = await ordered
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        return (items, total);
    }

    public Task AddAsync(Customer customer, CancellationToken ct = default)
    {
        _db.Customers.Add(customer);
        return Task.CompletedTask;
    }

    public async Task<bool> DeactivateAsync(Guid id, Guid issuerId, CancellationToken ct = default)
    {
        var customer = await _db.Customers
            .FirstOrDefaultAsync(c => c.Id == id && c.IssuerId == issuerId, ct);

        if (customer is null) return false;

        customer.Deactivate();
        return true;
    }
}
