using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Facturas.Infrastructure.Persistence.Repositories;

public sealed class InvoiceRepository : IInvoiceRepository
{
    private readonly FacturasDbContext _db;

    public InvoiceRepository(FacturasDbContext db) => _db = db;

    public Task<Invoice?> GetByIdAsync(Guid id, CancellationToken ct = default)
        => _db.Invoices
            .Include(i => i.Lines)
            .Include(i => i.Records)
            .Include(i => i.Customer)
            .Include(i => i.Issuer)
            .FirstOrDefaultAsync(i => i.Id == id, ct);

    // GetByIdAsync already includes Lines — this alias exists so handlers can
    // signal intent clearly and so the interface contract is explicit.
    public Task<Invoice?> GetByIdWithLinesAsync(Guid id, CancellationToken ct = default)
        => GetByIdAsync(id, ct);

    public Task<Invoice?> GetByNumberAsync(Guid issuerId, string invoiceNumber, CancellationToken ct = default)
        => _db.Invoices
            .Include(i => i.Lines)
            .FirstOrDefaultAsync(i => i.IssuerId == issuerId && i.InvoiceNumber == invoiceNumber, ct);

    public Task<bool> ExistsByNumberAsync(Guid issuerId, string invoiceNumber, CancellationToken ct = default)
        => _db.Invoices.AnyAsync(i => i.IssuerId == issuerId && i.InvoiceNumber == invoiceNumber, ct);

    public async Task<IReadOnlyList<Invoice>> GetByIssuerAsync(
        Guid issuerId, int page, int pageSize, CancellationToken ct = default)
    {
        return await _db.Invoices
            .Where(i => i.IssuerId == issuerId)
            .OrderByDescending(i => i.IssueDate)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);
    }

    public async Task<(IReadOnlyList<Invoice> Invoices, int TotalCount)> GetByIssuerFilteredAsync(
        Guid issuerId,
        int page,
        int pageSize,
        string?          search   = null,
        InvoiceStatus?   status   = null,
        DateTimeOffset?  dateFrom = null,
        DateTimeOffset?  dateTo   = null,
        CancellationToken ct      = default)
    {
        var query = _db.Invoices
            .Include(i => i.Customer)
            .Where(i => i.IssuerId == issuerId);

        if (status.HasValue)
            query = query.Where(i => i.Status == status.Value);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(i =>
                (i.InvoiceNumber != null && i.InvoiceNumber.ToLower().Contains(term)) ||
                i.Customer.Name.ToLower().Contains(term) ||
                i.Customer.TaxId.ToLower().Contains(term));
        }

        if (dateFrom.HasValue)
            query = query.Where(i => i.IssueDate >= dateFrom.Value);

        if (dateTo.HasValue)
            query = query.Where(i => i.IssueDate <= dateTo.Value.AddDays(1).AddTicks(-1));

        var total = await query.CountAsync(ct);

        var invoices = await query
            .OrderByDescending(i => i.IssueDate)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        return (invoices, total);
    }

    public async Task<(int IssuedThisMonth, decimal AmountThisMonth, int Pending, int Accepted)> GetStatsAsync(
        Guid issuerId, CancellationToken ct = default)
    {
        var now   = DateTimeOffset.UtcNow;
        var start = new DateTimeOffset(now.Year, now.Month, 1, 0, 0, 0, TimeSpan.Zero);

        // Rectificativas (R1-R5) son documentos de corrección, no ingresos nuevos.
        // La original queda cancelada al emitir la rectificativa, por lo que solo
        // contamos facturas F1/F2/F3 no canceladas como facturación real del mes.
        var rectificativeTypes = new[]
        {
            InvoiceType.R1, InvoiceType.R2, InvoiceType.R3,
            InvoiceType.R4, InvoiceType.R5
        };

        var issuedThisMonth = await _db.Invoices
            .Where(i => i.IssuerId == issuerId
                     && i.IssueDate >= start
                     && i.Status != InvoiceStatus.Cancelled
                     && !rectificativeTypes.Contains(i.InvoiceType))
            .CountAsync(ct);

        var amountThisMonth = await _db.Invoices
            .Where(i => i.IssuerId == issuerId
                     && i.IssueDate >= start
                     && i.Status != InvoiceStatus.Cancelled
                     && !rectificativeTypes.Contains(i.InvoiceType))
            .SumAsync(i => (decimal?)i.TotalAmount, ct) ?? 0m;

        var pending = await _db.Invoices
            .Where(i => i.IssuerId == issuerId
                     && i.Status == InvoiceStatus.Issued)
            .CountAsync(ct);

        var accepted = await _db.Invoices
            .Where(i => i.IssuerId == issuerId
                     && i.Status == InvoiceStatus.Accepted)
            .CountAsync(ct);

        return (issuedThisMonth, amountThisMonth, pending, accepted);
    }

    public async Task<IReadOnlyList<Invoice>> GetByIdsWithCustomerAsync(
        IEnumerable<Guid> ids, CancellationToken ct = default)
    {
        var list = ids.ToList();
        if (list.Count == 0) return [];
        return await _db.Invoices
            .Include(i => i.Customer)
            .Where(i => list.Contains(i.Id))
            .ToListAsync(ct);
    }

    public Task AddAsync(Invoice invoice, CancellationToken ct = default)
    {
        _db.Invoices.Add(invoice);
        return Task.CompletedTask;
    }
}
