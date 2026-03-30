using Facturas.Domain.Entities;
using Facturas.Domain.Enums;

namespace Facturas.Application.Interfaces;

public interface IQuoteRepository
{
    Task<Quote?> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<bool> ExistsByNumberAsync(Guid issuerId, string quoteNumber, CancellationToken ct = default);

    Task<(IReadOnlyList<Quote> Quotes, int TotalCount)> GetByIssuerFilteredAsync(
        Guid issuerId,
        int page,
        int pageSize,
        string?         search   = null,
        QuoteStatus?    status   = null,
        DateTimeOffset? dateFrom = null,
        DateTimeOffset? dateTo   = null,
        CancellationToken ct     = default);

    Task AddAsync(Quote quote, CancellationToken ct = default);
    Task DeleteAsync(Guid id, CancellationToken ct = default);
}
