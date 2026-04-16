using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

/// <summary>
/// Migration: adds email verification columns to the issuers table.
///
/// Context: OWASP ASVS v4.0 §2.5 (Account Recovery) and general security best practice
/// require verifying email ownership before allowing sensitive operations.
///
/// Three new columns:
///   - email_confirmed      (bool, DEFAULT false): set to true after the user clicks the link.
///   - email_verification_token_hash (varchar 64): SHA-256 hex of the single-use token.
///   - email_verification_token_expires_at (timestamptz): 24-hour expiry window.
///
/// Google OAuth accounts are created with email_confirmed = true because Google has
/// already verified ownership.
/// </summary>
[DbContext(typeof(FacturasDbContext))]
[Migration("20240118000000_AddEmailVerificationToIssuers")]
public partial class AddEmailVerificationToIssuers : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name:         "email_confirmed",
            table:        "issuers",
            type:         "boolean",
            nullable:     false,
            defaultValue: false);

        migrationBuilder.AddColumn<string>(
            name:      "email_verification_token_hash",
            table:     "issuers",
            type:      "character varying(64)",
            maxLength: 64,
            nullable:  true);

        migrationBuilder.AddColumn<DateTimeOffset>(
            name:       "email_verification_token_expires_at",
            table:      "issuers",
            type:       "timestamptz",
            nullable:   true);

        // Index for fast lookup by token hash (used in verify-email endpoint)
        migrationBuilder.CreateIndex(
            name:    "ix_issuers_email_verification_token_hash",
            table:   "issuers",
            column:  "email_verification_token_hash",
            unique:  false);

        migrationBuilder.Sql("""
            COMMENT ON COLUMN issuers.email_confirmed IS
                'True when the user has confirmed ownership of their email address. '
                'Google OAuth accounts start as true (Google already verified the address).';
            """);

        migrationBuilder.Sql("""
            COMMENT ON COLUMN issuers.email_verification_token_hash IS
                'SHA-256 hex hash of the single-use email verification token. '
                'The raw token is sent by email and never stored. '
                'Null when no verification is pending (already confirmed or not yet requested).';
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name:  "ix_issuers_email_verification_token_hash",
            table: "issuers");

        migrationBuilder.DropColumn(name: "email_confirmed",                      table: "issuers");
        migrationBuilder.DropColumn(name: "email_verification_token_hash",        table: "issuers");
        migrationBuilder.DropColumn(name: "email_verification_token_expires_at",  table: "issuers");
    }
}
