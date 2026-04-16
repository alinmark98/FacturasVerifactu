using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

/// <summary>
/// Migration: adds IRPF withholding columns + total_withholding_amount on invoices.
///
/// Changes:
///   - invoice_lines: withholding_rate, withholding_amount
///   - invoices: total_withholding_amount
///   - invoices.status: adds 'Rectified' as a valid value (no schema change needed —
///     stored as string, EF Core InvoiceStatus enum now includes Rectified = 6).
///
/// Backward compatibility: all new columns have DEFAULT 0 so existing rows are valid.
/// </summary>
[DbContext(typeof(FacturasDbContext))]
[Migration("20240116000000_AddWithholdingAndRectifiedStatus")]
public partial class AddWithholdingAndRectifiedStatus : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // IRPF withholding on invoice lines
        migrationBuilder.AddColumn<decimal>(
            name:       "withholding_rate",
            table:      "invoice_lines",
            type:       "numeric(7,4)",
            nullable:   false,
            defaultValue: 0m);

        migrationBuilder.AddColumn<decimal>(
            name:       "withholding_amount",
            table:      "invoice_lines",
            type:       "numeric(18,2)",
            nullable:   false,
            defaultValue: 0m);

        // Total withholding on invoices (sum of line withholdings)
        migrationBuilder.AddColumn<decimal>(
            name:       "total_withholding_amount",
            table:      "invoices",
            type:       "numeric(18,2)",
            nullable:   false,
            defaultValue: 0m);

        // Comment the schema change
        migrationBuilder.Sql("""
            COMMENT ON COLUMN invoice_lines.withholding_rate IS
                'IRPF withholding rate (retención IRPF). Typically 15% or 7% for new autónomos. RD 1619/2012 Art. 9.';
            COMMENT ON COLUMN invoice_lines.withholding_amount IS
                'IRPF withholding amount = taxable_base * withholding_rate / 100.';
            COMMENT ON COLUMN invoices.total_withholding_amount IS
                'Sum of all line withholding amounts. Used in TotalTaxesWithheld of Facturae XML.';
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "withholding_rate",         table: "invoice_lines");
        migrationBuilder.DropColumn(name: "withholding_amount",       table: "invoice_lines");
        migrationBuilder.DropColumn(name: "total_withholding_amount", table: "invoices");
    }
}
