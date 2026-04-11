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
    Task<Issuer?> GetByPasswordResetTokenHashAsync(string tokenHash, CancellationToken ct = default);
    Task AddAsync(Issuer issuer, CancellationToken ct = default);

    // ── Admin-only methods (SuperAdmin role required at controller level) ──────
    Task<(IReadOnlyList<Issuer> Items, int Total)> GetAllPagedAsync(
        int page, int pageSize, string? search, CancellationToken ct = default);
    Task<int> CountActiveSessionsAsync(CancellationToken ct = default);
    Task RevokeSessionAsync(Guid issuerId, CancellationToken ct = default);
    Task RevokeAllSessionsAsync(CancellationToken ct = default);
}
