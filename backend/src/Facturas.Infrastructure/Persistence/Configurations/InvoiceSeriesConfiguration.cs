using Facturas.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Facturas.Infrastructure.Persistence.Configurations;

public sealed class InvoiceSeriesConfiguration : IEntityTypeConfiguration<InvoiceSeries>
{
    public void Configure(EntityTypeBuilder<InvoiceSeries> builder)
    {
        builder.ToTable("invoice_series", "public");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id)
            .HasColumnType("uuid")
            .HasColumnName("id")
            .ValueGeneratedNever();

        builder.Property(x => x.IssuerId)
            .HasColumnType("uuid")
            .HasColumnName("issuer_id")
            .IsRequired();

        builder.Property(x => x.SeriesCode)
            .HasColumnName("series_code")
            .HasMaxLength(20)
            .IsRequired();

        builder.Property(x => x.LastNumber)
            .HasColumnName("last_number")
            .HasDefaultValue(0L)
            .IsRequired();

        builder.Property(x => x.CreatedAt)
            .HasColumnName("created_at")
            .HasColumnType("timestamptz")
            .IsRequired();

        // Unique constraint: one counter row per (issuer, series)
        builder.HasIndex(x => new { x.IssuerId, x.SeriesCode })
            .IsUnique()
            .HasDatabaseName("ix_invoice_series_issuer_series");
    }
}
