using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

public partial class AddAnalyticsIndexes : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Composite index: covers all analytics queries that filter by issuer + date range.
        // The query planner can use this for GROUP BY, COUNT, SUM without a separate lookup.
        migrationBuilder.CreateIndex(
            name: "ix_invoices_issuer_id_issue_date",
            schema: "public",
            table: "invoices",
            columns: new[] { "issuer_id", "issue_date" });

        // Partial index: covers the avgDays JOIN in GetInvoiceStatusAsync.
        // WHERE acknowledged_at IS NOT NULL keeps it small — only acknowledged records
        // (a fraction of total) are indexed, matching exactly what the query filters.
        migrationBuilder.CreateIndex(
            name: "ix_invoice_records_invoice_acknowledged",
            schema: "public",
            table: "invoice_records",
            columns: new[] { "invoice_id", "acknowledged_at" },
            filter: "acknowledged_at IS NOT NULL");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "ix_invoices_issuer_id_issue_date",
            schema: "public",
            table: "invoices");

        migrationBuilder.DropIndex(
            name: "ix_invoice_records_invoice_acknowledged",
            schema: "public",
            table: "invoice_records");
    }
}
