using Facturas.Domain.Entities;

namespace Facturas.Application.Interfaces;

/// <summary>
/// Read/append-only repository for the immutable invoice ledger.
/// NO update or delete operations are exposed — enforced at both application and DB level.
/// </summary>
public interface IInvoiceRecordRepository
{
    Task<InvoiceRecord?> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<InvoiceRecord?> GetLatestByIssuerAsync(Guid issuerId, CancellationToken ct = default);
    // GetNextSequenceNumberAsync removed: sequence numbers are now acquired atomically
    // via IInvoiceSeriesRepository.AcquireNextVeriFactuSequenceAsync.
    Task<IReadOnlyList<InvoiceRecord>> GetByInvoiceIdAsync(Guid invoiceId, CancellationToken ct = default);

    /// <summary>
    /// Carga registros de múltiples facturas en una única consulta SQL (evita N+1).
    /// </summary>
    Task<IReadOnlyList<InvoiceRecord>> GetByInvoiceIdsAsync(IEnumerable<Guid> invoiceIds, CancellationToken ct = default);

    Task<IReadOnlyList<InvoiceRecord>> GetPendingSubmissionsAsync(CancellationToken ct = default);

    /// <summary>
    /// CA-003: Cursor-based page of ledger records for an issuer.
    /// Returns at most <paramref name="pageSize"/> records whose SequenceNumber
    /// is strictly greater than <paramref name="afterSequence"/>, ordered ascending.
    /// Caller checks <c>result.Count == pageSize</c> to know whether more pages exist.
    /// </summary>
    Task<IReadOnlyList<InvoiceRecord>> GetByIssuerAfterSequenceAsync(
        Guid issuerId, long afterSequence, int pageSize, CancellationToken ct = default);

    Task AddAsync(InvoiceRecord record, CancellationToken ct = default);
}
