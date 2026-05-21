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

    /// <summary>
    /// Returns up to 100 Pending records, locking each row with SKIP LOCKED so that
    /// concurrent worker instances (e.g. Kubernetes replicas) each claim a disjoint set.
    ///
    /// MULTI-001 FIX: "SELECT … FOR UPDATE SKIP LOCKED" is the standard PostgreSQL mechanism
    /// for building distributed work queues. Each replica atomically claims its own batch and
    /// no two replicas will process the same InvoiceRecord within the same transaction.
    /// The lock is released when the outer scope's DbContext transaction commits or rolls back.
    /// </summary>
    public async Task<IReadOnlyList<InvoiceRecord>> GetPendingSubmissionsAsync(CancellationToken ct = default)
    {
        // Raw SQL needed: EF Core does not expose FOR UPDATE SKIP LOCKED via LINQ.
        // The result is still tracked by the DbContext (FromSqlRaw returns tracked entities).
        //
        // CL-002 FIX: Filter by compliance_mode = 2 (VeriFactu) instead of the legacy
        // verifactu_mandatory column. The old column is no longer updated when
        // SetComplianceMode() is called, so it becomes stale over time.
        // compliance_mode values: 0=None, 1=LocalChain, 2=VeriFactu (Issuer.cs enum).
        //
        // Orden HAC/1177/2024 transitional calendar: issuers not yet under mandatory
        // submission should have compliance_mode != 2, so this filter is correct.
        const string sql = """
            SELECT ir.* FROM invoice_records ir
            JOIN issuers i ON i.id = ir.issuer_id
            WHERE ir.submission_state = 'Pending'
              AND i.compliance_mode = 2
            ORDER BY ir.sequence_number
            LIMIT 100
            FOR UPDATE OF ir SKIP LOCKED
            """;

        return await _db.InvoiceRecords
            .FromSqlRaw(sql)
            .AsTracking()
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<InvoiceRecord>> GetByIssuerAfterSequenceAsync(
        Guid issuerId, long afterSequence, int pageSize, CancellationToken ct = default)
    {
        return await _db.InvoiceRecords
            .Where(r => r.IssuerId == issuerId && r.SequenceNumber > afterSequence)
            .OrderBy(r => r.SequenceNumber)
            .Take(pageSize)
            .ToListAsync(ct);
    }

    public Task AddAsync(InvoiceRecord record, CancellationToken ct = default)
    {
        _db.InvoiceRecords.Add(record);
        return Task.CompletedTask;
    }
}
