using System;
using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

[DbContext(typeof(FacturasDbContext))]
[Migration("20240104000000_AddRefreshTokenToIssuers")]
public partial class AddRefreshTokenToIssuers : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name:      "refresh_token_hash",
            table:     "issuers",
            type:      "character varying(64)",
            maxLength: 64,
            nullable:  true);

        migrationBuilder.AddColumn<DateTimeOffset>(
            name:     "refresh_token_expires_at",
            table:    "issuers",
            type:     "timestamptz",
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "refresh_token_hash",       table: "issuers");
        migrationBuilder.DropColumn(name: "refresh_token_expires_at", table: "issuers");
    }
}
