using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

/// <summary>
/// Cambia el índice único de facturas de (issuer_id, invoice_number)
/// a (issuer_id, series_code, invoice_number).
///
/// Motivo: conforme al RD 1007/2023 el número de factura es único
/// dentro de la serie, no globalmente por emisor. Sin series_code en
/// el índice, dos series distintas con el mismo correlativo colisionaban.
/// </summary>
[DbContext(typeof(FacturasDbContext))]
[Migration("20240109000000_FixInvoiceUniqueIndex_SeriesCode")]
public partial class FixInvoiceUniqueIndex_SeriesCode : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name:  "ix_invoices_issuer_number",
            table: "invoices");

        migrationBuilder.CreateIndex(
            name:    "ix_invoices_issuer_series_number",
            table:   "invoices",
            columns: new[] { "issuer_id", "series_code", "invoice_number" },
            unique:  true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name:  "ix_invoices_issuer_series_number",
            table: "invoices");

        migrationBuilder.CreateIndex(
            name:    "ix_invoices_issuer_number",
            table:   "invoices",
            columns: new[] { "issuer_id", "invoice_number" },
            unique:  true);
    }
}
