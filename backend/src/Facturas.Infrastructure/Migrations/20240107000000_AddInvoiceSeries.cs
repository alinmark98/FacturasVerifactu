using System;
using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

[DbContext(typeof(FacturasDbContext))]
[Migration("20240107000000_AddInvoiceSeries")]
public partial class AddInvoiceSeries : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // ── invoice_series ────────────────────────────────────────────────────
        // One counter row per (issuer, series). Acquired atomically via
        // INSERT … ON CONFLICT DO UPDATE … RETURNING — no race conditions,
        // no gaps on rollback, no duplicates. Also stores the VeriFactu
        // sequence counter using the reserved series_code '__VFT__'.
        migrationBuilder.CreateTable(
            name:   "invoice_series",
            schema: "public",
            columns: table => new
            {
                id          = table.Column<Guid>(type: "uuid", nullable: false),
                issuer_id   = table.Column<Guid>(type: "uuid", nullable: false),
                series_code = table.Column<string>(maxLength: 20, nullable: false),
                last_number = table.Column<long>(nullable: false, defaultValue: 0L),
                created_at  = table.Column<DateTimeOffset>(type: "timestamptz", nullable: false),
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_invoice_series", x => x.id);
                table.ForeignKey(
                    name:             "fk_invoice_series_issuers_issuer_id",
                    column:           x => x.issuer_id,
                    principalSchema:  "public",
                    principalTable:   "issuers",
                    principalColumn:  "id",
                    onDelete:         ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name:    "ix_invoice_series_issuer_series",
            schema:  "public",
            table:   "invoice_series",
            columns: new[] { "issuer_id", "series_code" },
            unique:  true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "invoice_series", schema: "public");
    }
}
