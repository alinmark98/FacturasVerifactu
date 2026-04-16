using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations
{
    /// <summary>
    /// Makes invoice_number nullable so that Draft invoices do not consume a number.
    /// The number is assigned atomically at the moment of emission (Issue action),
    /// guaranteeing gap-free numbering as required by RD 1007/2023 Art. 3.9.
    ///
    /// The unique index is converted to a partial index (WHERE invoice_number IS NOT NULL)
    /// so that multiple Draft rows (all with NULL) do not collide.
    /// </summary>
    [DbContext(typeof(FacturasDbContext))]
    [Migration("20240115000000_InvoiceNumberNullableForDrafts")]
    public partial class InvoiceNumberNullableForDrafts : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // 1. Drop the old full unique index.
            migrationBuilder.DropIndex(
                name: "ix_invoices_issuer_series_number",
                schema: "public",
                table: "invoices");

            // 2. Make invoice_number nullable.
            migrationBuilder.AlterColumn<string>(
                name: "invoice_number",
                schema: "public",
                table: "invoices",
                type: "character varying(60)",
                maxLength: 60,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "character varying(60)",
                oldMaxLength: 60);

            // 3. Create a partial unique index — only enforces uniqueness among issued invoices.
            migrationBuilder.Sql("""
                CREATE UNIQUE INDEX "ix_invoices_issuer_series_number"
                ON public.invoices (issuer_id, series_code, invoice_number)
                WHERE invoice_number IS NOT NULL;
                """);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Revert: drop partial index, restore NOT NULL, recreate full unique index.
            migrationBuilder.DropIndex(
                name: "ix_invoices_issuer_series_number",
                schema: "public",
                table: "invoices");

            // Restore any NULL values to an empty string before re-adding NOT NULL.
            migrationBuilder.Sql("""
                UPDATE public.invoices SET invoice_number = '' WHERE invoice_number IS NULL;
                """);

            migrationBuilder.AlterColumn<string>(
                name: "invoice_number",
                schema: "public",
                table: "invoices",
                type: "character varying(60)",
                maxLength: 60,
                nullable: false,
                oldClrType: typeof(string),
                oldNullable: true,
                oldType: "character varying(60)",
                oldMaxLength: 60);

            migrationBuilder.CreateIndex(
                name: "ix_invoices_issuer_series_number",
                schema: "public",
                table: "invoices",
                columns: new[] { "issuer_id", "series_code", "invoice_number" },
                unique: true);
        }
    }
}
