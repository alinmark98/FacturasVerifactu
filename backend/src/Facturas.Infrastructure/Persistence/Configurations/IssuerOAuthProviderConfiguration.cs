using Facturas.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Facturas.Infrastructure.Persistence.Configurations;

public sealed class IssuerOAuthProviderConfiguration : IEntityTypeConfiguration<IssuerOAuthProvider>
{
    public void Configure(EntityTypeBuilder<IssuerOAuthProvider> builder)
    {
        builder.ToTable("issuer_oauth_providers");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id)
            .HasColumnType("uuid")
            .HasColumnName("id")
            .ValueGeneratedNever();

        // FK now points to TenantUser (individual person), not Issuer (company)
        builder.Property(x => x.TenantUserId)
            .HasColumnName("tenant_user_id")
            .HasColumnType("uuid")
            .IsRequired();

        builder.Property(x => x.Provider)
            .HasColumnName("provider")
            .HasMaxLength(50)
            .IsRequired();

        builder.Property(x => x.ProviderUserId)
            .HasColumnName("provider_user_id")
            .HasMaxLength(255)
            .IsRequired();

        builder.Property(x => x.ProviderEmail)
            .HasColumnName("provider_email")
            .HasMaxLength(320)
            .IsRequired();

        builder.Property(x => x.CreatedAt)
            .HasColumnName("created_at")
            .HasColumnType("timestamptz")
            .IsRequired();

        // ── Indexes ───────────────────────────────────────────────────────────
        builder.HasIndex(x => new { x.Provider, x.ProviderUserId })
            .IsUnique()
            .HasDatabaseName("ix_oauth_providers_provider_user_id");

        // ── Relations ─────────────────────────────────────────────────────────
        // Deleting a TenantUser cascades to their OAuth links.
        builder.HasOne(x => x.TenantUser)
            .WithMany()
            .HasForeignKey(x => x.TenantUserId)
            .OnDelete(DeleteBehavior.Cascade)
            .IsRequired();
    }
}
