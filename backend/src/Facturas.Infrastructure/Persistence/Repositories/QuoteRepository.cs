using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Facturas.Infrastructure.Persistence.Repositories;

public sealed class QuoteRepository : IQuoteRepository
{
    private readonly FacturasDbContext _db;

    public QuoteRepository(FacturasDbContext db) => _db = db;

    public Task<Quote?> GetByIdAsync(Guid id, CancellationToken ct = default)
        => _db.Quotes
            .Include(q => q.Lines)
            .Include(q => q.Customer)
            .Include(q => q.Issuer)
            .FirstOrDefaultAsync(q => q.Id == id, ct);

    public Task<bool> ExistsByNumberAsync(Guid issuerId, string quoteNumber, CancellationToken ct = default)
        => _db.Quotes.AnyAsync(q => q.IssuerId == issuerId && q.QuoteNumber == quoteNumber, ct);

    public async Task<(IReadOnlyList<Quote> Quotes, int TotalCount)> GetByIssuerFilteredAsync(
        Guid issuerId,
        int page,
        int pageSize,
        string?         search   = null,
        QuoteStatus?    status   = null,
        DateTimeOffset? dateFrom = null,
        DateTimeOffset? dateTo   = null,
        CancellationToken ct     = default)
    {
        var query = _db.Quotes
            .Include(q => q.Customer)
            .Where(q => q.IssuerId == issuerId);

        if (status.HasValue)
            query = query.Where(q => q.Status == status.Value);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(q =>
                q.QuoteNumber.ToLower().Contains(term) ||
                q.Customer!.Name.ToLower().Contains(term) ||
                q.Customer!.TaxId.ToLower().Contains(term));
        }

        if (dateFrom.HasValue)
            query = query.Where(q => q.IssueDate >= dateFrom.Value);

        if (dateTo.HasValue)
            query = query.Where(q => q.IssueDate <= dateTo.Value.AddDays(1).AddTicks(-1));

        var total = await query.CountAsync(ct);

        var quotes = await query
            .OrderByDescending(q => q.IssueDate)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        return (quotes, total);
    }

    public Task AddAsync(Quote quote, CancellationToken ct = default)
    {
        _db.Quotes.Add(quote);
        return Task.CompletedTask;
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var quote = await _db.Quotes.FindAsync([id], ct);
        if (quote is not null)
            _db.Quotes.Remove(quote);
    }
}
