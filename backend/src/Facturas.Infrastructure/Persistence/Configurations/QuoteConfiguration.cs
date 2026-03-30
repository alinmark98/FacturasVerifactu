using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Facturas.Infrastructure.Persistence.Configurations;

public sealed class QuoteConfiguration : IEntityTypeConfiguration<Quote>
{
    public void Configure(EntityTypeBuilder<Quote> builder)
    {
        builder.ToTable("quotes");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id)
            .HasColumnType("uuid")
            .HasColumnName("id")
            .ValueGeneratedNever();

        builder.Property(x => x.IssuerId)
            .HasColumnName("issuer_id")
            .HasColumnType("uuid")
            .IsRequired();

        builder.Property(x => x.CustomerId)
            .HasColumnName("customer_id")
            .HasColumnType("uuid")
            .IsRequired();

        builder.Property(x => x.SeriesCode)
            .HasColumnName("series_code")
            .HasMaxLength(10)
            .IsRequired();

        builder.Property(x => x.QuoteNumber)
            .HasColumnName("quote_number")
            .HasMaxLength(50)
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

        builder.Property(x => x.ExpiryDate)
            .HasColumnName("expiry_date")
            .HasColumnType("timestamptz");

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

        builder.Property(x => x.TotalAmount)
            .HasColumnName("total_amount")
            .HasColumnType("numeric(18,2)")
            .IsRequired();

        builder.Property(x => x.Notes)
            .HasColumnName("notes")
            .HasMaxLength(2000);

        builder.Property(x => x.CreatedAt)
            .HasColumnName("created_at")
            .HasColumnType("timestamptz")
            .IsRequired();

        // ── Relationships ─────────────────────────────────────────────────────
        builder.HasOne(x => x.Issuer)
            .WithMany()
            .HasForeignKey(x => x.IssuerId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.Customer)
            .WithMany()
            .HasForeignKey(x => x.CustomerId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasMany(x => x.Lines)
            .WithOne(l => l.Quote)
            .HasForeignKey(l => l.QuoteId)
            .OnDelete(DeleteBehavior.Cascade);

        // ── Indexes ───────────────────────────────────────────────────────────
        builder.HasIndex(x => x.IssuerId)
            .HasDatabaseName("ix_quotes_issuer_id");

        builder.HasIndex(x => new { x.IssuerId, x.QuoteNumber })
            .IsUnique()
            .HasDatabaseName("ix_quotes_issuer_number");

        builder.HasIndex(x => new { x.IssuerId, x.IssueDate })
            .HasDatabaseName("ix_quotes_issuer_date");
    }
}
