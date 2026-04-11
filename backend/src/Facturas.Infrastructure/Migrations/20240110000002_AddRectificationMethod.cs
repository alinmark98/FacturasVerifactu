using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

[DbContext(typeof(FacturasDbContext))]
[Migration("20240110000002_AddRectificationMethod")]
public partial class AddRectificationMethod : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // LEG-001 FIX: Add rectification_method column (RD 1619/2012 Art. 15).
        // Nullable because non-rectifying invoices (F1, F2, F3) do not require this field.
        // Rectifying invoices (R1–R5) must set this field — enforced at domain level.
        //
        // Idempotent: the original migration file (20240110000000_AddRectificationMethod.cs)
        // was missing [Migration] and [DbContext] attributes and was never registered by EF Core,
        // so this column may or may not exist. The DO block handles both cases safely.
        migrationBuilder.Sql("""
            DO $$
            BEGIN
                IF NOT EXISTS (
                    SELECT 1 FROM information_schema.columns
                    WHERE table_name = 'invoices' AND column_name = 'rectification_method'
                ) THEN
                    ALTER TABLE invoices
                    ADD COLUMN rectification_method VARCHAR(20) NULL;
                END IF;
            END
            $$;
            """);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            ALTER TABLE invoices
            DROP COLUMN IF EXISTS rectification_method;
            """);
    }
}
