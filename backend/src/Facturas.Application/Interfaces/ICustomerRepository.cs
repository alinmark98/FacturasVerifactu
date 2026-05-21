using Facturas.Domain.Entities;

namespace Facturas.Application.Interfaces;

public interface ICustomerRepository
{
    Task<Customer?> GetByIdAsync(Guid id, CancellationToken ct = default);

    Task<IReadOnlyList<Customer>> GetByIssuerAsync(
        Guid issuerId,
        string? search    = null,
        CancellationToken ct = default);

    Task<(IReadOnlyList<Customer> Items, int Total)> GetPagedAsync(
        Guid issuerId,
        string? search,
        int page,
        int pageSize,
        CancellationToken ct = default);

    Task AddAsync(Customer customer, CancellationToken ct = default);

    Task<bool> DeactivateAsync(Guid id, Guid issuerId, CancellationToken ct = default);
}
