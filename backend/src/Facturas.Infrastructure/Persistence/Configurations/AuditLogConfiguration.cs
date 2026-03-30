using Facturas.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Facturas.Infrastructure.Persistence.Configurations;

public sealed class AuditLogConfiguration : IEntityTypeConfiguration<AuditLog>
{
    public void Configure(EntityTypeBuilder<AuditLog> builder)
    {
        builder.ToTable("audit_logs");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id)
            .HasColumnType("uuid")
            .HasColumnName("id")
            .ValueGeneratedNever();

        builder.Property(x => x.EntityType)
            .HasColumnName("entity_type")
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(x => x.EntityId)
            .HasColumnType("uuid")
            .HasColumnName("entity_id")
            .IsRequired();

        builder.Property(x => x.Action)
            .HasColumnName("action")
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(x => x.UserId)
            .HasColumnName("user_id")
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(x => x.UserEmail)
            .HasColumnName("user_email")
            .HasMaxLength(320)
            .IsRequired();

        builder.Property(x => x.IpAddress)
            .HasColumnName("ip_address")
            .HasMaxLength(45);  // IPv6 max length

        builder.Property(x => x.UserAgent)
            .HasColumnName("user_agent")
            .HasMaxLength(500);

        // GDPR: Changes stored as jsonb, not free-text. Schema-less for flexibility.
        builder.Property(x => x.ChangesJson)
            .HasColumnName("changes_json")
            .HasColumnType("jsonb")
            .IsRequired()
            .HasDefaultValue("{}");

        builder.Property(x => x.CreatedAt)
            .HasColumnName("created_at")
            .HasColumnType("timestamptz")
            .IsRequired();

        builder.Property(x => x.RetainUntil)
            .HasColumnName("retain_until")
            .HasColumnType("timestamptz")
            .IsRequired();

        // ── Indexes ───────────────────────────────────────────────────────────
        builder.HasIndex(x => new { x.EntityType, x.EntityId })
            .HasDatabaseName("ix_audit_logs_entity");

        builder.HasIndex(x => x.UserId)
            .HasDatabaseName("ix_audit_logs_user_id");

        builder.HasIndex(x => x.CreatedAt)
            .HasDatabaseName("ix_audit_logs_created_at");

        builder.HasIndex(x => x.Action)
            .HasDatabaseName("ix_audit_logs_action");

        builder.HasIndex(x => x.RetainUntil)
            .HasDatabaseName("ix_audit_logs_retain_until");
    }
}
