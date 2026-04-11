using System;
using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

[DbContext(typeof(FacturasDbContext))]
[Migration("20240112000000_AddProducts")]
public partial class AddProducts : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "products",
            columns: table => new
            {
                id = table.Column<Guid>(
                    type: "uuid", nullable: false),
                issuer_id = table.Column<Guid>(
                    type: "uuid", nullable: false),
                name = table.Column<string>(
                    type: "character varying(250)", maxLength: 250, nullable: false),
                description = table.Column<string>(
                    type: "character varying(500)", maxLength: 500, nullable: true),
                sku = table.Column<string>(
                    type: "character varying(100)", maxLength: 100, nullable: true),
                unit_price = table.Column<decimal>(
                    type: "numeric(18,4)", nullable: false),
                unit = table.Column<string>(
                    type: "character varying(50)", maxLength: 50, nullable: false, defaultValue: "Unidad"),
                tax_type = table.Column<int>(
                    type: "integer", nullable: false),
                tax_rate = table.Column<decimal>(
                    type: "numeric(5,2)", nullable: false),
                discount_rate = table.Column<decimal>(
                    type: "numeric(5,2)", nullable: false, defaultValue: 0m),
                is_active = table.Column<bool>(
                    type: "boolean", nullable: false, defaultValue: true),
                created_at = table.Column<DateTimeOffset>(
                    type: "timestamptz", nullable: false),
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_products", x => x.id);
                table.ForeignKey(
                    name:                 "fk_products_issuers_issuer_id",
                    column:               x => x.issuer_id,
                    principalTable:       "issuers",
                    principalColumn:      "id",
                    onDelete:             ReferentialAction.Restrict);
            });

        migrationBuilder.CreateIndex(
            name:  "ix_products_issuer_id",
            table: "products",
            column: "issuer_id");

        migrationBuilder.CreateIndex(
            name:   "ix_products_issuer_is_active",
            table:  "products",
            columns: ["issuer_id", "is_active"]);

        migrationBuilder.CreateIndex(
            name:   "ix_products_issuer_sku",
            table:  "products",
            columns: ["issuer_id", "sku"],
            filter: "sku IS NOT NULL");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "products");
    }
}
