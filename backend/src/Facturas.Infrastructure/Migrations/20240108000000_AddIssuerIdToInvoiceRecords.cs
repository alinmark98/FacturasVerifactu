using System;
using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

/// <summary>
/// Adds issuer_id to invoice_records and scopes the VeriFactu sequence-number
/// uniqueness constraint per issuer instead of globally.
///
/// WHY: The previous UNIQUE index on sequence_number alone was global across all
/// issuers (tenants). Since each issuer's counter starts at 1, two different
/// issuers would both produce sequence_number = 1, triggering a constraint
/// violation on the second insert. The correct constraint is
/// UNIQUE (issuer_id, sequence_number) — one chain per NIF emisor, as
/// required by RD 1007/2023.
/// </summary>
[DbContext(typeof(FacturasDbContext))]
[Migration("20240108000000_AddIssuerIdToInvoiceRecords")]
public partial class AddIssuerIdToInvoiceRecords : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // 1. Add issuer_id column (nullable first so existing rows can be populated)
        migrationBuilder.AddColumn<Guid>(
            name:       "issuer_id",
            schema:     "public",
            table:      "invoice_records",
            type:       "uuid",
            nullable:   true);

        // 2. Back-fill from invoices join
        migrationBuilder.Sql(@"
            UPDATE public.invoice_records r
            SET    issuer_id = i.issuer_id
            FROM   public.invoices i
            WHERE  i.id = r.invoice_id;
        ");

        // 3. Enforce NOT NULL now that all rows are populated
        migrationBuilder.AlterColumn<Guid>(
            name:       "issuer_id",
            schema:     "public",
            table:      "invoice_records",
            type:       "uuid",
            nullable:   false,
            oldClrType: typeof(Guid),
            oldNullable: true);

        // 4. Add FK to issuers (Restrict — records must not be deleted via cascade)
        migrationBuilder.AddForeignKey(
            name:            "fk_invoice_records_issuers_issuer_id",
            schema:          "public",
            table:           "invoice_records",
            column:          "issuer_id",
            principalSchema: "public",
            principalTable:  "issuers",
            principalColumn: "id",
            onDelete:        ReferentialAction.Restrict);

        // 5. Drop the incorrect global unique index on sequence_number
        migrationBuilder.DropIndex(
            name:   "ix_invoice_records_sequence_number",
            schema: "public",
            table:  "invoice_records");

        // 6. Create correct composite unique index: one chain per issuer
        migrationBuilder.CreateIndex(
            name:    "ix_invoice_records_issuer_sequence",
            schema:  "public",
            table:   "invoice_records",
            columns: new[] { "issuer_id", "sequence_number" },
            unique:  true);

        // 7. Add index on issuer_id alone for GetLatestByIssuerAsync performance
        migrationBuilder.CreateIndex(
            name:   "ix_invoice_records_issuer_id",
            schema: "public",
            table:  "invoice_records",
            column: "issuer_id");

        // 8. Update the immutability trigger to protect issuer_id
        migrationBuilder.Sql(@"
            CREATE OR REPLACE FUNCTION public.fn_prevent_invoice_record_modification()
            RETURNS TRIGGER
            LANGUAGE plpgsql
            AS $$
            BEGIN
                IF TG_OP = 'DELETE' THEN
                    RAISE EXCEPTION 'VERIFACTU_IMMUTABILITY_VIOLATION: invoice_records rows cannot be deleted (RD 1007/2023).';
                END IF;

                IF TG_OP = 'UPDATE' THEN
                    IF  OLD.issuer_id           IS DISTINCT FROM NEW.issuer_id           OR
                        OLD.content_hash        IS DISTINCT FROM NEW.content_hash        OR
                        OLD.previous_hash       IS DISTINCT FROM NEW.previous_hash       OR
                        OLD.content_json::text  IS DISTINCT FROM NEW.content_json::text  OR
                        OLD.sequence_number     IS DISTINCT FROM NEW.sequence_number     OR
                        OLD.invoice_id          IS DISTINCT FROM NEW.invoice_id          OR
                        OLD.record_type         IS DISTINCT FROM NEW.record_type         OR
                        OLD.created_by_user_id  IS DISTINCT FROM NEW.created_by_user_id  OR
                        OLD.created_at          IS DISTINCT FROM NEW.created_at
                    THEN
                        RAISE EXCEPTION 'VERIFACTU_IMMUTABILITY_VIOLATION: fiscal columns on invoice_records are immutable (RD 1007/2023).';
                    END IF;
                END IF;

                RETURN NEW;
            END;
            $$;
        ");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name:   "ix_invoice_records_issuer_id",
            schema: "public",
            table:  "invoice_records");

        migrationBuilder.DropIndex(
            name:   "ix_invoice_records_issuer_sequence",
            schema: "public",
            table:  "invoice_records");

        migrationBuilder.DropForeignKey(
            name:   "fk_invoice_records_issuers_issuer_id",
            schema: "public",
            table:  "invoice_records");

        migrationBuilder.DropColumn(
            name:   "issuer_id",
            schema: "public",
            table:  "invoice_records");

        migrationBuilder.CreateIndex(
            name:    "ix_invoice_records_sequence_number",
            schema:  "public",
            table:   "invoice_records",
            column:  "sequence_number",
            unique:  true);

        // Restore original trigger (without issuer_id check)
        migrationBuilder.Sql(@"
            CREATE OR REPLACE FUNCTION public.fn_prevent_invoice_record_modification()
            RETURNS TRIGGER
            LANGUAGE plpgsql
            AS $$
            BEGIN
                IF TG_OP = 'DELETE' THEN
                    RAISE EXCEPTION 'VERIFACTU_IMMUTABILITY_VIOLATION: invoice_records rows cannot be deleted (RD 1007/2023).';
                END IF;
                IF TG_OP = 'UPDATE' THEN
                    IF  OLD.content_hash        IS DISTINCT FROM NEW.content_hash        OR
                        OLD.previous_hash       IS DISTINCT FROM NEW.previous_hash       OR
                        OLD.content_json::text  IS DISTINCT FROM NEW.content_json::text  OR
                        OLD.sequence_number     IS DISTINCT FROM NEW.sequence_number     OR
                        OLD.invoice_id          IS DISTINCT FROM NEW.invoice_id          OR
                        OLD.record_type         IS DISTINCT FROM NEW.record_type         OR
                        OLD.created_by_user_id  IS DISTINCT FROM NEW.created_by_user_id  OR
                        OLD.created_at          IS DISTINCT FROM NEW.created_at
                    THEN
                        RAISE EXCEPTION 'VERIFACTU_IMMUTABILITY_VIOLATION: fiscal columns on invoice_records are immutable (RD 1007/2023).';
                    END IF;
                END IF;
                RETURN NEW;
            END;
            $$;
        ");
    }
}
