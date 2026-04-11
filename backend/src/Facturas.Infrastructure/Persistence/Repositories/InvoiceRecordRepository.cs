using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Facturas.Infrastructure.Persistence.Repositories;

/// <summary>
/// Append-only repository. No update or delete methods are exposed.
/// Combined with the FacturasDbContext SaveChanges guard and the DB trigger,
/// this provides a three-layer immutability enforcement.
/// </summary>
public sealed class InvoiceRecordRepository : IInvoiceRecordRepository
{
    private readonly FacturasDbContext _db;

    public InvoiceRecordRepository(FacturasDbContext db) => _db = db;

    public Task<InvoiceRecord?> GetByIdAsync(Guid id, CancellationToken ct = default)
        => _db.InvoiceRecords.FirstOrDefaultAsync(r => r.Id == id, ct);

    public Task<InvoiceRecord?> GetLatestByIssuerAsync(Guid issuerId, CancellationToken ct = default)
        => _db.InvoiceRecords
            .Where(r => r.IssuerId == issuerId)
            .OrderByDescending(r => r.SequenceNumber)
            .FirstOrDefaultAsync(ct);

    public async Task<IReadOnlyList<InvoiceRecord>> GetByInvoiceIdAsync(Guid invoiceId, CancellationToken ct = default)
        => await _db.InvoiceRecords
            .Where(r => r.InvoiceId == invoiceId)
            .OrderBy(r => r.SequenceNumber)
            .ToListAsync(ct);

    public async Task<IReadOnlyList<InvoiceRecord>> GetByInvoiceIdsAsync(
        IEnumerable<Guid> invoiceIds, CancellationToken ct = default)
    {
        var ids = invoiceIds.ToList();
        if (ids.Count == 0) return [];

        return await _db.InvoiceRecords
            .Where(r => ids.Contains(r.InvoiceId))
            .OrderBy(r => r.SequenceNumber)
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<InvoiceRecord>> GetPendingSubmissionsAsync(CancellationToken ct = default)
        => await _db.InvoiceRecords
            .Where(r => r.SubmissionState == SubmissionState.Pending)
            .OrderBy(r => r.SequenceNumber)
            .Take(100) // batched processing
            .ToListAsync(ct);

    public Task AddAsync(InvoiceRecord record, CancellationToken ct = default)
    {
        _db.InvoiceRecords.Add(record);
        return Task.CompletedTask;
    }
}
