using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Facturas.Infrastructure.Persistence.Configurations;

public sealed class ProductConfiguration : IEntityTypeConfiguration<Product>
{
    public void Configure(EntityTypeBuilder<Product> builder)
    {
        builder.ToTable("products");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id)
            .HasColumnType("uuid")
            .HasColumnName("id")
            .ValueGeneratedNever();

        builder.Property(x => x.IssuerId)
            .HasColumnType("uuid")
            .HasColumnName("issuer_id")
            .IsRequired();

        builder.Property(x => x.Name)
            .HasColumnName("name")
            .HasMaxLength(250)
            .IsRequired();

        builder.Property(x => x.Description)
            .HasColumnName("description")
            .HasMaxLength(500);

        builder.Property(x => x.Sku)
            .HasColumnName("sku")
            .HasMaxLength(100);

        builder.Property(x => x.UnitPrice)
            .HasColumnName("unit_price")
            .HasColumnType("numeric(18,4)")
            .IsRequired();

        builder.Property(x => x.Unit)
            .HasColumnName("unit")
            .HasMaxLength(50)
            .IsRequired()
            .HasDefaultValue("Unidad");

        builder.Property(x => x.TaxType)
            .HasColumnName("tax_type")
            .HasConversion<int>()
            .IsRequired();

        builder.Property(x => x.TaxRate)
            .HasColumnName("tax_rate")
            .HasColumnType("numeric(5,2)")
            .IsRequired();

        builder.Property(x => x.DiscountRate)
            .HasColumnName("discount_rate")
            .HasColumnType("numeric(5,2)")
            .IsRequired()
            .HasDefaultValue(0m);

        builder.Property(x => x.IsActive)
            .HasColumnName("is_active")
            .IsRequired()
            .HasDefaultValue(true);

        builder.Property(x => x.CreatedAt)
            .HasColumnName("created_at")
            .HasColumnType("timestamptz")
            .IsRequired();

        // ── Relationships ─────────────────────────────────────────────────────
        builder.HasOne(x => x.Issuer)
            .WithMany()
            .HasForeignKey(x => x.IssuerId)
            .OnDelete(DeleteBehavior.Restrict);

        // ── Indexes ───────────────────────────────────────────────────────────
        // Fast tenant-scoped listing
        builder.HasIndex(x => x.IssuerId)
            .HasDatabaseName("ix_products_issuer_id");

        // Fast filtering for active products per tenant
        builder.HasIndex(x => new { x.IssuerId, x.IsActive })
            .HasDatabaseName("ix_products_issuer_is_active");

        // SKU uniqueness is per-tenant (nullable — not enforced at DB level, validated in app)
        builder.HasIndex(x => new { x.IssuerId, x.Sku })
            .HasDatabaseName("ix_products_issuer_sku")
            .HasFilter("sku IS NOT NULL");
    }
}
