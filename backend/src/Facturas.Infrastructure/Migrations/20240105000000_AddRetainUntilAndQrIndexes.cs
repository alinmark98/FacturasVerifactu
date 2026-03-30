using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

[DbContext(typeof(FacturasDbContext))]
[Migration("20240105000000_AddRetainUntilAndQrIndexes")]
public partial class AddRetainUntilAndQrIndexes : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // invoices
        migrationBuilder.AddColumn<DateTimeOffset>(
            name:     "retain_until",
            table:    "invoices",
            type:     "timestamptz",
            nullable: true);

        migrationBuilder.Sql(
            "UPDATE invoices SET retain_until = created_at + INTERVAL '4 years' WHERE retain_until IS NULL;");

        migrationBuilder.Sql(
            "ALTER TABLE invoices ALTER COLUMN retain_until SET NOT NULL;");

        migrationBuilder.CreateIndex(
            name:   "ix_invoices_retain_until",
            table:  "invoices",
            column: "retain_until");

        migrationBuilder.CreateIndex(
            name:    "ix_invoices_issuer_series_created",
            table:   "invoices",
            columns: new[] { "issuer_id", "series_code", "created_at" });

        // invoice_records
        migrationBuilder.AddColumn<DateTimeOffset>(
            name:     "retain_until",
            table:    "invoice_records",
            type:     "timestamptz",
            nullable: true);

        migrationBuilder.Sql(
            "UPDATE invoice_records SET retain_until = created_at + INTERVAL '4 years' WHERE retain_until IS NULL;");

        migrationBuilder.Sql(
            "ALTER TABLE invoice_records ALTER COLUMN retain_until SET NOT NULL;");

        migrationBuilder.CreateIndex(
            name:   "ix_invoice_records_retain_until",
            table:  "invoice_records",
            column: "retain_until");

        // audit_logs
        migrationBuilder.AddColumn<DateTimeOffset>(
            name:     "retain_until",
            table:    "audit_logs",
            type:     "timestamptz",
            nullable: true);

        migrationBuilder.Sql(
            "UPDATE audit_logs SET retain_until = created_at + INTERVAL '4 years' WHERE retain_until IS NULL;");

        migrationBuilder.Sql(
            "ALTER TABLE audit_logs ALTER COLUMN retain_until SET NOT NULL;");

        migrationBuilder.CreateIndex(
            name:   "ix_audit_logs_retain_until",
            table:  "audit_logs",
            column: "retain_until");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex("ix_invoices_retain_until",          "invoices");
        migrationBuilder.DropIndex("ix_invoices_issuer_series_created", "invoices");
        migrationBuilder.DropIndex("ix_invoice_records_retain_until",   "invoice_records");
        migrationBuilder.DropIndex("ix_audit_logs_retain_until",        "audit_logs");

        migrationBuilder.DropColumn("retain_until", "invoices");
        migrationBuilder.DropColumn("retain_until", "invoice_records");
        migrationBuilder.DropColumn("retain_until", "audit_logs");
    }
}
