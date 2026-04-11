using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

[DbContext(typeof(FacturasDbContext))]
[Migration("20240110000001_AddSuperAdmin")]
public partial class AddSuperAdmin : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Idempotent: safe to run even if the column already exists (caused by the
        // duplicate-timestamp incident where 20240110000000_AddSuperAdmin was applied
        // before this file was correctly renamed to 20240110000001).
        migrationBuilder.Sql("""
            DO $$
            BEGIN
                IF NOT EXISTS (
                    SELECT 1 FROM information_schema.columns
                    WHERE table_name = 'issuers' AND column_name = 'is_super_admin'
                ) THEN
                    ALTER TABLE issuers
                    ADD COLUMN is_super_admin BOOLEAN NOT NULL DEFAULT FALSE;
                END IF;
            END
            $$;
            """);

        // Partial index — fast lookup for the single SuperAdmin account.
        migrationBuilder.Sql("""
            CREATE INDEX IF NOT EXISTS ix_issuers_is_super_admin
            ON issuers (is_super_admin)
            WHERE is_super_admin = true;
            """);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("DROP INDEX IF EXISTS ix_issuers_is_super_admin;");

        migrationBuilder.Sql("""
            ALTER TABLE issuers
            DROP COLUMN IF EXISTS is_super_admin;
            """);
    }
}
