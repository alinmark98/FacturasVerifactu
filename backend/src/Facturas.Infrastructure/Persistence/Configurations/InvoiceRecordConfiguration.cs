using Facturas.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Facturas.Infrastructure.Persistence.Configurations;

/// <summary>
/// EF Core configuration for the immutable invoice ledger.
///
/// CRITICAL: This table receives database-level immutability enforcement via
/// a PostgreSQL trigger created in the InitialCreate migration.
/// The application-level check in FacturasDbContext is the first guard;
/// the DB trigger is the final, bypass-proof guard.
/// </summary>
public sealed class InvoiceRecordConfiguration : IEntityTypeConfiguration<InvoiceRecord>
{
    public void Configure(EntityTypeBuilder<InvoiceRecord> builder)
    {
        builder.ToTable("invoice_records");

        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id)
            .HasColumnType("uuid")
            .HasColumnName("id")
            .ValueGeneratedNever();

        builder.Property(x => x.IssuerId)
            .HasColumnType("uuid")
            .HasColumnName("issuer_id")
            .IsRequired();

        builder.Property(x => x.InvoiceId)
            .HasColumnType("uuid")
            .HasColumnName("invoice_id")
            .IsRequired();

        builder.Property(x => x.RecordType)
            .HasColumnName("record_type")
            .HasConversion<string>()
            .HasMaxLength(20)
            .IsRequired();

        builder.Property(x => x.SequenceNumber)
            .HasColumnName("sequence_number")
            .IsRequired();

        builder.Property(x => x.ContentHash)
            .HasColumnName("content_hash")
            .HasMaxLength(64)   // SHA-256 hex = 64 chars
            .IsRequired();

        builder.Property(x => x.PreviousHash)
            .HasColumnName("previous_hash")
            .HasMaxLength(64)
            .IsRequired();

        // Full fiscal snapshot stored as PostgreSQL jsonb
        builder.Property(x => x.ContentJson)
            .HasColumnName("content_json")
            .HasColumnType("jsonb")
            .IsRequired();

        builder.Property(x => x.SubmissionState)
            .HasColumnName("submission_state")
            .HasConversion<string>()
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(x => x.SubmittedAt)
            .HasColumnName("submitted_at")
            .HasColumnType("timestamptz");

        builder.Property(x => x.AcknowledgedAt)
            .HasColumnName("acknowledged_at")
            .HasColumnType("timestamptz");

        // AEAT SOAP response stored as PostgreSQL jsonb
        builder.Property(x => x.AEATResponseJson)
            .HasColumnName("aeat_response_json")
            .HasColumnType("jsonb");

        builder.Property(x => x.AEATCsv)
            .HasColumnName("aeat_csv")
            .HasMaxLength(100);

        builder.Property(x => x.CreatedByUserId)
            .HasColumnName("created_by_user_id")
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(x => x.CreatedAt)
            .HasColumnName("created_at")
            .HasColumnType("timestamptz")
            .IsRequired();

        builder.Property(x => x.RetainUntil)
            .HasColumnName("retain_until")
            .HasColumnType("timestamptz")
            .IsRequired();

        // ── Relationships ─────────────────────────────────────────────────────
        builder.HasOne(x => x.Invoice)
            .WithMany(i => i.Records)
            .HasForeignKey(x => x.InvoiceId)
            .OnDelete(DeleteBehavior.Restrict);

        // ── Indexes ───────────────────────────────────────────────────────────
        builder.HasIndex(x => x.InvoiceId)
            .HasDatabaseName("ix_invoice_records_invoice_id");

        // Partial index: covers the avgDays JOIN — only rows with a response from AEAT
        builder.HasIndex(x => new { x.InvoiceId, x.AcknowledgedAt })
            .HasFilter("acknowledged_at IS NOT NULL")
            .HasDatabaseName("ix_invoice_records_invoice_acknowledged");

        // Uniqueness is scoped per issuer: each issuer has its own sequential chain
        // starting at 1. A global unique index would collide across tenants.
        builder.HasIndex(x => new { x.IssuerId, x.SequenceNumber })
            .IsUnique()
            .HasDatabaseName("ix_invoice_records_issuer_sequence");

        builder.HasIndex(x => x.ContentHash)
            .IsUnique()
            .HasDatabaseName("ix_invoice_records_content_hash");

        builder.HasIndex(x => x.SubmissionState)
            .HasDatabaseName("ix_invoice_records_submission_state");

        builder.HasIndex(x => x.CreatedAt)
            .HasDatabaseName("ix_invoice_records_created_at");

        builder.HasIndex(x => x.RetainUntil)
            .HasDatabaseName("ix_invoice_records_retain_until");
    }
}
