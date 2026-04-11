using System;
using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

[DbContext(typeof(FacturasDbContext))]
[Migration("20240111000000_AddPasswordResetToIssuers")]
public partial class AddPasswordResetToIssuers : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // SHA-256 hex = 64 chars — same convention as refresh_token_hash.
        migrationBuilder.AddColumn<string>(
            name:      "password_reset_token_hash",
            table:     "issuers",
            type:      "character varying(64)",
            maxLength: 64,
            nullable:  true);

        migrationBuilder.AddColumn<DateTimeOffset>(
            name:     "password_reset_token_expires_at",
            table:    "issuers",
            type:     "timestamptz",
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "password_reset_token_hash",       table: "issuers");
        migrationBuilder.DropColumn(name: "password_reset_token_expires_at", table: "issuers");
    }
}
