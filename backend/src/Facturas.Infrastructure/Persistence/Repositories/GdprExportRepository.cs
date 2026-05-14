using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace Facturas.Infrastructure.Persistence.Repositories;

public sealed class GdprExportRepository : IGdprExportRepository
{
    private readonly FacturasDbContext _db;

    public GdprExportRepository(FacturasDbContext db) => _db = db;

    public async Task<GdprExportDto> BuildExportAsync(Guid issuerId, CancellationToken ct = default)
    {
        // All queries run in parallel — no cross-entity dependencies.
        var issuerTask   = _db.Issuers.AsNoTracking().FirstOrDefaultAsync(i => i.Id == issuerId, ct);
        var usersTask    = _db.TenantUsers.AsNoTracking().Where(u => u.IssuerId == issuerId).ToListAsync(ct);
        var customersTask = _db.Customers.AsNoTracking().Where(c => c.IssuerId == issuerId).ToListAsync(ct);
        var productsTask  = _db.Products.AsNoTracking().Where(p => p.IssuerId == issuerId).ToListAsync(ct);
        var invoicesTask  = _db.Invoices.AsNoTracking()
            .Include(i => i.Lines)
            .Where(i => i.IssuerId == issuerId)
            .OrderBy(i => i.IssueDate)
            .ToListAsync(ct);
        var quotesTask   = _db.Quotes.AsNoTracking()
            .Include(q => q.Lines)
            .Where(q => q.IssuerId == issuerId)
            .OrderBy(q => q.IssueDate)
            .ToListAsync(ct);
        var ledgerTask   = _db.InvoiceRecords.AsNoTracking()
            .Where(r => r.IssuerId == issuerId)
            .OrderBy(r => r.SequenceNumber)
            .ToListAsync(ct);

        await Task.WhenAll(issuerTask, usersTask, customersTask, productsTask, invoicesTask, quotesTask, ledgerTask);

        var issuer    = issuerTask.Result!;
        var users     = usersTask.Result;
        var customers = customersTask.Result;
        var products  = productsTask.Result;
        var invoices  = invoicesTask.Result;
        var quotes    = quotesTask.Result;
        var ledger    = ledgerTask.Result;

        return new GdprExportDto(
            ExportedAt:     DateTimeOffset.UtcNow,
            ExportVersion:  "1.0",

            Issuer: new GdprIssuerDto(
                issuer.Id, issuer.TaxId, issuer.Name, issuer.TradeName,
                issuer.Address, issuer.PostalCode, issuer.City,
                issuer.ProvinceCode, issuer.CountryCode, issuer.Email,
                issuer.Phone, issuer.Iban, issuer.VeriFactuMandatory, issuer.CreatedAt),

            Users: users.Select(u => new GdprUserDto(
                u.Id, u.Email, u.Role.ToString(), u.EmailConfirmed, u.IsActive, u.CreatedAt))
                .ToList(),

            Customers: customers.Select(c => new GdprCustomerDto(
                c.Id, c.TaxId, c.Name, c.TradeName, c.Address, c.PostalCode,
                c.City, c.CountryCode, c.Email, c.Phone, c.IsActive, c.CreatedAt))
                .ToList(),

            Products: products.Select(p => new GdprProductDto(
                p.Id, p.Name, p.Description, p.Sku, p.UnitPrice, p.Unit,
                p.TaxType.ToString(), p.TaxRate, p.DiscountRate, p.IsActive, p.CreatedAt))
                .ToList(),

            Invoices: invoices.Select(i => new GdprInvoiceDto(
                i.Id, i.InvoiceNumber, i.SeriesCode, i.InvoiceType.ToString(),
                i.Status.ToString(), i.IssueDate.ToString("yyyy-MM-dd"),
                i.TotalTaxableBase, i.TotalTaxAmount, i.TotalAmount, i.Notes,
                i.Lines.OrderBy(l => l.LineNumber)
                       .Select(l => new GdprInvoiceLineDto(
                           l.LineNumber, l.Description, l.Quantity,
                           l.UnitPriceWithoutTax, l.TaxRate, l.TotalAmount))
                       .ToList()))
                .ToList(),

            Quotes: quotes.Select(q => new GdprQuoteDto(
                q.Id, q.QuoteNumber, q.SeriesCode, q.Status.ToString(),
                q.IssueDate.ToString("yyyy-MM-dd"),
                q.ExpiryDate?.ToString("yyyy-MM-dd"),
                q.TotalTaxableBase, q.TotalTaxAmount, q.TotalAmount, q.Notes,
                q.Lines.OrderBy(l => l.LineNumber)
                       .Select(l => new GdprQuoteLineDto(
                           l.LineNumber, l.Description, l.Quantity,
                           l.UnitPriceWithoutTax, l.TaxRate, l.TotalAmount))
                       .ToList()))
                .ToList(),

            VeriFactuLedger: ledger.Select(r => new GdprInvoiceRecordDto(
                r.Id, r.InvoiceId, r.RecordType.ToString(), r.SequenceNumber,
                r.ContentHash, r.SubmissionState.ToString(), r.CreatedAt))
                .ToList()
        );
    }
}
