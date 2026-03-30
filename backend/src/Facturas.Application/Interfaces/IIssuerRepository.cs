using Facturas.Domain.Entities;

namespace Facturas.Application.Interfaces;

public interface IIssuerRepository
{
    Task<Issuer?> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<Issuer?> GetByTaxIdAsync(string taxId, CancellationToken ct = default);
    Task<Issuer?> GetByEmailAsync(string email, CancellationToken ct = default);
    Task<bool> ExistsByTaxIdAsync(string taxId, CancellationToken ct = default);
    Task<bool> ExistsByEmailAsync(string email, CancellationToken ct = default);
    Task<Issuer?> GetByRefreshTokenHashAsync(string tokenHash, CancellationToken ct = default);
    Task AddAsync(Issuer issuer, CancellationToken ct = default);
}
