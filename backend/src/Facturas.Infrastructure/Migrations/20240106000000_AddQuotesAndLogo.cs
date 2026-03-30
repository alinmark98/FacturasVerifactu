using System;
using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

[DbContext(typeof(FacturasDbContext))]
[Migration("20240106000000_AddQuotesAndLogo")]
public partial class AddQuotesAndLogo : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // issuers.logo_base64
        migrationBuilder.AddColumn<string>(
            name:     "logo_base64",
            table:    "issuers",
            type:     "text",
            nullable: true);

        // quotes
        migrationBuilder.CreateTable(
            name: "quotes",
            columns: table => new
            {
                id                 = table.Column<Guid>(type: "uuid", nullable: false),
                issuer_id          = table.Column<Guid>(type: "uuid", nullable: false),
                customer_id        = table.Column<Guid>(type: "uuid", nullable: false),
                series_code        = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                quote_number       = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: false),
                status             = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false, defaultValue: "Draft"),
                issue_date         = table.Column<DateTimeOffset>(type: "timestamptz", nullable: false),
                expiry_date        = table.Column<DateTimeOffset>(type: "timestamptz", nullable: true),
                operation_date     = table.Column<DateTimeOffset>(type: "timestamptz", nullable: true),
                currency_code      = table.Column<string>(type: "character varying(3)", maxLength: 3, nullable: false, defaultValue: "EUR"),
                exchange_rate      = table.Column<decimal>(type: "numeric(18,6)", nullable: false, defaultValue: 1m),
                total_taxable_base = table.Column<decimal>(type: "numeric(18,2)", nullable: false),
                total_tax_amount   = table.Column<decimal>(type: "numeric(18,2)", nullable: false),
                total_amount       = table.Column<decimal>(type: "numeric(18,2)", nullable: false),
                notes              = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: true),
                created_at         = table.Column<DateTimeOffset>(type: "timestamptz", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_quotes", x => x.id);
                table.ForeignKey(
                    name:            "FK_quotes_issuers_issuer_id",
                    column:          x => x.issuer_id,
                    principalTable:  "issuers",
                    principalColumn: "id",
                    onDelete:        ReferentialAction.Restrict);
                table.ForeignKey(
                    name:            "FK_quotes_customers_customer_id",
                    column:          x => x.customer_id,
                    principalTable:  "customers",
                    principalColumn: "id",
                    onDelete:        ReferentialAction.Restrict);
                table.UniqueConstraint("ix_quotes_issuer_number", x => new { x.issuer_id, x.quote_number });
            });

        migrationBuilder.CreateIndex(
            name:   "ix_quotes_issuer_id",
            table:  "quotes",
            column: "issuer_id");

        migrationBuilder.CreateIndex(
            name:    "ix_quotes_issuer_date",
            table:   "quotes",
            columns: new[] { "issuer_id", "issue_date" });

        // quote_lines
        migrationBuilder.CreateTable(
            name: "quote_lines",
            columns: table => new
            {
                id                     = table.Column<Guid>(type: "uuid", nullable: false),
                quote_id               = table.Column<Guid>(type: "uuid", nullable: false),
                line_number            = table.Column<int>(nullable: false),
                description            = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                quantity               = table.Column<decimal>(type: "numeric(18,4)", nullable: false),
                unit_price_without_tax = table.Column<decimal>(type: "numeric(18,4)", nullable: false),
                discount_rate          = table.Column<decimal>(type: "numeric(5,2)", nullable: false, defaultValue: 0m),
                discount_amount        = table.Column<decimal>(type: "numeric(18,2)", nullable: false),
                gross_amount           = table.Column<decimal>(type: "numeric(18,2)", nullable: false),
                taxable_base           = table.Column<decimal>(type: "numeric(18,2)", nullable: false),
                tax_type               = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                tax_rate               = table.Column<decimal>(type: "numeric(5,2)", nullable: false),
                tax_amount             = table.Column<decimal>(type: "numeric(18,2)", nullable: false),
                total_amount           = table.Column<decimal>(type: "numeric(18,2)", nullable: false),
                created_at             = table.Column<DateTimeOffset>(type: "timestamptz", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_quote_lines", x => x.id);
                table.ForeignKey(
                    name:            "FK_quote_lines_quotes_quote_id",
                    column:          x => x.quote_id,
                    principalTable:  "quotes",
                    principalColumn: "id",
                    onDelete:        ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name:   "ix_quote_lines_quote_id",
            table:  "quote_lines",
            column: "quote_id");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "quote_lines");
        migrationBuilder.DropTable(name: "quotes");

        migrationBuilder.DropColumn(
            name:  "logo_base64",
            table: "issuers");
    }
}
