using Facturas.Domain.Entities;
using Facturas.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace Facturas.Infrastructure.Persistence;

/// <summary>
/// Main EF Core DbContext.
///
/// Design principles:
///  - All configurations via IEntityTypeConfiguration (Fluent API); zero data annotations.
///  - SaveChangesAsync intercepts any attempt to UPDATE or DELETE an InvoiceRecord
///    and throws InvoiceImmutabilityException — first line of defence, before the DB trigger.
///  - PostgreSQL-native types: uuid, timestamptz, jsonb, numeric.
/// </summary>
public sealed class FacturasDbContext : DbContext
{
    public FacturasDbContext(DbContextOptions<FacturasDbContext> options) : base(options) { }

    public DbSet<Issuer>                Issuers               => Set<Issuer>();
    public DbSet<IssuerLogo>            IssuerLogos           => Set<IssuerLogo>();
    public DbSet<TenantUser>            TenantUsers           => Set<TenantUser>();
    public DbSet<Customer>              Customers             => Set<Customer>();
    public DbSet<Invoice>               Invoices              => Set<Invoice>();
    public DbSet<InvoiceLine>           InvoiceLines          => Set<InvoiceLine>();
    public DbSet<InvoiceRecord>         InvoiceRecords        => Set<InvoiceRecord>();
    public DbSet<InvoiceSeries>         InvoiceSeries         => Set<InvoiceSeries>();
    public DbSet<AuditLog>              AuditLogs             => Set<AuditLog>();
    public DbSet<Quote>                 Quotes                => Set<Quote>();
    public DbSet<QuoteLine>             QuoteLines            => Set<QuoteLine>();
    public DbSet<Product>               Products              => Set<Product>();
    public DbSet<IssuerOAuthProvider>   IssuerOAuthProviders  => Set<IssuerOAuthProvider>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(FacturasDbContext).Assembly);
        modelBuilder.HasDefaultSchema("public");
    }

    // ── Immutability guard (application level) ────────────────────────────────
    public override async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        EnforceInvoiceRecordImmutability();
        return await base.SaveChangesAsync(cancellationToken);
    }

    public override int SaveChanges()
    {
        EnforceInvoiceRecordImmutability();
        return base.SaveChanges();
    }

    // Fiscal columns that are permanently immutable per RD 1007/2023.
    // AEAT tracking columns (SubmissionState, SubmittedAt, etc.) ARE allowed to be updated.
    private static readonly HashSet<string> ImmutableFiscalColumns = new(StringComparer.OrdinalIgnoreCase)
    {
        nameof(InvoiceRecord.IssuerId),
        nameof(InvoiceRecord.ContentHash),
        nameof(InvoiceRecord.PreviousHash),
        nameof(InvoiceRecord.ContentJson),
        nameof(InvoiceRecord.SequenceNumber),
        nameof(InvoiceRecord.InvoiceId),
        nameof(InvoiceRecord.RecordType),
        nameof(InvoiceRecord.CreatedByUserId),
        nameof(InvoiceRecord.CreatedAt)
    };

    private void EnforceInvoiceRecordImmutability()
    {
        var deleted = ChangeTracker.Entries<InvoiceRecord>()
            .Where(e => e.State == EntityState.Deleted)
            .FirstOrDefault();

        if (deleted is not null)
            throw new InvoiceImmutabilityException(deleted.Entity.Id);

        var fiscalViolation = ChangeTracker.Entries<InvoiceRecord>()
            .Where(e => e.State == EntityState.Modified)
            .FirstOrDefault(e =>
                ImmutableFiscalColumns.Any(col => e.Property(col).IsModified));

        if (fiscalViolation is not null)
            throw new InvoiceImmutabilityException(fiscalViolation.Entity.Id);
    }
}
