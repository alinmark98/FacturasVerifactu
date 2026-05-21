using Facturas.Domain.Entities;
using Facturas.Domain.Enums;

namespace Facturas.Application.Interfaces;

public interface IInvoiceRepository
{
    Task<Invoice?> GetByIdAsync(Guid id, CancellationToken ct = default);

    /// <summary>
    /// Loads an invoice together with its Lines collection.
    /// Required by UpdateInvoiceCommandHandler so that EF Core can track
    /// orphan lines for deletion when the draft is updated.
    /// </summary>
    Task<Invoice?> GetByIdWithLinesAsync(Guid id, CancellationToken ct = default);

    Task<Invoice?> GetByNumberAsync(Guid issuerId, string invoiceNumber, CancellationToken ct = default);
    Task<bool> ExistsByNumberAsync(Guid issuerId, string invoiceNumber, CancellationToken ct = default);

    /// <summary>Simple paged list (legacy — no filters, no customer join).</summary>
    Task<IReadOnlyList<Invoice>> GetByIssuerAsync(
        Guid issuerId, int page, int pageSize, CancellationToken ct = default);

    /// <summary>Filtered paged list including Customer navigation property.</summary>
    Task<(IReadOnlyList<Invoice> Invoices, int TotalCount)> GetByIssuerFilteredAsync(
        Guid issuerId,
        int page,
        int pageSize,
        string?          search    = null,
        InvoiceStatus?   status    = null,
        DateTimeOffset?  dateFrom  = null,
        DateTimeOffset?  dateTo    = null,
        CancellationToken ct       = default);

    /// <summary>Stats for the dashboard (current calendar month).</summary>
    Task<(int IssuedThisMonth, decimal AmountThisMonth, int Pending, int Accepted)> GetStatsAsync(
        Guid issuerId, CancellationToken ct = default);

    /// <summary>Loads multiple invoices with their Customer navigation property in one query.</summary>
    Task<IReadOnlyList<Invoice>> GetByIdsWithCustomerAsync(IEnumerable<Guid> ids, CancellationToken ct = default);

    Task AddAsync(Invoice invoice, CancellationToken ct = default);
    // NOTE: No Delete — VeriFactu immutability enforced at domain + DB level.
    // Status transitions are persisted via SaveChangesAsync on the tracked entity.
    // NOTE: Sequential number generation is handled by IInvoiceSeriesRepository,
    // not by this repository. GetLastInSeriesAsync has been removed.
}
