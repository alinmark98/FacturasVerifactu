using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Facturas.Infrastructure.Persistence.Configurations;

public sealed class InvoiceConfiguration : IEntityTypeConfiguration<Invoice>
{
    public void Configure(EntityTypeBuilder<Invoice> builder)
    {
        builder.ToTable("invoices");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id)
            .HasColumnType("uuid")
            .HasColumnName("id")
            .ValueGeneratedNever();

        builder.Property(x => x.IssuerId)
            .HasColumnType("uuid")
            .HasColumnName("issuer_id")
            .IsRequired();

        builder.Property(x => x.CustomerId)
            .HasColumnType("uuid")
            .HasColumnName("customer_id")
            .IsRequired();

        builder.Property(x => x.SeriesCode)
            .HasColumnName("series_code")
            .HasMaxLength(20)
            .IsRequired();

        builder.Property(x => x.InvoiceNumber)
            .HasColumnName("invoice_number")
            .HasMaxLength(60)
            .IsRequired(false); // Null while Draft; assigned atomically at emission.

        builder.Property(x => x.InvoiceType)
            .HasColumnName("invoice_type")
            .HasConversion<string>()
            .HasMaxLength(4)
            .IsRequired();

        builder.Property(x => x.Status)
            .HasColumnName("status")
            .HasConversion<string>()
            .HasMaxLength(20)
            .IsRequired();

        builder.Property(x => x.IssueDate)
            .HasColumnName("issue_date")
            .HasColumnType("timestamptz")
            .IsRequired();

        builder.Property(x => x.OperationDate)
            .HasColumnName("operation_date")
            .HasColumnType("timestamptz");

        builder.Property(x => x.CurrencyCode)
            .HasColumnName("currency_code")
            .HasMaxLength(3)
            .IsRequired()
            .HasDefaultValue("EUR");

        builder.Property(x => x.ExchangeRate)
            .HasColumnName("exchange_rate")
            .HasColumnType("numeric(18,6)")
            .IsRequired()
            .HasDefaultValue(1m);

        builder.Property(x => x.TotalTaxableBase)
            .HasColumnName("total_taxable_base")
            .HasColumnType("numeric(18,2)")
            .IsRequired();

        builder.Property(x => x.TotalTaxAmount)
            .HasColumnName("total_tax_amount")
            .HasColumnType("numeric(18,2)")
            .IsRequired();

        builder.Property(x => x.TotalWithholdingAmount)
            .HasColumnName("total_withholding_amount")
            .HasColumnType("numeric(18,2)")
            .IsRequired()
            .HasDefaultValue(0m);

        builder.Property(x => x.TotalAmount)
            .HasColumnName("total_amount")
            .HasColumnType("numeric(18,2)")
            .IsRequired();

        builder.Property(x => x.Notes)
            .HasColumnName("notes")
            .HasMaxLength(1000);

        builder.Property(x => x.RectifiedInvoiceId)
            .HasColumnType("uuid")
            .HasColumnName("rectified_invoice_id");

        builder.Property(x => x.RectificationReason)
            .HasColumnName("rectification_reason")
            .HasMaxLength(500);

        // LEG-001: RD 1619/2012 Art. 15 — método de rectificación obligatorio en R1–R5.
        builder.Property(x => x.RectificationMethod)
            .HasColumnName("rectification_method")
            .HasConversion<string>()
            .HasMaxLength(20)
            .IsRequired(false);

        builder.Property(x => x.CreatedAt)
            .HasColumnName("created_at")
            .HasColumnType("timestamptz")
            .IsRequired();

        builder.Property(x => x.RetainUntil)
            .HasColumnName("retain_until")
            .HasColumnType("timestamptz")
            .IsRequired();

        // ── Relationships ─────────────────────────────────────────────────────
        builder.HasOne(x => x.Issuer)
            .WithMany(i => i.Invoices)
            .HasForeignKey(x => x.IssuerId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.Customer)
            .WithMany()
            .HasForeignKey(x => x.CustomerId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.RectifiedInvoice)
            .WithMany()
            .HasForeignKey(x => x.RectifiedInvoiceId)
            .OnDelete(DeleteBehavior.Restrict)
            .IsRequired(false);

        builder.HasMany(x => x.Lines)
            .WithOne(l => l.Invoice)
            .HasForeignKey(l => l.InvoiceId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasMany(x => x.Records)
            .WithOne(r => r.Invoice)
            .HasForeignKey(r => r.InvoiceId)
            .OnDelete(DeleteBehavior.Restrict);

        // ── Indexes ───────────────────────────────────────────────────────────
        // Unique invoice number per issuer+series (RD 1007/2023: el número es único dentro de la serie).
        // Partial index (WHERE invoice_number IS NOT NULL) so multiple Draft rows (all with NULL number)
        // do not violate the unique constraint — only issued invoices consume a unique slot.
        builder.HasIndex(x => new { x.IssuerId, x.SeriesCode, x.InvoiceNumber })
            .IsUnique()
            .HasFilter("invoice_number IS NOT NULL")
            .HasDatabaseName("ix_invoices_issuer_series_number");

        builder.HasIndex(x => x.IssuerId)
            .HasDatabaseName("ix_invoices_issuer_id");

        builder.HasIndex(x => x.IssueDate)
            .HasDatabaseName("ix_invoices_issue_date");

        // Covering index for all analytics queries that filter issuer + date range
        builder.HasIndex(x => new { x.IssuerId, x.IssueDate })
            .HasDatabaseName("ix_invoices_issuer_id_issue_date");

        builder.HasIndex(x => x.Status)
            .HasDatabaseName("ix_invoices_status");

        builder.HasIndex(x => x.CreatedAt)
            .HasDatabaseName("ix_invoices_created_at");

        builder.HasIndex(x => x.RetainUntil)
            .HasDatabaseName("ix_invoices_retain_until");

        // Índice para validación de numeración correlativa (RD 1007/2023 Art. 3.9)
        builder.HasIndex(x => new { x.IssuerId, x.SeriesCode, x.CreatedAt })
            .HasDatabaseName("ix_invoices_issuer_series_created");
    }
}
