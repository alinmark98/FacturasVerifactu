using Facturas.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Facturas.Infrastructure.Persistence.Configurations;

public sealed class InvoiceLineConfiguration : IEntityTypeConfiguration<InvoiceLine>
{
    public void Configure(EntityTypeBuilder<InvoiceLine> builder)
    {
        builder.ToTable("invoice_lines");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id)
            .HasColumnType("uuid")
            .HasColumnName("id")
            .ValueGeneratedNever();

        builder.Property(x => x.InvoiceId)
            .HasColumnType("uuid")
            .HasColumnName("invoice_id")
            .IsRequired();

        builder.Property(x => x.LineNumber)
            .HasColumnName("line_number")
            .IsRequired();

        builder.Property(x => x.Description)
            .HasColumnName("description")
            .HasMaxLength(500)
            .IsRequired();

        builder.Property(x => x.Quantity)
            .HasColumnName("quantity")
            .HasColumnType("numeric(18,4)")
            .IsRequired();

        builder.Property(x => x.UnitPriceWithoutTax)
            .HasColumnName("unit_price_without_tax")
            .HasColumnType("numeric(18,4)")
            .IsRequired();

        builder.Property(x => x.DiscountRate)
            .HasColumnName("discount_rate")
            .HasColumnType("numeric(7,4)")
            .IsRequired()
            .HasDefaultValue(0m);

        builder.Property(x => x.DiscountAmount)
            .HasColumnName("discount_amount")
            .HasColumnType("numeric(18,2)")
            .IsRequired();

        builder.Property(x => x.GrossAmount)
            .HasColumnName("gross_amount")
            .HasColumnType("numeric(18,2)")
            .IsRequired();

        builder.Property(x => x.TaxableBase)
            .HasColumnName("taxable_base")
            .HasColumnType("numeric(18,2)")
            .IsRequired();

        builder.Property(x => x.TaxType)
            .HasColumnName("tax_type")
            .HasConversion<string>()
            .HasMaxLength(10)
            .IsRequired();

        builder.Property(x => x.TaxRate)
            .HasColumnName("tax_rate")
            .HasColumnType("numeric(7,4)")
            .IsRequired();

        builder.Property(x => x.TaxAmount)
            .HasColumnName("tax_amount")
            .HasColumnType("numeric(18,2)")
            .IsRequired();

        builder.Property(x => x.WithholdingRate)
            .HasColumnName("withholding_rate")
            .HasColumnType("numeric(7,4)")
            .IsRequired()
            .HasDefaultValue(0m);

        builder.Property(x => x.WithholdingAmount)
            .HasColumnName("withholding_amount")
            .HasColumnType("numeric(18,2)")
            .IsRequired()
            .HasDefaultValue(0m);

        builder.Property(x => x.TotalAmount)
            .HasColumnName("total_amount")
            .HasColumnType("numeric(18,2)")
            .IsRequired();

        builder.Property(x => x.CreatedAt)
            .HasColumnName("created_at")
            .HasColumnType("timestamptz")
            .IsRequired();

        // ── Indexes ───────────────────────────────────────────────────────────
        builder.HasIndex(x => x.InvoiceId)
            .HasDatabaseName("ix_invoice_lines_invoice_id");

        builder.HasIndex(x => new { x.InvoiceId, x.LineNumber })
            .IsUnique()
            .HasDatabaseName("ix_invoice_lines_invoice_line_number");
    }
}
