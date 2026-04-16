using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Facturas.Infrastructure.Persistence.Configurations;

public sealed class TenantUserConfiguration : IEntityTypeConfiguration<TenantUser>
{
    public void Configure(EntityTypeBuilder<TenantUser> builder)
    {
        builder.ToTable("tenant_users");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id)
            .HasColumnType("uuid")
            .HasColumnName("id")
            .ValueGeneratedNever();

        builder.Property(x => x.IssuerId)
            .HasColumnType("uuid")
            .HasColumnName("issuer_id")
            .IsRequired();

        builder.Property(x => x.Email)
            .HasColumnName("email")
            .HasMaxLength(320)
            .IsRequired();

        builder.Property(x => x.PasswordHash)
            .HasColumnName("password_hash")
            .HasMaxLength(200);

        builder.Property(x => x.RefreshTokenHash)
            .HasColumnName("refresh_token_hash")
            .HasMaxLength(64); // SHA-256 hex = 64 chars

        builder.Property(x => x.RefreshTokenExpiresAt)
            .HasColumnName("refresh_token_expires_at")
            .HasColumnType("timestamptz");

        builder.Property(x => x.PasswordResetTokenHash)
            .HasColumnName("password_reset_token_hash")
            .HasMaxLength(64);

        builder.Property(x => x.PasswordResetTokenExpiresAt)
            .HasColumnName("password_reset_token_expires_at")
            .HasColumnType("timestamptz");

        builder.Property(x => x.EmailConfirmed)
            .HasColumnName("email_confirmed")
            .IsRequired()
            .HasDefaultValue(false);

        builder.Property(x => x.EmailVerificationTokenHash)
            .HasColumnName("email_verification_token_hash")
            .HasMaxLength(64);

        builder.Property(x => x.EmailVerificationTokenExpiresAt)
            .HasColumnName("email_verification_token_expires_at")
            .HasColumnType("timestamptz");

        builder.Property(x => x.InviteTokenHash)
            .HasColumnName("invite_token_hash")
            .HasMaxLength(64);

        builder.Property(x => x.InviteTokenExpiresAt)
            .HasColumnName("invite_token_expires_at")
            .HasColumnType("timestamptz");

        builder.Property(x => x.Role)
            .HasColumnName("role")
            .HasConversion<int>()
            .IsRequired()
            .HasDefaultValue(TenantUserRole.Owner);

        builder.Property(x => x.IsPlatformAdmin)
            .HasColumnName("is_platform_admin")
            .IsRequired()
            .HasDefaultValue(false);

        builder.Property(x => x.IsActive)
            .HasColumnName("is_active")
            .IsRequired()
            .HasDefaultValue(true);

        builder.Property(x => x.CreatedAt)
            .HasColumnName("created_at")
            .HasColumnType("timestamptz")
            .IsRequired();

        // ── MFA / TOTP ────────────────────────────────────────────────────────
        builder.Property(x => x.MfaTotpSecret)
            .HasColumnName("mfa_totp_secret")
            .HasMaxLength(64); // Base32 secret, ~26–52 chars

        builder.Property(x => x.MfaEnabled)
            .HasColumnName("mfa_enabled")
            .IsRequired()
            .HasDefaultValue(false);

        // ── Indexes ───────────────────────────────────────────────────────────

        // Login email must be globally unique across all tenants
        builder.HasIndex(x => x.Email)
            .IsUnique()
            .HasDatabaseName("ix_tenant_users_email");

        builder.HasIndex(x => x.IssuerId)
            .HasDatabaseName("ix_tenant_users_issuer_id");

        // Auth lookups by token hash (sparse — most rows will have null)
        builder.HasIndex(x => x.RefreshTokenHash)
            .HasDatabaseName("ix_tenant_users_refresh_token_hash");

        builder.HasIndex(x => x.PasswordResetTokenHash)
            .HasDatabaseName("ix_tenant_users_password_reset_token_hash");

        builder.HasIndex(x => x.EmailVerificationTokenHash)
            .HasDatabaseName("ix_tenant_users_email_verification_token_hash");

        builder.HasIndex(x => x.InviteTokenHash)
            .HasDatabaseName("ix_tenant_users_invite_token_hash");

        // ── Relations ─────────────────────────────────────────────────────────
        builder.HasOne(x => x.Issuer)
            .WithMany(i => i.TenantUsers)
            .HasForeignKey(x => x.IssuerId)
            .OnDelete(DeleteBehavior.Cascade)
            .IsRequired();
    }
}
