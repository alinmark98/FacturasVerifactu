using Facturas.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Facturas.Infrastructure.Persistence.Configurations;

public sealed class IssuerConfiguration : IEntityTypeConfiguration<Issuer>
{
    public void Configure(EntityTypeBuilder<Issuer> builder)
    {
        builder.ToTable("issuers");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id)
            .HasColumnType("uuid")
            .HasColumnName("id")
            .ValueGeneratedNever();

        // ── Fiscal identity ───────────────────────────────────────────────────
        builder.Property(x => x.TaxId)
            .HasColumnName("tax_id")
            .HasMaxLength(20)
            .IsRequired();

        builder.Property(x => x.Name)
            .HasColumnName("name")
            .HasMaxLength(250)
            .IsRequired();

        builder.Property(x => x.TradeName)
            .HasColumnName("trade_name")
            .HasMaxLength(250);

        builder.Property(x => x.Address)
            .HasColumnName("address")
            .HasMaxLength(500)
            .IsRequired();

        builder.Property(x => x.PostalCode)
            .HasColumnName("postal_code")
            .HasMaxLength(10)
            .IsRequired();

        builder.Property(x => x.City)
            .HasColumnName("city")
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(x => x.ProvinceCode)
            .HasColumnName("province_code")
            .HasMaxLength(10)
            .IsRequired();

        builder.Property(x => x.CountryCode)
            .HasColumnName("country_code")
            .HasMaxLength(3)
            .IsRequired()
            .HasDefaultValue("ESP");

        // ── Contact ───────────────────────────────────────────────────────────
        builder.Property(x => x.Email)
            .HasColumnName("email")
            .HasMaxLength(320)
            .IsRequired();

        builder.Property(x => x.Phone)
            .HasColumnName("phone")
            .HasMaxLength(30);

        builder.Property(x => x.Iban)
            .HasColumnName("iban")
            .HasMaxLength(34);

        // ── Certificate ───────────────────────────────────────────────────────
        builder.Property(x => x.CertificateThumbprint)
            .HasColumnName("certificate_thumbprint")
            .HasMaxLength(200);

        builder.Property(x => x.EncryptedCertBlob)
            .HasColumnName("encrypted_cert_blob")
            .HasColumnType("bytea");

        builder.Property(x => x.CertIv)
            .HasColumnName("cert_iv")
            .HasColumnType("bytea");

        // ── Logo (table-split — see IssuerLogoConfiguration) ─────────────────
        builder.HasOne(x => x.Logo)
            .WithOne()
            .HasForeignKey<IssuerLogo>(x => x.IssuerId)
            .IsRequired(false);

        // ── Plan & Compliance ─────────────────────────────────────────────────
        builder.Property(x => x.Plan)
            .HasColumnName("subscription_plan")
            .HasConversion<int>()
            .IsRequired()
            .HasDefaultValue(Facturas.Domain.Enums.SubscriptionPlan.Growth);

        builder.Property(x => x.PlanChangedAt)
            .HasColumnName("plan_changed_at")
            .HasColumnType("timestamptz");

        builder.Property(x => x.ComplianceMode)
            .HasColumnName("compliance_mode")
            .HasConversion<int>()
            .IsRequired()
            .HasDefaultValue(Facturas.Domain.Enums.ComplianceMode.VeriFactu);

        // ── VeriFactu (derived — kept for EF shadow column compat) ────────────
        // VeriFactuMandatory is a computed property on the domain entity.
        // We do NOT map it as a DB column — the source of truth is compliance_mode.
        builder.Ignore(x => x.VeriFactuMandatory);

        // ── State ─────────────────────────────────────────────────────────────
        builder.Property(x => x.IsActive)
            .HasColumnName("is_active")
            .IsRequired()
            .HasDefaultValue(true);

        builder.Property(x => x.IsSuperAdmin)
            .HasColumnName("is_super_admin")
            .IsRequired()
            .HasDefaultValue(false);

        builder.Property(x => x.CreatedAt)
            .HasColumnName("created_at")
            .HasColumnType("timestamptz")
            .IsRequired();

        // ── Indexes ───────────────────────────────────────────────────────────
        builder.HasIndex(x => x.TaxId)
            .IsUnique()
            .HasDatabaseName("ix_issuers_tax_id");

        builder.HasIndex(x => x.IsActive)
            .HasDatabaseName("ix_issuers_is_active");

        // NOTE: ix_issuers_email index preserved from previous migrations
        // for lookups by company contact email (fiscal identity, not login email).
        builder.HasIndex(x => x.Email)
            .HasDatabaseName("ix_issuers_email");
    }
}
